import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Calculator,
  Copy,
  Download,
  GitBranch,
  Image as ImageIcon,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Moon,
  Pencil,
  Plus,
  Printer,
  Save,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import { DashboardEditor } from '../components/DashboardEditor';
import { DynamicChart } from '../components/DynamicChart';
import { ExecutiveDashboardView } from '../components/ExecutiveDashboardView';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, isAbortError } from '../lib/api';
import { READY_ANALYST_DASHBOARD_THEME } from '../lib/theme';
import type { AnalysisDashboard } from '../types';

interface BrandTheme {
  mode: 'light' | 'dark';
  primary: string;
  secondary: string;
  accent: string;
  softBg: string;
  palette: string[];
}

interface VisualConfig {
  id: string;
  title: string;
  type: 'bar' | 'horizontal_bar' | 'line' | 'area' | 'pie' | 'donut' | 'radar' | 'table';
  dimension: string;
  measure: string;
  agg: 'sum' | 'mean' | 'count' | 'min' | 'max';
  span: 1 | 2;
}

const DEFAULT_THEME: BrandTheme = { ...READY_ANALYST_DASHBOARD_THEME };

interface VisualCardProps {
  visual: VisualConfig;
  data: any[];
  isDark: boolean;
  theme: BrandTheme;
  isEditing: boolean;
  queryLoading: boolean;
  catCols: string[];
  numCols: string[];
  onToggleEdit: (id: string) => void;
  onToggleSpan: (id: string) => void;
  onDuplicate: (visual: VisualConfig) => void;
  onRemove: (id: string) => void;
  onUpdate: (id: string, patch: Partial<VisualConfig>) => void;
  onDrillClick: (visual: VisualConfig, clickedName: string) => void;
}

const DashboardVisualCard: React.FC<VisualCardProps> = React.memo(({
  visual: v,
  data: vData,
  isDark,
  theme,
  isEditing,
  queryLoading,
  catCols,
  numCols,
  onToggleEdit,
  onToggleSpan,
  onDuplicate,
  onRemove,
  onUpdate,
  onDrillClick,
}) => (
  <div
    className={`p-4 rounded-xl border transition-colors ${v.span === 2 ? 'lg:col-span-2' : ''} ${
      isDark
        ? 'bg-[#252E29] border-[#34423B] text-[#F5F2EA]'
        : 'bg-white border-[#D9E1DA] text-[#25352D] shadow-editorial'
    }`}
  >
    <div className="flex items-center justify-between gap-2 mb-3">
      <div className="min-w-0">
        <h3 className="font-display text-sm font-semibold truncate">{v.title}</h3>
        <p className={`text-[11px] truncate ${isDark ? 'text-[#C7D8C5]' : 'text-[#5B6A62]'}`}>
          Click any bar/slice to drill down • {v.agg.toUpperCase()}({v.measure}) by {v.dimension}
        </p>
      </div>
      <div className="flex items-center gap-1 print:hidden shrink-0">
        <button
          type="button"
          onClick={() => onToggleEdit(v.id)}
          className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
            isEditing
              ? 'bg-[#174B3A] text-white border-[#174B3A]'
              : isDark
              ? 'border-[#384740] text-[#E3EAE3] hover:bg-white/10'
              : 'border-[#D9E1DA] text-[#35483D] hover:bg-[#E3EAE3]'
          }`}
        >
          {isEditing ? 'Done' : 'Edit'}
        </button>
        <button
          type="button"
          onClick={() => onToggleSpan(v.id)}
          title="Expand / Collapse"
          aria-label="Toggle chart width"
          className="p-1.5 rounded-md hover:bg-[#E3EAE3]/60 transition-colors"
        >
          {v.span === 1 ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => onDuplicate(v)}
          title="Duplicate chart"
          aria-label="Duplicate chart"
          className="p-1.5 rounded-md hover:bg-[#E3EAE3]/60 transition-colors"
        >
          <Copy className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onRemove(v.id)}
          title="Remove chart"
          aria-label="Remove chart"
          className="p-1.5 rounded-md text-[#A3423C] hover:bg-[#C65C55]/15 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    {isEditing && (
      <div className="mb-3 p-3 rounded-lg bg-slate-500/10 grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
        <input
          value={v.title}
          onChange={(e) => onUpdate(v.id, { title: e.target.value })}
          className="px-2 py-1 rounded border text-slate-900"
          placeholder="Title"
        />
        <select
          value={v.type}
          onChange={(e) => onUpdate(v.id, { type: e.target.value as VisualConfig['type'] })}
          className="px-2 py-1 rounded border text-slate-900"
        >
          <option value="bar">Bar</option>
          <option value="horizontal_bar">Horizontal Bar</option>
          <option value="line">Line</option>
          <option value="area">Area</option>
          <option value="pie">Pie</option>
          <option value="donut">Donut</option>
          <option value="radar">Radar</option>
          <option value="table">Table</option>
        </select>
        <select
          value={v.dimension}
          onChange={(e) => onUpdate(v.id, { dimension: e.target.value })}
          className="px-2 py-1 rounded border text-slate-900"
        >
          {catCols.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          value={v.measure}
          onChange={(e) => onUpdate(v.id, { measure: e.target.value })}
          className="px-2 py-1 rounded border text-slate-900"
        >
          {numCols.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          value={v.agg}
          onChange={(e) => onUpdate(v.id, { agg: e.target.value as VisualConfig['agg'] })}
          className="px-2 py-1 rounded border text-slate-900"
        >
          <option value="sum">SUM</option>
          <option value="mean">AVG</option>
          <option value="count">COUNT</option>
          <option value="min">MIN</option>
          <option value="max">MAX</option>
        </select>
      </div>
    )}

    {queryLoading && vData.length === 0 ? (
      <div className="h-60 rounded-lg skeleton-shimmer flex items-center justify-center text-xs text-[#5B6A62]">
        Loading visual data...
      </div>
    ) : vData.length === 0 ? (
      <div className="h-60 rounded-lg border border-dashed border-[#D9E1DA] flex items-center justify-center text-xs text-[#5B6A62] px-4 text-center">
        No matching data for this visual under current filters.
      </div>
    ) : v.type === 'table' ? (
      <div className="max-h-60 overflow-y-auto text-xs">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200/50">
              <th className="py-1.5">{v.dimension}</th>
              <th className="py-1.5 text-right">{v.measure}</th>
            </tr>
          </thead>
          <tbody>
            {vData.map((r, i) => (
              <tr key={i} className="border-b border-slate-200/30">
                <td className="py-1.5">{r.name}</td>
                <td className="py-1.5 text-right font-mono">{Number(r.value).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : (
      <div className="h-60">
        <ResponsiveContainer width="100%" height="100%">
          {v.type === 'bar' ? (
            <BarChart data={vData}>
              <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#334155' : '#e2e8f0'} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: isDark ? '#cbd5e1' : '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: isDark ? '#cbd5e1' : '#64748b' }} />
              <Tooltip />
              <Bar
                dataKey="value"
                fill={theme.primary}
                radius={[5, 5, 0, 0]}
                onClick={(d: any) => d?.name && onDrillClick(v, d.name)}
                className="cursor-pointer"
              />
            </BarChart>
          ) : v.type === 'horizontal_bar' ? (
            <BarChart data={vData} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#334155' : '#e2e8f0'} />
              <XAxis type="number" tick={{ fontSize: 11 }} />
              <YAxis dataKey="name" type="category" width={90} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="value" fill={theme.accent} radius={[0, 5, 5, 0]} />
            </BarChart>
          ) : v.type === 'line' ? (
            <LineChart data={vData}>
              <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#334155' : '#e2e8f0'} />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Line type="monotone" dataKey="value" stroke={theme.primary} strokeWidth={2.5} />
            </LineChart>
          ) : v.type === 'area' ? (
            <AreaChart data={vData}>
              <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#334155' : '#e2e8f0'} />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Area type="monotone" dataKey="value" stroke={theme.primary} fill={theme.primary} fillOpacity={0.2} />
            </AreaChart>
          ) : v.type === 'radar' ? (
            <RadarChart data={vData}>
              <PolarGrid />
              <PolarAngleAxis dataKey="name" tick={{ fontSize: 10 }} />
              <Radar dataKey="value" stroke={theme.primary} fill={theme.primary} fillOpacity={0.35} />
              <Tooltip />
            </RadarChart>
          ) : (
            <PieChart>
              <Pie
                data={vData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={v.type === 'donut' ? 48 : 0}
                outerRadius={82}
                onClick={(d: any) => d?.name && onDrillClick(v, d.name)}
                className="cursor-pointer"
              >
                {vData.map((_, idx) => (
                  <Cell key={idx} fill={theme.palette[idx % theme.palette.length]} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          )}
        </ResponsiveContainer>
      </div>
    )}
  </div>
));

function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

function lightenHex(hex: string, factor = 0.9): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return rgbToHex(r + (255 - r) * factor, g + (255 - g) * factor, b + (255 - b) * factor);
}

function darkenHex(hex: string, factor = 0.35): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return rgbToHex(r * (1 - factor), g * (1 - factor), b * (1 - factor));
}

function extractColorsFromImage(dataUrl: string, mode: 'light' | 'dark'): Promise<BrandTheme> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve({ ...DEFAULT_THEME, mode });
      ctx.drawImage(img, 0, 0, 64, 64);
      const { data } = ctx.getImageData(0, 0, 64, 64);
      const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
        if (a < 140) continue;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        if ((max > 240 && min > 225) || max < 25) continue;
        const key = `${Math.round(r / 32) * 32},${Math.round(g / 32) * 32},${Math.round(b / 32) * 32}`;
        const cur = buckets.get(key);
        if (cur) {
          cur.r += r;
          cur.g += g;
          cur.b += b;
          cur.count += 1;
        } else {
          buckets.set(key, { r, g, b, count: 1 });
        }
      }
      const unique = Array.from(
        new Set(
          Array.from(buckets.values())
            .sort((a, b) => b.count - a.count)
            .map((c) => rgbToHex(c.r / c.count, c.g / c.count, c.b / c.count))
        )
      );
      if (unique.length === 0) return resolve({ ...DEFAULT_THEME, mode });
      const primary = unique[0];
      const accent = unique[1] || lightenHex(primary, 0.35);
      const secondary = unique[2] || darkenHex(primary, 0.45);
      resolve({
        mode,
        primary,
        secondary,
        accent,
        softBg: lightenHex(primary, 0.92),
        palette: [primary, accent, secondary, lightenHex(primary, 0.45), '#10b981', '#f59e0b'],
      });
    };
    img.onerror = () => resolve({ ...DEFAULT_THEME, mode });
    img.src = dataUrl;
  });
}

export const PowerBiStudioPage: React.FC<{ analysis: AnalysisDashboard | null }> = ({ analysis }) => {
  const [studioTab, setStudioTab] = useState<'canvas' | 'formulas' | 'model'>('canvas');
  const [isManualEditMode, setIsManualEditMode] = useState(false);
  const [companyName, setCompanyName] = useState('Ready Analyst Enterprise');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [theme, setTheme] = useState<BrandTheme>(DEFAULT_THEME);

  // Dashboard Builder & Saved Dashboards
  const [savedDashboards, setSavedDashboards] = useState<any[]>([]);
  const [activeDashboardId, setActiveDashboardId] = useState<string | null>(null);
  const [dashboardName, setDashboardName] = useState('Ready Dash Executive View');
  const [visuals, setVisuals] = useState<VisualConfig[]>([]);
  const [pinnedChartIds, setPinnedChartIds] = useState<string[]>([]);
  const [showChartLibrary, setShowChartLibrary] = useState(false);
  const [editingVisualId, setEditingVisualId] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [requirement, setRequirement] = useState('');
  const [generating, setGenerating] = useState(false);

  // Server-side Filters, Slicers & Drill-Down
  const [selectedMonth, setSelectedMonth] = useState('');
  const [catFilters, setCatFilters] = useState<Record<string, string[]>>({});
  const [numMin, setNumMin] = useState('');
  const [numMax, setNumMax] = useState('');
  const [breadcrumbs, setBreadcrumbs] = useState<{ column: string; value: string }[]>([]);
  const [visualsOwnerId, setVisualsOwnerId] = useState<string | null>(null);
  const [queryResult, setQueryResult] = useState<any>(null);
  const [queryLoading, setQueryLoading] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);

  // Request lifecycle guards (prevent overlapping requests, stale responses & infinite loading)
  const activeQueryAbortRef = useRef<AbortController | null>(null);
  const querySeqRef = useRef(0);
  const lastQueriedAnalysisRef = useRef<string | null>(null);

  // Formula Studio state (lazy-loaded when studioTab === 'formulas')
  const [measures, setMeasures] = useState<any[]>([]);
  const [measuresLoading, setMeasuresLoading] = useState(false);
  const [nlPrompt, setNlPrompt] = useState('');
  const [mName, setMName] = useState('');
  const [mExpr, setMExpr] = useState('');
  const [mFormat, setMFormat] = useState('number');
  const [mError, setMError] = useState<string | null>(null);

  // Data Modelling state (lazy-loaded when studioTab === 'model')
  const [modelSchema, setModelSchema] = useState<any>(null);
  const [schemaLoading, setSchemaLoading] = useState(false);
  const [schemaError, setSchemaError] = useState<string | null>(null);
  const [relSrcDs, setRelSrcDs] = useState('');
  const [relSrcCol, setRelSrcCol] = useState('');
  const [relTgtDs, setRelTgtDs] = useState('');
  const [relTgtCol, setRelTgtCol] = useState('');
  const [relCard, setRelCard] = useState('many_to_one');
  const [relError, setRelError] = useState<string | null>(null);

  const catCols = useMemo<string[]>(() => analysis?.understanding?.categorical_columns || [], [analysis?.id, analysis?.understanding]);
  const numCols = useMemo<string[]>(() => analysis?.understanding?.numerical_columns || [], [analysis?.id, analysis?.understanding]);
  const dateCols = useMemo<string[]>(() => analysis?.understanding?.date_columns || [], [analysis?.id, analysis?.understanding]);
  const primaryMetric = useMemo<string>(() => {
    const candidates = (analysis?.understanding?.target_candidates || []).filter((c: string) => numCols.includes(c));
    const isPctOrUnit = (c: string) => {
      const low = c.toLowerCase();
      return (
        low.startsWith('unit_') ||
        low.includes('_per_unit') ||
        low.includes('pct') ||
        low.includes('percent') ||
        low.includes('margin')
      );
    };
    const preferred = ['gross_amount', 'net_revenue', 'total_revenue', 'revenue', 'sales_actual', 'sales', 'amount', 'income', 'salary', 'profit'];
    for (const kw of preferred) {
      const hit = candidates.find((c: string) => !isPctOrUnit(c) && c.toLowerCase().includes(kw))
        || numCols.find((c: string) => !isPctOrUnit(c) && c.toLowerCase().includes(kw));
      if (hit) return hit;
    }
    return candidates.find((c: string) => !isPctOrUnit(c)) || candidates[0] || numCols[0] || '';
  }, [analysis?.understanding, numCols]);
  const secondaryMetric = useMemo<string>(
    () => numCols.find((c) => c !== primaryMetric) || '',
    [numCols, primaryMetric]
  );
  const analysisCharts = useMemo(() => analysis?.visualization?.charts || [], [analysis?.visualization]);

  // Initialize rich, dataset-driven visuals atomically whenever the active analysis changes
  useEffect(() => {
    // Cancel any in-flight query belonging to the previous dataset immediately
    activeQueryAbortRef.current?.abort();
    activeQueryAbortRef.current = null;
    querySeqRef.current += 1;

    if (!analysis || analysis.status !== 'completed') {
      setVisualsOwnerId(null);
      setQueryResult(null);
      setQueryLoading(false);
      setQueryError(null);
      return;
    }

    const d1 = catCols[0] || '';
    const d2 = catCols[1] || d1;
    const trendDim = dateCols[0] || d1;
    const m1 = primaryMetric;
    const m2 = secondaryMetric;

    const autoVisuals: VisualConfig[] = [];
    if (d1 && m1) {
      autoVisuals.push({
        id: 'v_bar_primary',
        title: `Total ${m1} by ${d1}`,
        type: 'bar',
        dimension: d1,
        measure: m1,
        agg: 'sum',
        span: 1,
      });
    }
    if (d2 && m1) {
      autoVisuals.push({
        id: 'v_donut_share',
        title: `Share Breakdown (${d2})`,
        type: 'donut',
        dimension: d2,
        measure: m1,
        agg: 'sum',
        span: 1,
      });
    }
    if (trendDim && m1) {
      autoVisuals.push({
        id: 'v_area_trend',
        title: `${m1} Trend by ${trendDim}`,
        type: 'area',
        dimension: trendDim,
        measure: m1,
        agg: dateCols.length > 0 ? 'sum' : 'mean',
        span: 2,
      });
    }
    if (d1 && m2) {
      autoVisuals.push({
        id: 'v_hbar_secondary',
        title: `${m2} Comparison by ${d1}`,
        type: 'horizontal_bar',
        dimension: d1,
        measure: m2,
        agg: 'sum',
        span: 1,
      });
    }
    if (d2 && m1 && catCols.length >= 2) {
      autoVisuals.push({
        id: 'v_radar_profile',
        title: `Average ${m1} Profile (${d2})`,
        type: 'radar',
        dimension: d2,
        measure: m1,
        agg: 'mean',
        span: 1,
      });
    }
    if (d1 && m1) {
      autoVisuals.push({
        id: 'v_table_summary',
        title: `Detailed ${m1} Summary by ${d1}`,
        type: 'table',
        dimension: d1,
        measure: m1,
        agg: 'sum',
        span: autoVisuals.length % 2 === 0 ? 2 : 1,
      });
    } else if (d1 && !m1) {
      autoVisuals.push({
        id: 'v_bar_count',
        title: `Record Count by ${d1}`,
        type: 'bar',
        dimension: d1,
        measure: d1,
        agg: 'count',
        span: 1,
      });
      autoVisuals.push({
        id: 'v_donut_count',
        title: `Distribution by ${d2 || d1}`,
        type: 'donut',
        dimension: d2 || d1,
        measure: d2 || d1,
        agg: 'count',
        span: 1,
      });
    }

    setVisuals(autoVisuals);
    setVisualsOwnerId(analysis.id);
    const specializedIds =
      autoVisuals.length === 0
        ? analysisCharts.map((c) => c.id)
        : analysisCharts
            .filter((c) => c.type === 'histogram' || c.type === 'scatter' || c.type === 'boxplot')
            .map((c) => c.id);
    setPinnedChartIds(specializedIds);
    setActiveDashboardId(null);
    setDashboardName(`${analysis.detected_domain} Executive View`);
    setSelectedMonth('');
    setCatFilters({});
    setBreadcrumbs([]);
    setNumMin('');
    setNumMax('');
    setQueryResult(null);
    setQueryError(null);
    setMeasures([]);
    setModelSchema(null);

    const dashAbort = new AbortController();
    api
      .listDashboards(analysis.dataset_id, { signal: dashAbort.signal })
      .then((list) => {
        if (!dashAbort.signal.aborted) setSavedDashboards(list);
      })
      .catch(() => {});

    return () => {
      dashAbort.abort();
    };
  }, [analysis?.id, analysis?.status]);

  // Lazy-load Formula Studio measures ONLY when the user opens the Formula Studio tab
  useEffect(() => {
    if (studioTab !== 'formulas' || !analysis?.dataset_id) return;
    const controller = new AbortController();
    setMeasuresLoading(true);
    api
      .listMeasures(analysis.dataset_id, { signal: controller.signal })
      .then((list) => {
        if (!controller.signal.aborted) setMeasures(list);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setMeasuresLoading(false);
      });
    return () => controller.abort();
  }, [studioTab, analysis?.dataset_id]);

  // Lazy-load Data Modelling schema ONLY when the user opens the Data Modelling tab
  const loadModelSchema = useCallback((signal?: AbortSignal) => {
    setSchemaLoading(true);
    setSchemaError(null);
    api
      .getModelSchema(undefined, { signal })
      .then((res) => {
        if (!signal?.aborted) setModelSchema(res);
      })
      .catch((err: any) => {
        if (isAbortError(err) || signal?.aborted) return;
        setSchemaError(err?.message || 'Unable to load Data Modelling schema.');
      })
      .finally(() => {
        if (!signal?.aborted) setSchemaLoading(false);
      });
  }, []);

  useEffect(() => {
    if (studioTab !== 'model' || !analysis?.dataset_id) return;
    const controller = new AbortController();
    loadModelSchema(controller.signal);
    return () => controller.abort();
  }, [studioTab, analysis?.dataset_id, loadModelSchema]);

  // Stable visual query signature (ignores cosmetic edits like title/span so typing a title never fires an API call)
  const queryVisualsSpec = useMemo(
    () =>
      visuals.map((v) => ({
        id: v.id,
        type: v.type,
        dimension: v.dimension,
        measure: v.measure,
        agg: v.agg,
      })),
    [visuals]
  );
  const queryVisualsKey = useMemo(() => JSON.stringify(queryVisualsSpec), [queryVisualsSpec]);
  const filtersKey = useMemo(
    () => JSON.stringify({ selectedMonth, catFilters, breadcrumbs, numMin, numMax }),
    [selectedMonth, catFilters, breadcrumbs, numMin, numMax]
  );

  // Execute sequenced, abortable server-side query (never mixes datasets, never overlaps, always terminates loading)
  const executeServerQuery = useCallback(async () => {
    if (!analysis || analysis.status !== 'completed' || visualsOwnerId !== analysis.id) return;

    activeQueryAbortRef.current?.abort();
    const controller = new AbortController();
    activeQueryAbortRef.current = controller;
    const seq = ++querySeqRef.current;
    const targetDatasetId = analysis.dataset_id;
    lastQueriedAnalysisRef.current = analysis.id;

    setQueryLoading(true);
    setQueryError(null);

    const parsedFilters = JSON.parse(filtersKey);
    const parsedVisuals = JSON.parse(queryVisualsKey);
    const filters = {
      month: parsedFilters.selectedMonth || undefined,
      date_column: dateCols[0] || undefined,
      categorical: parsedFilters.catFilters,
      breadcrumbs: parsedFilters.breadcrumbs,
      numeric_range:
        parsedFilters.numMin || parsedFilters.numMax
          ? { column: primaryMetric, min: parsedFilters.numMin, max: parsedFilters.numMax }
          : undefined,
    };

    try {
      const res = await api.queryDashboard(
        {
          dataset_id: targetDatasetId,
          filters,
          visuals: parsedVisuals,
          primary_metric: primaryMetric,
        },
        { signal: controller.signal, timeoutMs: 25_000 }
      );
      if (seq !== querySeqRef.current || controller.signal.aborted) return;
      if (res?.dataset_id && res.dataset_id !== targetDatasetId) return;
      setQueryResult(res);
    } catch (err: any) {
      if (isAbortError(err) || controller.signal.aborted || seq !== querySeqRef.current) return;
      setQueryError(err?.message || 'Unable to load dashboard query data.');
    } finally {
      if (seq === querySeqRef.current) {
        setQueryLoading(false);
      }
    }
  }, [analysis?.id, analysis?.dataset_id, analysis?.status, visualsOwnerId, queryVisualsKey, filtersKey, primaryMetric]);

  // Immediate execution on initial load / dataset switch; 220ms debounce on rapid filter / visual adjustments
  useEffect(() => {
    if (!analysis || analysis.status !== 'completed' || visualsOwnerId !== analysis.id) return;
    const isInitialForDataset = lastQueriedAnalysisRef.current !== analysis.id;
    if (isInitialForDataset) {
      executeServerQuery();
      return () => {
        activeQueryAbortRef.current?.abort();
      };
    }
    const timer = window.setTimeout(() => {
      executeServerQuery();
    }, 220);
    return () => {
      window.clearTimeout(timer);
    };
  }, [analysis?.id, analysis?.status, visualsOwnerId, executeServerQuery]);

  // Ensure any in-flight request is aborted on unmount
  useEffect(() => {
    return () => {
      activeQueryAbortRef.current?.abort();
    };
  }, []);

  // Stable visual card handlers (keep React.memo effective on DashboardVisualCard)
  const handleToggleEdit = useCallback((id: string) => {
    setEditingVisualId((prev) => (prev === id ? null : id));
  }, []);

  const handleToggleSpan = useCallback((id: string) => {
    setVisuals((prev) => prev.map((item) => (item.id === id ? { ...item, span: item.span === 1 ? 2 : 1 } : item)));
  }, []);

  const handleDuplicateVisual = useCallback((v: VisualConfig) => {
    setVisuals((prev) => [...prev, { ...v, id: `v_${Date.now()}`, title: `${v.title} (Copy)` }]);
  }, []);

  const handleRemoveVisual = useCallback((id: string) => {
    setVisuals((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleUpdateVisual = useCallback((id: string, patch: Partial<VisualConfig>) => {
    setVisuals((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, []);

  const hierarchiesRef = useRef<string[][]>([]);
  hierarchiesRef.current = queryResult?.hierarchies || [];

  const handleDrillClick = useCallback(
    (visual: VisualConfig, clickedName: string) => {
      const hierarchy: string[] = hierarchiesRef.current?.[0] || catCols;
      const currIdx = hierarchy.indexOf(visual.dimension);
      const nextDim = currIdx >= 0 && currIdx + 1 < hierarchy.length ? hierarchy[currIdx + 1] : null;
      if (!nextDim) return;
      setBreadcrumbs((prev) => [...prev, { column: visual.dimension, value: clickedName }]);
      setVisuals((prev) =>
        prev.map((v) =>
          v.id === visual.id ? { ...v, dimension: nextDim, title: `${v.measure} by ${nextDim} (${clickedName})` } : v
        )
      );
    },
    [catCols]
  );

  const toggleCatFilter = useCallback((col: string, val: string) => {
    setCatFilters((prev) => {
      const current = prev[col] || [];
      const next = current.includes(val) ? current.filter((x) => x !== val) : [...current, val];
      const copy = { ...prev };
      if (next.length === 0) delete copy[col];
      else copy[col] = next;
      return copy;
    });
  }, []);

  const handleSetSingleCatFilter = useCallback((col: string, val: string) => {
    setCatFilters((prev) => {
      const copy = { ...prev };
      if (!val) {
        delete copy[col];
      } else {
        copy[col] = [val];
      }
      return copy;
    });
  }, []);

  const handleResetFilters = useCallback(() => {
    setSelectedMonth('');
    setCatFilters({});
    setBreadcrumbs([]);
    setNumMin('');
    setNumMax('');
  }, []);

  if (!analysis || analysis.status !== 'completed') {
    return (
      <div className="card-surface p-8 text-center text-sm text-slate-500">
        Upload and complete an analysis to unlock Ready Dash, Formula Studio, and Data Modelling workspace.
      </div>
    );
  }

  if (isManualEditMode) {
    return (
      <DashboardEditor
        datasetId={analysis.dataset_id}
        datasetName={analysis.dataset_name}
        analysisId={analysis.id}
        detectedDomain={analysis.detected_domain}
        dashboardId={activeDashboardId}
        dashboardName={dashboardName}
        catCols={catCols}
        numCols={numCols}
        dateCols={analysis.understanding?.date_columns || []}
        primaryMetric={primaryMetric}
        brandPrimary={theme.primary}
        brandPalette={theme.palette}
        initialVisuals={visuals}
        onSaved={(savedId, savedName, updatedVisuals) => {
          setActiveDashboardId(savedId);
          setDashboardName(savedName);
          setVisuals(updatedVisuals as any);
          api.listDashboards(analysis.dataset_id).then(setSavedDashboards).catch(() => {});
        }}
        onExit={() => setIsManualEditMode(false)}
      />
    );
  }

  const handleSaveDashboard = async () => {
    const payload = {
      dataset_id: analysis.dataset_id,
      analysis_id: analysis.id,
      name: dashboardName || 'Ready Dash Executive View',
      template_domain: analysis.detected_domain,
      theme_config: { companyName, ...theme, pinnedChartIds },
      filter_config: { categorical: catFilters, breadcrumbs },
      visuals,
    };
    if (activeDashboardId) {
      await api.updateDashboard(activeDashboardId, payload);
    } else {
      const created = await api.createDashboard(payload);
      setActiveDashboardId(created.id);
    }
    const list = await api.listDashboards(analysis.dataset_id);
    setSavedDashboards(list);
    setSaveMessage('Dashboard saved!');
    setTimeout(() => setSaveMessage(null), 2500);
  };

  const handleLoadDashboard = (d: any) => {
    setActiveDashboardId(d.id);
    setDashboardName(d.name);
    if (d.visuals?.length) setVisuals(d.visuals);
    if (d.theme_config) {
      setCompanyName(d.theme_config.companyName || companyName);
      // Preserve light/dark mode while enforcing the official Ready Analyst AI brand palette
      setTheme((prev) => ({
        ...READY_ANALYST_DASHBOARD_THEME,
        mode: d.theme_config.mode === 'dark' ? 'dark' : prev.mode,
      }));
      if (Array.isArray(d.theme_config.pinnedChartIds)) {
        setPinnedChartIds(d.theme_config.pinnedChartIds);
      }
    }
    if (d.filter_config?.categorical) setCatFilters(d.filter_config.categorical);
    if (d.filter_config?.breadcrumbs) setBreadcrumbs(d.filter_config.breadcrumbs);
  };

  const handleDeleteDashboard = async () => {
    if (!activeDashboardId) return;
    const current = savedDashboards.find((d) => d.id === activeDashboardId);
    const label = current?.name || dashboardName || 'this saved dashboard';
    if (!window.confirm(`Delete saved dashboard "${label}"? This action cannot be undone.`)) {
      return;
    }
    try {
      await api.deleteDashboard(activeDashboardId);
      const list = await api.listDashboards(analysis.dataset_id);
      setSavedDashboards(list);
      setActiveDashboardId(null);
      setDashboardName('Ready Dash Executive View');
      setSaveMessage('Dashboard deleted.');
      setTimeout(() => setSaveMessage(null), 2500);
    } catch (err: any) {
      setSaveMessage(err?.message || 'Failed to delete dashboard.');
      setTimeout(() => setSaveMessage(null), 3000);
    }
  };

  const handleAddVisual = () => {
    const id = `v_${Date.now()}`;
    setVisuals((prev) => [
      ...prev,
      {
        id,
        title: `New Visual (${primaryMetric})`,
        type: 'bar',
        dimension: catCols[0] || '',
        measure: primaryMetric,
        agg: 'sum',
        span: 1,
      },
    ]);
    setEditingVisualId(id);
  };

  const handleDrillUp = () => {
    if (breadcrumbs.length === 0) return;
    const last = breadcrumbs[breadcrumbs.length - 1];
    setBreadcrumbs((prev) => prev.slice(0, -1));
    setVisuals((prev) => prev.map((v) => ({ ...v, dimension: last.column, title: `${v.measure} by ${last.column}` })));
  };

  const isDark = theme.mode === 'dark';

  return (
    <div className="space-y-5">
      {/* Studio Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="inline-flex flex-wrap p-1 rounded-xl bg-ed-surface border border-ed-border gap-1" role="tablist" aria-label="Ready Dash Studio tabs">
          {[
            { id: 'canvas', label: 'Dashboard Builder', icon: LayoutGrid },
            { id: 'formulas', label: 'Formula Studio (DAX)', icon: Calculator },
            { id: 'model', label: 'Data Modelling', icon: GitBranch },
          ].map((t) => {
            const Icon = t.icon;
            const active = studioTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStudioTab(t.id as any)}
                className={`ra-tab-item px-3.5 py-2 text-xs ${active ? 'ra-tab-item-active' : ''}`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {studioTab === 'canvas' && (
          <div className="flex flex-wrap items-center gap-2">
            {savedDashboards.length > 0 && (
              <div className="inline-flex items-center gap-1.5">
                <select
                  value={activeDashboardId || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) {
                      setActiveDashboardId(null);
                      return;
                    }
                    const found = savedDashboards.find((d) => d.id === val);
                    if (found) handleLoadDashboard(found);
                  }}
                  aria-label="Select saved dashboard"
                  className="px-2.5 py-1.5 text-xs border border-[#D9E1DA] rounded-lg bg-white text-[#25352D]"
                >
                  <option value="">Saved Dashboards ({savedDashboards.length})</option>
                  {savedDashboards.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} (v{d.version})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleDeleteDashboard}
                  disabled={!activeDashboardId}
                  title={activeDashboardId ? 'Delete selected saved dashboard' : 'Select a saved dashboard from the dropdown to delete'}
                  aria-label="Delete saved dashboard"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#C65C55]/35 bg-[#C65C55]/12 text-[#8C2F2A] hover:bg-[#C65C55]/20 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            )}
            <input
              value={dashboardName}
              onChange={(e) => setDashboardName(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white w-44"
              placeholder="Dashboard name"
            />
            <button
              onClick={() => setIsManualEditMode(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-[#F5F2EA] text-[#174B3A] text-xs font-semibold hover:bg-[#E3EAE3] transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit Dashboard
            </button>
            <button
              onClick={handleSaveDashboard}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#174B3A] text-white text-xs font-semibold hover:bg-[#1E5E49] transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              Save
            </button>
            {saveMessage && <span className="text-xs font-medium text-[#174B3A]">{saveMessage}</span>}
          </div>
        )}
      </div>

      {/* ==================== TAB 1: DASHBOARD BUILDER ==================== */}
      {studioTab === 'canvas' && (
        <>
          {/* Requirement-Driven Dynamic Dashboard Generator Bar */}
          <div className="card-surface p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 print:hidden bg-[#F5F2EA]/80">
            <div className="flex items-center gap-2 flex-1">
              <Sparkles className="w-4 h-4 text-[#174B3A] shrink-0" />
              <input
                value={requirement}
                onChange={(e) => setRequirement(e.target.value)}
                placeholder="Enter business requirement (e.g. 'Show monthly revenue and profit' or 'Analyze top regions & products')..."
                className="flex-1 px-3 py-1.5 text-xs border border-[#D9E1DA] rounded-lg bg-white text-[#25352D] focus:outline-none focus:border-[#174B3A]"
              />
            </div>
            <button
              disabled={generating}
              onClick={async () => {
                setGenerating(true);
                try {
                  const gen = await api.generateRequirementDashboard({
                    analysis_id: analysis.id,
                    requirement,
                  });
                  if (gen.dashboard_name) setDashboardName(gen.dashboard_name);
                  // Keep fixed Ready Analyst AI brand colours regardless of prompt/domain
                  setTheme((prev) => ({ ...READY_ANALYST_DASHBOARD_THEME, mode: prev.mode }));
                  if (gen.visuals?.length) setVisuals(gen.visuals);
                  setSaveMessage(`Generated ${gen.detected_domain} layout!`);
                  setTimeout(() => setSaveMessage(null), 2500);
                } catch (err: any) {
                  setQueryError(err?.message || 'Unable to generate custom dashboard.');
                } finally {
                  setGenerating(false);
                }
              }}
              className="btn-forest px-3.5 py-1.5 text-xs disabled:opacity-50 whitespace-nowrap"
            >
              {generating ? 'Generating...' : 'Generate Dynamic Dashboard'}
            </button>
          </div>

          {/* Brand, Theme & Action Toolbar */}
          <div className="card-surface p-3.5 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-slate-400" />
                <input
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg"
                />
              </div>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer">
                <ImageIcon className="w-3.5 h-3.5" />
                Logo
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const reader = new FileReader();
                    reader.onload = async () => {
                      const url = String(reader.result);
                      setLogoUrl(url);
                      setTheme(await extractColorsFromImage(url, theme.mode));
                    };
                    reader.readAsDataURL(f);
                  }}
                />
              </label>
              <button
                onClick={() => setTheme((prev) => ({ ...prev, mode: prev.mode === 'light' ? 'dark' : 'light' }))}
                className="toggle-squash inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50"
              >
                {isDark ? <Sun className="w-3.5 h-3.5 text-amber-500" /> : <Moon className="w-3.5 h-3.5" />}
                {isDark ? 'Light' : 'Dark'}
              </button>
              <button
                type="button"
                onClick={handleAddVisual}
                className="btn-forest inline-flex items-center gap-1 px-3 py-1.5 text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Visual
              </button>
              {analysisCharts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowChartLibrary((v) => !v)}
                  className={`ra-pill px-3 py-1.5 text-xs ${showChartLibrary ? 'ra-pill-selected' : ''}`}
                >
                  Analysis Charts ({pinnedChartIds.length}/{analysisCharts.length})
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() =>
                  api.exportFilteredCsv(
                    {
                      dataset_id: analysis.dataset_id,
                      filters: {
                        month: selectedMonth || undefined,
                        date_column: dateCols[0] || undefined,
                        categorical: catFilters,
                        breadcrumbs,
                        numeric_range: numMin || numMax ? { column: primaryMetric, min: numMin, max: numMax } : undefined,
                      },
                      visuals: [],
                    },
                    `${analysis.dataset_name}_filtered.csv`
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" />
                Filtered CSV
              </button>
              <button
                onClick={() => window.print()}
                style={{ backgroundColor: theme.primary }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-white text-xs font-medium"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / PDF
              </button>
            </div>
          </div>

          {/* Enterprise Executive BI Dashboard (Reference Grid Architecture) */}
          <ExecutiveDashboardView
            analysis={analysis}
            companyName={companyName}
            dashboardName={dashboardName}
            logoUrl={logoUrl}
            isDark={isDark}
            primaryColor={theme.primary}
            secondaryColor={theme.secondary}
            primaryMetric={primaryMetric}
            queryResult={queryResult}
            queryLoading={queryLoading}
            queryError={queryError}
            selectedMonth={selectedMonth}
            catFilters={catFilters}
            numMin={numMin}
            numMax={numMax}
            breadcrumbs={breadcrumbs}
            onMonthChange={setSelectedMonth}
            onSetSingleCatFilter={handleSetSingleCatFilter}
            onToggleCatFilter={toggleCatFilter}
            onNumMinChange={setNumMin}
            onNumMaxChange={setNumMax}
            onResetFilters={handleResetFilters}
            onDrillUp={handleDrillUp}
            onRetry={executeServerQuery}
            onDownloadReport={(format) =>
              api.downloadReport(
                analysis.id,
                format,
                `${analysis.dataset_name}_Report.${format === 'pdf' ? 'pdf' : 'xlsx'}`
              )
            }
          />

          {/* Generated Analysis Charts Library Picker */}
          {showChartLibrary && analysisCharts.length > 0 && (
            <div className="card-surface p-4 border-[#D9E1DA] bg-[#F5F2EA]/80 space-y-2 print:hidden">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#25352D]">
                  Select Generated Analysis Charts to Display on Dashboard
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPinnedChartIds(
                      pinnedChartIds.length === analysisCharts.length ? [] : analysisCharts.map((c) => c.id)
                    )
                  }
                  className="text-[11px] font-semibold text-[#174B3A] hover:underline"
                >
                  {pinnedChartIds.length === analysisCharts.length ? 'Clear All' : 'Select All'}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {analysisCharts.map((ch) => {
                  const pinned = pinnedChartIds.includes(ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      aria-pressed={pinned}
                      onClick={() =>
                        setPinnedChartIds((prev) =>
                          prev.includes(ch.id) ? prev.filter((id) => id !== ch.id) : [...prev, ch.id]
                        )
                      }
                      className={`ra-pill px-3 py-1 text-xs ${pinned ? 'ra-pill-selected' : ''}`}
                    >
                      {pinned ? '✓ ' : '+ '}
                      {ch.title} ({ch.type})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Custom & AI-Generated Visuals Studio Section */}
          {(visuals.length > 0 || pinnedChartIds.length > 0) && (
            <div
              className={`rounded-2xl border p-5 space-y-4 transition-colors ${
                isDark ? 'bg-[#1D2420] border-[#2E3A34] text-[#F5F2EA]' : 'bg-[#F5F2EA]/70 border-[#D9E1DA] text-[#25352D]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold">Custom &amp; Drill-Down Visuals</h3>
                  <p className={`text-[11px] ${isDark ? 'text-[#C7D8C5]' : 'text-[#5B6A62]'}`}>
                    Editable charts generated for {analysis.dataset_name} — click bars or slices to drill down across dimensions
                  </p>
                </div>
                <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#E3EAE3] text-[#174B3A]">
                  {visuals.length + pinnedChartIds.length} Active Visuals
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {visuals.map((v) => (
                  <DashboardVisualCard
                    key={v.id}
                    visual={v}
                    data={queryResult?.visual_data?.[v.id] || []}
                    isDark={isDark}
                    theme={theme}
                    isEditing={editingVisualId === v.id}
                    queryLoading={queryLoading}
                    catCols={catCols}
                    numCols={numCols}
                    onToggleEdit={handleToggleEdit}
                    onToggleSpan={handleToggleSpan}
                    onDuplicate={handleDuplicateVisual}
                    onRemove={handleRemoveVisual}
                    onUpdate={handleUpdateVisual}
                    onDrillClick={handleDrillClick}
                  />
                ))}
                {/* Pinned EDA & Statistical Analysis Charts from Current Analysis */}
                {analysisCharts
                  .filter((ch) => pinnedChartIds.includes(ch.id))
                  .map((ch) => (
                    <div key={`pinned-${ch.id}`} className="relative group">
                      <button
                        type="button"
                        onClick={() => setPinnedChartIds((prev) => prev.filter((id) => id !== ch.id))}
                        title="Remove from dashboard"
                        aria-label={`Remove ${ch.title}`}
                        className="print:hidden absolute top-3 right-3 z-10 p-1.5 rounded-md bg-[#F4F5F0] border border-[#D9E1DA] text-[#8C2F2A] hover:bg-[#C65C55]/15 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <DynamicChart spec={ch} />
                    </div>
                  ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* ==================== TAB 2: FORMULA STUDIO ==================== */}
      {studioTab === 'formulas' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="card-surface p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">DAX-Like Safe Formula Studio</h2>
            <p className="text-xs text-slate-500">
              Supports SUM, AVERAGE, COUNT, DISTINCTCOUNT, MIN, MAX, COUNTROWS(), DIVIDE(a, b), and arithmetic (+ - * /).
            </p>
            <div className="flex gap-2">
              <input
                value={nlPrompt}
                onChange={(e) => setNlPrompt(e.target.value)}
                placeholder="Ask AI to generate formula (e.g. Calculate profit margin)"
                className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
              <button
                onClick={async () => {
                  if (!nlPrompt.trim()) return;
                  const s = await api.suggestMeasure(analysis.dataset_id, nlPrompt);
                  setMName(s.name);
                  setMExpr(s.expression);
                  setMFormat(s.format_type);
                }}
                className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
              >
                Generate
              </button>
            </div>
            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <input
                value={mName}
                onChange={(e) => setMName(e.target.value)}
                placeholder="Measure Name (e.g. Profit Margin)"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
              <input
                value={mExpr}
                onChange={(e) => setMExpr(e.target.value)}
                placeholder="Expression (e.g. DIVIDE(SUM(profit), SUM(revenue)))"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-slate-50"
              />
              <div className="flex gap-2">
                <select
                  value={mFormat}
                  onChange={(e) => setMFormat(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  <option value="number">Number</option>
                  <option value="currency">Currency</option>
                  <option value="percent">Percentage</option>
                </select>
                <button
                  onClick={async () => {
                    setMError(null);
                    try {
                      await api.createMeasure(analysis.dataset_id, { name: mName, expression: mExpr, format_type: mFormat });
                      setMeasures(await api.listMeasures(analysis.dataset_id));
                      setMName('');
                      setMExpr('');
                    } catch (err: any) {
                      setMError(err.message);
                    }
                  }}
                  className="flex-1 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                >
                  Validate &amp; Save Measure
                </button>
              </div>
              {mError && <div className="p-2 rounded bg-rose-50 text-xs text-rose-700">{mError}</div>}
            </div>
          </div>

          <div className="card-surface p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Saved Reusable Measures ({measures.length})</h2>
            {measuresLoading ? (
              <div className="h-20 rounded-lg skeleton-shimmer" />
            ) : measures.length === 0 ? (
              <div className="text-xs text-slate-400">No saved measures yet. Generate or write one on the left.</div>
            ) : (
              <div className="space-y-2.5">
                {measures.map((m) => (
                  <div key={m.id} className="p-3 rounded-lg border border-slate-200/80 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-slate-900">{m.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">{m.expression}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-bold text-blue-700">
                        {m.format_type === 'percent'
                          ? `${(Number(m.value) * 100).toFixed(2)}%`
                          : Number(m.value).toLocaleString()}
                      </span>
                      <button
                        onClick={async () => {
                          await api.deleteMeasure(m.id);
                          setMeasures(await api.listMeasures(analysis.dataset_id));
                        }}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: DATA MODELLING STUDIO ==================== */}
      {studioTab === 'model' && (
        <div className="space-y-5">
          {schemaError && (
            <div className="p-3 rounded-lg bg-[#F2DFDC] border border-[#DFB4AE] text-xs text-[#8C2F2A] flex items-center justify-between gap-2">
              <span>{schemaError}</span>
              <button
                type="button"
                onClick={() => loadModelSchema()}
                className="px-3 py-1 rounded-md bg-white border border-[#DFB4AE] font-semibold"
              >
                Retry
              </button>
            </div>
          )}
          {schemaLoading && !modelSchema ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="h-44 rounded-xl skeleton-shimmer" />
              <div className="h-44 rounded-xl skeleton-shimmer" />
              <div className="h-44 rounded-xl skeleton-shimmer" />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(modelSchema?.tables || []).map((t: any) => (
              <div key={t.id} className="card-surface p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-semibold text-slate-900 truncate">{t.name}</div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-medium">
                    {t.table_role}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">{t.row_count} rows</div>
                <div className="divide-y divide-slate-100 max-h-40 overflow-y-auto text-xs">
                  {t.columns.map((c: any) => (
                    <div key={c.name} className="py-1 flex items-center justify-between">
                      <span className="font-medium text-slate-700">
                        {c.is_pk && <span className="text-amber-600 font-bold mr-1">PK</span>}
                        {c.name}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">{c.dtype}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          )}

          <div className="card-surface p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Manage Table Relationships</h2>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
              <select
                value={relSrcDs}
                onChange={(e) => setRelSrcDs(e.target.value)}
                className="px-2.5 py-2 border border-slate-200 rounded-lg"
              >
                <option value="">Source Table</option>
                {(modelSchema?.tables || []).map((t: any) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <input
                value={relSrcCol}
                onChange={(e) => setRelSrcCol(e.target.value)}
                placeholder="Source Column"
                className="px-2.5 py-2 border border-slate-200 rounded-lg"
              />
              <select
                value={relTgtDs}
                onChange={(e) => setRelTgtDs(e.target.value)}
                className="px-2.5 py-2 border border-slate-200 rounded-lg"
              >
                <option value="">Target Table</option>
                {(modelSchema?.tables || []).map((t: any) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <input
                value={relTgtCol}
                onChange={(e) => setRelTgtCol(e.target.value)}
                placeholder="Target Column"
                className="px-2.5 py-2 border border-slate-200 rounded-lg"
              />
              <div className="flex gap-1.5">
                <select
                  value={relCard}
                  onChange={(e) => setRelCard(e.target.value)}
                  className="flex-1 px-2 py-2 border border-slate-200 rounded-lg"
                >
                  <option value="many_to_one">N:1</option>
                  <option value="one_to_many">1:N</option>
                  <option value="one_to_one">1:1</option>
                  <option value="many_to_many">N:N</option>
                </select>
                <button
                  onClick={async () => {
                    setRelError(null);
                    try {
                      await api.createRelationship({
                        source_dataset_id: relSrcDs,
                        source_column: relSrcCol,
                        target_dataset_id: relTgtDs,
                        target_column: relTgtCol,
                        cardinality: relCard,
                      });
                      setModelSchema(await api.getModelSchema());
                    } catch (err: any) {
                      setRelError(err.message);
                    }
                  }}
                  className="px-3 py-2 rounded-lg bg-blue-600 text-white font-medium"
                >
                  Link
                </button>
              </div>
            </div>
            {relError && <div className="p-2 rounded bg-rose-50 text-xs text-rose-700">{relError}</div>}

            {(modelSchema?.relationships || []).length > 0 && (
              <div className="space-y-2">
                {modelSchema.relationships.map((r: any) => (
                  <div key={r.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 flex items-center justify-between text-xs">
                    <span>
                      <b>{r.source_column}</b> → <b>{r.target_column}</b> ({r.cardinality})
                    </span>
                    <button
                      onClick={async () => {
                        await api.deleteRelationship(r.id);
                        setModelSchema(await api.getModelSchema());
                      }}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
