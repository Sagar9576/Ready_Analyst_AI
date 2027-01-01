import React, { useMemo } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  Award,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  DollarSign,
  Download,
  Filter,
  Layers,
  Lightbulb,
  Minus,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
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
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CHART_PALETTE } from '../lib/theme';
import type { AnalysisDashboard } from '../types';

export interface ExecutiveKpiCard {
  id: string;
  title: string;
  icon: string;
  value: number;
  formatted_value: string;
  change_pct: number | null;
  change_label: string;
  direction: 'up' | 'down' | 'neutral';
  description: string;
}

export interface ExecutiveDashboardPayload {
  header: {
    date_column?: string | null;
    reporting_period: string;
    last_updated?: string | null;
    month_options: string[];
  };
  kpi_cards: ExecutiveKpiCard[];
  row2: {
    trend_chart: {
      available: boolean;
      title: string;
      subtitle: string;
      chart_type: 'area' | 'line';
      x_label: string;
      y_label: string;
      series_name: string;
      secondary_name?: string | null;
      data: { name: string; value: number; value2?: number; period?: string }[];
      empty_reason?: string | null;
    };
    performance_chart: {
      available: boolean;
      title: string;
      subtitle: string;
      dimension: string;
      measure: string;
      data: { name: string; value: number; avg?: number; count?: number }[];
      empty_reason?: string | null;
    };
    distribution_chart: {
      available: boolean;
      title: string;
      subtitle: string;
      dimension: string;
      measure: string;
      total: number;
      data: { name: string; value: number; share_pct: number }[];
      empty_reason?: string | null;
    };
  };
  row3: {
    comparison_panel: {
      available: boolean;
      mode: string;
      title: string;
      subtitle: string;
      dimension: string;
      series1_label: string;
      series2_label: string;
      data: { name: string; actual: number; comparison: number; variance_pct?: number | null }[];
      empty_reason?: string | null;
    };
    performance_table: {
      available: boolean;
      title: string;
      dimension: string;
      measure: string;
      secondary_measure?: string | null;
      has_margin?: boolean;
      rows: {
        segment: string;
        count: number;
        total: number;
        avg: number;
        share_pct: number;
        secondary_total?: number;
        margin_pct?: number;
      }[];
      empty_reason?: string | null;
    };
    top_performers: {
      available: boolean;
      title: string;
      subtitle: string;
      dimension: string;
      measure: string;
      top: { name: string; value: number; share_pct: number; count?: number }[];
      bottom: { name: string; value: number; share_pct: number; count?: number }[];
      empty_reason?: string | null;
    };
  };
  key_trends: {
    id: string;
    metric: string;
    agg_label: string;
    current_value: number;
    formatted_value: string;
    change_pct: number | null;
    direction: 'up' | 'down' | 'neutral';
    period_label: string;
    sparkline: { label: string; value: number }[];
  }[];
  business_insights: {
    id: string;
    category: string;
    title: string;
    detail: string;
    metric_badge: string;
    tone: 'positive' | 'warning' | 'info';
  }[];
}

interface Props {
  analysis: AnalysisDashboard;
  companyName: string;
  dashboardName: string;
  logoUrl: string | null;
  isDark: boolean;
  primaryColor: string;
  secondaryColor: string;
  primaryMetric: string;
  queryResult: any;
  queryLoading: boolean;
  queryError: string | null;
  selectedMonth: string;
  catFilters: Record<string, string[]>;
  numMin: string;
  numMax: string;
  breadcrumbs: { column: string; value: string }[];
  onMonthChange: (month: string) => void;
  onSetSingleCatFilter: (col: string, val: string) => void;
  onToggleCatFilter: (col: string, val: string) => void;
  onNumMinChange: (v: string) => void;
  onNumMaxChange: (v: string) => void;
  onResetFilters: () => void;
  onDrillUp: () => void;
  onRetry: () => void;
  onDownloadReport: (format: 'pdf' | 'excel') => void;
}

const KPI_ACCENTS = ['#174B3A', '#2E8060', '#4D8B72', '#D8A76A', '#5B8A9A'];

function formatCompact(val: number): string {
  if (!Number.isFinite(val)) return '0';
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 10_000) return `${(val / 1_000).toFixed(1)}K`;
  return Number.isInteger(val) ? val.toLocaleString() : Number(val.toFixed(2)).toLocaleString();
}

function formatDateBadge(iso?: string | null): string {
  if (!iso) return 'Live';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Live';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatMonthLabel(ym: string): string {
  const parts = ym.split('-');
  if (parts.length !== 2) return ym;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
  if (Number.isNaN(d.getTime())) return ym;
  return d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

function humanize(col: string): string {
  return col.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function renderKpiIcon(icon: string, accent: string) {
  const props = { className: 'w-4 h-4', style: { color: accent } };
  switch (icon) {
    case 'dollar':
      return <DollarSign {...props} />;
    case 'shopping':
      return <ShoppingBag {...props} />;
    case 'trending':
      return <TrendingUp {...props} />;
    case 'users':
      return <Users {...props} />;
    case 'award':
      return <Award {...props} />;
    case 'activity':
      return <Activity {...props} />;
    case 'check':
      return <CheckCircle2 {...props} />;
    default:
      return <Layers {...props} />;
  }
}

export const ExecutiveDashboardView: React.FC<Props> = React.memo(({
  analysis,
  companyName,
  dashboardName,
  logoUrl,
  isDark,
  primaryColor,
  secondaryColor,
  primaryMetric,
  queryResult,
  queryLoading,
  queryError,
  selectedMonth,
  catFilters,
  numMin,
  numMax,
  breadcrumbs,
  onMonthChange,
  onSetSingleCatFilter,
  onToggleCatFilter,
  onNumMinChange,
  onNumMaxChange,
  onResetFilters,
  onDrillUp,
  onRetry,
  onDownloadReport,
}) => {
  const executive: ExecutiveDashboardPayload | undefined = queryResult?.executive;
  const filterOptions: Record<string, string[]> = queryResult?.filter_options || {};
  const filterEntries = useMemo(() => Object.entries(filterOptions).slice(0, 4), [filterOptions]);
  const monthOptions = executive?.header?.month_options || [];
  const hasActiveFilters =
    Boolean(selectedMonth) ||
    Object.keys(catFilters).length > 0 ||
    breadcrumbs.length > 0 ||
    Boolean(numMin) ||
    Boolean(numMax);

  // Build resilient 5-card fallback when executive payload is still hydrating or mocked without executive field
  const kpiCards: ExecutiveKpiCard[] = useMemo(() => {
    if (executive?.kpi_cards && executive.kpi_cards.length > 0) {
      return executive.kpi_cards.slice(0, 5);
    }
    const fallbackStat = primaryMetric ? (analysis.eda?.descriptive_stats as any)?.[primaryMetric] : null;
    const totalRecords = queryResult?.kpis?.total_records ?? analysis.kpis.cleaned_records ?? 0;
    const filteredRecords = queryResult?.kpis?.filtered_records ?? totalRecords;
    const avgVal =
      queryResult?.kpis?.average ??
      (fallbackStat?.mean !== undefined ? Math.round(Number(fallbackStat.mean) * 100) / 100 : 0);
    const totalVal =
      queryResult?.kpis?.total ??
      (fallbackStat?.mean !== undefined ? Math.round(Number(fallbackStat.mean) * totalRecords) : 0);
    const maxVal =
      queryResult?.kpis?.max ??
      (fallbackStat?.max !== undefined ? Math.round(Number(fallbackStat.max) * 100) / 100 : 0);
    const qScore = Number(analysis.kpis.data_quality_score || 0);

    return [
      {
        id: 'fb_1',
        title: primaryMetric ? `Total ${humanize(primaryMetric)}` : 'Total Records',
        icon: 'dollar',
        value: primaryMetric ? totalVal : filteredRecords,
        formatted_value: Number(primaryMetric ? totalVal : filteredRecords).toLocaleString(),
        change_pct: null,
        change_label: 'Active total',
        direction: 'neutral',
        description: `Across ${Number(filteredRecords).toLocaleString()} records`,
      },
      {
        id: 'fb_2',
        title: 'Filtered Records',
        icon: 'shopping',
        value: filteredRecords,
        formatted_value: Number(filteredRecords).toLocaleString(),
        change_pct: null,
        change_label: `of ${Number(totalRecords).toLocaleString()}`,
        direction: 'neutral',
        description: 'Records matching filters',
      },
      {
        id: 'fb_3',
        title: primaryMetric ? `Avg ${humanize(primaryMetric)}` : 'Total Columns',
        icon: 'trending',
        value: primaryMetric ? avgVal : analysis.kpis.total_columns,
        formatted_value: Number(primaryMetric ? avgVal : analysis.kpis.total_columns).toLocaleString(),
        change_pct: null,
        change_label: 'Mean value',
        direction: 'neutral',
        description: 'Dataset average',
      },
      {
        id: 'fb_4',
        title: primaryMetric ? `Peak ${humanize(primaryMetric)}` : 'Active Columns',
        icon: 'award',
        value: primaryMetric ? maxVal : analysis.kpis.total_columns,
        formatted_value: Number(primaryMetric ? maxVal : analysis.kpis.total_columns).toLocaleString(),
        change_pct: null,
        change_label: 'Highest observed',
        direction: 'up',
        description: 'Maximum record value',
      },
      {
        id: 'fb_5',
        title: 'Quality Score',
        icon: 'check',
        value: qScore,
        formatted_value: `${qScore.toFixed(1)}/100`,
        change_pct: null,
        change_label: 'Verified hygiene',
        direction: 'up',
        description: 'Automated cleaning score',
      },
    ];
  }, [executive?.kpi_cards, queryResult?.kpis, analysis, primaryMetric]);

  const cardSurface = isDark
    ? 'bg-[#252E29] border-[#34423B] text-[#F5F2EA]'
    : 'bg-white border-[#D9E1DA] text-[#25352D] shadow-editorial';
  const mutedText = isDark ? 'text-[#C7D8C5]' : 'text-[#5B6A62]';
  const gridStroke = isDark ? '#33423A' : '#E6ECE7';
  const axisTick = { fontSize: 11, fill: isDark ? '#C7D8C5' : '#65736B' };
  const tooltipStyle = {
    backgroundColor: isDark ? '#1D2420' : '#FFFFFF',
    borderColor: isDark ? '#384740' : '#D9E1DA',
    borderRadius: 10,
    fontSize: 12,
    color: isDark ? '#F5F2EA' : '#25352D',
  };

  const trendChart = executive?.row2?.trend_chart;
  const perfChart = executive?.row2?.performance_chart;
  const distChart = executive?.row2?.distribution_chart;
  const compPanel = executive?.row3?.comparison_panel;
  const perfTable = executive?.row3?.performance_table;
  const topPerf = executive?.row3?.top_performers;
  const keyTrends = executive?.key_trends || [];
  const businessInsights = executive?.business_insights || [];

  const maxTopVal = Math.max(...(topPerf?.top || []).map((t) => Math.abs(Number(t.value) || 0)), 1);

  return (
    <div
      className={`rounded-2xl overflow-hidden border shadow-editorial transition-colors ${
        isDark ? 'bg-[#1D2420] border-[#2E3A34] text-[#F5F2EA]' : 'bg-[#EDEBE9]/60 border-[#D9E1DA] text-[#25352D]'
      }`}
    >
      {/* ==================== 1. COMPACT ENTERPRISE TOP HEADER ==================== */}
      <header
        style={{ background: `linear-gradient(135deg, ${secondaryColor} 0%, ${primaryColor} 100%)` }}
        className="px-5 py-3.5 text-white flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          {logoUrl ? (
            <img src={logoUrl} alt={companyName} className="w-9 h-9 rounded-lg object-contain bg-white p-1 shadow shrink-0" />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[#C7D8C5]" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display text-base font-bold tracking-tight text-white truncate">
                {dashboardName}
              </h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/15 border border-white/20 text-[#E3EAE3]">
                {analysis.detected_domain}
              </span>
            </div>
            <div className="text-xs text-[#E3EAE3] truncate">
              {companyName} · Dataset: <span className="font-semibold text-white">{analysis.dataset_name}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 text-[11px]">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/12 border border-white/20 text-[#E3EAE3]">
            <Calendar className="w-3.5 h-3.5 text-[#C7D8C5]" />
            <span>{executive?.header?.reporting_period || 'All Available Records'}</span>
          </div>
          <div className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/12 border border-white/20 text-[#E3EAE3]">
            <Clock className="w-3.5 h-3.5 text-[#C7D8C5]" />
            <span>Updated {formatDateBadge(executive?.header?.last_updated)}</span>
          </div>
          <div className="px-2.5 py-1.5 rounded-lg bg-white/15 border border-white/20 text-white tabular-nums">
            <b>{(queryResult?.kpis?.filtered_records ?? analysis.kpis.cleaned_records).toLocaleString()}</b> /{' '}
            <b>{(queryResult?.kpis?.total_records ?? analysis.kpis.cleaned_records).toLocaleString()}</b> rows
          </div>
          <button
            type="button"
            onClick={() => onDownloadReport('pdf')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-medium text-white transition-colors print:hidden"
          >
            <Download className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={() => onDownloadReport('excel')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-medium text-white transition-colors print:hidden"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
        </div>
      </header>

      {/* ==================== 2. HORIZONTAL DYNAMIC FILTER BAR ==================== */}
      <section
        aria-label="Dashboard Filters"
        className={`px-5 py-3 border-b space-y-2.5 ${
          isDark ? 'bg-[#232C27] border-[#2E3A34]' : 'bg-[#F5F2EA] border-[#D9E1DA]'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold shrink-0">
            <Filter className="w-3.5 h-3.5" style={{ color: isDark ? '#C7D8C5' : primaryColor }} />
            <span>Filters</span>
          </div>

          {/* Date / Month Filter (when dataset has a date column) */}
          {monthOptions.length > 0 && (
            <label className="inline-flex items-center gap-1.5 text-[11px]">
              <span className={`font-medium ${mutedText}`}>Month:</span>
              <select
                aria-label="Filter by Month"
                value={selectedMonth}
                onChange={(e) => onMonthChange(e.target.value)}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium focus:outline-none focus:border-[#174B3A] ${
                  isDark ? 'bg-[#1D2420] border-[#384740] text-[#F5F2EA]' : 'bg-white border-[#D9E1DA] text-[#25352D]'
                }`}
              >
                <option value="">All Months ({monthOptions.length})</option>
                {monthOptions.map((m) => (
                  <option key={m} value={m}>
                    {formatMonthLabel(m)}
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* Dynamic Column Dropdown Filters (Category, Region, etc.) */}
          {filterEntries.map(([col, opts]) => {
            const activeVals = catFilters[col] || [];
            const selectedSingle = activeVals.length === 1 ? activeVals[0] : '';
            return (
              <label key={col} className="inline-flex items-center gap-1.5 text-[11px]">
                <span className={`font-medium ${mutedText}`}>{humanize(col)}:</span>
                <select
                  aria-label={`Filter by ${col}`}
                  value={selectedSingle}
                  onChange={(e) => onSetSingleCatFilter(col, e.target.value)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium max-w-[165px] focus:outline-none focus:border-[#174B3A] ${
                    activeVals.length > 0
                      ? 'border-[#174B3A] bg-[#E3EAE3] text-[#174B3A]'
                      : isDark
                      ? 'bg-[#1D2420] border-[#384740] text-[#F5F2EA]'
                      : 'bg-white border-[#D9E1DA] text-[#25352D]'
                  }`}
                >
                  <option value="">
                    {activeVals.length > 1 ? `${activeVals.length} selected` : `All ${humanize(col)}`}
                  </option>
                  {(opts || []).slice(0, 50).map((val) => (
                    <option key={val} value={val}>
                      {val}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}

          {/* Primary Numeric Range Filter */}
          {primaryMetric && (
            <div className="inline-flex items-center gap-1.5 text-[11px]">
              <span className={`font-medium ${mutedText}`}>{humanize(primaryMetric)}:</span>
              <input
                type="number"
                placeholder="Min"
                aria-label={`Minimum ${primaryMetric}`}
                value={numMin}
                onChange={(e) => onNumMinChange(e.target.value)}
                className={`w-18 px-2 py-1 rounded-lg border text-xs ${
                  isDark ? 'bg-[#1D2420] border-[#384740] text-[#F5F2EA]' : 'bg-white border-[#D9E1DA] text-[#25352D]'
                }`}
              />
              <input
                type="number"
                placeholder="Max"
                aria-label={`Maximum ${primaryMetric}`}
                value={numMax}
                onChange={(e) => onNumMaxChange(e.target.value)}
                className={`w-18 px-2 py-1 rounded-lg border text-xs ${
                  isDark ? 'bg-[#1D2420] border-[#384740] text-[#F5F2EA]' : 'bg-white border-[#D9E1DA] text-[#25352D]'
                }`}
              />
            </div>
          )}

          {/* Reset Filters Button */}
          <button
            type="button"
            onClick={onResetFilters}
            disabled={!hasActiveFilters}
            className={`ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              hasActiveFilters
                ? 'bg-white border-[#174B3A] text-[#174B3A] hover:bg-[#E3EAE3]'
                : isDark
                ? 'border-[#34423B] text-[#65736B] opacity-50 cursor-not-allowed'
                : 'border-[#D9E1DA] text-[#65736B] bg-white/60 opacity-60 cursor-not-allowed'
            }`}
          >
            <RotateCcw className="w-3 h-3" />
            Reset Filters
          </button>
        </div>

        {/* Compact Quick-Filter Chips for the Primary Dimension (1-click multi-select) */}
        {filterEntries.length > 0 && (filterEntries[0][1] || []).length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className={`text-[10px] uppercase tracking-wider font-semibold shrink-0 mr-1 ${mutedText}`}>
              Quick {humanize(filterEntries[0][0])}:
            </span>
            {filterEntries[0][1].slice(0, 10).map((val) => {
              const col = filterEntries[0][0];
              const active = (catFilters[col] || []).includes(val);
              return (
                <button
                  key={val}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onToggleCatFilter(col, val)}
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium border whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#174B3A] text-white border-[#174B3A] shadow-xs'
                      : isDark
                      ? 'border-[#384740] bg-[#1D2420] text-[#E3EAE3] hover:bg-[#2B3731]'
                      : 'border-[#D9E1DA] bg-[#E3EAE3]/75 text-[#25352D] hover:bg-[#C7D8C5]/70'
                  }`}
                >
                  {val}
                </button>
              );
            })}
          </div>
        )}

        {/* Drill-Down Breadcrumbs */}
        {breadcrumbs.length > 0 && (
          <div className="flex items-center gap-1.5 text-xs pt-0.5">
            <button
              type="button"
              onClick={onDrillUp}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#E3EAE3] text-[#174B3A] border border-[#C7D8C5] font-semibold hover:bg-[#C7D8C5]"
            >
              <ArrowLeft className="w-3 h-3" />
              Drill Up
            </button>
            {breadcrumbs.map((b, idx) => (
              <span key={idx} className={`inline-flex items-center gap-1 ${mutedText}`}>
                <ChevronRight className="w-3 h-3" />
                <b>{b.column}:</b> {b.value}
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Error & Snapshot Banners */}
      {queryError && (
        <div className="mx-5 mt-4 p-3 rounded-lg bg-[#F2DFDC] border border-[#DFB4AE] text-xs text-[#8C2F2A] flex items-center justify-between gap-3">
          <span>{queryError}</span>
          <button
            type="button"
            onClick={onRetry}
            className="px-3 py-1 rounded-md bg-white border border-[#DFB4AE] font-semibold text-[#8C2F2A] hover:bg-[#F5F2EA]"
          >
            Retry
          </button>
        </div>
      )}
      {queryResult?.source_mode === 'cached_analysis' && !queryError && (
        <div className="mx-5 mt-4 px-3.5 py-2 rounded-lg bg-[#F5F2EA] border border-[#D9E1DA] text-[11px] text-[#48574E]">
          Displaying persisted analysis KPIs &amp; visuals. Re-upload this dataset if you need live row-level filtering after a server restart.
        </div>
      )}

      {/* Main Enterprise Dashboard Body */}
      <div className="p-5 space-y-4">
        {/* ==================== 3. ROW 1 — FIVE EQUALLY SIZED KPI CARDS ==================== */}
        <section aria-label="Key Performance Indicators" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {kpiCards.map((card, idx) => {
            const accent = KPI_ACCENTS[idx % KPI_ACCENTS.length];
            const isUp = card.direction === 'up';
            const isDown = card.direction === 'down';
            return (
              <div
                key={card.id}
                className={`p-4 rounded-xl border relative overflow-hidden flex flex-col justify-between min-h-[126px] transition-all hover:border-[#2E8060]/50 ${cardSurface}`}
              >
                <div style={{ backgroundColor: accent }} className="absolute top-0 left-0 right-0 h-1" />
                <div className="flex items-start justify-between gap-2">
                  <span className={`font-sans text-[11px] font-semibold uppercase tracking-wider leading-snug ${mutedText}`}>
                    {card.title}
                  </span>
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#E3EAE3' }}
                  >
                    {renderKpiIcon(card.icon, isDark ? '#C7D8C5' : accent)}
                  </div>
                </div>

                <div className="mt-2">
                  <div className="font-display text-2xl font-bold tracking-tight tabular-nums truncate" title={card.formatted_value}>
                    {card.formatted_value}
                  </div>
                  <div className="flex items-center justify-between gap-1.5 mt-1.5">
                    <span
                      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap ${
                        isUp
                          ? 'bg-[#E3EAE3] text-[#174B3A]'
                          : isDown
                          ? 'bg-[#F8E4E2] text-[#A3423C]'
                          : isDark
                          ? 'bg-white/10 text-[#C7D8C5]'
                          : 'bg-[#F5F2EA] text-[#65736B]'
                      }`}
                    >
                      {isUp ? (
                        <ArrowUpRight className="w-3 h-3" />
                      ) : isDown ? (
                        <ArrowDownRight className="w-3 h-3" />
                      ) : (
                        <Minus className="w-2.5 h-2.5" />
                      )}
                      {card.change_label}
                    </span>
                    <span className={`text-[10px] truncate ${mutedText}`} title={card.description}>
                      {card.description}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </section>

        {/* ==================== 4. ROW 2 — THREE ALIGNED CHARTS ==================== */}
        <section aria-label="Primary Analytical Charts" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {/* Left: Monthly / Time-Based Trend Chart */}
          <div className={`p-4 rounded-xl border flex flex-col ${cardSurface}`}>
            <div className="mb-3">
              <h3 className="font-display text-sm font-semibold truncate">
                {trendChart?.title || (primaryMetric ? `Monthly ${humanize(primaryMetric)} Trend` : 'Performance Trend')}
              </h3>
              <p className={`text-[11px] truncate ${mutedText}`}>
                {trendChart?.subtitle || 'Time-series & sequential movement'}
              </p>
            </div>
            <div className="h-[235px] w-full">
              {queryLoading && !trendChart ? (
                <div className="h-full rounded-lg skeleton-shimmer flex items-center justify-center text-xs text-[#65736B]">
                  Loading trend chart...
                </div>
              ) : !trendChart?.available || trendChart.data.length === 0 ? (
                <div className="h-full rounded-lg border border-dashed border-[#D9E1DA] flex items-center justify-center text-xs text-center px-4 text-[#65736B]">
                  {trendChart?.empty_reason || 'No trend data available under current filters.'}
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendChart.data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                    <defs>
                      <linearGradient id="execTrendFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#174B3A" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#2E8060" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="name" tick={axisTick} tickLine={false} axisLine={false} />
                    <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(v) => formatCompact(Number(v))} width={48} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(val: any) => Number(val).toLocaleString()} />
                    <Area
                      type="monotone"
                      dataKey="value"
                      name={trendChart.series_name}
                      stroke="#174B3A"
                      strokeWidth={2.4}
                      fill="url(#execTrendFill)"
                      activeDot={{ r: 4, fill: '#174B3A' }}
                    />
                    {trendChart.secondary_name && (
                      <Line
                        type="monotone"
                        dataKey="value2"
                        name={trendChart.secondary_name}
                        stroke="#D8A76A"
                        strokeWidth={2}
                        dot={false}
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Centre: Category or Regional Performance Chart */}
          <div className={`p-4 rounded-xl border flex flex-col ${cardSurface}`}>
            <div className="mb-3">
              <h3 className="font-display text-sm font-semibold truncate">
                {perfChart?.title || 'Category Performance'}
              </h3>
              <p className={`text-[11px] truncate ${mutedText}`}>
                {perfChart?.subtitle || 'Performance across primary segments'}
              </p>
            </div>
            <div className="h-[235px] w-full">
              {queryLoading && !perfChart ? (
                <div className="h-full rounded-lg skeleton-shimmer flex items-center justify-center text-xs text-[#65736B]">
                  Loading performance chart...
                </div>
              ) : !perfChart?.available || perfChart.data.length === 0 ? (
                <div className="h-full rounded-lg border border-dashed border-[#D9E1DA] flex items-center justify-center text-xs text-center px-4 text-[#65736B]">
                  {perfChart?.empty_reason || 'No categorical dimension available for comparison.'}
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={perfChart.data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="name" tick={axisTick} tickLine={false} axisLine={false} interval={0} tickFormatter={(s) => (String(s).length > 10 ? `${String(s).slice(0, 9)}…` : String(s))} />
                    <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(v) => formatCompact(Number(v))} width={48} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(val: any) => Number(val).toLocaleString()} />
                    <Bar
                      dataKey="value"
                      name={perfChart.measure}
                      radius={[5, 5, 0, 0]}
                      maxBarSize={42}
                      className="cursor-pointer"
                      onClick={(d: any) => {
                        if (d?.name && perfChart.dimension) {
                          onToggleCatFilter(perfChart.dimension, String(d.name));
                        }
                      }}
                    >
                      {perfChart.data.map((entry, i) => {
                        const isSelected = perfChart.dimension && (catFilters[perfChart.dimension] || []).includes(entry.name);
                        return (
                          <Cell
                            key={`perf-bar-${i}`}
                            fill={isSelected ? '#174B3A' : i === 0 ? '#174B3A' : '#2E8060'}
                            fillOpacity={isSelected || i === 0 ? 1 : 0.85}
                          />
                        );
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Right: Distribution / Contribution Donut Chart */}
          <div className={`p-4 rounded-xl border flex flex-col md:col-span-2 xl:col-span-1 ${cardSurface}`}>
            <div className="mb-3">
              <h3 className="font-display text-sm font-semibold truncate">
                {distChart?.title || 'Contribution Mix'}
              </h3>
              <p className={`text-[11px] truncate ${mutedText}`}>
                {distChart?.subtitle || 'Share breakdown across segments'}
              </p>
            </div>
            <div className="h-[235px] w-full flex items-center gap-2">
              {queryLoading && !distChart ? (
                <div className="h-full w-full rounded-lg skeleton-shimmer flex items-center justify-center text-xs text-[#65736B]">
                  Loading distribution chart...
                </div>
              ) : !distChart?.available || distChart.data.length === 0 ? (
                <div className="h-full w-full rounded-lg border border-dashed border-[#D9E1DA] flex items-center justify-center text-xs text-center px-4 text-[#65736B]">
                  {distChart?.empty_reason || 'No distribution breakdown available.'}
                </div>
              ) : (
                <>
                  <div className="w-[54%] h-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={distChart.data}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={48}
                          outerRadius={76}
                          paddingAngle={2}
                          className="cursor-pointer"
                          onClick={(d: any) => {
                            if (d?.name && d.name !== 'Other' && distChart.dimension) {
                              onToggleCatFilter(distChart.dimension, String(d.name));
                            }
                          }}
                        >
                          {distChart.data.map((_, idx) => (
                            <Cell key={`dist-slice-${idx}`} fill={CHART_PALETTE[idx % CHART_PALETTE.length]} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={tooltipStyle} formatter={(val: any) => Number(val).toLocaleString()} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="w-[46%] space-y-2 overflow-y-auto max-h-[215px] pr-1">
                    {distChart.data.map((seg, idx) => (
                      <button
                        key={seg.name}
                        type="button"
                        onClick={() => {
                          if (seg.name !== 'Other' && distChart.dimension) {
                            onToggleCatFilter(distChart.dimension, seg.name);
                          }
                        }}
                        className="w-full flex items-center justify-between gap-2 text-left text-[11px] hover:opacity-80 transition-opacity"
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length] }}
                          />
                          <span className="truncate font-medium">{seg.name}</span>
                        </span>
                        <span className="font-mono font-semibold tabular-nums shrink-0">{seg.share_pct}%</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </section>

        {/* ==================== 5. ROW 3 — COMPARATIVE ANALYSIS, PERFORMANCE TABLE & TOP 5 ==================== */}
        <section aria-label="Comparative Analysis and Rankings" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {/* Left: Actual vs Target / Comparative Analysis */}
          <div className={`p-4 rounded-xl border flex flex-col ${cardSurface}`}>
            <div className="mb-3">
              <h3 className="font-display text-sm font-semibold truncate">
                {compPanel?.title || 'Comparative Performance'}
              </h3>
              <p className={`text-[11px] truncate ${mutedText}`}>
                {compPanel?.subtitle || 'Actual vs target or companion metric'}
              </p>
            </div>
            <div className="h-[240px] w-full">
              {queryLoading && !compPanel ? (
                <div className="h-full rounded-lg skeleton-shimmer" />
              ) : !compPanel?.available || compPanel.data.length === 0 ? (
                <div className="h-full rounded-lg border border-dashed border-[#D9E1DA] flex flex-col items-center justify-center gap-1.5 text-xs text-center px-5 text-[#65736B]">
                  <BarChart3 className="w-5 h-5 text-[#96A99D]" />
                  <span>{compPanel?.empty_reason || 'No target or companion metric column detected in this dataset.'}</span>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={compPanel.data} margin={{ top: 8, right: 10, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="name" tick={axisTick} tickLine={false} axisLine={false} interval={0} tickFormatter={(s) => (String(s).length > 9 ? `${String(s).slice(0, 8)}…` : String(s))} />
                    <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(v) => formatCompact(Number(v))} width={46} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(val: any) => Number(val).toLocaleString()} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="actual" name={compPanel.series1_label} fill="#174B3A" radius={[4, 4, 0, 0]} maxBarSize={24} />
                    <Bar dataKey="comparison" name={compPanel.series2_label} fill="#D8A76A" radius={[4, 4, 0, 0]} maxBarSize={24} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Centre: Performance Analysis Table */}
          <div className={`p-4 rounded-xl border flex flex-col ${cardSurface}`}>
            <div className="mb-3">
              <h3 className="font-display text-sm font-semibold truncate">
                {perfTable?.title || 'Performance Analysis Table'}
              </h3>
              <p className={`text-[11px] truncate ${mutedText}`}>
                Segment volume, averages, and contribution share
              </p>
            </div>
            <div className="h-[240px] overflow-auto">
              {queryLoading && !perfTable ? (
                <div className="h-full rounded-lg skeleton-shimmer" />
              ) : !perfTable?.available || perfTable.rows.length === 0 ? (
                <div className="h-full rounded-lg border border-dashed border-[#D9E1DA] flex items-center justify-center text-xs text-center px-4 text-[#65736B]">
                  {perfTable?.empty_reason || 'No categorical breakdown available.'}
                </div>
              ) : (
                <table className="w-full text-[11px] text-left border-collapse">
                  <thead className={`sticky top-0 z-10 ${isDark ? 'bg-[#1D2420] text-[#C7D8C5]' : 'bg-[#F5F2EA] text-[#48574E]'}`}>
                    <tr className="border-b border-[#D9E1DA]/70">
                      <th className="py-2 px-2 font-semibold">{perfTable.dimension}</th>
                      <th className="py-2 px-2 font-semibold text-right">Rows</th>
                      <th className="py-2 px-2 font-semibold text-right">{perfTable.measure}</th>
                      <th className="py-2 px-2 font-semibold text-right">
                        {perfTable.has_margin ? 'Margin' : 'Avg'}
                      </th>
                      <th className="py-2 px-2 font-semibold text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D9E1DA]/50">
                    {perfTable.rows.map((r) => (
                      <tr key={r.segment} className={isDark ? 'hover:bg-white/5' : 'hover:bg-[#F5F2EA]/70'}>
                        <td className="py-2 px-2 font-medium max-w-[110px] truncate" title={r.segment}>
                          {r.segment}
                        </td>
                        <td className={`py-2 px-2 text-right font-mono tabular-nums ${mutedText}`}>
                          {r.count.toLocaleString()}
                        </td>
                        <td className="py-2 px-2 text-right font-mono font-semibold tabular-nums">
                          {formatCompact(r.total)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {perfTable.has_margin && r.margin_pct !== undefined ? (
                            <span className="text-[#174B3A] font-semibold">{r.margin_pct}%</span>
                          ) : (
                            formatCompact(r.avg)
                          )}
                        </td>
                        <td className="py-2 px-2 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5 w-16">
                            <div className="w-8 h-1.5 rounded-full bg-[#E3EAE3] overflow-hidden">
                              <div className="h-full bg-[#2E8060] rounded-full" style={{ width: `${Math.min(100, r.share_pct)}%` }} />
                            </div>
                            <span className="font-mono text-[10px] tabular-nums">{r.share_pct}%</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Right: Top 5 Performers & Lowest Contributors */}
          <div className={`p-4 rounded-xl border flex flex-col md:col-span-2 xl:col-span-1 ${cardSurface}`}>
            <div className="mb-3">
              <h3 className="font-display text-sm font-semibold truncate">
                {topPerf?.title || 'Top 5 Performers'}
              </h3>
              <p className={`text-[11px] truncate ${mutedText}`}>
                {topPerf?.subtitle || 'Highest & lowest contributors'}
              </p>
            </div>
            <div className="h-[240px] flex flex-col justify-between overflow-y-auto pr-0.5">
              {queryLoading && !topPerf ? (
                <div className="h-full rounded-lg skeleton-shimmer" />
              ) : !topPerf?.available || topPerf.top.length === 0 ? (
                <div className="h-full rounded-lg border border-dashed border-[#D9E1DA] flex items-center justify-center text-xs text-center px-4 text-[#65736B]">
                  {topPerf?.empty_reason || 'No ranking dimension available.'}
                </div>
              ) : (
                <>
                  <div className="space-y-2.5">
                    {topPerf.top.map((item, i) => {
                      const pctWidth = Math.max(6, Math.round((Math.abs(item.value) / maxTopVal) * 100));
                      return (
                        <div key={item.name} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="flex items-center gap-1.5 min-w-0">
                              <span className="w-4 h-4 rounded-full bg-[#E3EAE3] text-[#174B3A] text-[10px] font-bold flex items-center justify-center shrink-0">
                                {i + 1}
                              </span>
                              <span className="font-medium truncate" title={item.name}>
                                {item.name}
                              </span>
                            </span>
                            <span className="font-mono text-[11px] font-semibold tabular-nums shrink-0">
                              {formatCompact(item.value)}{' '}
                              <span className={`font-normal ${mutedText}`}>({item.share_pct}%)</span>
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[#E3EAE3] overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${pctWidth}%`,
                                backgroundColor: i === 0 ? '#174B3A' : i === 1 ? '#2E8060' : '#4D8B72',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {topPerf.bottom && topPerf.bottom.length > 0 && (
                    <div className={`mt-3 pt-2.5 border-t ${isDark ? 'border-[#34423B]' : 'border-[#D9E1DA]'}`}>
                      <div className={`text-[10px] uppercase tracking-wider font-semibold mb-1.5 ${mutedText}`}>
                        Lowest Contributors
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {topPerf.bottom.map((b) => (
                          <div
                            key={b.name}
                            className={`px-2 py-1 rounded-md text-[11px] flex items-center justify-between gap-1 ${
                              isDark ? 'bg-white/5' : 'bg-[#F5F2EA]'
                            }`}
                          >
                            <span className="truncate" title={b.name}>{b.name}</span>
                            <span className="font-mono font-semibold text-[#A3423C] shrink-0">
                              {formatCompact(b.value)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </section>

        {/* ==================== 6. ROW 4 — COMPACT KEY TREND CARDS ==================== */}
        {keyTrends.length > 0 && (
          <section aria-label="Key Metric Trends" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {keyTrends.map((tr) => {
              const isUp = tr.direction === 'up';
              const isDown = tr.direction === 'down';
              const stroke = isDown ? '#C65C55' : '#2E8060';
              return (
                <div key={tr.id} className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${cardSurface}`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className={`text-[11px] font-semibold uppercase tracking-wider truncate ${mutedText}`}>
                        {tr.metric}
                      </span>
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#E3EAE3] text-[#174B3A] font-semibold">
                        {tr.agg_label}
                      </span>
                    </div>
                    <div className="font-display text-lg font-bold tracking-tight tabular-nums mt-1 truncate">
                      {tr.formatted_value}
                    </div>
                    <div className="flex items-center gap-1.5 mt-1 text-[10px]">
                      {tr.change_pct !== null ? (
                        <span
                          className={`inline-flex items-center gap-0.5 font-semibold ${
                            isUp ? 'text-[#174B3A]' : isDown ? 'text-[#A3423C]' : mutedText
                          }`}
                        >
                          {isUp ? <ArrowUpRight className="w-3 h-3" /> : isDown ? <ArrowDownRight className="w-3 h-3" /> : null}
                          {tr.change_pct > 0 ? '+' : ''}
                          {tr.change_pct}%
                        </span>
                      ) : (
                        <span className={mutedText}>Stable</span>
                      )}
                      <span className={mutedText}>· {tr.period_label}</span>
                    </div>
                  </div>
                  <div className="w-24 h-12 shrink-0">
                    {tr.sparkline.length >= 2 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={tr.sparkline}>
                          <Line type="monotone" dataKey="value" stroke={stroke} strokeWidth={2} dot={false} isAnimationActive={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className={`h-full flex items-center justify-center text-[10px] ${mutedText}`}>—</div>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {/* ==================== 7. BOTTOM SECTION — FULL-WIDTH BUSINESS INSIGHTS ==================== */}
        <section aria-label="Dynamic Business Insights" className={`p-4 rounded-xl border ${cardSurface}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[#E3EAE3] flex items-center justify-center">
                <Lightbulb className="w-4 h-4 text-[#174B3A]" />
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold">Automated Business Insights</h3>
                <p className={`text-[11px] ${mutedText}`}>
                  Dynamically generated from active dataset metrics ({(queryResult?.kpis?.filtered_records ?? analysis.kpis.cleaned_records).toLocaleString()} records)
                </p>
              </div>
            </div>
            <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full bg-[#E3EAE3] text-[#174B3A]">
              {businessInsights.length} Live Signals
            </span>
          </div>

          {businessInsights.length === 0 ? (
            <div className={`text-xs py-4 text-center ${mutedText}`}>
              Adjust filters or select a dataset with numerical and categorical fields to compute automated business insights.
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${
                businessInsights.length >= 5
                  ? 'xl:grid-cols-5'
                  : businessInsights.length === 4
                  ? 'xl:grid-cols-4'
                  : 'xl:grid-cols-3'
              }`}
            >
              {businessInsights.map((ins) => {
                const badgeClass =
                  ins.tone === 'positive'
                    ? 'bg-[#E3EAE3] text-[#174B3A]'
                    : ins.tone === 'warning'
                    ? 'bg-[#FBF0DE] text-[#9A6B2F]'
                    : 'bg-[#E8EFF2] text-[#2F5364]';
                return (
                  <div
                    key={ins.id}
                    className={`p-3 rounded-lg border flex flex-col justify-between gap-2 ${
                      isDark ? 'bg-[#1D2420] border-[#34423B]' : 'bg-[#F5F2EA]/75 border-[#D9E1DA]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1.5 mb-1.5">
                        <span className={`text-[10px] font-semibold uppercase tracking-wider truncate ${mutedText}`}>
                          {ins.category}
                        </span>
                        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap ${badgeClass}`}>
                          {ins.metric_badge}
                        </span>
                      </div>
                      <h4 className="text-xs font-semibold leading-snug mb-1">{ins.title}</h4>
                      <p className={`text-[11px] leading-relaxed ${mutedText}`}>{ins.detail}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
});
