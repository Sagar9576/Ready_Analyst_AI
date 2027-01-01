import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  Edit3,
  GitCompare,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { AnalysisSummary } from '../types';

interface HistoryPageProps {
  analyses: AnalysisSummary[];
  activeId?: string;
  onSelect: (id: string) => void;
  onRefresh?: () => void;
  onDeleted?: (datasetId: string) => void;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({ analyses, activeId, onSelect, onRefresh, onDeleted }) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Side-by-side comparison state
  const [compareLeft, setCompareLeft] = useState<string>('');
  const [compareRight, setCompareRight] = useState<string>('');
  const [compareResult, setCompareResult] = useState<any | null>(null);
  const [comparing, setComparing] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analyses.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.dataset_name.toLowerCase().includes(q) ||
        (a.detected_domain || '').toLowerCase().includes(q)
      );
    });
  }, [analyses, search, statusFilter]);

  const handleRename = async (id: string) => {
    if (editName.trim().length < 2) return;
    setBusyId(id);
    setFeedbackMsg(null);
    try {
      await api.renameAnalysis(id, editName.trim());
      setEditingId(null);
      setFeedbackMsg('Project renamed successfully.');
      onRefresh?.();
    } catch (err: any) {
      setFeedbackMsg(err?.message || 'Unable to rename project.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (id: string) => {
    setBusyId(id);
    setFeedbackMsg(null);
    try {
      await api.duplicateAnalysis(id);
      setFeedbackMsg('Analysis session duplicated without re-running AI agents.');
      onRefresh?.();
    } catch (err: any) {
      setFeedbackMsg(err?.message || 'Unable to duplicate session.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (analysis: AnalysisSummary) => {
    setBusyId(analysis.id);
    setFeedbackMsg(null);
    try {
      await api.deleteDataset(analysis.dataset_id);
      setConfirmDeleteId(null);
      setFeedbackMsg(`Deleted "${analysis.dataset_name}" and its associated analyses.`);
      onDeleted?.(analysis.dataset_id);
      onRefresh?.();
    } catch (err: any) {
      setFeedbackMsg(err?.message || 'Unable to delete dataset.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCompare = async () => {
    if (!compareLeft || !compareRight || compareLeft === compareRight) return;
    setComparing(true);
    setCompareResult(null);
    try {
      const res = await api.compareAnalyses(compareLeft, compareRight);
      setCompareResult(res);
    } catch (err: any) {
      setFeedbackMsg(err?.message || 'Comparison failed.');
    } finally {
      setComparing(false);
    }
  };

  return (
    <div className="space-y-6 ra-page-enter min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="ra-page-title">Projects &amp; Analysis History</h1>
          <p className="text-xs sm:text-sm text-[#5B6A62] mt-0.5">
            Search, rename, duplicate, delete, reopen, or compare your private analysis sessions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#5B6A62] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects..."
              aria-label="Search analysis projects"
              className="pl-8 pr-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs text-[#25352D] focus:outline-none focus:border-[#174B3A]"
            />
          </div>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs text-[#25352D]"
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="running">Running</option>
            <option value="failed">Failed</option>
          </select>
        </div>
      </div>

      {feedbackMsg && (
        <div className="p-3 rounded-xl bg-[#E3EAE3] border border-[#C7D8C5] text-xs font-medium text-[#174B3A] flex items-center justify-between">
          <span>{feedbackMsg}</span>
          <button type="button" onClick={() => setFeedbackMsg(null)} aria-label="Dismiss notice">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="card-surface p-8 text-center text-sm text-[#5B6A62]">
          No matching analysis sessions found. Upload a dataset to begin.
        </div>
      ) : (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse min-w-[680px]">
            <thead className="bg-[#F5F2EA] border-b border-[#D9E1DA] text-[11px] font-mono text-[#5B6A62] uppercase">
              <tr>
                <th className="px-5 py-3">Project / Dataset</th>
                <th className="px-4 py-3">Domain</th>
                <th className="px-4 py-3">Quality Score</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D9E1DA]/70">
              {filtered.map((a) => (
                <tr key={a.id} className={`hover:bg-[#F5F2EA]/70 ${activeId === a.id ? 'bg-[#E3EAE3]/50' : ''}`}>
                  <td className="px-5 py-3.5 font-medium text-[#25352D]">
                    {editingId === a.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="px-2 py-1 rounded border border-[#174B3A] bg-white text-xs text-[#25352D] w-44"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleRename(a.id)}
                          disabled={busyId === a.id}
                          aria-label="Save name"
                          className="p-1 rounded bg-[#174B3A] text-white"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          aria-label="Cancel rename"
                          className="p-1 rounded border border-[#D9E1DA] bg-white"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <span className="font-semibold">{a.dataset_name}</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-xs text-[#48574E]">{a.detected_domain}</td>
                  <td className="px-4 py-3.5 text-xs font-semibold text-[#25352D] tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#2E8060]" />
                      {a.data_quality_score}/100
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                        a.status === 'completed'
                          ? 'bg-[#D9EFE3] text-[#145A3A]'
                          : a.status === 'failed'
                            ? 'bg-[#F2DFDC] text-[#8C2F2A]'
                            : 'bg-[#E3EAE3] text-[#174B3A]'
                      }`}
                    >
                      {a.status}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-[#5B6A62]">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {new Date(a.created_at).toLocaleDateString()}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(a.id);
                          setEditName(a.dataset_name);
                        }}
                        title="Rename project"
                        className="p-1.5 rounded-lg border border-[#D9E1DA] bg-white hover:bg-[#E3EAE3] text-[#35483D]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(a.id)}
                        disabled={busyId === a.id}
                        title="Duplicate session"
                        className="p-1.5 rounded-lg border border-[#D9E1DA] bg-white hover:bg-[#E3EAE3] text-[#35483D] disabled:opacity-50"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteId === a.id ? (
                        <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#C65C55]/40 bg-[#F2DFDC]/60">
                          <span className="text-[11px] font-semibold text-[#8C2F2A]">Delete?</span>
                          <button
                            type="button"
                            onClick={() => handleDelete(a)}
                            disabled={busyId === a.id}
                            aria-label={`Confirm delete ${a.dataset_name}`}
                            className="px-2 py-0.5 rounded bg-[#C65C55] text-white text-[11px] font-semibold hover:bg-[#A3423C] disabled:opacity-50"
                          >
                            Yes
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            aria-label="Cancel delete"
                            className="px-1.5 py-0.5 rounded border border-[#D9E1DA] bg-white text-[11px] text-[#35483D] hover:bg-[#E3EAE3]"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(a.id)}
                          disabled={busyId === a.id}
                          title="Delete dataset"
                          aria-label={`Delete ${a.dataset_name}`}
                          className="p-1.5 rounded-lg border border-[#D9E1DA] bg-white hover:bg-[#F2DFDC] hover:border-[#C65C55]/40 hover:text-[#8C2F2A] text-[#5B6A62] transition-colors disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelect(a.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#174B3A] text-white text-xs font-semibold hover:bg-[#2E8060]"
                      >
                        Open
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Side-by-Side Analysis Version Comparison */}
      {analyses.length >= 2 && (
        <div className="card-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-display text-sm font-bold text-[#25352D]">
              <GitCompare className="w-4 h-4 text-[#174B3A]" />
              Compare Two Analysis Sessions
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Baseline dataset"
                value={compareLeft}
                onChange={(e) => setCompareLeft(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs text-[#25352D]"
              >
                <option value="">Select Baseline...</option>
                {analyses.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.dataset_name} ({new Date(a.created_at).toLocaleDateString()})
                  </option>
                ))}
              </select>
              <select
                aria-label="Comparison dataset"
                value={compareRight}
                onChange={(e) => setCompareRight(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs text-[#25352D]"
              >
                <option value="">Select Comparison...</option>
                {analyses.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.dataset_name} ({new Date(a.created_at).toLocaleDateString()})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleCompare}
                disabled={!compareLeft || !compareRight || compareLeft === compareRight || comparing}
                className="btn-forest px-3.5 py-1.5 text-xs disabled:opacity-50"
              >
                {comparing ? 'Comparing...' : 'Compare'}
              </button>
            </div>
          </div>

          {compareResult && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-[#D9E1DA]">
              <div className="p-4 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA] space-y-1">
                <div className="text-[11px] font-mono uppercase text-[#5B6A62]">Records &amp; Columns Delta</div>
                <div className="font-display text-lg font-bold text-[#25352D] tabular-nums">
                  {compareResult.deltas.rows_delta >= 0 ? '+' : ''}
                  {compareResult.deltas.rows_delta.toLocaleString()} rows ·{' '}
                  {compareResult.deltas.columns_delta >= 0 ? '+' : ''}
                  {compareResult.deltas.columns_delta} cols
                </div>
                <div className="text-xs text-[#48574E]">
                  {compareResult.left.name}: {compareResult.left.rows} → {compareResult.right.name}:{' '}
                  {compareResult.right.rows}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA] space-y-1">
                <div className="text-[11px] font-mono uppercase text-[#5B6A62]">Quality Score Delta</div>
                <div className="font-display text-lg font-bold text-[#174B3A] tabular-nums">
                  {compareResult.deltas.quality_score_delta >= 0 ? '+' : ''}
                  {compareResult.deltas.quality_score_delta} pts
                </div>
                <div className="text-xs text-[#48574E]">
                  {compareResult.left.quality_score}/100 → {compareResult.right.quality_score}/100
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA] space-y-1">
                <div className="text-[11px] font-mono uppercase text-[#5B6A62]">Schema Differences</div>
                <div className="text-xs text-[#25352D]">
                  <strong>Common:</strong> {compareResult.schema_diff.common_columns.length} cols ·{' '}
                  <strong>Added:</strong> {compareResult.schema_diff.added_in_right.length} ·{' '}
                  <strong>Removed:</strong> {compareResult.schema_diff.removed_from_left.length}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
