import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Filter,
  Image as ImageIcon,
  Palette,
  Printer,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';
import type { AnalysisDashboard } from '../types';

interface BrandTheme {
  primary: string;
  secondary: string;
  accent: string;
  softBg: string;
  palette: string[];
}

const DEFAULT_THEME: BrandTheme = {
  primary: '#1d4ed8',
  secondary: '#0f172a',
  accent: '#0ea5e9',
  softBg: '#eff6ff',
  palette: ['#1d4ed8', '#0ea5e9', '#6366f1', '#10b981', '#f59e0b', '#ec4899'],
};

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
  );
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

/** Extract dominant non-neutral brand colors from an uploaded logo image via Canvas. */
function extractColorsFromImage(dataUrl: string): Promise<BrandTheme> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const size = 64;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(DEFAULT_THEME);
      ctx.drawImage(img, 0, 0, size, size);
      const { data } = ctx.getImageData(0, 0, size, size);

      const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const a = data[i + 3];
        if (a < 140) continue;
        // Skip near-white and near-black background pixels
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        if (max > 240 && min > 225) continue;
        if (max < 25) continue;

        const key = `${Math.round(r / 32) * 32},${Math.round(g / 32) * 32},${Math.round(b / 32) * 32}`;
        const existing = buckets.get(key);
        if (existing) {
          existing.r += r;
          existing.g += g;
          existing.b += b;
          existing.count += 1;
        } else {
          buckets.set(key, { r, g, b, count: 1 });
        }
      }

      const sorted = Array.from(buckets.values())
        .sort((a, b) => b.count - a.count)
        .map((c) => rgbToHex(c.r / c.count, c.g / c.count, c.b / c.count));

      const unique = Array.from(new Set(sorted));
      if (unique.length === 0) return resolve(DEFAULT_THEME);

      const primary = unique[0];
      const accent = unique[1] || lightenHex(primary, 0.35);
      const secondary = unique[2] || darkenHex(primary, 0.45);
      const palette = [
        primary,
        accent,
        secondary,
        lightenHex(primary, 0.45),
        '#10b981',
        '#f59e0b',
      ];
      resolve({
        primary,
        secondary,
        accent,
        softBg: lightenHex(primary, 0.92),
        palette,
      });
    };
    img.onerror = () => resolve(DEFAULT_THEME);
    img.src = dataUrl;
  });
}

export const PowerBiStudioPage: React.FC<{ analysis: AnalysisDashboard | null }> = ({ analysis }) => {
  const [companyName, setCompanyName] = useState('Acme Analytics Corp');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [theme, setTheme] = useState<BrandTheme>(DEFAULT_THEME);

  const [rawRows, setRawRows] = useState<Record<string, any>[]>([]);
  const [selectedDim, setSelectedDim] = useState<string>('');
  const [selectedMetric, setSelectedMetric] = useState<string>('');
  const [activeFilterVal, setActiveFilterVal] = useState<string>('ALL');

  const catCols: string[] = analysis?.understanding?.categorical_columns || [];
  const numCols: string[] = analysis?.understanding?.numerical_columns || [];

  useEffect(() => {
    if (!analysis || analysis.status !== 'completed') return;
    if (catCols[0] && !selectedDim) setSelectedDim(catCols[0]);
    if (numCols[0] && !selectedMetric) {
      const target = (analysis.understanding?.target_candidates || [])[0];
      setSelectedMetric(target && numCols.includes(target) ? target : numCols[0]);
    }
    api
      .previewDataset(analysis.dataset_id, { version: 'cleaned', page: 1, pageSize: 100 })
      .then((res) => setRawRows(res.rows))
      .catch(() => {});
  }, [analysis?.id, analysis?.status]);

  const handleLogoUpload = async (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result);
      setLogoUrl(dataUrl);
      const extracted = await extractColorsFromImage(dataUrl);
      setTheme(extracted);
    };
    reader.readAsDataURL(file);
  };

  // Interactive Power BI Slicer values
  const filterOptions = useMemo(() => {
    if (!selectedDim) return [];
    const vals = Array.from(new Set(rawRows.map((r) => String(r[selectedDim] ?? 'Unknown'))));
    return vals.slice(0, 12);
  }, [rawRows, selectedDim]);

  const filteredRows = useMemo(() => {
    if (activeFilterVal === 'ALL' || !selectedDim) return rawRows;
    return rawRows.filter((r) => String(r[selectedDim] ?? 'Unknown') === activeFilterVal);
  }, [rawRows, selectedDim, activeFilterVal]);

  // Live aggregated KPIs & Visuals from filtered rows
  const biMetrics = useMemo(() => {
    const vals = filteredRows.map((r) => Number(r[selectedMetric])).filter((v) => !Number.isNaN(v));
    const total = vals.reduce((a, b) => a + b, 0);
    const avg = vals.length ? total / vals.length : 0;
    const max = vals.length ? Math.max(...vals) : 0;
    return { count: filteredRows.length, total, avg, max };
  }, [filteredRows, selectedMetric]);

  const groupedByDim = useMemo(() => {
    if (!selectedDim || !selectedMetric) return [];
    const map = new Map<string, { name: string; total: number; count: number }>();
    filteredRows.forEach((r) => {
      const key = String(r[selectedDim] ?? 'Unknown');
      const val = Number(r[selectedMetric]) || 0;
      const cur = map.get(key) || { name: key, total: 0, count: 0 };
      cur.total += val;
      cur.count += 1;
      map.set(key, cur);
    });
    return Array.from(map.values())
      .map((x) => ({ ...x, total: Number(x.total.toFixed(2)), avg: Number((x.total / Math.max(x.count, 1)).toFixed(2)) }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 10);
  }, [filteredRows, selectedDim, selectedMetric]);

  if (!analysis || analysis.status !== 'completed') {
    return (
      <div className="card-surface p-8 text-center text-sm text-slate-500">
        Upload and complete an analysis to launch the branded Power BI / Tableau Dashboard Builder.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Brand & Logo Studio Controls */}
      <div className="card-surface p-4 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-slate-400" />
            <input
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Company Name"
              className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
            />
          </div>

          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer">
            <ImageIcon className="w-3.5 h-3.5" />
            Upload Company Logo
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleLogoUpload(f);
              }}
            />
          </label>

          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Palette className="w-3.5 h-3.5" />
            <span>Brand Palette:</span>
            {[theme.primary, theme.accent, theme.secondary].map((hex, idx) => (
              <input
                key={idx}
                type="color"
                value={hex}
                onChange={(e) => {
                  const val = e.target.value;
                  setTheme((prev) => ({
                    ...prev,
                    primary: idx === 0 ? val : prev.primary,
                    accent: idx === 1 ? val : prev.accent,
                    secondary: idx === 2 ? val : prev.secondary,
                    softBg: idx === 0 ? lightenHex(val, 0.92) : prev.softBg,
                    palette: [
                      idx === 0 ? val : prev.primary,
                      idx === 1 ? val : prev.accent,
                      idx === 2 ? val : prev.secondary,
                      ...prev.palette.slice(3),
                    ],
                  }));
                }}
                className="w-6 h-6 rounded border border-slate-200 cursor-pointer"
                title="Customize brand color"
              />
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setLogoUrl(null);
              setTheme(DEFAULT_THEME);
              setActiveFilterVal('ALL');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
          <button
            onClick={() => window.print()}
            style={{ backgroundColor: theme.primary }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-white text-xs font-medium shadow-sm hover:opacity-90"
          >
            <Printer className="w-3.5 h-3.5" />
            Export / Print View
          </button>
        </div>
      </div>

      {/* Branded Power BI / Tableau Executive Canvas */}
      <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-white">
        {/* Branded Top Header */}
        <div
          style={{ background: `linear-gradient(135deg, ${theme.secondary} 0%, ${theme.primary} 100%)` }}
          className="px-6 py-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3.5">
            {logoUrl ? (
              <img src={logoUrl} alt={companyName} className="w-11 h-11 rounded-xl object-contain bg-white p-1.5 shadow" />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-white" />
              </div>
            )}
            <div>
              <div className="text-lg font-bold tracking-tight">{companyName}</div>
              <div className="text-xs text-white/80">
                Executive BI Dashboard • {analysis.dataset_name} ({analysis.detected_domain})
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <select
              value={selectedDim}
              onChange={(e) => {
                setSelectedDim(e.target.value);
                setActiveFilterVal('ALL');
              }}
              className="px-2.5 py-1.5 rounded-lg bg-white/15 text-white border border-white/25 text-xs focus:outline-none"
            >
              {catCols.map((c) => (
                <option key={c} value={c} className="text-slate-900">
                  Dimension: {c}
                </option>
              ))}
            </select>
            <select
              value={selectedMetric}
              onChange={(e) => setSelectedMetric(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-white/15 text-white border border-white/25 text-xs focus:outline-none"
            >
              {numCols.map((c) => (
                <option key={c} value={c} className="text-slate-900">
                  Metric: {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Interactive Power BI Slicer Bar */}
        <div style={{ backgroundColor: theme.softBg }} className="px-6 py-3 border-b border-slate-200/80 flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 mr-1">
            <Filter className="w-3.5 h-3.5" style={{ color: theme.primary }} />
            Slicer ({selectedDim}):
          </span>
          <button
            onClick={() => setActiveFilterVal('ALL')}
            style={activeFilterVal === 'ALL' ? { backgroundColor: theme.primary, color: '#fff' } : undefined}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
              activeFilterVal === 'ALL' ? '' : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            All
          </button>
          {filterOptions.map((opt) => (
            <button
              key={opt}
              onClick={() => setActiveFilterVal(opt)}
              style={activeFilterVal === opt ? { backgroundColor: theme.primary, color: '#fff' } : undefined}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                activeFilterVal === opt ? '' : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>

        {/* KPI Ribbon */}
        <div className="p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: `Total ${selectedMetric}`, value: biMetrics.total.toLocaleString(undefined, { maximumFractionDigits: 1 }) },
            { label: `Average ${selectedMetric}`, value: biMetrics.avg.toLocaleString(undefined, { maximumFractionDigits: 2 }) },
            { label: `Peak ${selectedMetric}`, value: biMetrics.max.toLocaleString(undefined, { maximumFractionDigits: 1 }) },
            { label: 'Filtered Records', value: biMetrics.count.toLocaleString() },
          ].map((k) => (
            <div
              key={k.label}
              className="p-4 rounded-xl border border-slate-200/80 bg-white relative overflow-hidden"
            >
              <div style={{ backgroundColor: theme.primary }} className="absolute top-0 left-0 right-0 h-1" />
              <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">{k.label}</div>
              <div className="mt-1.5 text-2xl font-bold" style={{ color: theme.secondary }}>
                {k.value}
              </div>
            </div>
          ))}
        </div>

        {/* Power BI Multi-Visual Grid */}
        <div className="px-6 pb-6 grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Bar Chart */}
          <div className="p-4 rounded-xl border border-slate-200/80">
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              {selectedMetric} by {selectedDim}
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={groupedByDim}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Bar dataKey="total" name={selectedMetric} fill={theme.primary} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Donut Share */}
          <div className="p-4 rounded-xl border border-slate-200/80">
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              Share Breakdown ({selectedDim})
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={groupedByDim} dataKey="total" nameKey="name" cx="50%" cy="50%" innerRadius={52} outerRadius={86} paddingAngle={2}>
                    {groupedByDim.map((_, i) => (
                      <Cell key={i} fill={theme.palette[i % theme.palette.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Time Trend if available */}
          {analysis.eda?.time_trends?.points?.length > 1 && (
            <div className="p-4 rounded-xl border border-slate-200/80 lg:col-span-2">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Performance Trend ({analysis.eda.time_trends.metric})
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analysis.eda.time_trends.points}>
                    <defs>
                      <linearGradient id="pbiBrandGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={theme.primary} stopOpacity={0.3} />
                        <stop offset="95%" stopColor={theme.primary} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip />
                    <Area type="monotone" dataKey="total" stroke={theme.primary} strokeWidth={2.5} fill="url(#pbiBrandGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
