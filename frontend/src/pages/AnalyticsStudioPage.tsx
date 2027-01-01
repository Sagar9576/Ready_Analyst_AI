import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  GitCompare,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';
import { EDITORIAL_CHART_THEME } from '../lib/theme';
import type { AnalysisDashboard, AnalysisSummary } from '../types';

interface AnalyticsStudioPageProps {
  analysis: AnalysisDashboard | null;
  analyses: AnalysisSummary[];
  onGoUpload: () => void;
}

export const AnalyticsStudioPage: React.FC<AnalyticsStudioPageProps> = ({
  analysis,
  analyses,
  onGoUpload,
}) => {
  const ct = EDITORIAL_CHART_THEME;
  const [tab, setTab] = useState<'whatif' | 'story' | 'compare'>('whatif');

  // What-If assumptions (clearly simulated against actual baseline)
  const [volumePct, setVolumePct] = useState(10);
  const [pricePct, setPricePct] = useState(5);
  const [costCutPct, setCostCutPct] = useState(4);
  const [copiedStory, setCopiedStory] = useState(false);

  // Dataset comparison state
  const [leftId, setLeftId] = useState<string>(analyses[0]?.id || '');
  const [rightId, setRightId] = useState<string>(analyses[1]?.id || '');
  const [compareData, setCompareData] = useState<any | null>(null);
  const [comparing, setComparing] = useState(false);

  // Extract real numeric summary from active dataset EDA
  const baselineMetric = useMemo(() => {
    const desc = analysis?.eda?.descriptive_stats || {};
    const entries = Object.entries(desc) as [string, any][];
    if (entries.length === 0) return null;
    const preferred =
      entries.find(([k]) => /rev|sales|amount|profit|income|value/i.test(k)) || entries[0];
    const [colName, stats] = preferred;
    const mean = Number(stats?.mean ?? 0);
    const count = Number(stats?.count ?? analysis?.kpis?.cleaned_records ?? 0);
    const total = mean * count;
    return { colName, mean, count, total };
  }, [analysis]);

  const simulated = useMemo(() => {
    if (!baselineMetric) return null;
    const volFactor = 1 + volumePct / 100;
    const priceFactor = 1 + pricePct / 100;
    const projectedTotal = baselineMetric.total * volFactor * priceFactor;
    const baseMargin = baselineMetric.total * 0.25;
    const projectedMargin = baseMargin * volFactor * (1 + pricePct / 100 + costCutPct / 100);
    const deltaPct = baselineMetric.total > 0 ? ((projectedTotal - baselineMetric.total) / baselineMetric.total) * 100 : 0;
    return {
      projectedTotal,
      baseMargin,
      projectedMargin,
      deltaPct,
      chart: [
        { name: 'Total Metric', Actual: Math.round(baselineMetric.total), Simulated: Math.round(projectedTotal) },
        { name: 'Est. Margin (25% base)', Actual: Math.round(baseMargin), Simulated: Math.round(projectedMargin) },
      ],
    };
  }, [baselineMetric, volumePct, pricePct, costCutPct]);

  const storyPoints = useMemo(() => {
    if (!analysis) return [];
    const items: { label: string; title: string; detail: string }[] = [];
    if (analysis.insights?.executive_summary) {
      items.push({
        label: 'Executive Narrative',
        title: `${analysis.dataset_name} (${analysis.detected_domain})`,
        detail: analysis.insights.executive_summary,
      });
    }
    const corrs = analysis.statistical?.correlations || [];
    if (corrs.length > 0) {
      const top = corrs[0];
      items.push({
        label: 'Primary Statistical Driver',
        title: `${top.col1 || top.column_a} ↔ ${top.col2 || top.column_b}`,
        detail: `Correlation r = ${Number(top.pearson_r ?? top.correlation ?? 0).toFixed(3)} (p = ${Number(top.p_value ?? 0).toFixed(4)}). Use this verified driver to prioritize operational levers.`,
      });
    }
    const findings = analysis.insights?.key_findings || [];
    findings.slice(0, 3).forEach((f: any, idx: number) => {
      items.push({
        label: `Key Finding ${idx + 1}`,
        title: f.title || 'Analytical Finding',
        detail: f.detail || '',
      });
    });
    return items;
  }, [analysis]);

  const handleCopyStory = async () => {
    const text = storyPoints.map((s) => `## ${s.label}: ${s.title}\n${s.detail}`).join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedStory(true);
      window.setTimeout(() => setCopiedStory(false), 2000);
    } catch {
      // ignore
    }
  };

  const runCompare = async () => {
    if (!leftId || !rightId || leftId === rightId) return;
    setComparing(true);
    try {
      const res = await api.compareAnalyses(leftId, rightId);
      setCompareData(res);
    } catch {
      setCompareData(null);
    } finally {
      setComparing(false);
    }
  };

  if (!analysis) {
    return (
      <div className="card-surface p-8 text-center max-w-xl mx-auto mt-8 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#25352D]">Advanced Analytics Studio</h2>
        <p className="text-xs text-[#5B6A62]">
          Upload and analyze a dataset first to unlock What-If simulations, automated Data Storytelling, and Dataset Comparison.
        </p>
        <button type="button" onClick={onGoUpload} className="btn-forest px-4 py-2 text-xs">
          Upload Dataset
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 ra-page-enter min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-mono font-bold uppercase tracking-[0.16em] text-[#174B3A]">
            Modular Analytics Suite
          </div>
          <h1 className="ra-page-title mt-0.5">Advanced Analytics Studio</h1>
          <p className="text-xs sm:text-sm text-[#5B6A62] mt-1">
            Simulate What-If scenarios, generate executive Data Storytelling, and compare datasets side-by-side.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'whatif', label: 'What-If Simulator', icon: SlidersHorizontal },
            { id: 'story', label: 'Data Storytelling', icon: BookOpen },
            { id: 'compare', label: 'Dataset Comparison', icon: GitCompare },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as any)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                  tab === t.id
                    ? 'bg-[#174B3A] text-white border-[#174B3A]'
                    : 'bg-white text-[#35483D] border-[#D9E1DA] hover:bg-[#E3EAE3]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* A. WHAT-IF SIMULATOR */}
      {tab === 'whatif' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 card-surface p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="font-display text-sm font-bold text-[#25352D]">Scenario Assumptions</div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#F0E3CC] text-[#7A5218]">
                Simulated · Data Unchanged
              </span>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs font-semibold text-[#25352D] mb-1">
                  <span>Volume / Demand Change</span>
                  <span className="font-mono text-[#174B3A]">{volumePct >= 0 ? `+${volumePct}%` : `${volumePct}%`}</span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={60}
                  value={volumePct}
                  onChange={(e) => setVolumePct(Number(e.target.value))}
                  className="w-full accent-[#174B3A]"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-[#25352D] mb-1">
                  <span>Unit Price / Yield Shift</span>
                  <span className="font-mono text-[#174B3A]">{pricePct >= 0 ? `+${pricePct}%` : `${pricePct}%`}</span>
                </div>
                <input
                  type="range"
                  min={-25}
                  max={40}
                  value={pricePct}
                  onChange={(e) => setPricePct(Number(e.target.value))}
                  className="w-full accent-[#174B3A]"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-[#25352D] mb-1">
                  <span>Operating Cost Efficiency</span>
                  <span className="font-mono text-[#174B3A]">+{costCutPct}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={25}
                  value={costCutPct}
                  onChange={(e) => setCostCutPct(Number(e.target.value))}
                  className="w-full accent-[#174B3A]"
                />
              </div>
            </div>

            <p className="text-[11px] text-[#5B6A62] leading-relaxed border-t border-[#D9E1DA] pt-3">
              Baseline anchored directly to actual column{' '}
              <strong className="font-mono text-[#25352D]">{baselineMetric?.colName || 'N/A'}</strong> from{' '}
              <strong>{analysis.dataset_name}</strong>.
            </p>
          </div>

          <div className="lg:col-span-7 card-surface p-6 space-y-5">
            {baselineMetric && simulated ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-4 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA]">
                    <div className="ra-meta">Actual Baseline</div>
                    <div className="font-display text-xl font-bold text-[#25352D] mt-1 tabular-nums">
                      {Math.round(baselineMetric.total).toLocaleString()}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#E3EAE3] border border-[#C7D8C5]">
                    <div className="ra-meta">Simulated Outcome</div>
                    <div className="font-display text-xl font-bold text-[#174B3A] mt-1 tabular-nums">
                      {Math.round(simulated.projectedTotal).toLocaleString()}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-white border border-[#D9E1DA]">
                    <div className="ra-meta">Projected Lift</div>
                    <div className="font-display text-xl font-bold text-[#2E8060] mt-1 tabular-nums">
                      {simulated.deltaPct >= 0 ? '+' : ''}
                      {simulated.deltaPct.toFixed(1)}%
                    </div>
                  </div>
                </div>

                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={simulated.chart} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: ct.tick }} />
                      <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
                      <Tooltip />
                      <Bar dataKey="Actual" fill="#4D8B72" radius={[5, 5, 0, 0]} />
                      <Bar dataKey="Simulated" fill="#174B3A" radius={[5, 5, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </>
            ) : (
              <div className="text-xs text-[#5B6A62]">No numeric measure found in this dataset for What-If simulation.</div>
            )}
          </div>
        </div>
      )}

      {/* B. AUTOMATED DATA STORYTELLING */}
      {tab === 'story' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-display text-sm font-bold text-[#25352D]">
              <Sparkles className="w-4 h-4 text-[#174B3A]" />
              Grounded Executive Data Story · {analysis.dataset_name}
            </div>
            <button
              type="button"
              onClick={handleCopyStory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-white hover:bg-[#E3EAE3] text-xs font-semibold text-[#25352D]"
            >
              {copiedStory ? <Check className="w-3.5 h-3.5 text-[#26845A]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedStory ? 'Copied Brief' : 'Copy Executive Story'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {storyPoints.map((s, idx) => (
              <div key={idx} className="card-surface p-5 space-y-2">
                <div className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-[#174B3A]">
                  {s.label}
                </div>
                <div className="font-display text-base font-bold text-[#25352D] flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#2E8060] shrink-0" />
                  {s.title}
                </div>
                <p className="text-xs sm:text-sm text-[#48574E] leading-relaxed">{s.detail}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* C. DATASET COMPARISON */}
      {tab === 'compare' && (
        <div className="card-surface p-6 space-y-5">
          {analyses.length < 2 ? (
            <div className="text-xs text-[#5B6A62]">
              Upload at least two datasets (or duplicate an existing session in History) to compare schemas and metrics.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <select
                  aria-label="First dataset"
                  value={leftId}
                  onChange={(e) => setLeftId(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs text-[#25352D]"
                >
                  {analyses.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.dataset_name} ({a.data_quality_score}/100)
                    </option>
                  ))}
                </select>
                <span className="text-xs font-mono text-[#5B6A62]">vs.</span>
                <select
                  aria-label="Second dataset"
                  value={rightId}
                  onChange={(e) => setRightId(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-[#D9E1DA] bg-white text-xs text-[#25352D]"
                >
                  {analyses.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.dataset_name} ({a.data_quality_score}/100)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={runCompare}
                  disabled={!leftId || !rightId || leftId === rightId || comparing}
                  className="btn-forest px-4 py-2 text-xs disabled:opacity-50"
                >
                  {comparing ? 'Comparing...' : 'Run Comparison'}
                </button>
              </div>

              {compareData && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-[#D9E1DA]">
                  <div className="p-4 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA] space-y-1">
                    <div className="ra-meta">Records &amp; Columns</div>
                    <div className="font-display text-lg font-bold text-[#25352D] tabular-nums">
                      {compareData.deltas.rows_delta >= 0 ? '+' : ''}
                      {compareData.deltas.rows_delta.toLocaleString()} rows
                    </div>
                    <div className="text-xs text-[#48574E]">
                      {compareData.left.rows} → {compareData.right.rows} records
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA] space-y-1">
                    <div className="ra-meta">Quality Score Shift</div>
                    <div className="font-display text-lg font-bold text-[#174B3A] tabular-nums">
                      {compareData.deltas.quality_score_delta >= 0 ? '+' : ''}
                      {compareData.deltas.quality_score_delta} pts
                    </div>
                    <div className="text-xs text-[#48574E]">
                      {compareData.left.quality_score}/100 → {compareData.right.quality_score}/100
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA] space-y-1">
                    <div className="ra-meta">Schema Diff</div>
                    <div className="text-xs text-[#25352D]">
                      Common: <strong>{compareData.schema_diff.common_columns.length}</strong> · Added:{' '}
                      <strong>{compareData.schema_diff.added_in_right.length}</strong> · Removed:{' '}
                      <strong>{compareData.schema_diff.removed_from_left.length}</strong>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
