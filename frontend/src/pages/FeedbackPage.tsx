import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  MessageSquarePlus,
  Send,
  Shield,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { User } from '../types';

export interface FeedbackRecord {
  id: string;
  category: string;
  title: string;
  description: string;
  page_reference?: string | null;
  status: string;
  has_screenshot: boolean;
  screenshot_filename?: string | null;
  created_at: string;
  updated_at: string;
  user_id?: string;
  user_email?: string | null;
  user_name?: string | null;
  internal_notes?: string;
}

const CATEGORIES = [
  { id: 'feature_request', label: 'Feature Request' },
  { id: 'bug_report', label: 'Bug Report' },
  { id: 'ui_ux', label: 'UI / UX Suggestion' },
  { id: 'performance', label: 'Performance' },
  { id: 'general', label: 'General Feedback' },
] as const;

const STATUS_META: Record<string, { label: string; badge: string }> = {
  submitted: { label: 'Submitted', badge: 'bg-[#E3EAE3] text-[#174B3A] border-[#C7D8C5]' },
  under_review: { label: 'Under Review', badge: 'bg-[#F0E3CC] text-[#7A5218] border-[#D8A76A]' },
  planned: { label: 'Planned', badge: 'bg-[#DFECF4] text-[#224B68] border-[#AFC5CE]' },
  in_progress: { label: 'In Progress', badge: 'bg-[#174B3A] text-white border-[#174B3A]' },
  completed: { label: 'Completed', badge: 'bg-[#D9EFE3] text-[#145A3A] border-[#8CC69F]' },
  declined: { label: 'Declined', badge: 'bg-[#F2DFDC] text-[#8C2F2A] border-[#DFB4AE]' },
};

const PAGE_REFERENCES = [
  'Landing Page',
  'Navigation & Sidebar',
  'Overview Dashboard',
  'Dataset Upload',
  'AI Analysis Pipeline',
  'AI Analyst Assistant',
  'Dashboards Studio (Ready Dash)',
  'BI / MIS Studio',
  'Data Explorer',
  'Reports & Exports',
  'Settings',
];

const MAX_FILE_BYTES = 5 * 1024 * 1024;

interface FeedbackPageProps {
  user: User;
}

export const FeedbackPage: React.FC<FeedbackPageProps> = ({ user }) => {
  const isAdmin = (user.role || 'analyst').toLowerCase() === 'admin';
  const [activeTab, setActiveTab] = useState<'submit' | 'mine' | 'admin'>('submit');

  // Form state
  const [category, setCategory] = useState<string>('feature_request');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [pageReference, setPageReference] = useState('Overview Dashboard');
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // List state
  const [myItems, setMyItems] = useState<FeedbackRecord[]>([]);
  const [adminItems, setAdminItems] = useState<FeedbackRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [loadingList, setLoadingList] = useState(false);

  // Detail & Admin edit state
  const [selectedItem, setSelectedItem] = useState<FeedbackRecord | null>(null);
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [adminStatus, setAdminStatus] = useState<string>('submitted');
  const [adminNotes, setAdminNotes] = useState<string>('');
  const [savingAdmin, setSavingAdmin] = useState(false);

  const loadMyFeedback = useCallback(async () => {
    setLoadingList(true);
    try {
      const data = await api.listMyFeedback(statusFilter ? { status: statusFilter } : undefined);
      setMyItems(data);
    } catch {
      // ignore
    } finally {
      setLoadingList(false);
    }
  }, [statusFilter]);

  const loadAdminFeedback = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingList(true);
    try {
      const data = await api.listAllFeedbackAdmin(statusFilter ? { status: statusFilter } : undefined);
      setAdminItems(data);
    } catch {
      // ignore
    } finally {
      setLoadingList(false);
    }
  }, [isAdmin, statusFilter]);

  useEffect(() => {
    if (activeTab === 'mine') loadMyFeedback();
    if (activeTab === 'admin' && isAdmin) loadAdminFeedback();
  }, [activeTab, isAdmin, loadMyFeedback, loadAdminFeedback]);

  useEffect(() => {
    return () => {
      if (screenshotUrl) URL.revokeObjectURL(screenshotUrl);
    };
  }, [screenshotUrl]);

  const openDetail = async (item: FeedbackRecord) => {
    setSelectedItem(item);
    setAdminStatus(item.status);
    setAdminNotes(item.internal_notes || '');
    if (screenshotUrl) {
      URL.revokeObjectURL(screenshotUrl);
      setScreenshotUrl(null);
    }
    if (item.has_screenshot) {
      try {
        const blobUrl = await api.fetchFeedbackScreenshotBlob(item.id);
        setScreenshotUrl(blobUrl);
      } catch {
        setScreenshotUrl(null);
      }
    }
  };

  const applyResponsivenessPreset = () => {
    setCategory('feature_request');
    setTitle('Improve Multi-Viewport Responsiveness Across Desktop, Tablet & Mobile');
    setPageReference('Navigation & Sidebar');
    setDescription(
      'Audit and refine layout responsiveness across 1920x1080, 1440x900, 1366x768, 1280x800, 1024x768, 768x1024, 390x844, and 360x800 viewports. Ensure zero horizontal overflow, clean KPI card icon alignment when drawers open, accessible mobile controls, and properly scaled charts and tables.'
    );
    setFormError(null);
    setFormSuccess(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setFormError(null);
    if (!file) {
      setScreenshotFile(null);
      return;
    }
    const lower = file.name.toLowerCase();
    if (!['.png', '.jpg', '.jpeg', '.webp'].some((ext) => lower.endsWith(ext))) {
      setFormError('Screenshot must be a PNG, JPG, JPEG, or WEBP image.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFormError('Screenshot must be 5 MB or smaller.');
      return;
    }
    setScreenshotFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (title.trim().length < 4) {
      setFormError('Please provide a short title (at least 4 characters).');
      return;
    }
    if (description.trim().length < 10) {
      setFormError('Please provide a detailed description (at least 10 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('category', category);
      fd.append('title', title.trim());
      fd.append('description', description.trim());
      if (pageReference.trim()) fd.append('page_reference', pageReference.trim());
      if (screenshotFile) fd.append('screenshot', screenshotFile);

      await api.submitFeedback(fd);
      setFormSuccess('Thank you! Your feedback has been submitted and assigned status "Submitted".');
      setTitle('');
      setDescription('');
      setScreenshotFile(null);
      await loadMyFeedback();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to submit feedback right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminSave = async () => {
    if (!selectedItem || !isAdmin) return;
    setSavingAdmin(true);
    try {
      const updated = await api.updateFeedbackAdmin(selectedItem.id, {
        status: adminStatus,
        internal_notes: adminNotes,
      });
      setSelectedItem(updated);
      setAdminItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
    } catch {
      // ignore
    } finally {
      setSavingAdmin(false);
    }
  };

  const formatCategory = (cat: string) => CATEGORIES.find((c) => c.id === cat)?.label || cat;

  return (
    <div className="space-y-6 ra-page-enter min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[11px] font-mono font-bold uppercase tracking-[0.16em] text-[#174B3A]">
            Product Feedback & Roadmap
          </div>
          <h1 className="ra-page-title mt-0.5">Feedback &amp; Feature Request Centre</h1>
          <p className="text-xs sm:text-sm text-[#5B6A62] mt-1">
            Share feature ideas, report bugs, or flag responsiveness &amp; UI issues directly with the product team.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('submit')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              activeTab === 'submit'
                ? 'bg-[#174B3A] text-white border-[#174B3A]'
                : 'bg-white text-[#35483D] border-[#D9E1DA] hover:bg-[#E3EAE3]'
            }`}
          >
            Submit Feedback
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mine')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              activeTab === 'mine'
                ? 'bg-[#174B3A] text-white border-[#174B3A]'
                : 'bg-white text-[#35483D] border-[#D9E1DA] hover:bg-[#E3EAE3]'
            }`}
          >
            My Submissions
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                activeTab === 'admin'
                  ? 'bg-[#174B3A] text-white border-[#174B3A]'
                  : 'bg-white text-[#35483D] border-[#D9E1DA] hover:bg-[#E3EAE3]'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              Admin Triage
            </button>
          )}
        </div>
      </div>

      {/* SUBMIT FORM TAB */}
      {activeTab === 'submit' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-8 card-surface p-5 sm:p-6 space-y-5 min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D9E1DA] pb-4">
              <div className="flex items-center gap-2 font-display text-base font-bold text-[#25352D]">
                <MessageSquarePlus className="w-4 h-4 text-[#174B3A]" />
                New Submission
              </div>
              <button
                type="button"
                onClick={applyResponsivenessPreset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E3EAE3] hover:bg-[#DCE8DF] text-[#174B3A] text-xs font-semibold transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Use Responsiveness Priority Template
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-[#F2DFDC] border border-[#DFB4AE] text-[#8C2F2A] text-xs font-medium flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {formSuccess && (
              <div
                role="status"
                className="p-3 rounded-xl bg-[#D9EFE3] border border-[#8CC69F] text-[#145A3A] text-xs font-medium flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{formSuccess}</span>
              </div>
            )}

            {/* Category */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#25352D]">Feedback Category</label>
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      category === c.id
                        ? 'bg-[#174B3A] text-white border-[#174B3A]'
                        : 'bg-[#F5F2EA] text-[#35483D] border-[#D9E1DA] hover:bg-[#E3EAE3]'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Title & Page Reference */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-7 space-y-1.5">
                <label htmlFor="fb-title" className="block text-xs font-semibold text-[#25352D]">
                  Short Title <span className="text-[#8C2F2A]">*</span>
                </label>
                <input
                  id="fb-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={200}
                  placeholder="e.g., Improve tablet layout on Ready Dash studio"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D9E1DA] bg-white text-sm text-[#25352D] focus:outline-none focus:border-[#174B3A]"
                  required
                />
              </div>

              <div className="sm:col-span-5 space-y-1.5">
                <label htmlFor="fb-page" className="block text-xs font-semibold text-[#25352D]">
                  Page / Feature Reference (Optional)
                </label>
                <select
                  id="fb-page"
                  value={pageReference}
                  onChange={(e) => setPageReference(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D9E1DA] bg-white text-sm text-[#25352D] focus:outline-none focus:border-[#174B3A]"
                >
                  <option value="">General / Entire App</option>
                  {PAGE_REFERENCES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Detailed Description */}
            <div className="space-y-1.5">
              <label htmlFor="fb-desc" className="block text-xs font-semibold text-[#25352D]">
                Detailed Description <span className="text-[#8C2F2A]">*</span>
              </label>
              <textarea
                id="fb-desc"
                rows={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={5000}
                placeholder="Describe what happened, expected behavior, viewport size, or the capability you'd like added..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D9E1DA] bg-white text-sm text-[#25352D] focus:outline-none focus:border-[#174B3A]"
                required
              />
            </div>

            {/* Optional Screenshot Attachment */}
            <div className="space-y-2">
              <label htmlFor="fb-screenshot" className="block text-xs font-semibold text-[#25352D]">
                Screenshot Attachment (Optional · PNG, JPG, WEBP up to 5 MB)
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <label
                  htmlFor="fb-screenshot"
                  className="cursor-pointer inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#D9E1DA] bg-[#F5F2EA] hover:bg-[#E3EAE3] text-xs font-semibold text-[#25352D] transition-colors"
                >
                  <ImageIcon className="w-4 h-4 text-[#174B3A]" />
                  Choose Screenshot
                </label>
                <input
                  id="fb-screenshot"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="sr-only"
                />
                {screenshotFile && (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#E3EAE3] text-xs text-[#174B3A] font-medium">
                    <span className="truncate max-w-[200px]">{screenshotFile.name}</span>
                    <button
                      type="button"
                      onClick={() => setScreenshotFile(null)}
                      aria-label="Remove screenshot"
                      className="text-[#8C2F2A] hover:opacity-80"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#D9E1DA]">
              <span className="text-[11px] text-[#5B6A62]">
                Submitted securely under <strong className="text-[#25352D]">{user.email}</strong>
              </span>
              <button
                type="submit"
                disabled={submitting}
                className="btn-forest px-5 py-2.5 text-xs inline-flex items-center gap-2 disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                {submitting ? 'Submitting...' : 'Submit Feedback'}
              </button>
            </div>
          </form>

          {/* Right Guidelines Panel */}
          <div className="lg:col-span-4 space-y-4">
            <div className="card-surface p-5 space-y-3 bg-[#F5F2EA]">
              <div className="text-xs font-bold uppercase tracking-wider text-[#174B3A]">
                First Priority Initiative
              </div>
              <h2 className="font-display text-base font-bold text-[#25352D]">
                Multi-Viewport Responsiveness
              </h2>
              <p className="text-xs leading-relaxed text-[#48574E]">
                We actively track layout quality across 8 target viewports: <code className="font-mono">1920×1080</code>,{' '}
                <code className="font-mono">1440×900</code>, <code className="font-mono">1366×768</code>,{' '}
                <code className="font-mono">1280×800</code>, <code className="font-mono">1024×768</code>,{' '}
                <code className="font-mono">768×1024</code>, <code className="font-mono">390×844</code>, and{' '}
                <code className="font-mono">360×800</code>.
              </p>
            </div>

            <div className="card-surface p-5 space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-[#174B3A]">Status Lifecycle</div>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(STATUS_META).map(([key, meta]) => (
                  <span
                    key={key}
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badge}`}
                  >
                    {meta.label}
                  </span>
                ))}
              </div>
              <p className="text-[11px] text-[#5B6A62] leading-relaxed pt-1">
                Your submissions are strictly private to your account. Screenshots are magic-byte verified and never
                shared with other tenants.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* MY SUBMISSIONS & ADMIN TRIAGE LISTS */}
      {(activeTab === 'mine' || (activeTab === 'admin' && isAdmin)) && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-semibold text-[#48574E]">
              {activeTab === 'admin'
                ? `All Workspace Feedback (${adminItems.length})`
                : `Your Submissions (${myItems.length})`}
            </div>
            <select
              aria-label="Filter feedback by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs text-[#25352D]"
            >
              <option value="">All Statuses</option>
              {Object.entries(STATUS_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          {loadingList ? (
            <div className="card-surface p-8 text-center text-xs text-[#5B6A62]">Loading feedback...</div>
          ) : (activeTab === 'admin' ? adminItems : myItems).length === 0 ? (
            <div className="card-surface p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-[#25352D]">No feedback items found.</p>
              <p className="text-xs text-[#5B6A62]">Submit a feature request or bug report to track its progress here.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(activeTab === 'admin' ? adminItems : myItems).map((item) => {
                const st = STATUS_META[item.status] || STATUS_META.submitted;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openDetail(item)}
                    className="text-left card-surface p-5 hover:border-[#174B3A] transition-all space-y-2.5 min-w-0"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#174B3A]">
                        {formatCategory(item.category)}
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${st.badge}`}>
                        {st.label}
                      </span>
                    </div>
                    <div className="font-display text-sm font-bold text-[#25352D] line-clamp-1">{item.title}</div>
                    <p className="text-xs text-[#48574E] line-clamp-2">{item.description}</p>
                    <div className="pt-2 border-t border-[#D9E1DA]/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5B6A62]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(item.created_at).toLocaleDateString()}
                      </span>
                      {item.page_reference && (
                        <span className="px-2 py-0.5 rounded bg-[#F5F2EA] text-[#35483D] truncate max-w-[160px]">
                          {item.page_reference}
                        </span>
                      )}
                      {activeTab === 'admin' && item.user_email && (
                        <span className="truncate max-w-[180px] font-mono">{item.user_email}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* DETAIL / ADMIN MODAL */}
      {selectedItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Feedback details"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
        >
          <div className="ra-modal-surface w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-[#D9E1DA] pb-4">
              <div className="min-w-0">
                <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#174B3A]">
                  {formatCategory(selectedItem.category)}
                  {selectedItem.page_reference ? ` · ${selectedItem.page_reference}` : ''}
                </div>
                <h2 className="font-display text-lg font-bold text-[#25352D] mt-1">{selectedItem.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg border border-[#D9E1DA] hover:bg-[#E3EAE3]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-[#25352D] leading-relaxed whitespace-pre-wrap">{selectedItem.description}</p>

            {selectedItem.has_screenshot && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#5B6A62]">Attached Screenshot</div>
                {screenshotUrl ? (
                  <img
                    src={screenshotUrl}
                    alt={selectedItem.screenshot_filename || 'Feedback screenshot'}
                    className="w-full max-h-72 object-contain rounded-xl border border-[#D9E1DA] bg-[#F5F2EA]"
                  />
                ) : (
                  <div className="text-xs text-[#5B6A62]">Loading attachment...</div>
                )}
              </div>
            )}

            {isAdmin && activeTab === 'admin' && (
              <div className="pt-4 border-t border-[#D9E1DA] space-y-3 bg-[#F5F2EA] p-4 rounded-xl">
                <div className="text-xs font-bold uppercase tracking-wider text-[#174B3A] flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5" />
                  Admin Triage &amp; Private Internal Notes
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="admin-status" className="block text-[11px] font-semibold text-[#25352D] mb-1">
                      Status
                    </label>
                    <select
                      id="admin-status"
                      value={adminStatus}
                      onChange={(e) => setAdminStatus(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs text-[#25352D]"
                    >
                      {Object.entries(STATUS_META).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="admin-notes" className="block text-[11px] font-semibold text-[#25352D] mb-1">
                    Internal Notes (Hidden from regular users)
                  </label>
                  <textarea
                    id="admin-notes"
                    rows={3}
                    value={adminNotes}
                    onChange={(e) => setAdminNotes(e.target.value)}
                    placeholder="Add internal triage notes..."
                    className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs text-[#25352D]"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleAdminSave}
                    disabled={savingAdmin}
                    className="btn-forest px-4 py-2 text-xs disabled:opacity-60"
                  >
                    {savingAdmin ? 'Saving...' : 'Save Triage Update'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
