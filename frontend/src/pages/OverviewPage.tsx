import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Columns3,
  Copy,
  Database,
  Download,
  GitMerge,
  Layers,
  Lightbulb,
  MessageSquareText,
  PieChart,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UploadCloud,
} from 'lucide-react';
import { CorrelationHeatmap } from '../components/CorrelationHeatmap';
import { DataExplorer } from '../components/DataExplorer';
import { DynamicChart } from '../components/DynamicChart';
import { KpiCard } from '../components/KpiCard';
import { api } from '../lib/api';
import { useTheme } from '../lib/theme';
import type { AnalysisDashboard, AnalysisSummary, User } from '../types';

interface OverviewPageProps {
  analysis: AnalysisDashboard | null;
  analyses?: AnalysisSummary[];
  multiWorkspaces?: any[];
  user?: User | null;
  onSelectAnalysis?: (id: string) => void;
  onOpenMultiWorkspace?: (workspaceId: string) => void;
  onGoUpload: () => void;
  onOpenChat: () => void;
  onGoDashboards?: () => void;
  onGoStudio?: () => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  analysis,
  analyses = [],
  multiWorkspaces = [],
  user,
  onSelectAnalysis,
  onOpenMultiWorkspace,
  onGoUpload,
  onOpenChat,
  onGoDashboards,
  onGoStudio,
}) => {
  const { profile } = useTheme();
  const [section, setSection] = useState<'insights' | 'charts' | 'quality' | 'explorer'>('insights');

  const workspaceStats = useMemo(() => {
    const completed = analyses.filter((a) => a.status === 'completed');
    const avgQuality =
      completed.length > 0
        ? Math.round((completed.reduce((s, a) => s + (a.data_quality_score || 0), 0) / completed.length) * 10) / 10
        : null;
    return {
      total: analyses.length,
      completedCount: completed.length,
      avgQuality,
      recent: analyses.slice(0, 4),
    };
  }, [analyses]);

  const greetingName = user?.full_name?.trim() || user?.email?.split('@')[0] || 'Analyst';

  if (!analysis) {
    return (
      <div className="space-y-6 ra-page-enter max-w-4xl mx-auto mt-4">
        <div
          className="rounded-2xl p-8 text-white shadow-editorial-lg space-y-4"
          style={{ background: 'linear-gradient(135deg, #25352D 0%, #174B3A 100%)' }}
        >
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[11px] font-semibold text-[#E3EAE3]">
            <Sparkles className="w-3.5 h-3.5 text-[#D8A76A]" />
            Intelligent Workspace Home
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            Welcome back, {greetingName}
          </h1>
          <p className="text-sm text-[#C7D8C5] max-w-xl leading-relaxed">
            Upload any CSV, Excel, or JSON dataset to launch the 4 autonomous AI agents — automatic cleaning,
            statistical verification, Ready Dash visuals, and executive PDF/Excel reports.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onGoUpload}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D8A76A] text-[#252923] text-xs font-bold hover:bg-[#E4B87E] transition-colors"
            >
              <UploadCloud className="w-4 h-4" />
              Upload Your First Dataset
            </button>
            <button
              type="button"
              onClick={onOpenChat}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-white/25 bg-white/10 text-white text-xs font-semibold hover:bg-white/20 transition-colors"
            >
              <MessageSquareText className="w-4 h-4" />
              Open AI Analyst
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              title: '1. Upload & Audit',
              desc: 'Non-destructive cleaning tracks nulls, duplicates, and IQR outliers while keeping your original file intact.',
            },
            {
              title: '2. Explore & Visualize',
              desc: 'Build custom Ready Dash layouts with slicers, DAX formulas, What-If simulations, and dataset comparisons.',
            },
            {
              title: '3. Ask & Export',
              desc: 'Query your cleaned dataset in plain English and export audit-validated 10-page PDF & Excel reports.',
            },
          ].map((card) => (
            <div key={card.title} className="card-surface p-5 space-y-1.5">
              <div className="font-display text-sm font-bold text-[#174B3A]">{card.title}</div>
              <p className="text-xs text-[#48574E] leading-relaxed">{card.desc}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const { kpis, insights, visualization, cleaning, agents } = analysis;
  const missingByCol: [string, number][] = Object.entries(cleaning?.missing_by_column || {});
  const outliersByCol: [string, number][] = Object.entries(cleaning?.outliers_detected || {});
  const actionsApplied: { action: string; columns: string[]; impact: string }[] = cleaning?.actions_applied || [];
  const rowsRemoved = Math.max(0, (cleaning?.rows_before ?? kpis.total_records) - (cleaning?.rows_after ?? kpis.cleaned_records));

  return (
    <div className="space-y-6 ra-page-enter">
      {/* Intelligent Workspace Home Strip (Real User Activity & Quick Actions) */}
      <div className="card-surface px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-[#F5F2EA]/70">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs min-w-0">
          <span className="font-display font-bold text-[#25352D]">
            Welcome back, <span className="text-[#174B3A]">{greetingName}</span>
          </span>
          <span className="text-[#5B6A62] tabular-nums">
            {workspaceStats.total} dataset{workspaceStats.total === 1 ? '' : 's'} · {workspaceStats.completedCount} completed
            {workspaceStats.avgQuality !== null ? ` · Avg Quality ${workspaceStats.avgQuality}/100` : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {workspaceStats.recent.length > 1 && onSelectAnalysis && (
            <select
              aria-label="Continue recent analysis"
              value={analysis.id}
              onChange={(e) => onSelectAnalysis(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs text-[#25352D] max-w-[180px]"
            >
              {workspaceStats.recent.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.dataset_name} ({r.data_quality_score}/100)
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={onGoUpload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#D9E1DA] hover:border-[#174B3A] text-xs font-semibold text-[#25352D]"
          >
            <UploadCloud className="w-3.5 h-3.5 text-[#174B3A]" />
            Quick Upload
          </button>
          {onGoDashboards && (
            <button
              type="button"
              onClick={onGoDashboards}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#D9E1DA] hover:border-[#174B3A] text-xs font-semibold text-[#25352D]"
            >
              <PieChart className="w-3.5 h-3.5 text-[#174B3A]" />
              Create Dashboard
            </button>
          )}
          {onGoStudio && (
            <button
              type="button"
              onClick={onGoStudio}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E3EAE3] hover:bg-[#DCE8DF] text-xs font-semibold text-[#174B3A]"
            >
              What-If &amp; Compare
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Multi-Dataset Workspace Selector (Individual vs Combined Dashboards) */}
      {(multiWorkspaces.length > 0 || analyses.length > 1) && (() => {
        const activeMultiWs = multiWorkspaces.find((ws) =>
          (ws.analyses || []).some((a: any) => a.analysis_id === analysis.id)
        ) || multiWorkspaces[0];

        return (
          <div className="card-surface p-3.5 sm:p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#25352D]">
                <Layers className="w-4 h-4 text-[#174B3A]" />
                <span>Dataset Workspace Selector</span>
                {activeMultiWs && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#E3EAE3] text-[#174B3A] uppercase">
                    Mode: {activeMultiWs.mode}
                  </span>
                )}
              </div>
              {activeMultiWs && onOpenMultiWorkspace && (
                <button
                  type="button"
                  onClick={() => onOpenMultiWorkspace(activeMultiWs.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#D9E1DA] bg-white hover:bg-[#E3EAE3] text-[11px] font-semibold text-[#174B3A]"
                >
                  <GitMerge className="w-3 h-3" />
                  Change Mode / Combine
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeMultiWs && (activeMultiWs.analyses || []).length > 0
                ? activeMultiWs.analyses.map((item: any) => {
                    const isCurrent = item.analysis_id === analysis.id;
                    return (
                      <button
                        key={item.analysis_id}
                        type="button"
                        onClick={() => onSelectAnalysis?.(item.analysis_id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          isCurrent
                            ? 'bg-[#174B3A] text-white border-[#174B3A]'
                            : 'bg-[#F5F2EA] text-[#25352D] border-[#D9E1DA] hover:bg-[#E3EAE3]'
                        }`}
                      >
                        {item.is_combined ? (
                          <GitMerge className="w-3.5 h-3.5" />
                        ) : (
                          <Database className="w-3.5 h-3.5" />
                        )}
                        <span className="truncate max-w-[200px]">{item.dataset_name}</span>
                        <span className="text-[10px] opacity-80">
                          {item.is_combined ? 'Combined' : 'Individual'}
                        </span>
                      </button>
                    );
                  })
                : analyses.slice(0, 6).map((a) => {
                    const isCurrent = a.id === analysis.id;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => onSelectAnalysis?.(a.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          isCurrent
                            ? 'bg-[#174B3A] text-white border-[#174B3A]'
                            : 'bg-[#F5F2EA] text-[#25352D] border-[#D9E1DA] hover:bg-[#E3EAE3]'
                        }`}
                      >
                        <Database className="w-3.5 h-3.5" />
                        <span className="truncate max-w-[180px]">{a.dataset_name}</span>
                      </button>
                    );
                  })}
            </div>

            {activeMultiWs && (activeMultiWs.source_datasets || []).length > 0 && (
              <div className="text-[11px] text-[#5B6A62]">
                Source datasets in workspace:{' '}
                <strong className="text-[#25352D]">
                  {activeMultiWs.source_datasets.map((s: any) => s.name).join(' · ')}
                </strong>
              </div>
            )}
          </div>
        );
      })()}

      {/* Experience Profile Guidance Strip (Presentation only) */}
      {profile === 'beginner' && (
        <div className="p-3.5 rounded-xl bg-ed-sage/75 border border-[#C8D8CC] flex items-center justify-between gap-3 text-xs">
          <span className="text-ed-ink">
            <strong className="text-ed-forest">Guided View:</strong> Start with the KPI cards below, then explore AI Insights or click <em>Ask AI Analyst</em> to ask questions in plain English.
          </span>
        </div>
      )}
      {profile === 'executive' && (
        <div className="p-3.5 rounded-xl bg-ed-surface border border-ed-border flex items-center justify-between gap-3 text-xs">
          <span className="text-ed-inkSecondary">
            <strong className="text-ed-forest">Executive Brief View:</strong> Focused on KPI attainment, risk indicators, and exportable executive PDF/Excel summaries.
          </span>
        </div>
      )}
      {/* Unified Forest Green Enterprise Dashboard Header */}
      <div
        className="rounded-2xl px-6 py-4 text-white flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-editorial"
        style={{ background: 'linear-gradient(135deg, #25352D 0%, #174B3A 100%)' }}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5 text-[#C7D8C5]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h1
                className="font-display text-xl font-bold tracking-[-0.02em] leading-snug text-white truncate max-w-md lg:max-w-xl"
                title={analysis.dataset_name}
              >
                {analysis.dataset_name}
              </h1>
              <span className="shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/15 text-[#E3EAE3] border border-white/20">
                {analysis.detected_domain}
              </span>
              <span className="shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#D8A76A]/25 text-[#F5F2EA] border border-[#D8A76A]/40 tabular-nums">
                {kpis.cleaned_records.toLocaleString()} records
              </span>
            </div>
            <p className="font-sans text-xs text-[#C7D8C5] mt-1">
              {analysis.status === 'completed'
                ? 'Ready Analyst Enterprise · All 4 autonomous agents completed successfully.'
                : `Workflow status: ${analysis.status} (${analysis.progress_percent}%)`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenChat}
            disabled={analysis.status !== 'completed'}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#F5F2EA] text-[#174B3A] text-xs font-semibold hover:bg-white disabled:opacity-50 transition-colors"
          >
            <MessageSquareText className="w-4 h-4" />
            Ask AI Analyst
          </button>
          {analysis.status === 'completed' && (
            <>
              <button
                type="button"
                onClick={() => api.downloadReport(analysis.id, 'pdf', `${analysis.dataset_name}_Report.pdf`)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/25 bg-white/12 text-white text-xs font-medium hover:bg-white/20 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                PDF
              </button>
              <button
                type="button"
                onClick={() => api.downloadReport(analysis.id, 'excel', `${analysis.dataset_name}_Report.xlsx`)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/25 bg-white/12 text-white text-xs font-medium hover:bg-white/20 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Excel
              </button>
            </>
          )}
        </div>
      </div>

      {/* Live Progress Bar when running */}
      {analysis.status !== 'completed' && (
        <div className="card-surface p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-2">
            <span>Autonomous 4-Agent Pipeline Running (Step {analysis.current_step}/4)</span>
            <span>{analysis.progress_percent}%</span>
          </div>
          <div className="w-full h-2.5 rounded-full overflow-hidden border border-[#C8D8CC]" style={{ backgroundColor: '#FDFDFC' }}>
            <div
              className="h-full rounded-full transition-all duration-500 ease-out animate-pulse"
              style={{
                width: `${Math.max(0, Math.min(100, analysis.progress_percent))}%`,
                background: 'linear-gradient(90deg, #174B3A 0%, #2E8060 100%)',
              }}
            />
          </div>
        </div>
      )}

      {/* KPI Cards (auto-fits cleanly when AI Analyst drawer opens or viewport narrows) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(168px,1fr))] gap-4">
        <KpiCard
          label="Total Records"
          value={kpis.total_records.toLocaleString()}
          subtext={`${kpis.cleaned_records.toLocaleString()} cleaned`}
          icon={<Database className="w-4 h-4" />}
          accent="blue"
        />
        <KpiCard
          label="Total Columns"
          value={kpis.total_columns}
          subtext="Schema profiled"
          icon={<Columns3 className="w-4 h-4" />}
          accent="indigo"
        />
        <KpiCard
          label="Missing Values"
          value={kpis.missing_values.toLocaleString()}
          subtext={
            (cleaning?.total_missing_after ?? 0) === 0
              ? `${(cleaning?.cells_imputed ?? kpis.missing_values).toLocaleString()} imputed · 0 remaining`
              : `${(cleaning?.cells_imputed ?? 0).toLocaleString()} imputed · ${(cleaning?.total_missing_after ?? 0).toLocaleString()} remaining`
          }
          icon={<AlertTriangle className="w-4 h-4" />}
          accent="amber"
        />
        <KpiCard
          label="Duplicates"
          value={kpis.duplicate_records.toLocaleString()}
          subtext="Deduplicated"
          icon={<Copy className="w-4 h-4" />}
          accent="rose"
        />
        <KpiCard
          label="Quality Score"
          value={`${kpis.data_quality_score}/100`}
          subtext="Automated audit"
          icon={<ShieldCheck className="w-4 h-4" />}
          accent="emerald"
        />
        <KpiCard
          label="Status"
          value={kpis.completion_status.toUpperCase()}
          subtext={`${analysis.progress_percent}% complete`}
          icon={<CheckCircle2 className="w-4 h-4" />}
          accent="slate"
        />
      </div>

      {/* Overview Section Tabs (keeps Overview clean and scannable) */}
      <div className="inline-flex flex-wrap gap-1.5 p-1 rounded-xl bg-ed-surface border border-ed-border" role="tablist" aria-label="Overview sections">
        {[
          { id: 'insights', label: 'Summary & Insights' },
          { id: 'charts', label: 'Visualizations' },
          { id: 'quality', label: 'Data Quality & Logs' },
          { id: 'explorer', label: 'Data Explorer' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={section === t.id}
            onClick={() => setSection(t.id as any)}
            className={`ra-tab-item px-3.5 py-2 text-xs ${section === t.id ? 'ra-tab-item-active' : ''}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Executive Summary & AI Insights */}
      {section === 'insights' && insights && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="card-surface p-5 lg:col-span-2 space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600" />
              <h2 className="text-sm font-semibold text-slate-900">Executive Summary & Key Findings</h2>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed bg-slate-50 p-3.5 rounded-lg border border-slate-200/70">
              {insights.executive_summary}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {insights.key_findings.map((f, idx) => (
                <div key={idx} className="p-3.5 rounded-lg border border-slate-200/80 bg-white">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <TrendingUp className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    {f.title}
                  </div>
                  <p className="text-xs text-slate-600 mt-1">{f.detail}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="card-surface p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-amber-500" />
              <h2 className="text-sm font-semibold text-slate-900">Actionable Recommendations</h2>
            </div>
            <div className="space-y-3">
              {insights.recommendations.map((rec, idx) => (
                <div key={idx} className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">{rec.title}</span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                      {rec.priority}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">{rec.action}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Dynamic Visualizations */}
      {section === 'charts' && visualization?.charts && visualization.charts.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {visualization.charts.map((chart) => (
            <DynamicChart key={chart.id} spec={chart} />
          ))}
        </div>
      )}

      {/* Correlation Heatmap */}
      {section === 'charts' && visualization?.correlation_heatmap && (
        <CorrelationHeatmap
          columns={visualization.correlation_heatmap.columns}
          matrix={visualization.correlation_heatmap.matrix}
        />
      )}

      {/* Data Quality Audit, Cleaning Breakdown & Agent Execution Logs */}
      {section === 'quality' && cleaning && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Original vs Cleaned + Data Quality Score Calculation */}
          <div className="card-surface p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Original vs. Cleaned &amp; Data Quality Calculation</h2>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
                <div className="text-[11px] text-slate-500">Original Records</div>
                <div className="text-lg font-bold text-slate-900">{(cleaning.rows_before ?? kpis.total_records).toLocaleString()}</div>
              </div>
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200/70">
                <div className="text-[11px] text-emerald-700">Cleaned Records</div>
                <div className="text-lg font-bold text-emerald-800">{(cleaning.rows_after ?? kpis.cleaned_records).toLocaleString()}</div>
              </div>
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200/70">
                <div className="text-[11px] text-rose-700">Duplicates Removed</div>
                <div className="text-lg font-bold text-rose-800">{rowsRemoved.toLocaleString()}</div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200/70">
                <div className="text-[11px] text-amber-800">Missing Detected</div>
                <div className="text-base font-bold text-amber-900">{(cleaning.total_missing_before ?? 0).toLocaleString()}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-blue-50/70 border border-blue-200/70">
                <div className="text-[11px] text-blue-800">Cells Imputed</div>
                <div className="text-base font-bold text-blue-900">{(cleaning.cells_imputed ?? 0).toLocaleString()}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
                <div className="text-[11px] text-slate-600">Missing Remaining</div>
                <div className="text-base font-bold text-slate-900">{(cleaning.total_missing_after ?? 0).toLocaleString()}</div>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-blue-50/60 border border-blue-200/70 space-y-1.5 text-xs">
              <div className="font-semibold text-blue-900">
                Data Quality Score Formula: {cleaning.data_quality_score}/100
              </div>
              <div className="text-blue-800 font-mono text-[11px]">
                Score = clamp(100 − (Missing% × 1.8) − (Duplicate% × 1.5) − (Outlier% × 0.8), 0, 100)
              </div>
              <div className="text-[11px] text-slate-700 font-mono">
                Penalties: Missing -{((cleaning.missing_percent ?? 0) * 1.8).toFixed(2)} | Duplicates -{((cleaning.duplicate_percent ?? 0) * 1.5).toFixed(2)} | Outliers -{((cleaning.outlier_percent ?? 0) * 0.8).toFixed(2)}
              </div>
              <div className="text-[11px] text-slate-500 italic">
                Methodology Note: Data Quality measures structural completeness, uniqueness, and statistical outlier spread — it does not independently verify real-world factual accuracy against external source-of-truth systems.
              </div>
              <div className="text-slate-600">
                Missing: {cleaning.missing_percent ?? 0}% ({(cleaning.total_missing_before ?? 0).toLocaleString()} → {(cleaning.total_missing_after ?? 0).toLocaleString()} remaining; {(cleaning.cells_imputed ?? 0).toLocaleString()} imputed) •
                Duplicates Removed: {(cleaning.duplicate_count ?? 0).toLocaleString()} ({(cleaning.exact_duplicates_raw ?? 0).toLocaleString()} exact + {(cleaning.normalized_duplicates_additional ?? 0).toLocaleString()} after normalization) •
                Invalid Removed: {(cleaning.invalid_records_removed ?? 0).toLocaleString()} •
                Outliers Flagged (Retained): {(cleaning.total_outliers ?? 0).toLocaleString()}
              </div>
              {cleaning.audit_log?.length > 0 && (
                <div className="pt-2 border-t border-blue-200/60 space-y-1">
                  <div className="font-semibold text-blue-900">Detailed Cleaning Audit Log</div>
                  {cleaning.audit_log.map((entry: any, i: number) => (
                    <div key={i} className="text-[11px] text-slate-700">
                      • <b>{entry.operation}</b> ({entry.affected_records} affected, {entry.records_removed} removed): {entry.notes}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Missing Values by Column & Outliers / Treatment */}
          <div className="card-surface p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Missing Values by Column &amp; Outlier Treatment</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <div className="font-semibold text-slate-700 mb-2">Missing Values Handled</div>
                {missingByCol.length === 0 ? (
                  <div className="text-slate-400">No missing values detected.</div>
                ) : (
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {missingByCol.map(([col, cnt]) => (
                      <div key={col} className="flex items-center justify-between px-2.5 py-1.5 rounded bg-slate-50 border border-slate-200/60">
                        <span className="font-medium text-slate-700 truncate">{col}</span>
                        <span className="font-mono text-amber-700 font-semibold">{cnt} imputed</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="font-semibold text-slate-700 mb-2">Outliers Detected (IQR)</div>
                {outliersByCol.length === 0 ? (
                  <div className="text-slate-400">No IQR outliers detected.</div>
                ) : (
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {outliersByCol.map(([col, cnt]) => (
                      <div key={col} className="flex items-center justify-between px-2.5 py-1.5 rounded bg-slate-50 border border-slate-200/60">
                        <span className="font-medium text-slate-700 truncate">{col}</span>
                        <span className="font-mono text-rose-700 font-semibold">{cnt} flagged</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {actionsApplied.length > 0 && (
              <div className="pt-2 border-t border-slate-100">
                <div className="text-xs font-semibold text-slate-700 mb-1.5">Treatment Applied</div>
                <ul className="space-y-1 text-xs text-slate-600">
                  {actionsApplied.map((a, i) => (
                    <li key={i}>
                      <span className="font-medium text-slate-800">{a.action}:</span> {a.impact}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Agent Execution Logs Summary */}
      {section === 'quality' && agents && agents.length > 0 && (
        <div className="card-surface p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Agent Execution Logs (4-Agent Consolidated Pipeline)</h2>
          <div className="overflow-x-auto border border-slate-200/80 rounded-lg">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Step</th>
                  <th className="px-3 py-2">Agent</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Duration</th>
                  <th className="px-3 py-2">Output Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {agents.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 font-mono text-slate-500">#{a.step_number}</td>
                    <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">{a.agent_name}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`px-2 py-0.5 rounded-full font-medium capitalize ${
                          a.status === 'completed'
                            ? 'bg-emerald-50 text-emerald-700'
                            : a.status === 'failed'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-blue-50 text-blue-700'
                        }`}
                      >
                        {a.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-600">{a.duration_seconds.toFixed(2)}s</td>
                    <td className="px-3 py-2 text-slate-600">{a.summary || a.current_task}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Data Explorer */}
      {section === 'explorer' && <DataExplorer datasetId={analysis.dataset_id} />}
    </div>
  );
};
