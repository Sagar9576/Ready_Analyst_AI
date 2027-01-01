import type { AnalysisDashboard, AnalysisSummary, ChatMessage, PreviewResponse, User } from '../types';

const rawApiBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
export const API_BASE = rawApiBase
  ? rawApiBase.endsWith('/api')
    ? rawApiBase
    : `${rawApiBase}/api`
  : '/api';

export const ACCESS_TOKEN_KEY = 'Ready Analyst_token';
export const REFRESH_TOKEN_KEY = 'Ready Analyst_refresh_token';

export function storeAuthTokens(accessToken: string, refreshToken?: string | null): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  if (refreshToken) {
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  }
}

export function clearAuthTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem(ACCESS_TOKEN_KEY);
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: HeadersInit = {
    ...getAuthHeaders(),
    ...(options.headers || {}),
  };
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || `Request failed (${res.status})`);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json();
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

  logout: () =>
    request<{ status: string; message: string }>('/auth/logout', {
      method: 'POST',
    }),

  changePassword: (current_password: string, new_password: string) =>
    request<{ status: string; message: string }>('/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current_password, new_password }),
    }),

  uploadDataset: async (file: File, name?: string) => {
    const form = new FormData();
    form.append('file', file);
    if (name) form.append('name', name);
    form.append('auto_analyze', 'true');
    return request<{ dataset: any; analysis_id: string }>('/datasets/upload', {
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
    params: { version: 'original' | 'cleaned'; page: number; pageSize: number; search?: string; sortBy?: string; sortDir?: 'asc' | 'desc' }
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
    return request<PreviewResponse>(`/datasets/${datasetId}/preview?${q.toString()}`);
  },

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
  listDashboards: (datasetId?: string) =>
    request<any[]>(datasetId ? `/dashboards?dataset_id=${datasetId}` : '/dashboards'),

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
    fetch(`${API_BASE}/dashboards/${id}`, { method: 'DELETE', headers: getAuthHeaders() }),

  duplicateDashboard: (id: string) =>
    request<any>(`/dashboards/${id}/duplicate`, { method: 'POST' }),

  listDashboardVersions: (id: string) =>
    request<any[]>(`/dashboards/${id}/versions`),

  restoreDashboardVersion: (id: string, versionId: string) =>
    request<any>(`/dashboards/${id}/restore/${versionId}`, { method: 'POST' }),

  queryDashboard: (payload: any) =>
    request<any>('/dashboards/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  exportFilteredCsv: async (payload: any, filename = 'filtered_data.csv') => {
    const res = await fetch(`${API_BASE}/dashboards/export-csv`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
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
  listMeasures: (datasetId: string) => request<any[]>(`/measures/${datasetId}`),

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
    fetch(`${API_BASE}/measures/${measureId}`, { method: 'DELETE', headers: getAuthHeaders() }),

  // Data Modelling Studio
  getModelSchema: () => request<any>('/models/schema'),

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
    fetch(`${API_BASE}/models/relationships/${relId}`, { method: 'DELETE', headers: getAuthHeaders() }),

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
    fetch(`${API_BASE}/automation/schedules/${jobId}`, { method: 'DELETE', headers: getAuthHeaders() }),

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
};
