import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  GitMerge,
  Layers,
  Loader2,
  RefreshCw,
  Table2,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { api } from '../lib/api';

interface UploadPageProps {
  onUploaded: (analysisId: string) => void;
  onOpenAnalysis?: (analysisId: string) => void;
  onRefreshWorkspaces?: () => void;
  initialWorkspaceId?: string | null;
  onClearInitialWorkspace?: () => void;
}

interface UploadedDatasetBrief {
  id: string;
  name: string;
  original_filename: string;
  row_count: number;
  column_count: number;
}

interface JoinStepDraft {
  left_dataset_id: string;
  right_dataset_id: string;
  right_dataset_name: string;
  left_key: string;
  right_key: string;
  join_type: 'inner' | 'left' | 'right' | 'outer';
}

export const UploadPage: React.FC<UploadPageProps> = ({
  onUploaded,
  onOpenAnalysis,
  onRefreshWorkspaces,
  initialWorkspaceId,
  onClearInitialWorkspace,
}) => {
  // File selection state (supports 1 file -> instant single-dataset flow; 2+ files -> Mode Selection)
  const [files, setFiles] = useState<File[]>([]);
  const [singleName, setSingleName] = useState('');
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Multi-dataset mode selection state
  const [stage, setStage] = useState<'upload' | 'choose_mode' | 'separate_progress' | 'combine_builder'>('upload');
  const [workspace, setWorkspace] = useState<any | null>(null);
  const [uploadedDatasets, setUploadedDatasets] = useState<UploadedDatasetBrief[]>([]);

  // Option B (Combined / Union) state
  const [inspecting, setInspecting] = useState(false);
  const [inspection, setInspection] = useState<any | null>(null);
  const [combineOp, setCombineOp] = useState<'join' | 'union'>('join');
  const [joinSteps, setJoinSteps] = useState<JoinStepDraft[]>([]);
  const [unionCommonOnly, setUnionCommonOnly] = useState(false);
  const [addSourceCol, setAddSourceCol] = useState(true);
  const [combinedName, setCombinedName] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewResult, setPreviewResult] = useState<any | null>(null);
  const [executing, setExecuting] = useState(false);

  // Load an existing multi-dataset workspace if user clicked "Change Mode / Combine" from Dashboard
  useEffect(() => {
    if (!initialWorkspaceId) return;
    let cancelled = false;
    api
      .getMultiDatasetWorkspace(initialWorkspaceId)
      .then((ws) => {
        if (cancelled || !ws) return;
        setWorkspace(ws);
        setUploadedDatasets(ws.source_datasets || []);
        setStage('choose_mode');
        onClearInitialWorkspace?.();
      })
      .catch(() => {
        onClearInitialWorkspace?.();
      });
    return () => {
      cancelled = true;
    };
  }, [initialWorkspaceId, onClearInitialWorkspace]);

  // Poll multi-dataset workspace progress while any independent analysis is pending or running
  useEffect(() => {
    if (stage !== 'separate_progress' || !workspace?.id) return;
    const anyActive = (workspace.analyses || []).some(
      (a: any) => a.status === 'pending' || a.status === 'running'
    );
    if (!anyActive) return;
    const timer = window.setInterval(async () => {
      try {
        const updated = await api.getMultiDatasetWorkspace(workspace.id);
        setWorkspace(updated);
        onRefreshWorkspaces?.();
      } catch {
        // ignore transient poll error
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [stage, workspace, onRefreshWorkspaces]);

  const addSelectedFiles = (incoming: FileList | File[]) => {
    const arr = Array.from(incoming).filter((f) => /\.(csv|xlsx|xls|json)$/i.test(f.name));
    if (arr.length === 0) {
      setError('Unsupported file format. Please select CSV, XLSX, XLS, or JSON files.');
      return;
    }
    setError(null);
    setFiles((prev) => {
      const merged = [...prev];
      for (const f of arr) {
        if (!merged.some((existing) => existing.name === f.name && existing.size === f.size)) {
          merged.push(f);
        }
      }
      if (merged.length === 1 && !singleName) {
        setSingleName(merged[0].name.replace(/\.[^/.]+$/, ''));
      }
      return merged.slice(0, 10);
    });
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0) return;
    setUploading(true);
    setError(null);

    try {
      // Single-dataset upload -> preserve exact existing instant pipeline workflow (no extra modal!)
      if (files.length === 1) {
        const res = await api.uploadDataset(files[0], singleName || undefined, true);
        if (res.analysis_id) {
          onUploaded(res.analysis_id);
        }
        return;
      }

      // Multiple datasets (2+) -> upload without auto-combining, then show Mode Selection
      const uploaded: UploadedDatasetBrief[] = [];
      for (const f of files) {
        const res = await api.uploadDataset(f, f.name.replace(/\.[^/.]+$/, ''), false);
        uploaded.push(res.dataset);
      }
      const ws = await api.createMultiDatasetWorkspace(uploaded.map((d) => d.id));
      setUploadedDatasets(uploaded);
      setWorkspace(ws);
      setCombinedName(`Combined: ${uploaded.map((d) => d.name).slice(0, 2).join(' + ')}`);
      setStage('choose_mode');
      onRefreshWorkspaces?.();
    } catch (err: any) {
      setError(err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSelectSeparate = async () => {
    if (uploadedDatasets.length < 2) return;
    setExecuting(true);
    setError(null);
    try {
      const ws = await api.executeSeparateAnalysis({
        workspace_id: workspace?.id,
        dataset_ids: uploadedDatasets.map((d) => d.id),
      });
      setWorkspace(ws);
      setStage('separate_progress');
      onRefreshWorkspaces?.();
    } catch (err: any) {
      setError(err.message || 'Failed to launch separate dataset analyses.');
    } finally {
      setExecuting(false);
    }
  };

  const handleSelectCombined = useCallback(async () => {
    if (uploadedDatasets.length < 2) return;
    setStage('combine_builder');
    setInspecting(true);
    setError(null);
    setPreviewResult(null);
    try {
      const info = await api.inspectMultiDatasets(uploadedDatasets.map((d) => d.id));
      setInspection(info);

      // Prepare explicit join-step drafts WITHOUT auto-executing a join (user must confirm keys & type)
      const drafts: JoinStepDraft[] = (info.pairs || []).map((pair: any) => ({
        left_dataset_id: pair.left_dataset_id,
        right_dataset_id: pair.right_dataset_id,
        right_dataset_name: pair.right_dataset_name,
        // Leave empty so user explicitly chooses/confirms join keys (never silently assumes a join!)
        left_key: '',
        right_key: '',
        join_type: 'left',
      }));
      setJoinSteps(drafts);
      if (!info.has_matching_columns && info.union_assessment?.compatible) {
        setCombineOp('union');
      } else {
        setCombineOp('join');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to inspect dataset schemas.');
    } finally {
      setInspecting(false);
    }
  }, [uploadedDatasets]);

  const handlePreviewCombine = async () => {
    setError(null);
    if (combineOp === 'join') {
      const missingKey = joinSteps.some((s) => !s.left_key || !s.right_key);
      if (missingKey) {
        setError('Please explicitly select both Left and Right join keys for every dataset pair before previewing.');
        return;
      }
    }
    setPreviewLoading(true);
    try {
      const res = await api.previewCombinedDatasets({
        dataset_ids: uploadedDatasets.map((d) => d.id),
        operation: combineOp,
        join_steps: combineOp === 'join' ? joinSteps : undefined,
        union_common_only: unionCommonOnly,
        add_source_column: addSourceCol,
      });
      setPreviewResult(res);
    } catch (err: any) {
      setPreviewResult(null);
      setError(err.message || 'Failed to preview combined dataset.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirmCombine = async () => {
    setError(null);
    if (combineOp === 'join' && joinSteps.some((s) => !s.left_key || !s.right_key)) {
      setError('Select explicit join keys before confirming combined analysis.');
      return;
    }
    setExecuting(true);
    try {
      const res = await api.executeCombinedAnalysis({
        workspace_id: workspace?.id,
        dataset_ids: uploadedDatasets.map((d) => d.id),
        combined_name: combinedName.trim() || undefined,
        operation: combineOp,
        join_steps: combineOp === 'join' ? joinSteps : undefined,
        union_common_only: unionCommonOnly,
        add_source_column: addSourceCol,
      });
      onRefreshWorkspaces?.();
      onUploaded(res.analysis_id);
    } catch (err: any) {
      setError(err.message || 'Failed to create combined dataset.');
    } finally {
      setExecuting(false);
    }
  };

  const handleRetryItem = async (analysisId: string) => {
    if (!workspace?.id) return;
    try {
      const updated = await api.retryWorkspaceAnalysis(workspace.id, analysisId);
      setWorkspace(updated);
      onRefreshWorkspaces?.();
    } catch (err: any) {
      setError(err.message || 'Retry failed.');
    }
  };

  const handleCancelItem = async (analysisId: string) => {
    if (!workspace?.id) return;
    try {
      const updated = await api.cancelWorkspaceAnalysis(workspace.id, analysisId);
      setWorkspace(updated);
      onRefreshWorkspaces?.();
    } catch (err: any) {
      setError(err.message || 'Cancellation failed.');
    }
  };

  const resetToUpload = () => {
    setFiles([]);
    setSingleName('');
    setWorkspace(null);
    setUploadedDatasets([]);
    setInspection(null);
    setPreviewResult(null);
    setError(null);
    setStage('upload');
  };

  // =========================================================================
  // STAGE 2: DATASET ANALYSIS MODE SELECTION (OPTION A vs OPTION B)
  // =========================================================================
  if (stage === 'choose_mode') {
    return (
      <div className="max-w-4xl mx-auto space-y-6 ra-page-enter">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#174B3A]">
              Multiple Datasets Detected ({uploadedDatasets.length} Files)
            </div>
            <h1 className="ra-page-title mt-0.5">Choose Dataset Analysis Mode</h1>
            <p className="text-xs sm:text-sm text-[#5B6A62] mt-1">
              Your uploaded files are safely preserved individually. Decide whether to analyze each dataset
              independently or inspect relationships to build one combined dataset.
            </p>
          </div>
          <button
            type="button"
            onClick={resetToUpload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs font-semibold text-[#35483D] hover:bg-[#E3EAE3]"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            Upload Different Files
          </button>
        </div>

        {/* Uploaded Files Strip */}
        <div className="card-surface p-4 flex flex-wrap gap-2">
          {uploadedDatasets.map((d) => (
            <div
              key={d.id}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#F5F2EA] border border-[#D9E1DA] text-xs"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#174B3A]" />
              <span className="font-semibold text-[#25352D]">{d.name}</span>
              <span className="text-[#5B6A62] tabular-nums">
                ({d.row_count?.toLocaleString()} rows × {d.column_count} cols)
              </span>
            </div>
          ))}
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-[#F2DFDC] border border-[#DFB4AE] text-xs text-[#8C2F2A] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* OPTION A */}
          <div className="card-surface p-6 flex flex-col justify-between space-y-5 border-2 border-[#D9E1DA] hover:border-[#174B3A] transition-colors">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#E3EAE3] text-[#174B3A] text-[11px] font-bold uppercase tracking-wider">
                <Layers className="w-3.5 h-3.5" />
                Option A
              </div>
              <h2 className="font-display text-lg font-bold text-[#25352D]">Separate Dataset Analysis</h2>
              <p className="text-xs text-[#48574E] leading-relaxed">
                Treat every uploaded dataset as an independent project. Generates separate dashboards, EDA,
                statistical tests, AI insights, quality scores, and PDF/Excel reports with zero cross-mixing.
              </p>
              <ul className="space-y-1.5 text-xs text-[#35483D] pt-1">
                {uploadedDatasets.map((d) => (
                  <li key={d.id} className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#2E8060] shrink-0" />
                    <span>
                      <strong>{d.name}</strong> → Dedicated Dashboard &amp; Reports
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              disabled={executing}
              onClick={handleSelectSeparate}
              className="btn-forest w-full py-2.5 text-xs inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {executing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
              Run Separate Analyses ({uploadedDatasets.length} Dashboards)
            </button>
          </div>

          {/* OPTION B */}
          <div className="card-surface p-6 flex flex-col justify-between space-y-5 border-2 border-[#D9E1DA] hover:border-[#174B3A] transition-colors">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#F0E3CC] text-[#7A5218] text-[11px] font-bold uppercase tracking-wider">
                <GitMerge className="w-3.5 h-3.5" />
                Option B
              </div>
              <h2 className="font-display text-lg font-bold text-[#25352D]">Combined Dataset Analysis</h2>
              <p className="text-xs text-[#48574E] leading-relaxed">
                Inspect matching columns, join keys, cardinality, duplicate keys, and schema overlap first.
                Choose INNER, LEFT, RIGHT, FULL OUTER JOIN or vertical UNION, preview rows, then analyze as one
                integrated dashboard while preserving original uploads.
              </p>
              <ul className="space-y-1.5 text-xs text-[#35483D] pt-1">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#C58B35] shrink-0" />
                  Explicit join key selection — never auto-joins blindly
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#C58B35] shrink-0" />
                  Duplicate-key &amp; row-multiplication warnings
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#C58B35] shrink-0" />
                  Live 20-row preview + UNION option for matching schemas
                </li>
              </ul>
            </div>

            <button
              type="button"
              onClick={handleSelectCombined}
              className="w-full py-2.5 rounded-lg border-2 border-[#174B3A] bg-white text-[#174B3A] hover:bg-[#174B3A] hover:text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <GitMerge className="w-4 h-4" />
              Inspect Relationships &amp; Combine
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STAGE 3A: SEPARATE ANALYSIS PROGRESS & DASHBOARD LAUNCHER
  // =========================================================================
  if (stage === 'separate_progress' && workspace) {
    const individualRuns = (workspace.analyses || []).filter((a: any) => !a.is_combined);
    return (
      <div className="max-w-4xl mx-auto space-y-6 ra-page-enter">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#174B3A]">
              Option A · Independent Analysis Projects
            </div>
            <h1 className="ra-page-title mt-0.5">Separate Dataset Pipelines</h1>
            <p className="text-xs text-[#5B6A62] mt-1">
              Each dataset runs independently with its own dashboard, EDA, statistics, AI insights, and exports.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setStage('choose_mode')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs font-semibold text-[#35483D] hover:bg-[#E3EAE3]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Change Mode
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {individualRuns.map((item: any) => (
            <div key={item.analysis_id} className="card-surface p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-[#174B3A]" />
                    <span className="font-display text-sm font-bold text-[#25352D]">{item.dataset_name}</span>
                    {item.reused_existing && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#E3EAE3] text-[#174B3A]">
                        Reused Existing Analysis
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#5B6A62] mt-0.5">
                    Domain: {item.detected_domain || 'Detecting...'} · Quality:{' '}
                    {item.status === 'completed' ? `${item.data_quality_score}/100` : 'Pending'}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                      item.status === 'completed'
                        ? 'bg-[#D9EFE3] text-[#145A3A]'
                        : item.status === 'failed'
                          ? 'bg-[#F2DFDC] text-[#8C2F2A]'
                          : 'bg-[#F0E3CC] text-[#7A5218]'
                    }`}
                  >
                    {item.status} ({item.progress_percent}%)
                  </span>

                  {(item.status === 'pending' || item.status === 'running') && (
                    <button
                      type="button"
                      onClick={() => handleCancelItem(item.analysis_id)}
                      className="px-2.5 py-1 rounded-lg border border-[#D9E1DA] bg-white text-[11px] font-semibold text-[#8C2F2A] hover:bg-[#F2DFDC]"
                    >
                      Cancel
                    </button>
                  )}
                  {item.status === 'failed' && (
                    <button
                      type="button"
                      onClick={() => handleRetryItem(item.analysis_id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#D9E1DA] bg-white text-[11px] font-semibold text-[#174B3A] hover:bg-[#E3EAE3]"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Retry
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => (onOpenAnalysis ? onOpenAnalysis(item.analysis_id) : onUploaded(item.analysis_id))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#174B3A] text-white text-xs font-semibold hover:bg-[#2E8060]"
                  >
                    Open Dashboard
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="h-2 rounded-full bg-[#E3EAE3] overflow-hidden">
                <div
                  className="h-full bg-[#174B3A] transition-all duration-500"
                  style={{ width: `${Math.max(4, item.progress_percent || 0)}%` }}
                />
              </div>

              {item.error_message && (
                <div className="text-xs text-[#8C2F2A] bg-[#F2DFDC]/60 px-3 py-2 rounded-lg">
                  {item.error_message}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // STAGE 3B: COMBINED DATASET RELATIONSHIP INSPECTOR, JOIN / UNION & PREVIEW
  // =========================================================================
  if (stage === 'combine_builder') {
    const profilesById: Record<string, any> = {};
    (inspection?.datasets || []).forEach((d: any) => {
      profilesById[d.id] = d;
    });

    return (
      <div className="max-w-5xl mx-auto space-y-6 ra-page-enter">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#174B3A]">
              Option B · Combined Dataset Analysis
            </div>
            <h1 className="ra-page-title mt-0.5">Dataset Relationship &amp; Combine Builder</h1>
            <p className="text-xs text-[#5B6A62] mt-1">
              Review schema compatibility, explicitly choose join keys &amp; join type (or vertical UNION), and
              preview the merged output before launching the AI pipeline.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setStage('choose_mode')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs font-semibold text-[#35483D] hover:bg-[#E3EAE3]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Mode Selection
          </button>
        </div>

        {inspecting ? (
          <div className="card-surface p-10 text-center space-y-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#174B3A] mx-auto" />
            <div className="text-xs font-semibold text-[#25352D]">
              Inspecting column schemas, duplicate keys, missing values, and relationships...
            </div>
          </div>
        ) : (
          inspection && (
            <div className="space-y-5">
              {/* Operation Selector: JOIN vs UNION */}
              <div className="card-surface p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCombineOp('join');
                        setPreviewResult(null);
                      }}
                      className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                        combineOp === 'join'
                          ? 'bg-[#174B3A] text-white border-[#174B3A]'
                          : 'bg-[#F5F2EA] text-[#35483D] border-[#D9E1DA] hover:bg-[#E3EAE3]'
                      }`}
                    >
                      SQL-Style JOIN (Combine Columns by Key)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCombineOp('union');
                        setPreviewResult(null);
                      }}
                      className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-2 ${
                        combineOp === 'union'
                          ? 'bg-[#174B3A] text-white border-[#174B3A]'
                          : 'bg-[#F5F2EA] text-[#35483D] border-[#D9E1DA] hover:bg-[#E3EAE3]'
                      }`}
                    >
                      UNION / Concatenation (Append Rows)
                      {inspection.union_assessment?.compatible && (
                        <span className="px-1.5 py-0.5 rounded bg-[#D8A76A] text-[#252923] text-[10px] font-bold">
                          Schema Match {inspection.union_assessment.schema_similarity_pct}%
                        </span>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="text-xs font-medium text-[#5B6A62]">Combined Name:</label>
                    <input
                      type="text"
                      value={combinedName}
                      onChange={(e) => setCombinedName(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs text-[#25352D] w-60"
                    />
                  </div>
                </div>

                {/* JOIN CONFIGURATION */}
                {combineOp === 'join' && (
                  <div className="space-y-4 pt-2 border-t border-[#D9E1DA]">
                    {(inspection.pairs || []).map((pair: any, idx: number) => {
                      const step = joinSteps[idx];
                      const leftCols = profilesById[pair.left_dataset_id]?.columns || [];
                      const rightCols = profilesById[pair.right_dataset_id]?.columns || [];
                      const selectedCandidate = (pair.candidate_join_keys || []).find(
                        (k: any) => k.left_column === step?.left_key && k.right_column === step?.right_key
                      );

                      return (
                        <div key={pair.right_dataset_id} className="p-4 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA] space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-bold text-[#25352D]">
                              Relationship {idx + 1}: {pair.left_dataset_name} ↔ {pair.right_dataset_name}
                            </div>
                            <span className="text-[11px] font-mono text-[#5B6A62]">
                              {pair.matching_columns.length} matching column name(s)
                            </span>
                          </div>

                          {/* Suggested Candidate Keys (Click to apply explicitly) */}
                          {(pair.candidate_join_keys || []).length > 0 ? (
                            <div className="space-y-1.5">
                              <div className="text-[11px] font-semibold text-[#48574E]">
                                Detected Potential Join Keys (click to select — never applied automatically):
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {pair.candidate_join_keys.slice(0, 6).map((ck: any) => {
                                  const isPicked =
                                    step?.left_key === ck.left_column && step?.right_key === ck.right_column;
                                  return (
                                    <button
                                      key={`${ck.left_column}-${ck.right_column}`}
                                      type="button"
                                      onClick={() => {
                                        setJoinSteps((prev) =>
                                          prev.map((s, i) =>
                                            i === idx
                                              ? { ...s, left_key: ck.left_column, right_key: ck.right_column }
                                              : s
                                          )
                                        );
                                        setPreviewResult(null);
                                      }}
                                      className={`px-2.5 py-1.5 rounded-lg text-[11px] border text-left transition-colors ${
                                        isPicked
                                          ? 'bg-[#174B3A] text-white border-[#174B3A]'
                                          : 'bg-white text-[#25352D] border-[#D9E1DA] hover:bg-[#E3EAE3]'
                                      }`}
                                    >
                                      <span className="font-mono font-bold">{ck.left_column}</span>{' '}
                                      <span className="opacity-80">
                                        ({ck.cardinality.replace(/_/g, ':')} · {ck.overlap_pct}% overlap)
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ) : (
                            <div className="p-3 rounded-lg bg-[#F0E3CC]/70 border border-[#D8A76A] text-xs text-[#7A5218] flex items-start gap-2">
                              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                              <div>
                                No matching column names detected between <strong>{pair.left_dataset_name}</strong> and{' '}
                                <strong>{pair.right_dataset_name}</strong>. You may manually select matching identifier
                                columns below, or go back and choose <strong>Separate Dataset Analysis</strong>.
                              </div>
                            </div>
                          )}

                          {/* Explicit Dropdown Selectors */}
                          {step && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <div>
                                <label className="block text-[11px] font-semibold text-[#48574E] mb-1">
                                  Left Key ({pair.left_dataset_name})
                                </label>
                                <select
                                  aria-label={`Left join key for ${pair.left_dataset_name}`}
                                  value={step.left_key}
                                  onChange={(e) => {
                                    setJoinSteps((prev) =>
                                      prev.map((s, i) => (i === idx ? { ...s, left_key: e.target.value } : s))
                                    );
                                    setPreviewResult(null);
                                  }}
                                  className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs text-[#25352D]"
                                >
                                  <option value="">-- Select Left Column --</option>
                                  {leftCols.map((c: any) => (
                                    <option key={c.name} value={c.name}>
                                      {c.name} ({c.dtype}, dups: {c.duplicate_count}, nulls: {c.missing_count})
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-[#48574E] mb-1">
                                  Join Type
                                </label>
                                <select
                                  aria-label={`Join type for step ${idx + 1}`}
                                  value={step.join_type}
                                  onChange={(e) => {
                                    setJoinSteps((prev) =>
                                      prev.map((s, i) =>
                                        i === idx ? { ...s, join_type: e.target.value as JoinStepDraft['join_type'] } : s
                                      )
                                    );
                                    setPreviewResult(null);
                                  }}
                                  className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs font-semibold text-[#174B3A]"
                                >
                                  <option value="inner">INNER JOIN (Matching rows only)</option>
                                  <option value="left">LEFT JOIN (Keep all left rows)</option>
                                  <option value="right">RIGHT JOIN (Keep all right rows)</option>
                                  <option value="outer">FULL OUTER JOIN (Keep all rows)</option>
                                </select>
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-[#48574E] mb-1">
                                  Right Key ({pair.right_dataset_name})
                                </label>
                                <select
                                  aria-label={`Right join key for ${pair.right_dataset_name}`}
                                  value={step.right_key}
                                  onChange={(e) => {
                                    setJoinSteps((prev) =>
                                      prev.map((s, i) => (i === idx ? { ...s, right_key: e.target.value } : s))
                                    );
                                    setPreviewResult(null);
                                  }}
                                  className="w-full px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs text-[#25352D]"
                                >
                                  <option value="">-- Select Right Column --</option>
                                  {rightCols.map((c: any) => (
                                    <option key={c.name} value={c.name}>
                                      {c.name} ({c.dtype}, dups: {c.duplicate_count}, nulls: {c.missing_count})
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          )}

                          {/* Candidate key warnings (duplicates, nulls, M:N row multiplication) */}
                          {selectedCandidate && selectedCandidate.warnings?.length > 0 && (
                            <div className="p-3 rounded-lg bg-[#F0E3CC]/75 border border-[#D8A76A] space-y-1 text-xs text-[#7A5218]">
                              {selectedCandidate.warnings.map((w: string, wi: number) => (
                                <div key={wi} className="flex items-start gap-1.5">
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  <span>{w}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* UNION / CONCATENATION CONFIGURATION */}
                {combineOp === 'union' && (
                  <div className="p-4 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA] space-y-3">
                    <div className="text-xs font-semibold text-[#25352D]">
                      Vertical UNION / Row Concatenation ({inspection.union_assessment?.total_rows_if_concatenated?.toLocaleString()} combined rows)
                    </div>
                    <p className="text-xs text-[#48574E]">{inspection.union_assessment?.note}</p>
                    <div className="flex flex-wrap gap-4 text-xs text-[#25352D]">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={unionCommonOnly}
                          onChange={(e) => {
                            setUnionCommonOnly(e.target.checked);
                            setPreviewResult(null);
                          }}
                          className="accent-[#174B3A]"
                        />
                        Keep common columns only ({inspection.union_assessment?.common_columns?.length || 0} columns)
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={addSourceCol}
                          onChange={(e) => {
                            setAddSourceCol(e.target.checked);
                            setPreviewResult(null);
                          }}
                          className="accent-[#174B3A]"
                        />
                        Add <code className="font-mono">_source_dataset</code> column for lineage tracking
                      </label>
                    </div>
                  </div>
                )}

                {error && (
                  <div className="p-3 rounded-lg bg-[#F2DFDC] border border-[#DFB4AE] text-xs text-[#8C2F2A] flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {error}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={previewLoading}
                    onClick={handlePreviewCombine}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border-2 border-[#174B3A] bg-white text-[#174B3A] hover:bg-[#E3EAE3] text-xs font-bold disabled:opacity-50"
                  >
                    {previewLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
                    Preview Combined Result
                  </button>

                  <button
                    type="button"
                    disabled={executing || !previewResult || previewResult.result_rows === 0}
                    onClick={handleConfirmCombine}
                    className="btn-forest px-5 py-2.5 text-xs inline-flex items-center gap-2 disabled:opacity-50"
                  >
                    {executing ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitMerge className="w-4 h-4" />}
                    Confirm &amp; Run Combined Analysis
                  </button>
                  {!previewResult && (
                    <span className="text-[11px] text-[#5B6A62]">
                      Preview the join/union output first to verify row counts &amp; warnings before confirming.
                    </span>
                  )}
                </div>
              </div>

              {/* LIVE COMBINED PREVIEW TABLE */}
              {previewResult && (
                <div className="card-surface p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-display text-sm font-bold text-[#25352D]">
                      <Table2 className="w-4 h-4 text-[#174B3A]" />
                      Combined Preview: {previewResult.result_rows.toLocaleString()} rows ×{' '}
                      {previewResult.result_columns.length} columns
                    </div>
                    <span className="text-[11px] font-mono text-[#5B6A62]">Showing first 20 rows</span>
                  </div>

                  {previewResult.warnings?.length > 0 && (
                    <div className="p-3 rounded-lg bg-[#F0E3CC]/75 border border-[#D8A76A] space-y-1 text-xs text-[#7A5218]">
                      {previewResult.warnings.map((w: string, i: number) => (
                        <div key={i} className="flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{w}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="overflow-x-auto border border-[#D9E1DA] rounded-lg max-h-72">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-[#F5F2EA] border-b border-[#D9E1DA] sticky top-0">
                        <tr>
                          {previewResult.result_columns.slice(0, 15).map((col: string) => (
                            <th key={col} className="px-3 py-2 font-mono font-semibold text-[#25352D] whitespace-nowrap">
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E7ECE8]">
                        {(previewResult.preview_rows || []).map((row: any, rIdx: number) => (
                          <tr key={rIdx} className="hover:bg-[#F5F2EA]/50">
                            {previewResult.result_columns.slice(0, 15).map((col: string) => (
                              <td key={col} className="px-3 py-1.5 text-[#35483D] whitespace-nowrap">
                                {row[col] === null || row[col] === undefined ? (
                                  <span className="text-[#8C2F2A]/70 italic">null</span>
                                ) : (
                                  String(row[col])
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )
        )}
      </div>
    );
  }

  // =========================================================================
  // STAGE 1: UPLOAD DROPZONE (SINGLE FILE -> INSTANT; 2+ FILES -> MODE SELECT)
  // =========================================================================
  return (
    <div className="max-w-2xl mx-auto space-y-6 ra-page-enter">
      <div>
        <h1 className="ra-page-title">Upload Dataset</h1>
        <p className="text-xs sm:text-sm text-[#5B6A62] mt-1">
          Drop one CSV, XLSX, XLS, or JSON file for instant analysis — or select <strong>2 or more files</strong> to
          choose between Separate Dashboards or Combined Dataset Analysis.
        </p>
      </div>

      <form onSubmit={handleUploadSubmit} className="card-surface p-6 space-y-5">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files?.length) {
              addSelectedFiles(e.dataTransfer.files);
            }
          }}
          className={`border-2 border-dashed rounded-xl p-8 sm:p-10 text-center transition-colors ${
            dragging ? 'border-[#174B3A] bg-[#E3EAE3]/60' : 'border-[#D9E1DA] hover:border-[#2E8060] bg-[#F5F2EA]/40'
          }`}
        >
          <div className="w-12 h-12 rounded-xl bg-[#E3EAE3] text-[#174B3A] flex items-center justify-center mx-auto mb-3">
            {files.length > 0 ? <FileSpreadsheet className="w-6 h-6" /> : <UploadCloud className="w-6 h-6" />}
          </div>
          {files.length === 1 ? (
            <div>
              <div className="text-sm font-semibold text-[#25352D]">{files[0].name}</div>
              <div className="text-xs text-[#5B6A62] mt-1">
                {(files[0].size / 1024).toFixed(1)} KB ready for instant analysis
              </div>
            </div>
          ) : files.length > 1 ? (
            <div>
              <div className="text-sm font-semibold text-[#174B3A]">
                {files.length} datasets queued — Analysis Mode Selection will appear after upload
              </div>
              <div className="text-xs text-[#5B6A62] mt-1">
                Choose Separate Dashboards (Option A) or Combined JOIN/UNION (Option B) next
              </div>
            </div>
          ) : (
            <div>
              <div className="text-sm font-medium text-[#25352D]">Drag &amp; drop one or multiple datasets here</div>
              <div className="text-xs text-[#5B6A62] mt-1">Supports CSV, XLSX, XLS, JSON up to 50 MB each</div>
            </div>
          )}

          <label className="inline-block mt-4 px-4 py-2 rounded-lg bg-white border border-[#D9E1DA] text-xs font-semibold text-[#25352D] hover:bg-[#E3EAE3] cursor-pointer">
            {files.length > 0 ? 'Add More Files' : 'Browse Files'}
            <input
              type="file"
              multiple
              accept=".csv,.xlsx,.xls,.json"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  addSelectedFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
          </label>
        </div>

        {/* Queued Files List (when 1+ files selected) */}
        {files.length > 0 && (
          <div className="space-y-2">
            {files.map((f, idx) => (
              <div
                key={`${f.name}-${f.size}`}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#F5F2EA] border border-[#D9E1DA] text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#174B3A] shrink-0" />
                  <span className="font-medium text-[#25352D] truncate">{f.name}</span>
                  <span className="text-[#5B6A62] shrink-0">({(f.size / 1024).toFixed(1)} KB)</span>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${f.name}`}
                  onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-1 rounded text-[#5B6A62] hover:text-[#8C2F2A] hover:bg-[#F2DFDC]"
                >
                  {files.length > 1 ? <Trash2 className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                </button>
              </div>
            ))}
          </div>
        )}

        {files.length <= 1 && (
          <div>
            <label className="block text-xs font-medium text-[#35483D] mb-1.5">Dataset Display Name (Optional)</label>
            <input
              value={singleName}
              onChange={(e) => setSingleName(e.target.value)}
              placeholder="e.g. Q4 Regional Sales Performance"
              className="w-full px-3.5 py-2 text-sm border border-[#D9E1DA] bg-white rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2E8060]/25 focus:border-[#174B3A]"
            />
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-[#F2DFDC] border border-[#DFB4AE] text-xs text-[#8C2F2A]">{error}</div>
        )}

        <button
          type="submit"
          disabled={files.length === 0 || uploading}
          className="btn-forest w-full py-2.5 text-sm disabled:opacity-50 transition-colors"
        >
          {uploading
            ? files.length > 1
              ? `Uploading ${files.length} Datasets...`
              : 'Uploading & Launching AI Agents...'
            : files.length > 1
              ? `Upload ${files.length} Datasets & Choose Analysis Mode`
              : 'Start Autonomous 4-Agent Analysis'}
        </button>
      </form>

      <div className="card-surface p-5">
        <div className="text-xs font-semibold text-[#5B6A62] uppercase tracking-wider mb-3">
          What Happens Automatically
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[#48574E]">
          {[
            '1. Schema & Domain Understanding',
            '2. Non-destructive Data Cleaning',
            '3. Feature Engineering & Scaling',
            '4. Exploratory Data Analysis',
            '5. Statistical Hypothesis Testing',
            '6. Dynamic Chart Selection',
            '7. Executive Insights, PDF & Excel',
          ].map((step) => (
            <div key={step} className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#2E8060] shrink-0" />
              <span>{step}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
