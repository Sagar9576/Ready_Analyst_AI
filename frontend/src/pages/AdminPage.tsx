import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  MessageSquare,
  RefreshCw,
  Search,
  Server,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { User } from '../types';

interface AdminPageProps {
  user: User;
}

interface AdminUserRow {
  id: string;
  email: string;
  full_name: string;
  role: string;
  is_active: boolean;
  dataset_count: number;
  analysis_count: number;
  feedback_count: number;
  created_at?: string | null;
}

interface AdminFeedbackRow {
  id: string;
  user_id: string;
  user_email?: string | null;
  user_name?: string | null;
  category: string;
  title: string;
  description: string;
  page_reference?: string | null;
  status: string;
  priority: string;
  has_screenshot: boolean;
  screenshot_filename?: string | null;
  internal_notes: string;
  created_at: string;
  updated_at: string;
}

const STATUS_OPTIONS = ['submitted', 'under_review', 'planned', 'in_progress', 'completed', 'declined'] as const;
const PRIORITY_OPTIONS = ['low', 'medium', 'high', 'critical'] as const;
const ROLE_OPTIONS = ['user', 'analyst', 'viewer', 'admin'] as const;

const PRIORITY_BADGE: Record<string, string> = {
  low: 'bg-[#E3EAE3] text-[#35483D] border-[#C7D8C5]',
  medium: 'bg-[#DFECF4] text-[#224B68] border-[#AFC5CE]',
  high: 'bg-[#F0E3CC] text-[#7A5218] border-[#D8A76A]',
  critical: 'bg-[#F2DFDC] text-[#8C2F2A] border-[#DFB4AE]',
};

export const AdminPage: React.FC<AdminPageProps> = ({ user }) => {
  const isAdmin = (user.role || '').toLowerCase() === 'admin';
  const [section, setSection] = useState<'overview' | 'feedback' | 'users'>('overview');

  const [overview, setOverview] = useState<any>(null);
  const [monitoring, setMonitoring] = useState<any>(null);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [feedbackList, setFeedbackList] = useState<AdminFeedbackRow[]>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [confirmPurgeNonAdmins, setConfirmPurgeNonAdmins] = useState(false);
  const [purgingUsers, setPurgingUsers] = useState(false);
  const [fbStatusFilter, setFbStatusFilter] = useState('');
  const [fbPriorityFilter, setFbPriorityFilter] = useState('');
  const [fbSearch, setFbSearch] = useState('');

  // Selected feedback drawer/modal
  const [selectedFb, setSelectedFb] = useState<AdminFeedbackRow | null>(null);
  const [editStatus, setEditStatus] = useState('submitted');
  const [editPriority, setEditPriority] = useState('medium');
  const [editNotes, setEditNotes] = useState('');
  const [savingFb, setSavingFb] = useState(false);

  const loadOverview = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const [ov, mon] = await Promise.all([api.getAdminOverview(), api.getAdminMonitoring()]);
      setOverview(ov);
      setMonitoring(mon);
    } catch (err: any) {
      setError(err.message || 'Failed to load administrator overview.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const rows = await api.listAdminUsers({
        search: userSearch.trim() || undefined,
        role: userRoleFilter || undefined,
      });
      setUsersList(rows);
    } catch (err: any) {
      setError(err.message || 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, userRoleFilter, userSearch]);

  const loadFeedback = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const rows = await api.listAdminFeedback({
        status: fbStatusFilter || undefined,
        priority: fbPriorityFilter || undefined,
        search: fbSearch.trim() || undefined,
      });
      setFeedbackList(rows);
    } catch (err: any) {
      setError(err.message || 'Failed to load feedback items.');
    } finally {
      setLoading(false);
    }
  }, [fbPriorityFilter, fbSearch, fbStatusFilter, isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    if (section === 'overview') loadOverview();
    if (section === 'users') loadUsers();
    if (section === 'feedback') loadFeedback();
  }, [isAdmin, section, loadOverview, loadUsers, loadFeedback]);

  if (!isAdmin) {
    return null;
  }

  const handleUpdateUser = async (target: AdminUserRow, patch: { role?: string; is_active?: boolean }) => {
    setError(null);
    setNotice(null);
    try {
      const updated = await api.updateAdminUser(target.id, patch);
      setUsersList((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setNotice(`Updated account settings for ${updated.email}.`);
    } catch (err: any) {
      setError(err.message || 'Unable to update user.');
    }
  };

  const handleDeleteUser = async (target: AdminUserRow) => {
    setError(null);
    setNotice(null);
    try {
      await api.deleteAdminUser(target.id);
      setUsersList((prev) => prev.filter((u) => u.id !== target.id));
      setConfirmDeleteUserId(null);
      setNotice(`Deleted account ${target.email} and its owned data.`);
    } catch (err: any) {
      setError(err.message || 'Unable to delete user.');
    }
  };

  const handlePurgeNonAdmins = async () => {
    setPurgingUsers(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.purgeNonAdminUsers();
      setConfirmPurgeNonAdmins(false);
      await loadUsers();
      setNotice(
        `Deleted ${res.deleted_users} non-admin account(s). Preserved ${res.preserved_admins} administrator account(s).`
      );
    } catch (err: any) {
      setError(err.message || 'Unable to purge non-admin accounts.');
    } finally {
      setPurgingUsers(false);
    }
  };

  const openFeedbackEditor = (item: AdminFeedbackRow) => {
    setSelectedFb(item);
    setEditStatus(item.status);
    setEditPriority(item.priority || 'medium');
    setEditNotes(item.internal_notes || '');
  };

  const handleSaveFeedback = async () => {
    if (!selectedFb) return;
    setSavingFb(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.updateAdminFeedback(selectedFb.id, {
        status: editStatus,
        priority: editPriority,
        internal_notes: editNotes,
      });
      setFeedbackList((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
      setSelectedFb(updated);
      setNotice('Feedback status, priority, and private internal notes saved.');
    } catch (err: any) {
      setError(err.message || 'Failed to save feedback update.');
    } finally {
      setSavingFb(false);
    }
  };

  return (
    <div className="space-y-6 ra-page-enter max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-[#174B3A] mb-1">
            <Shield className="w-3.5 h-3.5" />
            Private Administrator Console
          </div>
          <h1 className="ra-page-title">Platform Administration & Monitoring</h1>
          <p className="text-xs text-ed-inkSecondary mt-1">
            Server-enforced RBAC console for user access control, feedback triage, and live application telemetry.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (section === 'overview') loadOverview();
            if (section === 'users') loadUsers();
            if (section === 'feedback') loadFeedback();
          }}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#D9E1DA] bg-[#FDFDFC] text-[#25352D] hover:bg-[#E3EAE3] transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#D9E1DA] pb-3">
        {[
          { id: 'overview' as const, label: 'Monitoring & Health', icon: Activity },
          { id: 'feedback' as const, label: 'Feedback Management', icon: MessageSquare },
          { id: 'users' as const, label: 'User Management', icon: Users },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                active ? 'ra-tab-item ra-tab-item-active' : 'ra-tab-item border border-[#D9E1DA] bg-[#FDFDFC]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-[#C65C55]/10 border border-[#C65C55]/30 text-xs text-[#8C2F2A] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-lg bg-[#E3EAE3] border border-[#C7D8C5] text-xs text-[#174B3A] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* TAB 1: OVERVIEW & APPLICATION MONITORING */}
      {section === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="card-surface p-5">
              <div className="flex items-center justify-between text-xs text-ed-inkSecondary mb-2">
                <span>Platform Users</span>
                <Users className="w-4 h-4 text-[#2E8060]" />
              </div>
              <div className="font-editorial text-2xl font-bold text-ed-ink tabular-nums">
                {overview.users.total}
              </div>
              <div className="text-[11px] text-ed-inkMuted mt-1">
                {overview.users.active} active · {overview.users.admins} admin(s)
              </div>
            </div>

            <div className="card-surface p-5">
              <div className="flex items-center justify-between text-xs text-ed-inkSecondary mb-2">
                <span>Datasets & Dashboards</span>
                <Database className="w-4 h-4 text-[#2E8060]" />
              </div>
              <div className="font-editorial text-2xl font-bold text-ed-ink tabular-nums">
                {overview.analytics.datasets}
              </div>
              <div className="text-[11px] text-ed-inkMuted mt-1">
                {overview.analytics.dashboards} saved dashboards
              </div>
            </div>

            <div className="card-surface p-5">
              <div className="flex items-center justify-between text-xs text-ed-inkSecondary mb-2">
                <span>AI Analyses</span>
                <Activity className="w-4 h-4 text-[#2E8060]" />
              </div>
              <div className="font-editorial text-2xl font-bold text-ed-ink tabular-nums">
                {overview.analytics.analyses_total}
              </div>
              <div className="text-[11px] text-ed-inkMuted mt-1">
                {overview.analytics.analyses_completed} completed · {overview.analytics.analyses_failed} failed
              </div>
            </div>

            <div className="card-surface p-5">
              <div className="flex items-center justify-between text-xs text-ed-inkSecondary mb-2">
                <span>Feedback Queue</span>
                <MessageSquare className="w-4 h-4 text-[#D8A76A]" />
              </div>
              <div className="font-editorial text-2xl font-bold text-ed-ink tabular-nums">
                {overview.feedback.open}
              </div>
              <div className="text-[11px] text-ed-inkMuted mt-1">
                {overview.feedback.total} total submissions
              </div>
            </div>
          </div>

          {/* Live Service Health */}
          <div className="card-surface p-5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ed-inkSecondary mb-4">
              <Server className="w-4 h-4 text-[#174B3A]" />
              Infrastructure & Security Health
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-[#F4F5F0] border border-[#D9E1DA]">
                <div className="text-ed-inkMuted">Database</div>
                <div className="font-semibold text-[#174B3A] mt-0.5 capitalize">{overview.health.database}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#F4F5F0] border border-[#D9E1DA]">
                <div className="text-ed-inkMuted">Rate-Limit Store</div>
                <div className="font-semibold text-[#25352D] mt-0.5">{overview.health.redis}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#F4F5F0] border border-[#D9E1DA]">
                <div className="text-ed-inkMuted">Scheduler</div>
                <div className="font-semibold text-[#25352D] mt-0.5">{overview.health.scheduler}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#F4F5F0] border border-[#D9E1DA]">
                <div className="text-ed-inkMuted">Revoked Tokens</div>
                <div className="font-semibold text-[#25352D] mt-0.5 tabular-nums">
                  {monitoring?.security?.revoked_tokens_count ?? 0}
                </div>
              </div>
            </div>
          </div>

          {/* Recent Analyses */}
          {monitoring && (
            <div className="card-surface p-5 overflow-x-auto">
              <h2 className="text-sm font-semibold text-ed-ink mb-3">Recent Pipeline Executions</h2>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#D9E1DA] text-ed-inkMuted">
                    <th className="py-2 pr-4 font-semibold">User</th>
                    <th className="py-2 pr-4 font-semibold">Domain</th>
                    <th className="py-2 pr-4 font-semibold">Status</th>
                    <th className="py-2 pr-4 font-semibold">Quality</th>
                    <th className="py-2 font-semibold">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7ECE8]">
                  {(monitoring.recent_analyses || []).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-ed-inkMuted">
                        No pipeline executions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    monitoring.recent_analyses.map((run: any) => (
                      <tr key={run.id}>
                        <td className="py-2.5 pr-4 font-medium text-ed-ink">{run.user_email}</td>
                        <td className="py-2.5 pr-4 text-ed-inkSecondary">{run.detected_domain}</td>
                        <td className="py-2.5 pr-4">
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#E3EAE3] text-[#174B3A] capitalize">
                            {run.status}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 tabular-nums">{Number(run.data_quality_score || 0).toFixed(1)}</td>
                        <td className="py-2.5 text-ed-inkMuted">
                          {run.created_at ? new Date(run.created_at).toLocaleString() : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FEEDBACK MANAGEMENT CENTRE */}
      {section === 'feedback' && (
        <div className="space-y-4">
          <div className="card-surface p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-ed-inkMuted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={fbSearch}
                onChange={(e) => setFbSearch(e.target.value)}
                placeholder="Search feedback title or description..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#D9E1DA] bg-[#F4F5F0] text-ed-ink"
              />
            </div>
            <select
              value={fbStatusFilter}
              onChange={(e) => setFbStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-[#D9E1DA] bg-[#FDFDFC] text-ed-ink"
            >
              <option value="">All Statuses</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s.replace('_', ' ')}
                </option>
              ))}
            </select>
            <select
              value={fbPriorityFilter}
              onChange={(e) => setFbPriorityFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-[#D9E1DA] bg-[#FDFDFC] text-ed-ink"
            >
              <option value="">All Priorities</option>
              {PRIORITY_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div className="card-surface overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#D9E1DA] text-ed-inkMuted bg-[#F4F5F0]">
                  <th className="py-3 px-4 font-semibold">Title & Submitter</th>
                  <th className="py-3 px-4 font-semibold">Category</th>
                  <th className="py-3 px-4 font-semibold">Priority</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7ECE8]">
                {feedbackList.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-ed-inkMuted">
                      No feedback items match the current filters.
                    </td>
                  </tr>
                ) : (
                  feedbackList.map((item) => (
                    <tr key={item.id} className="hover:bg-[#F4F5F0]/60">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-ed-ink">{item.title}</div>
                        <div className="text-[11px] text-ed-inkMuted">
                          {item.user_name || 'User'} ({item.user_email || item.user_id})
                        </div>
                      </td>
                      <td className="py-3 px-4 text-ed-inkSecondary capitalize">
                        {item.category.replace('_', ' ')}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border capitalize ${
                            PRIORITY_BADGE[item.priority] || PRIORITY_BADGE.medium
                          }`}
                        >
                          {item.priority || 'medium'}
                        </span>
                      </td>
                      <td className="py-3 px-4 capitalize text-ed-ink">{item.status.replace('_', ' ')}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openFeedbackEditor(item)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#174B3A] text-white hover:bg-[#1E5E49] transition-colors"
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: USER MANAGEMENT */}
      {section === 'users' && (
        <div className="space-y-4">
          <div className="card-surface p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-ed-inkMuted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search by email or name..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#D9E1DA] bg-[#F4F5F0] text-ed-ink"
              />
            </div>
            <select
              value={userRoleFilter}
              onChange={(e) => setUserRoleFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-[#D9E1DA] bg-[#FDFDFC] text-ed-ink"
            >
              <option value="">All Roles</option>
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            {confirmPurgeNonAdmins ? (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#C65C55]/40 bg-[#F2DFDC]/70 text-xs">
                <span className="font-semibold text-[#8C2F2A]">Delete all non-admin logins?</span>
                <button
                  type="button"
                  disabled={purgingUsers}
                  onClick={handlePurgeNonAdmins}
                  className="px-2.5 py-1 rounded bg-[#C65C55] text-white font-semibold hover:bg-[#A3423C] disabled:opacity-50"
                >
                  {purgingUsers ? 'Deleting...' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmPurgeNonAdmins(false)}
                  className="px-2 py-1 rounded border border-[#D9E1DA] bg-white text-ed-ink hover:bg-[#E3EAE3]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmPurgeNonAdmins(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#C65C55]/40 bg-[#F2DFDC]/50 text-[#8C2F2A] hover:bg-[#F2DFDC] transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete All Non-Admin Users
              </button>
            )}
          </div>

          <div className="card-surface overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#D9E1DA] text-ed-inkMuted bg-[#F4F5F0]">
                  <th className="py-3 px-4 font-semibold">Account</th>
                  <th className="py-3 px-4 font-semibold">Role</th>
                  <th className="py-3 px-4 font-semibold">Usage</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Access Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7ECE8]">
                {usersList.map((u) => {
                  const isSelf = u.id === user.id;
                  return (
                    <tr key={u.id} className="hover:bg-[#F4F5F0]/60">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-ed-ink">
                          {u.full_name} {isSelf && <span className="text-[10px] text-[#2E8060]">(You)</span>}
                        </div>
                        <div className="text-[11px] text-ed-inkMuted">{u.email}</div>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Role for ${u.email}`}
                          disabled={isSelf}
                          value={u.role}
                          onChange={(e) => handleUpdateUser(u, { role: e.target.value })}
                          className="px-2.5 py-1.5 text-xs rounded-md border border-[#D9E1DA] bg-[#FDFDFC] text-ed-ink disabled:opacity-60"
                        >
                          {ROLE_OPTIONS.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-ed-inkSecondary tabular-nums">
                        {u.dataset_count} datasets · {u.analysis_count} runs · {u.feedback_count} feedback
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            u.is_active ? 'bg-[#D9EFE3] text-[#145A3A]' : 'bg-[#F2DFDC] text-[#8C2F2A]'
                          }`}
                        >
                          {u.is_active ? 'Active' : 'Suspended'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2 justify-end">
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => handleUpdateUser(u, { is_active: !u.is_active })}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#D9E1DA] bg-[#FDFDFC] hover:bg-[#E3EAE3] text-ed-ink disabled:opacity-40"
                          >
                            {u.is_active ? 'Suspend' : 'Activate'}
                          </button>
                          {!isSelf && u.role !== 'admin' && (
                            confirmDeleteUserId === u.id ? (
                              <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#C65C55]/40 bg-[#F2DFDC]/70">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteUser(u)}
                                  className="px-2 py-0.5 rounded bg-[#C65C55] text-white text-[11px] font-semibold"
                                >
                                  Yes
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUserId(null)}
                                  className="px-1.5 py-0.5 rounded bg-white border border-[#D9E1DA] text-[11px]"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUserId(u.id)}
                                title={`Delete ${u.email}`}
                                aria-label={`Delete ${u.email}`}
                                className="p-1.5 rounded-lg border border-[#D9E1DA] bg-[#FDFDFC] hover:bg-[#F2DFDC] hover:text-[#8C2F2A] text-ed-inkMuted transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Feedback Triage Modal */}
      {selectedFb && (
        <div className="fixed inset-0 z-50 bg-[#25352D]/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg card-surface p-6 space-y-4 shadow-editorial-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#2E8060]">
                  Admin Feedback Triage
                </div>
                <h3 className="text-base font-semibold text-ed-ink mt-0.5">{selectedFb.title}</h3>
                <p className="text-[11px] text-ed-inkMuted mt-0.5">
                  Submitted by {selectedFb.user_name} ({selectedFb.user_email})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFb(null)}
                className="p-1.5 rounded-lg text-ed-inkMuted hover:bg-[#E3EAE3]"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-lg bg-[#F4F5F0] border border-[#D9E1DA] text-xs text-ed-ink whitespace-pre-wrap">
              {selectedFb.description}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-ed-inkSecondary mb-1">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#D9E1DA] bg-[#FDFDFC] text-ed-ink"
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s.replace('_', ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-ed-inkSecondary mb-1">Priority</label>
                <select
                  value={editPriority}
                  onChange={(e) => setEditPriority(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#D9E1DA] bg-[#FDFDFC] text-ed-ink"
                >
                  {PRIORITY_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-ed-inkSecondary mb-1">
                Private Internal Admin Notes (Never Visible to Normal Users)
              </label>
              <textarea
                rows={4}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Add internal triage notes, root-cause links, or sprint targets..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#D9E1DA] bg-[#FDFDFC] text-ed-ink"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedFb(null)}
                className="px-4 py-2 rounded-lg text-xs font-semibold border border-[#D9E1DA] text-ed-ink hover:bg-[#E3EAE3]"
              >
                Close
              </button>
              <button
                type="button"
                disabled={savingFb}
                onClick={handleSaveFeedback}
                className="btn-forest px-4 py-2 text-xs disabled:opacity-50"
              >
                {savingFb ? 'Saving...' : 'Save Triage Update'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
