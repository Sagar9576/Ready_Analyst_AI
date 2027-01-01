import type { AnalysisDashboard, AnalysisSummary, ChatMessage, PreviewResponse, User } from '../types';

const rawApiBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
export const API_BASE = rawApiBase
  ? rawApiBase.endsWith('/api')
    ? rawApiBase
    : `${rawApiBase}/api`
  : '/api';

export const ACCESS_TOKEN_KEY = 'Ready Analyst_token';
export const REFRESH_TOKEN_KEY = 'Ready Analyst_refresh_token';
export const SESSION_ACTIVE_KEY = 'ra_session_active';
const AUTH_SYNC_CHANNEL = 'ra_auth_sync';
const LOGOUT_EVENT_KEY = 'ra_logout_event';

// Strict in-memory token store: never persisted to localStorage or sessionStorage,
// so page reload, tab close, or browser close immediately terminates client auth state.
let memoryAccessToken: string | null = null;
let memoryRefreshToken: string | null = null;

function safeSessionStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function isPageReload(): boolean {
  if (typeof window === 'undefined' || typeof performance === 'undefined') return false;
  try {
    if (typeof performance.getEntriesByType === 'function') {
      const entries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      if (entries && entries.length > 0 && entries[0]?.type) {
        return entries[0].type === 'reload';
      }
    }
    const legacyNav = (performance as unknown as { navigation?: { type?: number } }).navigation;
    if (legacyNav && typeof legacyNav.type === 'number') {
      return legacyNav.type === 1;
    }
  } catch {
    // ignore
  }
  return false;
}

export function getAccessToken(): string | null {
  return memoryAccessToken;
}

export function getRefreshToken(): string | null {
  return memoryRefreshToken;
}

export function hasActiveSession(): boolean {
  return Boolean(memoryAccessToken || memoryRefreshToken);
}

export function storeAuthTokens(accessToken: string, refreshToken?: string | null): void {
  memoryAccessToken = accessToken;
  if (refreshToken !== undefined) {
    memoryRefreshToken = refreshToken || null;
  }
  // Never store authentication tokens in browser persistent or session storage
  const ss = safeSessionStorage();
  if (ss) {
    ss.removeItem(ACCESS_TOKEN_KEY);
    ss.removeItem(REFRESH_TOKEN_KEY);
    ss.removeItem(SESSION_ACTIVE_KEY);
  }
  const ls = safeLocalStorage();
  if (ls) {
    ls.removeItem(ACCESS_TOKEN_KEY);
    ls.removeItem(REFRESH_TOKEN_KEY);
  }
}

// Per-session in-flight GET deduplication & short-TTL read cache
// Keyed by active token slice so user data can NEVER bleed across sessions; cleared on every mutation & logout.
const inFlightGets = new Map<string, Promise<unknown>>();
const getResponseCache = new Map<string, { expiresAt: number; data: unknown }>();
const CACHE_TTL_MS = 12_000;

export function clearApiReadCache(): void {
  inFlightGets.clear();
  getResponseCache.clear();
}

export function clearAuthTokens(): void {
  memoryAccessToken = null;
  memoryRefreshToken = null;
  clearApiReadCache();
  const ss = safeSessionStorage();
  if (ss) {
    ss.removeItem(ACCESS_TOKEN_KEY);
    ss.removeItem(REFRESH_TOKEN_KEY);
    ss.removeItem(SESSION_ACTIVE_KEY);
  }
  const ls = safeLocalStorage();
  if (ls) {
    ls.removeItem(ACCESS_TOKEN_KEY);
    ls.removeItem(REFRESH_TOKEN_KEY);
  }
}

export function getTokenExpiryMs(token: string | null): number | null {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    return typeof payload?.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function broadcastLogout(): void {
  if (typeof window === 'undefined') return;
  try {
    if ('BroadcastChannel' in window) {
      const ch = new BroadcastChannel(AUTH_SYNC_CHANNEL);
      ch.postMessage({ type: 'LOGOUT', ts: Date.now() });
      ch.close();
    }
  } catch {
    // ignore
  }
  try {
    const ls = safeLocalStorage();
    if (ls) {
      ls.setItem(LOGOUT_EVENT_KEY, String(Date.now()));
      ls.removeItem(LOGOUT_EVENT_KEY);
    }
  } catch {
    // ignore
  }
}

export function subscribeToLogout(onRemoteLogout: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  let channel: BroadcastChannel | null = null;
  try {
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel(AUTH_SYNC_CHANNEL);
      channel.onmessage = (event) => {
        if (event?.data?.type === 'LOGOUT') {
          onRemoteLogout();
        }
      };
    }
  } catch {
    channel = null;
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key === LOGOUT_EVENT_KEY && event.newValue) {
      onRemoteLogout();
    }
  };
  window.addEventListener('storage', onStorage);

  return () => {
    window.removeEventListener('storage', onStorage);
    try {
      channel?.close();
    } catch {
      // ignore
    }
  };
}

function getAuthHeaders(): HeadersInit {
  const token = getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

const CACHEABLE_GET_PREFIXES = ['/analyses', '/dashboards', '/models/schema'];
const DEFAULT_TIMEOUT_MS = 30_000;

export interface ApiRequestOptions extends RequestInit {
  timeoutMs?: number;
  skipCacheInvalidation?: boolean;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  canRecover?: boolean;

  constructor(message: string, status: number, code?: string, canRecover?: boolean) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.canRecover = canRecover;
  }
}

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name;
  return name === 'AbortError';
}

async function request<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, skipCacheInvalidation = false, signal: callerSignal, ...fetchOpts } = options;
  const method = (fetchOpts.method || 'GET').toUpperCase();
  if (method !== 'GET' && !skipCacheInvalidation) {
    clearApiReadCache();
  }

  const token = getAccessToken();
  const isCacheableGet =
    method === 'GET' &&
    !callerSignal &&
    Boolean(token) &&
    CACHEABLE_GET_PREFIXES.some((prefix) => path.startsWith(prefix)) &&
    !path.includes('/compare/');
  const cacheKey = isCacheableGet ? `${token!.slice(-16)}:${path}` : '';

  if (isCacheableGet) {
    const cached = getResponseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }
    const existingFlight = inFlightGets.get(cacheKey);
    if (existingFlight) {
      return existingFlight as Promise<T>;
    }
  }

  const headers: HeadersInit = {
    ...getAuthHeaders(),
    ...(fetchOpts.headers || {}),
  };

  const exec = (async () => {
    const controller = new AbortController();
    let timedOut = false;

    const onCallerAbort = () => controller.abort();
    if (callerSignal) {
      if (callerSignal.aborted) {
        const abortErr = new Error('Request cancelled');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      callerSignal.addEventListener('abort', onCallerAbort, { once: true });
    }

    const timerId =
      timeoutMs > 0
        ? window.setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, timeoutMs)
        : null;

    try {
      const res = await fetch(`${API_BASE}${path}`, {
        ...fetchOpts,
        signal: controller.signal,
        headers,
        credentials: 'include',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: res.statusText }));
        const detail = err?.detail;
        if (detail && typeof detail === 'object') {
          const msg = detail.message || detail.detail || `Request failed (${res.status})`;
          throw new ApiError(msg, res.status, detail.code, Boolean(detail.can_recover));
        }
        throw new ApiError(
          typeof detail === 'string' && detail.trim() ? detail : `Request failed (${res.status})`,
          res.status
        );
      }
      if (res.status === 204) {
        return undefined as T;
      }
      const data = (await res.json()) as T;
      if (isCacheableGet && getAccessToken() === token) {
        getResponseCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data });
      }
      return data;
    } catch (err) {
      if (timedOut) {
        throw new Error('Request timed out. The server may be waking up or busy — please click Retry.');
      }
      throw err;
    } finally {
      if (timerId !== null) window.clearTimeout(timerId);
      if (callerSignal) callerSignal.removeEventListener('abort', onCallerAbort);
    }
  })();

  if (isCacheableGet) {
    inFlightGets.set(cacheKey, exec);
    exec.finally(() => inFlightGets.delete(cacheKey)).catch(() => {});
  }

  return exec;
}

export const api = {
  health: () => request<{ status: string; app: string; llm_connected: boolean; gemini_model: string }>('/health'),

  me: () => request<User>('/auth/me'),

  login: (email: string, password: string) =>
    request<{ access_token: string; refresh_token?: string | null; user: User }>('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }),

  register: (email: string, full_name: string, password: string) =>
    request<{ access_token: string; refresh_token?: string | null; user: User }>('/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, full_name, password }),
    }),

  refreshToken: (refresh_token: string) =>
    request<{ access_token: string; refresh_token?: string | null; user: User }>('/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token }),
    }),

  logout: (refresh_token?: string | null) =>
    request<{ status: string; message: string }>('/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(refresh_token ? { refresh_token } : {}),
    }),

  changePassword: (current_password: string, new_password: string) =>
    request<{ status: string; message: string }>('/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current_password, new_password }),
    }),

  uploadDataset: async (file: File, name?: string, autoAnalyze = true) => {
    const form = new FormData();
    form.append('file', file);
    if (name) form.append('name', name);
    form.append('auto_analyze', autoAnalyze ? 'true' : 'false');
    return request<{ dataset: any; analysis_id: string | null }>('/datasets/upload', {
      method: 'POST',
      body: form,
    });
  },

  listAnalyses: () => request<AnalysisSummary[]>('/analyses'),

  getAnalysis: (id: string) => request<AnalysisDashboard>(`/analyses/${id}`),

  resumeAnalysis: (id: string) =>
    request<{ id: string; status: string }>(`/analyses/${id}/resume`, { method: 'POST' }),

  previewDataset: (
    datasetId: string,
    params: { version: 'original' | 'cleaned'; page: number; pageSize: number; search?: string; sortBy?: string; sortDir?: 'asc' | 'desc' },
    opts?: { signal?: AbortSignal; timeoutMs?: number }
  ) => {
    const q = new URLSearchParams({
      version: params.version,
      page: String(params.page),
      page_size: String(params.pageSize),
    });
    if (params.search) q.set('search', params.search);
    if (params.sortBy) {
      q.set('sort_by', params.sortBy);
      q.set('sort_dir', params.sortDir || 'asc');
    }
    return request<PreviewResponse>(`/datasets/${datasetId}/preview?${q.toString()}`, {
      signal: opts?.signal,
      timeoutMs: opts?.timeoutMs ?? 25_000,
      cache: 'no-store',
    });
  },

  restoreOriginalFile: (datasetId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{
      status: string;
      dataset_id: string;
      original_filename: string;
      row_count: number;
      column_count: number;
    }>(`/datasets/${datasetId}/restore-original`, {
      method: 'POST',
      body: form,
      timeoutMs: 60_000,
    });
  },

  rebuildCleanedDataset: (datasetId: string) =>
    request<{
      status: string;
      dataset_id: string;
      cleaned_records: number;
      column_count: number;
      duplicates_removed: number;
      data_quality_score: number;
    }>(`/datasets/${datasetId}/rebuild-cleaned`, {
      method: 'POST',
      timeoutMs: 60_000,
    }),

  deleteDataset: (datasetId: string) =>
    request<void>(`/datasets/${datasetId}`, {
      method: 'DELETE',
    }),

  getChatHistory: (analysisId: string) => request<ChatMessage[]>(`/chat/${analysisId}`),

  askAnalyst: (analysisId: string, question: string) =>
    request<ChatMessage>(`/chat/${analysisId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
    }),

  downloadReport: async (analysisId: string, format: 'pdf' | 'excel', filename?: string) => {
    const res = await fetch(`${API_BASE}/reports/${analysisId}/${format}`, {
      headers: getAuthHeaders(),
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Failed to download report.');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || `Ready Analyst_Report.${format === 'pdf' ? 'pdf' : 'xlsx'}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  runSql: (analysisId: string, query: string) =>
    request<{ columns: string[]; rows: Record<string, any>[]; total_rows: number }>(`/bi/${analysisId}/sql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    }),

  buildPivot: (
    analysisId: string,
    payload: { index_col: string; value_col: string; aggfunc: string; columns_col?: string }
  ) =>
    request<{ columns: string[]; rows: Record<string, any>[]; total_rows: number }>(`/bi/${analysisId}/pivot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  getForecast: (analysisId: string, periods = 6) =>
    request<any>(`/bi/${analysisId}/forecast?periods=${periods}`),

  getMisTracker: (analysisId: string) => request<any>(`/bi/${analysisId}/mis-tracker`),

  // Power BI Studio Dashboards
  listDashboards: (datasetId?: string, opts?: { signal?: AbortSignal }) =>
    request<any[]>(datasetId ? `/dashboards?dataset_id=${datasetId}` : '/dashboards', {
      signal: opts?.signal,
    }),

  createDashboard: (payload: any) =>
    request<any>('/dashboards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  updateDashboard: (id: string, payload: any) =>
    request<any>(`/dashboards/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  deleteDashboard: (id: string) =>
    request<void>(`/dashboards/${id}`, { method: 'DELETE' }),

  duplicateDashboard: (id: string) =>
    request<any>(`/dashboards/${id}/duplicate`, { method: 'POST' }),

  listDashboardVersions: (id: string) =>
    request<any[]>(`/dashboards/${id}/versions`),

  restoreDashboardVersion: (id: string, versionId: string) =>
    request<any>(`/dashboards/${id}/restore/${versionId}`, { method: 'POST' }),

  queryDashboard: (payload: any, opts?: { signal?: AbortSignal; timeoutMs?: number }) =>
    request<any>('/dashboards/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: opts?.signal,
      timeoutMs: opts?.timeoutMs ?? 25_000,
      skipCacheInvalidation: true,
    }),

  exportFilteredCsv: async (payload: any, filename = 'filtered_data.csv') => {
    const res = await fetch(`${API_BASE}/dashboards/export-csv`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error('Failed to export filtered CSV.');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // Formula Studio (Saved Measures)
  listMeasures: (datasetId: string, opts?: { signal?: AbortSignal }) =>
    request<any[]>(`/measures/${datasetId}`, { signal: opts?.signal }),

  createMeasure: (datasetId: string, payload: { name: string; expression: string; format_type: string; description?: string }) =>
    request<any>(`/measures/${datasetId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  suggestMeasure: (datasetId: string, prompt: string) =>
    request<any>(`/measures/${datasetId}/suggest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }),
    }),

  deleteMeasure: (measureId: string) =>
    fetch(`${API_BASE}/measures/${measureId}`, { method: 'DELETE', headers: getAuthHeaders(), credentials: 'include' }),

  // Data Modelling Studio (lazy-loaded on tab open; optional single-dataset scope)
  getModelSchema: (datasetId?: string, opts?: { signal?: AbortSignal }) =>
    request<any>(datasetId ? `/models/schema?dataset_id=${encodeURIComponent(datasetId)}` : '/models/schema', {
      signal: opts?.signal,
    }),

  createRelationship: (payload: {
    source_dataset_id: string;
    source_column: string;
    target_dataset_id: string;
    target_column: string;
    cardinality: string;
  }) =>
    request<any>('/models/relationships', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  deleteRelationship: (relId: string) =>
    fetch(`${API_BASE}/models/relationships/${relId}`, { method: 'DELETE', headers: getAuthHeaders(), credentials: 'include' }),

  // Requirement-Driven Dynamic Dashboard Generator
  generateRequirementDashboard: (payload: { analysis_id: string; requirement: string; preferred_mode?: string }) =>
    request<any>('/dashboards/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // Advanced Analytics (Spearman, Chi-Square, Regression, Clustering, Anomalies)
  getAdvancedAnalytics: (analysisId: string) => request<any>(`/bi/${analysisId}/advanced-analytics`),

  // Automation & Monitoring Schedules
  listSchedules: () => request<any[]>('/automation/schedules'),

  createSchedule: (payload: { dataset_id: string; name: string; cadence: string; quality_alert_threshold: number }) =>
    request<any>('/automation/schedules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  runScheduleNow: (jobId: string) =>
    request<any>(`/automation/schedules/${jobId}/run`, { method: 'POST' }),

  deleteSchedule: (jobId: string) =>
    fetch(`${API_BASE}/automation/schedules/${jobId}`, { method: 'DELETE', headers: getAuthHeaders(), credentials: 'include' }),

  // Feedback & Feature Request Centre
  submitFeedback: (formData: FormData) =>
    request<any>('/feedback', {
      method: 'POST',
      body: formData,
    }),

  listMyFeedback: (params?: { status?: string; category?: string }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.category) q.set('category', params.category);
    const qs = q.toString();
    return request<any[]>(`/feedback${qs ? `?${qs}` : ''}`);
  },

  getFeedbackDetail: (feedbackId: string) => request<any>(`/feedback/${feedbackId}`),

  listAllFeedbackAdmin: (params?: { status?: string; category?: string }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.category) q.set('category', params.category);
    const qs = q.toString();
    return request<any[]>(`/feedback/admin/all${qs ? `?${qs}` : ''}`);
  },

  updateFeedbackAdmin: (feedbackId: string, payload: { status?: string; internal_notes?: string }) =>
    request<any>(`/feedback/admin/${feedbackId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  fetchFeedbackScreenshotBlob: async (feedbackId: string): Promise<string> => {
    const res = await fetch(`${API_BASE}/feedback/${feedbackId}/screenshot`, {
      headers: getAuthHeaders(),
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Unable to load screenshot');
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  // Workspace Project History, Comparison & Chat Management
  renameAnalysis: (analysisId: string, name: string) =>
    request<{ id: string; dataset_id: string; dataset_name: string }>(`/analyses/${analysisId}/rename`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    }),

  duplicateAnalysis: (analysisId: string) =>
    request<{ id: string; source_id: string; status: string }>(`/analyses/${analysisId}/duplicate`, {
      method: 'POST',
    }),

  compareAnalyses: (leftId: string, rightId: string) =>
    request<any>(`/analyses/compare/sessions?left_id=${encodeURIComponent(leftId)}&right_id=${encodeURIComponent(rightId)}`),

  clearChatHistory: (analysisId: string) =>
    request<{ status: string; deleted: number }>(`/chat/${analysisId}`, {
      method: 'DELETE',
    }),

  // Private Administrator APIs (strictly ADMIN-only on backend)
  getAdminOverview: () => request<any>('/admin/overview'),

  listAdminUsers: (params?: { search?: string; role?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.role) qs.set('role', params.role);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<any[]>(`/admin/users${suffix}`);
  },

  updateAdminUser: (userId: string, payload: { role?: string; is_active?: boolean }) =>
    request<any>(`/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteAdminUser: (userId: string) =>
    request<{ status: string; deleted_email: string }>(`/admin/users/${userId}`, {
      method: 'DELETE',
    }),

  purgeNonAdminUsers: () =>
    request<{ status: string; deleted_users: number; preserved_admins: number }>('/admin/users/purge-non-admins', {
      method: 'POST',
    }),

  listAdminFeedback: (params?: { status?: string; priority?: string; category?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.priority) qs.set('priority', params.priority);
    if (params?.category) qs.set('category', params.category);
    if (params?.search) qs.set('search', params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<any[]>(`/admin/feedback${suffix}`);
  },

  updateAdminFeedback: (
    feedbackId: string,
    payload: { status?: string; priority?: string; internal_notes?: string }
  ) =>
    request<any>(`/admin/feedback/${feedbackId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getAdminMonitoring: () => request<any>('/admin/monitoring'),

  // Multi-Dataset Analysis Mode Selection (Separate vs Combined/Union)
  createMultiDatasetWorkspace: (dataset_ids: string[], name?: string) =>
    request<any>('/multi-dataset/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataset_ids, name }),
    }),

  listMultiDatasetWorkspaces: () => request<any[]>('/multi-dataset/workspaces'),

  getMultiDatasetWorkspace: (workspaceId: string) =>
    request<any>(`/multi-dataset/workspaces/${workspaceId}`),

  inspectMultiDatasets: (dataset_ids: string[]) =>
    request<any>('/multi-dataset/inspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataset_ids }),
    }),

  previewCombinedDatasets: (payload: {
    dataset_ids: string[];
    operation: 'join' | 'union';
    join_steps?: { left_dataset_id?: string; right_dataset_id: string; left_key: string; right_key: string; join_type: string }[];
    union_common_only?: boolean;
    add_source_column?: boolean;
  }) =>
    request<any>('/multi-dataset/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  executeSeparateAnalysis: (payload: { workspace_id?: string; dataset_ids: string[]; force_rerun?: boolean }) =>
    request<any>('/multi-dataset/execute-separate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  executeCombinedAnalysis: (payload: {
    workspace_id?: string;
    dataset_ids: string[];
    combined_name?: string;
    operation: 'join' | 'union';
    join_steps?: { left_dataset_id?: string; right_dataset_id: string; left_key: string; right_key: string; join_type: string }[];
    union_common_only?: boolean;
    add_source_column?: boolean;
  }) =>
    request<any>('/multi-dataset/execute-combined', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  retryWorkspaceAnalysis: (workspaceId: string, analysisId: string) =>
    request<any>(`/multi-dataset/workspaces/${workspaceId}/retry/${analysisId}`, {
      method: 'POST',
    }),

  cancelWorkspaceAnalysis: (workspaceId: string, analysisId: string) =>
    request<any>(`/multi-dataset/workspaces/${workspaceId}/cancel/${analysisId}`, {
      method: 'POST',
    }),
};
