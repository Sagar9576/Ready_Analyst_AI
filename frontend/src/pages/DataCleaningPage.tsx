import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Copy,
  Database,
  Download,
  Eye,
  Filter,
  GitMerge,
  History,
  Loader2,
  Play,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Wand2,
} from 'lucide-react';
import { api } from '../lib/api';

interface DataCleaningPageProps {
  activeDatasetId?: string;
  onReanalyzed?: (analysisId: string) => void;
}

type CleaningMode = 'automatic' | 'manual' | 'ai_assisted';
type OpCategory = 'missing' | 'duplicates' | 'outliers' | 'text' | 'types' | 'columns' | 'rows';

const AI_QUICK_PROMPTS = [
  'Clean inconsistent city names',
  'Handle missing values in the salary column',
  'Identify invalid dates',
  'Standardize product categories',
  'Remove duplicate rows',
  'Cap numeric outliers using IQR',
];

export const DataCleaningPage: React.FC<DataCleaningPageProps> = ({ activeDatasetId, onReanalyzed }) => {
  const [datasets, setDatasets] = useState<any[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>(activeDatasetId || '');
  const [state, setState] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Mode & navigation
  const [mode, setMode] = useState<CleaningMode>('manual');
  const [opTab, setOpTab] = useState<OpCategory>('missing');
  const [selectedCol, setSelectedCol] = useState<string>('');

  // Table state (server-side pagination / search / conditional filter)
  const [tableVersion, setTableVersion] = useState<'working' | 'original'>('working');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortBy, setSortBy] = useState<string | undefined>(undefined);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [selectedRowIndices, setSelectedRowIndices] = useState<number[]>([]);

  // Operation form states
  const [missingMethod, setMissingMethod] = useState<string>('missing_fill_median');
  const [customFillVal, setCustomFillVal] = useState('');
  const [dupSubsetCols, setDupSubsetCols] = useState<string[]>([]);
  const [dupKeep, setDupKeep] = useState<'first' | 'last' | 'none'>('first');
  const [dupReport, setDupReport] = useState<any | null>(null);

  const [outlierMethod, setOutlierMethod] = useState<'iqr' | 'zscore'>('iqr');
  const [outlierThreshold, setOutlierThreshold] = useState('1.5');
  const [outlierAction, setOutlierAction] = useState<'cap' | 'remove' | 'retain'>('cap');
  const [outlierReport, setOutlierReport] = useState<any | null>(null);

  const [textOp, setTextOp] = useState<'text_trim' | 'text_case' | 'text_replace' | 'text_standardize_categories'>('text_trim');
  const [textCase, setTextCase] = useState<'upper' | 'lower' | 'title'>('title');
  const [replaceFind, setReplaceFind] = useState('');
  const [replaceWith, setReplaceWith] = useState('');
  const [replaceExact, setReplaceExact] = useState(false);

  const [typeOp, setTypeOp] = useState<'type_to_numeric' | 'type_to_text' | 'type_to_datetime'>('type_to_numeric');

  const [renameNewName, setRenameNewName] = useState('');
  const [deleteCols, setDeleteCols] = useState<string[]>([]);
  const [reorderList, setReorderList] = useState<string[]>([]);

  const [rowFilterCol, setRowFilterCol] = useState('');
  const [rowFilterOp, setRowFilterOp] = useState('equals');
  const [rowFilterVal, setRowFilterVal] = useState('');
  const [rowFilterAction, setRowFilterAction] = useState<'keep' | 'remove'>('keep');

  // Live preview state (required before applying)
  const [pendingOp, setPendingOp] = useState<{ op_type: string; params: Record<string, any>; label?: string } | null>(null);
  const [previewData, setPreviewData] = useState<any | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Saved config
  const [configName, setConfigName] = useState('');

  // AI-Assisted Mode C state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<any | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(t);
  }, [search]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 4000);
  };

  // Load cleanable datasets list
  const loadDatasets = useCallback(async () => {
    try {
      const list = await api.listCleanableDatasets();
      setDatasets(list);
      setSelectedDatasetId((prev) => {
        if (prev && list.some((d) => d.id === prev)) return prev;
        if (activeDatasetId && list.some((d) => d.id === activeDatasetId)) return activeDatasetId;
        return list[0]?.id || '';
      });
    } catch (err: any) {
      setError(err.message || 'Unable to load datasets.');
    }
  }, [activeDatasetId]);

  useEffect(() => {
    loadDatasets();
  }, [loadDatasets]);

  // Load cleaning state for selected dataset
  const loadState = useCallback(async () => {
    if (!selectedDatasetId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getCleaningState(selectedDatasetId, {
        version: tableVersion,
        page,
        pageSize: 20,
        search: debouncedSearch || undefined,
        sortBy,
        sortDir,
      });
      setState(res);
      const cols: string[] = (res.profile?.columns || []).map((c: any) => c.name);
      setSelectedCol((prev) => (prev && cols.includes(prev) ? prev : cols[0] || ''));
      setRowFilterCol((prev) => (prev && cols.includes(prev) ? prev : cols[0] || ''));
      setReorderList(cols);
    } catch (err: any) {
      setError(err.message || 'Failed to load cleaning workspace.');
    } finally {
      setLoading(false);
    }
  }, [selectedDatasetId, tableVersion, page, debouncedSearch, sortBy, sortDir]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const columns: any[] = useMemo(() => state?.profile?.columns || [], [state]);
  const selectedColProfile = useMemo(
    () => columns.find((c) => c.name === selectedCol) || null,
    [columns, selectedCol]
  );

  const handleModeSwitch = async (nextMode: CleaningMode) => {
    setMode(nextMode);
    if (!selectedDatasetId) return;
    try {
      await api.updateCleaningMode(selectedDatasetId, nextMode);
    } catch {
      // non-blocking
    }
  };

  const runPreview = async (op_type: string, params: Record<string, any>, label?: string) => {
    if (!selectedDatasetId) return;
    setError(null);
    setPreviewLoading(true);
    setPendingOp({ op_type, params, label });
    try {
      const prev = await api.previewCleaningOp(selectedDatasetId, { op_type, params, label });
      setPreviewData(prev);
    } catch (err: any) {
      setPreviewData(null);
      setPendingOp(null);
      setError(err.message || 'Preview failed.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirmApply = async (overrideOp?: { op_type: string; params: Record<string, any>; label?: string }) => {
    const target = overrideOp || pendingOp;
    if (!selectedDatasetId || !target) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.applyCleaningOp(selectedDatasetId, target);
      setPendingOp(null);
      setPreviewData(null);
      setSelectedRowIndices([]);
      setDupReport(null);
      setOutlierReport(null);
      showToast(res.applied?.summary || 'Cleaning operation applied.');
      await loadState();
      loadDatasets();
    } catch (err: any) {
      setError(err.message || 'Failed to apply cleaning operation.');
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async () => {
    if (!selectedDatasetId) return;
    setBusy(true);
    setError(null);
    try {
      await api.undoCleaning(selectedDatasetId);
      setPendingOp(null);
      setPreviewData(null);
      showToast('Reverted last cleaning operation.');
      await loadState();
      loadDatasets();
    } catch (err: any) {
      setError(err.message || 'Undo failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRedo = async () => {
    if (!selectedDatasetId) return;
    setBusy(true);
    setError(null);
    try {
      await api.redoCleaning(selectedDatasetId);
      setPendingOp(null);
      setPreviewData(null);
      showToast('Re-applied cleaning operation.');
      await loadState();
      loadDatasets();
    } catch (err: any) {
      setError(err.message || 'Redo failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!selectedDatasetId) return;
    setBusy(true);
    setError(null);
    try {
      await api.resetCleaning(selectedDatasetId);
      setPendingOp(null);
      setPreviewData(null);
      setSelectedRowIndices([]);
      showToast('Restored working copy to original uploaded dataset.');
      await loadState();
      loadDatasets();
    } catch (err: any) {
      setError(err.message || 'Reset failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConfig = async () => {
    if (!selectedDatasetId || !configName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api.saveCleaningConfig(selectedDatasetId, configName.trim());
      setConfigName('');
      showToast('Saved cleaning configuration.');
      await loadState();
    } catch (err: any) {
      setError(err.message || 'Failed to save configuration.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyConfig = async (cfgId: string, name: string) => {
    if (!selectedDatasetId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.applyCleaningConfig(selectedDatasetId, cfgId);
      showToast(`Applied configuration "${name}" (${res.applied_count} steps).`);
      await loadState();
      loadDatasets();
    } catch (err: any) {
      setError(err.message || 'Failed to apply saved configuration.');
    } finally {
      setBusy(false);
    }
  };

  const handleInspectDuplicates = async () => {
    if (!selectedDatasetId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.inspectCleaningDuplicates(selectedDatasetId, dupSubsetCols);
      setDupReport(res);
    } catch (err: any) {
      setError(err.message || 'Duplicate inspection failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleInspectOutliers = async () => {
    if (!selectedDatasetId || !selectedCol) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.inspectCleaningOutliers(selectedDatasetId, {
        column: selectedCol,
        method: outlierMethod,
        threshold: parseFloat(outlierThreshold) || (outlierMethod === 'zscore' ? 3.0 : 1.5),
      });
      setOutlierReport(res);
    } catch (err: any) {
      setError(err.message || 'Outlier inspection failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAiSuggest = async (customPrompt?: string) => {
    const q = (customPrompt ?? aiPrompt).trim();
    if (!selectedDatasetId || !q) return;
    setAiPrompt(q);
    setAiLoading(true);
    setError(null);
    try {
      const res = await api.aiSuggestCleaning(selectedDatasetId, q);
      setAiResult(res);
    } catch (err: any) {
      setError(err.message || 'AI suggestion request failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleCommitAnalytics = async (rerunPipeline: boolean) => {
    if (!selectedDatasetId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.commitCleanedToAnalytics(selectedDatasetId, rerunPipeline);
      if (rerunPipeline && res.analysis_id) {
        showToast('Saved cleaned dataset and started 4-agent AI re-analysis.');
        onReanalyzed?.(res.analysis_id);
      } else {
        showToast('Cleaned dataset saved for downstream dashboards (original file preserved).');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to save cleaned dataset.');
    } finally {
      setBusy(false);
    }
  };

  const moveReorderCol = (index: number, delta: number) => {
    const next = [...reorderList];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setReorderList(next);
  };

  const totalPages = state?.table ? Math.max(1, Math.ceil(state.table.total / state.table.page_size)) : 1;
  const comparison = state?.profile?.comparison;

  if (!datasets.length && !loading) {
    return (
      <div className="max-w-3xl mx-auto card-surface p-10 text-center space-y-3 ra-page-enter">
        <Database className="w-8 h-8 text-[#174B3A] mx-auto" />
        <h1 className="ra-page-title">Data Cleaning Studio</h1>
        <p className="text-xs sm:text-sm text-[#5B6A62]">
          Upload an individual or combined dataset first to use Automatic, Manual, or AI-Assisted Data Cleaning.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5 ra-page-enter">
      {/* HEADER + DATASET SELECTOR + 3-MODE SWITCHER */}
      <div className="card-surface p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#174B3A]">
              Non-Destructive Data Preparation
            </div>
            <h1 className="ra-page-title mt-0.5">Data Cleaning Studio</h1>
            <p className="text-xs text-[#5B6A62] mt-1">
              Choose Automatic AI Cleaning, full Manual Control, or AI-Assisted Cleaning with explicit approval. Original
              uploads are always preserved.
            </p>
          </div>

          {/* Dataset Selector (supports individual + combined datasets) */}
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="cleaning-dataset-select" className="text-xs font-semibold text-[#48574E]">
              Dataset:
            </label>
            <select
              id="cleaning-dataset-select"
              aria-label="Select dataset to clean"
              value={selectedDatasetId}
              onChange={(e) => {
                setSelectedDatasetId(e.target.value);
                setPage(1);
                setPendingOp(null);
                setPreviewData(null);
                setAiResult(null);
                setSelectedRowIndices([]);
              }}
              className="px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs font-semibold text-[#25352D] max-w-xs"
            >
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} {d.is_combined ? '[Combined]' : ''} ({d.row_count?.toLocaleString()} rows · {d.applied_steps} steps)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Lineage badge for combined datasets */}
        {state?.lineage?.is_combined && (
          <div className="px-3.5 py-2 rounded-lg bg-[#F5F2EA] border border-[#D9E1DA] flex flex-wrap items-center gap-2 text-xs text-[#35483D]">
            <GitMerge className="w-3.5 h-3.5 text-[#174B3A]" />
            <span className="font-semibold">Combined Dataset Lineage:</span>
            <span>Original source datasets remain untouched:</span>
            {(state.lineage.source_datasets || []).map((src: any) => (
              <span key={src.id} className="px-2 py-0.5 rounded bg-white border border-[#D9E1DA] font-medium text-[#25352D]">
                {src.name} ({src.row_count?.toLocaleString()} rows)
              </span>
            ))}
          </div>
        )}

        {/* THREE DATA CLEANING MODES */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
          {[
            {
              id: 'automatic' as CleaningMode,
              badge: 'Mode A',
              title: 'Automatic AI Cleaning',
              desc: 'Use the autonomous 4-agent pipeline cleaning report and quality rules.',
              icon: Sparkles,
            },
            {
              id: 'manual' as CleaningMode,
              badge: 'Mode B',
              title: 'Manual Data Cleaning',
              desc: 'Full control over missing values, duplicates, outliers, text, types, columns & rows.',
              icon: SlidersHorizontal,
            },
            {
              id: 'ai_assisted' as CleaningMode,
              badge: 'Mode C',
              title: 'AI-Assisted Manual Cleaning',
              desc: 'Describe fixes in plain English; review live diffs & explicitly approve every change.',
              icon: Wand2,
            },
          ].map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => handleModeSwitch(m.id)}
                className={`p-3.5 rounded-xl border-2 text-left transition-all ${
                  active
                    ? 'border-[#174B3A] bg-[#174B3A] text-white shadow-sm'
                    : 'border-[#D9E1DA] bg-[#F5F2EA]/70 text-[#25352D] hover:border-[#2E8060] hover:bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                      active ? 'bg-white/20 text-white' : 'bg-[#E3EAE3] text-[#174B3A]'
                    }`}
                  >
                    {m.badge}
                  </span>
                  <Icon className={`w-4 h-4 ${active ? 'text-[#C7D8C5]' : 'text-[#174B3A]'}`} />
                </div>
                <div className="font-display text-sm font-bold mt-2">{m.title}</div>
                <div className={`text-[11px] mt-1 leading-relaxed ${active ? 'text-white/85' : 'text-[#5B6A62]'}`}>
                  {m.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {toast && (
        <div className="p-3 rounded-lg bg-[#D9EFE3] border border-[#9CCAB3] text-xs font-medium text-[#145A3A] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {toast}
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-[#F2DFDC] border border-[#DFB4AE] text-xs text-[#8C2F2A] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODE A: AUTOMATIC AI CLEANING                                         */}
      {/* ===================================================================== */}
      {mode === 'automatic' && (
        <div className="card-surface p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#25352D]">Automatic AI Cleaning Report</h2>
              <p className="text-xs text-[#5B6A62] mt-0.5">
                Existing autonomous cleaning stage from the 4-agent analytics pipeline (original data always preserved).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleCommitAnalytics(true)}
                className="btn-forest px-4 py-2 text-xs inline-flex items-center gap-2 disabled:opacity-50"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                Run Autonomous AI Cleaning &amp; Analysis
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('manual')}
                className="px-3.5 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs font-semibold text-[#174B3A] hover:bg-[#E3EAE3]"
              >
                Switch to Manual Cleaning
              </button>
            </div>
          </div>

          {state?.automatic_cleaning?.cleaning_output ? (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {[
                { label: 'Rows Before', value: state.automatic_cleaning.cleaning_output.rows_before },
                { label: 'Rows After', value: state.automatic_cleaning.cleaning_output.rows_after },
                { label: 'Missing Resolved', value: state.automatic_cleaning.cleaning_output.total_missing_before },
                { label: 'Duplicates Removed', value: state.automatic_cleaning.cleaning_output.duplicate_count },
                { label: 'Quality Score', value: `${state.automatic_cleaning.data_quality_score}/100` },
              ].map((k) => (
                <div key={k.label} className="p-3.5 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA]">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6A62]">{k.label}</div>
                  <div className="font-display text-lg font-bold text-[#25352D] mt-1 tabular-nums">{k.value ?? '—'}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-5 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA] text-xs text-[#48574E]">
              No automatic cleaning run completed yet for this dataset. Click <strong>Run Autonomous AI Cleaning &amp; Analysis</strong> above or switch to <strong>Manual</strong> / <strong>AI-Assisted</strong> mode.
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODE B & C SHARED TOOLBAR + BEFORE/AFTER COMPARISON                   */}
      {/* ===================================================================== */}
      {mode !== 'automatic' && state && (
        <>
          {/* Action Toolbar: Undo / Redo / Reset / Save Config / Export / Sync */}
          <div className="card-surface p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy || !state.history?.can_undo}
                onClick={handleUndo}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs font-semibold text-[#25352D] hover:bg-[#E3EAE3] disabled:opacity-40"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Undo
              </button>
              <button
                type="button"
                disabled={busy || !state.history?.can_redo}
                onClick={handleRedo}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs font-semibold text-[#25352D] hover:bg-[#E3EAE3] disabled:opacity-40"
              >
                <Redo2 className="w-3.5 h-3.5" />
                Redo
              </button>
              <button
                type="button"
                disabled={busy || state.history?.total_steps === 0}
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFB4AE] bg-white text-xs font-semibold text-[#8C2F2A] hover:bg-[#F2DFDC] disabled:opacity-40"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset to Original
              </button>
              <span className="text-[11px] font-mono text-[#5B6A62] px-2">
                Step {state.history?.cursor || 0} / {state.history?.total_steps || 0}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  api.exportCleanedDataset(selectedDatasetId, 'csv', `${state.dataset?.name || 'dataset'}_cleaned.csv`)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs font-semibold text-[#174B3A] hover:bg-[#E3EAE3]"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  api.exportCleanedDataset(selectedDatasetId, 'xlsx', `${state.dataset?.name || 'dataset'}_cleaned.xlsx`)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs font-semibold text-[#174B3A] hover:bg-[#E3EAE3]"
              >
                <Download className="w-3.5 h-3.5" />
                Export Excel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleCommitAnalytics(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#174B3A] bg-white text-xs font-semibold text-[#174B3A] hover:bg-[#E3EAE3] disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Save Cleaned Copy
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleCommitAnalytics(true)}
                className="btn-forest px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Re-run AI Analysis
              </button>
            </div>
          </div>

          {/* Before-vs-After KPI Comparison Strip */}
          {comparison && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {[
                { label: 'Rows', orig: comparison.original.row_count, curr: comparison.current.row_count, delta: comparison.deltas.rows },
                { label: 'Columns', orig: comparison.original.column_count, curr: comparison.current.column_count, delta: comparison.deltas.columns },
                { label: 'Missing Cells', orig: comparison.original.total_missing, curr: comparison.current.total_missing, delta: comparison.deltas.missing, invertGood: true },
                { label: 'Duplicate Rows', orig: comparison.original.duplicate_rows, curr: comparison.current.duplicate_rows, delta: comparison.deltas.duplicates, invertGood: true },
                { label: 'Quality Score', orig: comparison.original.quality_score, curr: comparison.current.quality_score, delta: comparison.deltas.quality_score, suffix: '/100' },
              ].map((m) => {
                const isBetter = m.invertGood ? m.delta < 0 : m.delta > 0;
                return (
                  <div key={m.label} className="card-surface p-3.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6A62]">{m.label}</div>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="font-display text-lg font-bold text-[#25352D] tabular-nums">
                        {m.curr.toLocaleString()}
                        {m.suffix || ''}
                      </span>
                      {m.delta !== 0 && (
                        <span
                          className={`text-[11px] font-mono font-bold ${
                            isBetter ? 'text-[#2E8060]' : 'text-[#8C2F2A]'
                          }`}
                        >
                          {m.delta > 0 ? `+${m.delta}` : m.delta}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-[#65736B] mt-0.5 tabular-nums">
                      Original: {m.orig.toLocaleString()}
                      {m.suffix || ''}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ================================================================= */}
          {/* MODE C: AI-ASSISTED MANUAL CLEANING PANEL (APPROVAL REQUIRED)     */}
          {/* ================================================================= */}
          {mode === 'ai_assisted' && (
            <div className="card-surface p-5 space-y-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-[#174B3A]">
                  <Wand2 className="w-3.5 h-3.5" />
                  AI-Assisted Manual Cleaning · Approval Required
                </div>
                <p className="text-xs text-[#5B6A62] mt-0.5">
                  Ask the AI assistant to inspect your dataset and propose cleaning steps. Nothing changes until you
                  explicitly click <strong>Approve &amp; Apply</strong>.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {AI_QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleAiSuggest(q)}
                    className="px-2.5 py-1 rounded-full bg-[#F5F2EA] border border-[#D9E1DA] text-[11px] font-medium text-[#25352D] hover:bg-[#E3EAE3] hover:border-[#174B3A]"
                  >
                    {q}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAiSuggest();
                }}
                className="flex gap-2"
              >
                <input
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="e.g. Clean inconsistent city names or handle missing values in salary..."
                  className="flex-1 px-3.5 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs text-[#25352D]"
                />
                <button
                  type="submit"
                  disabled={aiLoading || !aiPrompt.trim()}
                  className="btn-forest px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  Suggest Operations
                </button>
              </form>

              {aiResult && (
                <div className="space-y-3 pt-2 border-t border-[#D9E1DA]">
                  <div className="p-3 rounded-lg bg-[#F5F2EA] text-xs text-[#25352D]">{aiResult.assistant_note}</div>
                  {(aiResult.proposals || []).map((prop: any) => (
                    <div
                      key={prop.id}
                      className="p-4 rounded-xl border border-[#D9E1DA] bg-white flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="text-xs font-bold text-[#25352D]">{prop.preview?.summary}</div>
                        <div className="text-[11px] text-[#5B6A62]">{prop.reason}</div>
                        <div className="text-[11px] font-mono text-[#174B3A]">
                          Affected rows: {prop.preview?.affected_rows?.toLocaleString()} · Columns:{' '}
                          {(prop.preview?.affected_columns || []).join(', ')}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setPendingOp({ op_type: prop.op_type, params: prop.params, label: prop.preview?.summary });
                            setPreviewData(prop.preview);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-[#F5F2EA] text-xs font-semibold text-[#25352D] hover:bg-[#E3EAE3]"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Inspect Diff
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleConfirmApply({ op_type: prop.op_type, params: prop.params, label: prop.preview?.summary })
                          }
                          className="btn-forest px-3.5 py-1.5 text-xs inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve &amp; Apply
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* LIVE BEFORE-AND-AFTER PREVIEW PANEL (EXPLICIT APPLY CONFIRMATION) */}
          {/* ================================================================= */}
          {previewData && pendingOp && (
            <div className="card-surface p-5 border-2 border-[#174B3A] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#174B3A]">
                    Live Before &amp; After Preview · Not Yet Applied
                  </div>
                  <h3 className="font-display text-sm font-bold text-[#25352D] mt-0.5">{previewData.summary}</h3>
                  <div className="text-xs text-[#5B6A62] mt-0.5">
                    Affected rows: <strong>{previewData.affected_rows.toLocaleString()}</strong> · Rows:{' '}
                    {previewData.rows_before.toLocaleString()} → {previewData.rows_after.toLocaleString()} · Columns:{' '}
                    {previewData.cols_before} → {previewData.cols_after}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPendingOp(null);
                      setPreviewData(null);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs font-semibold text-[#5B6A62] hover:bg-[#F5F2EA]"
                  >
                    Discard Preview
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleConfirmApply()}
                    className="btn-forest px-4 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    Apply Operation
                  </button>
                </div>
              </div>

              {/* Warnings & Failed Conversions */}
              {previewData.warnings?.length > 0 && (
                <div className="p-3 rounded-lg bg-[#F0E3CC]/80 border border-[#D8A76A] text-xs text-[#7A5218] space-y-1">
                  {previewData.warnings.map((w: string, i: number) => (
                    <div key={i} className="flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {previewData.failed_conversions?.count > 0 && (
                <div className="p-3 rounded-lg bg-[#F2DFDC] border border-[#DFB4AE] text-xs text-[#8C2F2A] space-y-1">
                  <div className="font-bold">
                    Failed Conversions ({previewData.failed_conversions.count}):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {previewData.failed_conversions.samples.map((s: any, idx: number) => (
                      <span key={idx} className="px-2 py-0.5 rounded bg-white border border-[#DFB4AE] font-mono text-[11px]">
                        Row {s.row_index + 1}: "{String(s.value)}"
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Original vs Proposed Values Diff Table */}
              {previewData.diff_samples?.length > 0 && (
                <div className="overflow-x-auto border border-[#D9E1DA] rounded-lg max-h-56">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-[#F5F2EA] border-b border-[#D9E1DA] sticky top-0">
                      <tr>
                        <th className="px-3 py-2 font-semibold text-[#25352D]">Row #</th>
                        <th className="px-3 py-2 font-semibold text-[#25352D]">Column</th>
                        <th className="px-3 py-2 font-semibold text-[#8C2F2A]">Original Value</th>
                        <th className="px-3 py-2 font-semibold text-[#174B3A]">Proposed Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7ECE8]">
                      {previewData.diff_samples.map((d: any, idx: number) => (
                        <tr key={idx}>
                          <td className="px-3 py-1.5 font-mono text-[#5B6A62]">{d.row_index + 1}</td>
                          <td className="px-3 py-1.5 font-mono text-[#25352D]">{d.column}</td>
                          <td className="px-3 py-1.5 text-[#8C2F2A] bg-[#F2DFDC]/30">
                            {typeof d.before === 'object' && d.before !== null
                              ? JSON.stringify(d.before)
                              : d.before === null
                                ? 'null'
                                : String(d.before)}
                          </td>
                          <td className="px-3 py-1.5 text-[#174B3A] font-medium bg-[#D9EFE3]/30">
                            {d.after === null ? 'null' : String(d.after)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* MAIN WORKSPACE: COLUMN PROFILER + OPERATION BUILDER               */}
          {/* ================================================================= */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* LEFT: COLUMN SELECTOR & PROFILER */}
            <div className="xl:col-span-4 card-surface p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-[#25352D]">Columns &amp; Profiling ({columns.length})</h2>
                <span className="text-[10px] font-mono text-[#5B6A62]">Click to inspect</span>
              </div>

              <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
                {columns.map((col) => {
                  const active = col.name === selectedCol;
                  const hasIssues =
                    col.missing_count > 0 ||
                    col.iqr_outliers > 0 ||
                    col.inconsistent_categories?.length > 0 ||
                    col.invalid_date_count > 0;
                  return (
                    <button
                      key={col.name}
                      type="button"
                      onClick={() => {
                        setSelectedCol(col.name);
                        setRenameNewName(col.name);
                        setOutlierReport(null);
                      }}
                      className={`w-full p-2.5 rounded-lg border text-left transition-colors ${
                        active
                          ? 'bg-[#174B3A] text-white border-[#174B3A]'
                          : 'bg-[#F5F2EA]/60 text-[#25352D] border-[#D9E1DA] hover:bg-[#E3EAE3]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold truncate">{col.name}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                            active ? 'bg-white/20 text-white' : 'bg-white text-[#48574E] border border-[#D9E1DA]'
                          }`}
                        >
                          {col.coarse_type}
                        </span>
                      </div>
                      <div className={`flex flex-wrap gap-2 mt-1 text-[10px] ${active ? 'text-white/80' : 'text-[#5B6A62]'}`}>
                        <span>Nulls: {col.missing_count} ({col.missing_pct}%)</span>
                        <span>Unique: {col.unique_count}</span>
                        {col.iqr_outliers > 0 && <span>Outliers: {col.iqr_outliers}</span>}
                        {col.inconsistent_categories?.length > 0 && (
                          <span>Cat. Variants: {col.inconsistent_categories.length}</span>
                        )}
                        {col.invalid_date_count > 0 && <span>Bad Dates: {col.invalid_date_count}</span>}
                        {!hasIssues && <span className={active ? 'text-[#C7D8C5]' : 'text-[#2E8060]'}>Clean</span>}
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedColProfile && (
                <div className="p-3 rounded-lg bg-[#F5F2EA] border border-[#D9E1DA] text-[11px] space-y-1 text-[#35483D]">
                  <div className="font-bold text-[#25352D]">Selected Column: {selectedColProfile.name}</div>
                  <div>
                    Type: <code className="font-mono">{selectedColProfile.dtype}</code> · Mode:{' '}
                    <strong>{selectedColProfile.mode ?? '—'}</strong>
                  </div>
                  {selectedColProfile.coarse_type === 'numeric' && (
                    <div>
                      Mean: <strong>{selectedColProfile.mean ?? '—'}</strong> · Median:{' '}
                      <strong>{selectedColProfile.median ?? '—'}</strong> · Range: [{selectedColProfile.min},{' '}
                      {selectedColProfile.max}]
                    </div>
                  )}
                  <div>
                    IQR Outliers: <strong>{selectedColProfile.iqr_outliers}</strong> · Z-Score Outliers:{' '}
                    <strong>{selectedColProfile.zscore_outliers}</strong>
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT: CLEANING OPERATION PANEL (7 OPERATION GROUPS) */}
            <div className="xl:col-span-8 card-surface p-5 space-y-4">
              <div className="flex flex-wrap gap-1.5 border-b border-[#D9E1DA] pb-3">
                {[
                  { id: 'missing' as OpCategory, label: 'Missing Values', icon: AlertTriangle },
                  { id: 'duplicates' as OpCategory, label: 'Duplicates', icon: Copy },
                  { id: 'outliers' as OpCategory, label: 'Outliers', icon: SlidersHorizontal },
                  { id: 'text' as OpCategory, label: 'Text Cleaning', icon: Type },
                  { id: 'types' as OpCategory, label: 'Data Types', icon: RefreshCw },
                  { id: 'columns' as OpCategory, label: 'Columns', icon: Columns3 },
                  { id: 'rows' as OpCategory, label: 'Row Filters', icon: Filter },
                ].map((t) => {
                  const Icon = t.icon;
                  const active = opTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setOpTab(t.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#174B3A] text-white'
                          : 'bg-[#F5F2EA] text-[#35483D] hover:bg-[#E3EAE3]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {/* 1. MISSING VALUES */}
              {opTab === 'missing' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#48574E] mb-1">Target Column</label>
                      <select
                        value={selectedCol}
                        onChange={(e) => setSelectedCol(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs text-[#25352D]"
                      >
                        {columns.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name} ({c.missing_count} missing)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#48574E] mb-1">Missing Value Strategy</label>
                      <select
                        aria-label="Missing value strategy"
                        value={missingMethod}
                        onChange={(e) => setMissingMethod(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs text-[#25352D]"
                      >
                        <option value="missing_drop_rows">Remove Rows with Missing Values</option>
                        <option value="missing_fill_mean">Fill with Mean (Numeric)</option>
                        <option value="missing_fill_median">Fill with Median (Numeric)</option>
                        <option value="missing_fill_mode">Fill with Mode (Most Frequent)</option>
                        <option value="missing_fill_custom">Fill with Custom Value</option>
                        <option value="missing_ffill">Forward Fill (Previous Row)</option>
                        <option value="missing_bfill">Backward Fill (Next Row)</option>
                      </select>
                    </div>
                  </div>
                  {missingMethod === 'missing_fill_custom' && (
                    <div>
                      <label className="block text-xs font-semibold text-[#48574E] mb-1">Custom Replacement Value</label>
                      <input
                        value={customFillVal}
                        onChange={(e) => setCustomFillVal(e.target.value)}
                        placeholder="e.g. Unknown or 0"
                        className="w-full sm:w-72 px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs"
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={previewLoading || !selectedCol}
                    onClick={() =>
                      runPreview(missingMethod, {
                        column: selectedCol,
                        ...(missingMethod === 'missing_fill_custom' ? { value: customFillVal } : {}),
                      })
                    }
                    className="btn-forest px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Preview Missing-Value Change
                  </button>
                </div>
              )}

              {/* 2. DUPLICATES */}
              {opTab === 'duplicates' && (
                <div className="space-y-4">
                  <div>
                    <div className="text-xs font-semibold text-[#48574E] mb-1.5">
                      Select Duplicate Key Columns (leave unchecked to check all columns):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {columns.map((c) => {
                        const checked = dupSubsetCols.includes(c.name);
                        return (
                          <button
                            key={c.name}
                            type="button"
                            onClick={() =>
                              setDupSubsetCols((prev) =>
                                prev.includes(c.name) ? prev.filter((x) => x !== c.name) : [...prev, c.name]
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg text-xs border ${
                              checked
                                ? 'bg-[#174B3A] text-white border-[#174B3A]'
                                : 'bg-[#F5F2EA] text-[#25352D] border-[#D9E1DA]'
                            }`}
                          >
                            {c.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      value={dupKeep}
                      onChange={(e) => setDupKeep(e.target.value as 'first' | 'last' | 'none')}
                      className="px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs text-[#25352D]"
                    >
                      <option value="first">Keep First Occurrence</option>
                      <option value="last">Keep Last Occurrence</option>
                      <option value="none">Remove All Duplicate Copies</option>
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleInspectDuplicates}
                      className="px-3.5 py-2 rounded-lg border border-[#174B3A] bg-white text-xs font-semibold text-[#174B3A] hover:bg-[#E3EAE3]"
                    >
                      Identify Duplicates
                    </button>
                    <button
                      type="button"
                      disabled={previewLoading}
                      onClick={() =>
                        runPreview('duplicates_remove', { columns: dupSubsetCols, keep: dupKeep })
                      }
                      className="btn-forest px-4 py-2 text-xs inline-flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Preview Duplicate Removal
                    </button>
                  </div>
                  {dupReport && (
                    <div className="p-3 rounded-lg bg-[#F5F2EA] border border-[#D9E1DA] text-xs space-y-2">
                      <div className="font-semibold text-[#25352D]">
                        Found {dupReport.total_duplicate_rows} removable duplicate row(s) ({dupReport.total_involved_rows}{' '}
                        total involved).
                      </div>
                      {dupReport.affected_rows?.length > 0 && (
                        <div className="overflow-x-auto max-h-40 border border-[#D9E1DA] rounded bg-white">
                          <table className="w-full text-[11px] text-left">
                            <thead className="bg-[#F5F2EA]">
                              <tr>
                                <th className="px-2 py-1">Row</th>
                                {(dupReport.columns || []).slice(0, 6).map((c: string) => (
                                  <th key={c} className="px-2 py-1">{c}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {dupReport.affected_rows.slice(0, 10).map((r: any) => (
                                <tr key={r.__row_idx__} className={r.__removable__ ? 'bg-[#F2DFDC]/40' : ''}>
                                  <td className="px-2 py-1 font-mono">{r.__row_idx__ + 1}</td>
                                  {(dupReport.columns || []).slice(0, 6).map((c: string) => (
                                    <td key={c} className="px-2 py-1">{String(r[c] ?? 'null')}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* 3. OUTLIERS */}
              {opTab === 'outliers' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#48574E] mb-1">Numeric Column</label>
                      <select
                        value={selectedCol}
                        onChange={(e) => setSelectedCol(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs"
                      >
                        {columns.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name} ({c.iqr_outliers} IQR)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#48574E] mb-1">Detection Method</label>
                      <select
                        value={outlierMethod}
                        onChange={(e) => {
                          const m = e.target.value as 'iqr' | 'zscore';
                          setOutlierMethod(m);
                          setOutlierThreshold(m === 'zscore' ? '3.0' : '1.5');
                        }}
                        className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs"
                      >
                        <option value="iqr">IQR Method (1.5×)</option>
                        <option value="zscore">Z-Score Method (3.0σ)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#48574E] mb-1">Threshold</label>
                      <input
                        type="number"
                        step="0.1"
                        value={outlierThreshold}
                        onChange={(e) => setOutlierThreshold(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#48574E] mb-1">Action</label>
                      <select
                        value={outlierAction}
                        onChange={(e) => setOutlierAction(e.target.value as 'cap' | 'remove' | 'retain')}
                        className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs"
                      >
                        <option value="cap">Cap to Bounds</option>
                        <option value="remove">Remove Outlier Rows</option>
                        <option value="retain">Retain (Mark Reviewed)</option>
                      </select>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy || !selectedCol}
                      onClick={handleInspectOutliers}
                      className="px-3.5 py-2 rounded-lg border border-[#174B3A] bg-white text-xs font-semibold text-[#174B3A] hover:bg-[#E3EAE3]"
                    >
                      Detect Affected Records
                    </button>
                    <button
                      type="button"
                      disabled={previewLoading || !selectedCol}
                      onClick={() =>
                        runPreview('outliers_handle', {
                          column: selectedCol,
                          method: outlierMethod,
                          threshold: parseFloat(outlierThreshold) || undefined,
                          action: outlierAction,
                        })
                      }
                      className="btn-forest px-4 py-2 text-xs inline-flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Preview Outlier Action
                    </button>
                  </div>
                  {outlierReport && (
                    <div className="p-3 rounded-lg bg-[#F5F2EA] border border-[#D9E1DA] text-xs space-y-1">
                      <div className="font-semibold text-[#25352D]">
                        {outlierReport.count} outlier record(s) detected in '{outlierReport.column}' using{' '}
                        {outlierReport.method.toUpperCase()} (valid range: [{outlierReport.lower}, {outlierReport.upper}]).
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 4. TEXT CLEANING */}
              {opTab === 'text' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#48574E] mb-1">Text Column</label>
                      <select
                        value={selectedCol}
                        onChange={(e) => setSelectedCol(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs"
                      >
                        {columns.map((c) => (
                          <option key={c.name} value={c.name}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#48574E] mb-1">Text Operation</label>
                      <select
                        value={textOp}
                        onChange={(e) => setTextOp(e.target.value as any)}
                        className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs"
                      >
                        <option value="text_trim">Trim &amp; Collapse Whitespace</option>
                        <option value="text_case">Convert Case (Upper / Lower / Title)</option>
                        <option value="text_replace">Find &amp; Replace Values</option>
                        <option value="text_standardize_categories">Standardize Inconsistent Categories</option>
                      </select>
                    </div>
                  </div>
                  {textOp === 'text_case' && (
                    <div className="flex gap-2">
                      {(['upper', 'lower', 'title'] as const).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setTextCase(c)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border capitalize ${
                            textCase === c
                              ? 'bg-[#174B3A] text-white border-[#174B3A]'
                              : 'bg-[#F5F2EA] text-[#25352D] border-[#D9E1DA]'
                          }`}
                        >
                          {c}case
                        </button>
                      ))}
                    </div>
                  )}
                  {textOp === 'text_replace' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                      <input
                        value={replaceFind}
                        onChange={(e) => setReplaceFind(e.target.value)}
                        placeholder="Find text..."
                        className="px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs"
                      />
                      <input
                        value={replaceWith}
                        onChange={(e) => setReplaceWith(e.target.value)}
                        placeholder="Replace with..."
                        className="px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs"
                      />
                      <label className="inline-flex items-center gap-2 text-xs text-[#35483D]">
                        <input
                          type="checkbox"
                          checked={replaceExact}
                          onChange={(e) => setReplaceExact(e.target.checked)}
                          className="accent-[#174B3A]"
                        />
                        Exact cell match only
                      </label>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={previewLoading || !selectedCol}
                    onClick={() =>
                      runPreview(textOp, {
                        column: selectedCol,
                        ...(textOp === 'text_case' ? { case: textCase } : {}),
                        ...(textOp === 'text_replace'
                          ? { find: replaceFind, replace: replaceWith, exact: replaceExact }
                          : {}),
                      })
                    }
                    className="btn-forest px-4 py-2 text-xs inline-flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Preview Text Cleaning
                  </button>
                </div>
              )}

              {/* 5. DATA TYPES */}
              {opTab === 'types' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#48574E] mb-1">Column</label>
                      <select
                        value={selectedCol}
                        onChange={(e) => setSelectedCol(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs"
                      >
                        {columns.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name} ({c.dtype})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#48574E] mb-1">Target Data Type</label>
                      <select
                        value={typeOp}
                        onChange={(e) => setTypeOp(e.target.value as any)}
                        className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs"
                      >
                        <option value="type_to_numeric">Text → Numeric (Validates &amp; Flags Failed Rows)</option>
                        <option value="type_to_text">Numeric / Any → Text</option>
                        <option value="type_to_datetime">String → Standardized ISO Date (YYYY-MM-DD)</option>
                      </select>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={previewLoading || !selectedCol}
                    onClick={() => runPreview(typeOp, { column: selectedCol })}
                    className="btn-forest px-4 py-2 text-xs inline-flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Validate &amp; Preview Type Conversion
                  </button>
                </div>
              )}

              {/* 6. COLUMN OPERATIONS */}
              {opTab === 'columns' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Rename */}
                    <div className="p-3.5 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA] space-y-2">
                      <div className="text-xs font-bold text-[#25352D]">Rename Column</div>
                      <div className="flex gap-2">
                        <input
                          value={renameNewName}
                          onChange={(e) => setRenameNewName(e.target.value)}
                          placeholder={`New name for ${selectedCol}`}
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs"
                        />
                        <button
                          type="button"
                          disabled={!selectedCol || !renameNewName.trim()}
                          onClick={() => runPreview('col_rename', { column: selectedCol, new_name: renameNewName.trim() })}
                          className="btn-forest px-3 py-1.5 text-xs"
                        >
                          Preview
                        </button>
                      </div>
                    </div>

                    {/* Delete columns */}
                    <div className="p-3.5 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA] space-y-2">
                      <div className="text-xs font-bold text-[#25352D]">Delete Selected Columns</div>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                        {columns.map((c) => {
                          const picked = deleteCols.includes(c.name);
                          return (
                            <button
                              key={c.name}
                              type="button"
                              onClick={() =>
                                setDeleteCols((prev) =>
                                  prev.includes(c.name) ? prev.filter((x) => x !== c.name) : [...prev, c.name]
                                )
                              }
                              className={`px-2 py-0.5 rounded text-[11px] border ${
                                picked ? 'bg-[#8C2F2A] text-white border-[#8C2F2A]' : 'bg-white text-[#25352D] border-[#D9E1DA]'
                              }`}
                            >
                              {c.name}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        disabled={deleteCols.length === 0}
                        onClick={() => runPreview('col_delete', { columns: deleteCols })}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#8C2F2A] text-white text-xs font-semibold disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Preview Delete ({deleteCols.length})
                      </button>
                    </div>
                  </div>

                  {/* Reorder columns */}
                  <div className="p-3.5 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA] space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-[#25352D]">Reorder Columns</div>
                      <button
                        type="button"
                        onClick={() => runPreview('col_reorder', { order: reorderList })}
                        className="btn-forest px-3 py-1 text-xs"
                      >
                        Preview Reorder
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {reorderList.map((colName, idx) => (
                        <div
                          key={colName}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-[#D9E1DA] text-[11px]"
                        >
                          <span className="font-mono text-[#25352D]">{colName}</span>
                          <button
                            type="button"
                            aria-label={`Move ${colName} up`}
                            disabled={idx === 0}
                            onClick={() => moveReorderCol(idx, -1)}
                            className="p-0.5 hover:bg-[#E3EAE3] rounded disabled:opacity-30"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${colName} down`}
                            disabled={idx === reorderList.length - 1}
                            onClick={() => moveReorderCol(idx, 1)}
                            className="p-0.5 hover:bg-[#E3EAE3] rounded disabled:opacity-30"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* 7. ROW OPERATIONS */}
              {opTab === 'rows' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#48574E] mb-1">Action</label>
                      <select
                        value={rowFilterAction}
                        onChange={(e) => setRowFilterAction(e.target.value as 'keep' | 'remove')}
                        className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs"
                      >
                        <option value="keep">Keep Matching Rows</option>
                        <option value="remove">Remove Matching Rows</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#48574E] mb-1">Column</label>
                      <select
                        value={rowFilterCol}
                        onChange={(e) => setRowFilterCol(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs"
                      >
                        {columns.map((c) => (
                          <option key={c.name} value={c.name}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#48574E] mb-1">Condition</label>
                      <select
                        value={rowFilterOp}
                        onChange={(e) => setRowFilterOp(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs"
                      >
                        <option value="equals">Equals</option>
                        <option value="not_equals">Does Not Equal</option>
                        <option value="contains">Contains</option>
                        <option value="gt">Greater Than (&gt;)</option>
                        <option value="gte">Greater or Equal (≥)</option>
                        <option value="lt">Less Than (&lt;)</option>
                        <option value="lte">Less or Equal (≤)</option>
                        <option value="is_null">Is Null / Empty</option>
                        <option value="not_null">Is Not Null</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#48574E] mb-1">Value</label>
                      <input
                        value={rowFilterVal}
                        disabled={rowFilterOp === 'is_null' || rowFilterOp === 'not_null'}
                        onChange={(e) => setRowFilterVal(e.target.value)}
                        placeholder="Filter value..."
                        className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs disabled:opacity-50"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={previewLoading || !rowFilterCol}
                      onClick={() =>
                        runPreview('row_filter', {
                          column: rowFilterCol,
                          operator: rowFilterOp,
                          value: rowFilterVal,
                          action: rowFilterAction,
                        })
                      }
                      className="btn-forest px-4 py-2 text-xs inline-flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Preview Conditional Row Filter
                    </button>

                    {selectedRowIndices.length > 0 && (
                      <button
                        type="button"
                        onClick={() => runPreview('row_remove_indices', { row_indices: selectedRowIndices })}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#8C2F2A] text-white text-xs font-semibold"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Preview Remove {selectedRowIndices.length} Selected Row(s)
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ================================================================= */}
          {/* INTERACTIVE DATA PREVIEW TABLE (WORKING vs ORIGINAL)              */}
          {/* ================================================================= */}
          <div className="card-surface p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-bold text-[#25352D]">
                  Interactive Data Table ({state.table?.total?.toLocaleString() ?? 0} rows)
                </h2>
                <p className="text-[11px] text-[#5B6A62]">
                  Select rows to delete manually, search, sort, or toggle between your Working copy and untouched Original.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selectedRowIndices.length > 0 && (
                  <button
                    type="button"
                    onClick={() => runPreview('row_remove_indices', { row_indices: selectedRowIndices })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#8C2F2A] text-white text-xs font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove {selectedRowIndices.length} Selected
                  </button>
                )}
                <div className="inline-flex rounded-lg border border-[#D9E1DA] p-0.5 bg-[#F5F2EA]">
                  {(['working', 'original'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => {
                        setTableVersion(v);
                        setPage(1);
                      }}
                      className={`px-3 py-1 rounded-md text-xs font-semibold capitalize ${
                        tableVersion === v ? 'bg-[#174B3A] text-white' : 'text-[#48574E] hover:text-[#25352D]'
                      }`}
                    >
                      {v === 'working' ? 'Working Cleaned' : 'Original'}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#65736B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search rows..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-[#D9E1DA] rounded-lg bg-white"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#D9E1DA] rounded-lg">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-[#F5F2EA] border-b border-[#D9E1DA]">
                  <tr>
                    <th className="px-2.5 py-2 w-8">#</th>
                    {(state.table?.columns || []).map((col: string) => (
                      <th
                        key={col}
                        onClick={() => {
                          if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                          else {
                            setSortBy(col);
                            setSortDir('asc');
                          }
                          setPage(1);
                        }}
                        className="px-3 py-2 font-semibold text-[#25352D] whitespace-nowrap cursor-pointer hover:bg-[#E3EAE3]"
                      >
                        <span className="inline-flex items-center gap-1">
                          {col}
                          <ArrowUpDown className="w-3 h-3 text-[#65736B]" />
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7ECE8]">
                  {(state.table?.rows || []).map((row: any) => {
                    const idx = row.__row_idx__;
                    const checked = selectedRowIndices.includes(idx);
                    return (
                      <tr key={idx} className={checked ? 'bg-[#F2DFDC]/40' : 'hover:bg-[#F5F2EA]/50'}>
                        <td className="px-2.5 py-1.5">
                          <input
                            type="checkbox"
                            aria-label={`Select row ${idx + 1}`}
                            disabled={tableVersion !== 'working'}
                            checked={checked}
                            onChange={() =>
                              setSelectedRowIndices((prev) =>
                                prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
                              )
                            }
                            className="accent-[#174B3A]"
                          />
                        </td>
                        {(state.table?.columns || []).map((col: string) => (
                          <td key={col} className="px-3 py-1.5 text-[#35483D] whitespace-nowrap max-w-[200px] truncate">
                            {row[col] === null || row[col] === undefined ? (
                              <span className="text-[#8C2F2A]/70 italic">null</span>
                            ) : (
                              String(row[col])
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between text-xs text-[#5B6A62]">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded border border-[#D9E1DA] bg-white disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded border border-[#D9E1DA] bg-white disabled:opacity-40"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* ================================================================= */}
          {/* CLEANING OPERATION HISTORY & SAVED CONFIGURATIONS                 */}
          {/* ================================================================= */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* History */}
            <div className="card-surface p-5 space-y-3">
              <div className="flex items-center gap-2 font-display text-sm font-bold text-[#25352D]">
                <History className="w-4 h-4 text-[#174B3A]" />
                Cleaning Operation History ({state.history?.total_steps || 0})
              </div>
              {(state.history?.operations || []).length === 0 ? (
                <div className="text-xs text-[#5B6A62]">
                  No manual operations applied yet. Preview any operation above and click Apply.
                </div>
              ) : (
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {state.history.operations.map((op: any) => (
                    <div
                      key={op.id}
                      className={`p-2.5 rounded-lg border text-xs ${
                        op.active
                          ? 'bg-[#F5F2EA] border-[#D9E1DA] text-[#25352D]'
                          : 'bg-white border-dashed border-[#D9E1DA] text-[#65736B] opacity-65'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">
                          #{op.step_index} · {op.summary}
                        </span>
                        <span className="text-[10px] font-mono">
                          {op.active ? 'Active' : 'Undone'}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#5B6A62] mt-0.5">
                        Affected: {op.affected_rows} row(s) · Rows: {op.rows_before} → {op.rows_after}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Saved Cleaning Configurations */}
            <div className="card-surface p-5 space-y-3">
              <div className="flex items-center gap-2 font-display text-sm font-bold text-[#25352D]">
                <Bookmark className="w-4 h-4 text-[#174B3A]" />
                Saved Cleaning Configurations
              </div>
              <div className="flex gap-2">
                <input
                  value={configName}
                  onChange={(e) => setConfigName(e.target.value)}
                  placeholder="Configuration name (e.g. Monthly Sales Cleanup)"
                  className="flex-1 px-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs"
                />
                <button
                  type="button"
                  disabled={busy || !configName.trim() || (state.history?.cursor || 0) === 0}
                  onClick={handleSaveConfig}
                  className="btn-forest px-3.5 py-1.5 text-xs disabled:opacity-40"
                >
                  Save Config
                </button>
              </div>
              {(state.saved_configs || []).length === 0 ? (
                <div className="text-xs text-[#5B6A62]">
                  Apply one or more cleaning operations, then save the sequence as a reusable configuration.
                </div>
              ) : (
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {state.saved_configs.map((cfg: any) => (
                    <div
                      key={cfg.id}
                      className="p-2.5 rounded-lg bg-[#F5F2EA] border border-[#D9E1DA] flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-[#25352D]">{cfg.name}</div>
                        <div className="text-[10px] text-[#5B6A62]">{cfg.step_count} operation(s)</div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleApplyConfig(cfg.id, cfg.name)}
                        className="px-2.5 py-1 rounded-lg bg-[#174B3A] text-white text-[11px] font-semibold hover:bg-[#2E8060]"
                      >
                        Apply
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
