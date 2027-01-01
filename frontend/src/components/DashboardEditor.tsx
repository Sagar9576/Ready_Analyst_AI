import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Copy,
  Database,
  Eye,
  FileText,
  GripVertical,
  History,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  Pencil,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  Save,
  Trash2,
  Type,
  Undo2,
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
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';

export interface EditorWidget {
  id: string;
  pageId: string;
  kind: 'chart' | 'kpi' | 'text' | 'image' | 'shape';
  title: string;
  subtitle?: string;
  type: 'bar' | 'horizontal_bar' | 'line' | 'area' | 'pie' | 'donut' | 'radar' | 'table';
  dimension: string;
  measure: string;
  agg: 'sum' | 'mean' | 'count' | 'min' | 'max';
  span: 1 | 2;
  color: string;
  numberFormat?: 'number' | 'currency' | 'percent';
  currencySymbol?: string;
  textContent?: string;
  imageUrl?: string;
  fontSize?: 'sm' | 'base' | 'lg';
  showLegend?: boolean;
}

export interface EditorPage {
  id: string;
  name: string;
}

interface DashboardEditorProps {
  datasetId: string;
  datasetName: string;
  analysisId: string;
  detectedDomain: string;
  dashboardId: string | null;
  dashboardName: string;
  catCols: string[];
  numCols: string[];
  dateCols: string[];
  primaryMetric: string;
  brandPrimary: string;
  brandPalette: string[];
  initialVisuals: any[];
  onSaved: (savedId: string, savedName: string, updatedVisuals: any[]) => void;
  onExit: () => void;
}

const GALLERY_ITEMS: { label: string; kind: EditorWidget['kind']; type?: EditorWidget['type'] }[] = [
  { label: 'Bar Chart', kind: 'chart', type: 'bar' },
  { label: 'Horizontal Bar', kind: 'chart', type: 'horizontal_bar' },
  { label: 'Line Chart', kind: 'chart', type: 'line' },
  { label: 'Area Chart', kind: 'chart', type: 'area' },
  { label: 'Pie Chart', kind: 'chart', type: 'pie' },
  { label: 'Donut Chart', kind: 'chart', type: 'donut' },
  { label: 'Radar Chart', kind: 'chart', type: 'radar' },
  { label: 'Data Table', kind: 'chart', type: 'table' },
  { label: 'KPI Card', kind: 'kpi' },
  { label: 'Text Block', kind: 'text' },
  { label: 'Image', kind: 'image' },
  { label: 'Divider / Shape', kind: 'shape' },
];

export const DashboardEditor: React.FC<DashboardEditorProps> = ({
  datasetId,
  datasetName,
  analysisId,
  detectedDomain,
  dashboardId: propDashboardId,
  dashboardName: propDashboardName,
  catCols,
  numCols,
  dateCols,
  primaryMetric,
  brandPrimary,
  brandPalette,
  initialVisuals,
  onSaved,
  onExit,
}) => {
  const [dashboardId, setDashboardId] = useState<string | null>(propDashboardId);
  const [name, setName] = useState(propDashboardName || 'Ready Dash Custom Report');
  const [previewMode, setPreviewMode] = useState(false);

  const normalizeInitial = (): { pages: EditorPage[]; widgets: EditorWidget[] } => {
    const defaultPage: EditorPage = { id: 'page_1', name: 'Executive Summary' };
    const widgets: EditorWidget[] = (initialVisuals || []).map((v: any, idx: number) => ({
      id: v.id || `w_${idx + 1}`,
      pageId: v.pageId || 'page_1',
      kind: v.kind || 'chart',
      title: v.title || `Visual ${idx + 1}`,
      subtitle: v.subtitle || '',
      type: v.type || 'bar',
      dimension: v.dimension || catCols[0] || '',
      measure: v.measure || primaryMetric,
      agg: v.agg || 'sum',
      span: v.span === 2 ? 2 : 1,
      color: v.color || brandPrimary,
      numberFormat: v.numberFormat || 'number',
      currencySymbol: v.currencySymbol || '$',
      textContent: v.textContent || '',
      imageUrl: v.imageUrl || '',
      fontSize: v.fontSize || 'base',
      showLegend: v.showLegend ?? true,
    }));
    const pageIds = Array.from(new Set(widgets.map((w) => w.pageId)));
    const pages: EditorPage[] =
      pageIds.length > 0
        ? pageIds.map((pid, i) => ({ id: pid, name: i === 0 ? 'Executive Summary' : `Page ${i + 1}` }))
        : [defaultPage];
    return { pages, widgets };
  };

  const init = normalizeInitial();
  const [aiOriginalSnapshot] = useState<EditorWidget[]>(init.widgets);
  const [pages, setPages] = useState<EditorPage[]>(init.pages);
  const [activePageId, setActivePageId] = useState<string>(init.pages[0].id);
  const [widgets, setWidgets] = useState<EditorWidget[]>(init.widgets);
  const [selectedId, setSelectedId] = useState<string | null>(init.widgets[0]?.id || null);

  // Undo / Redo stacks
  const [past, setPast] = useState<EditorWidget[][]>([]);
  const [future, setFuture] = useState<EditorWidget[][]>([]);

  // Server-computed visual data
  const [visualData, setVisualData] = useState<Record<string, any[]>>({});
  const [kpiSummary, setKpiSummary] = useState<any>(null);
  const [versions, setVersions] = useState<any[]>([]);
  const [showVersions, setShowVersions] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const commitWidgets = (next: EditorWidget[]) => {
    setPast((p) => [...p.slice(-24), widgets]);
    setFuture([]);
    setWidgets(next);
  };

  const handleUndo = () => {
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    setFuture((f) => [widgets, ...f]);
    setPast((p) => p.slice(0, -1));
    setWidgets(prev);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setPast((p) => [...p, widgets]);
    setFuture((f) => f.slice(1));
    setWidgets(next);
  };

  // Query backend for chart & KPI values with AbortController + debounce (avoids redundant calls while typing titles)
  const widgetQueryKey = JSON.stringify(
    widgets
      .filter((w) => w.kind === 'chart' || w.kind === 'kpi')
      .map((w) => [w.id, w.dimension || catCols[0] || '', w.measure || primaryMetric, w.agg])
  );

  useEffect(() => {
    const chartWidgets = widgets.filter((w) => w.kind === 'chart' || w.kind === 'kpi');
    if (chartWidgets.length === 0) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api
        .queryDashboard(
          {
            dataset_id: datasetId,
            visuals: chartWidgets.map((w) => ({
              id: w.id,
              dimension: w.dimension || catCols[0] || '',
              measure: w.measure || primaryMetric,
              agg: w.agg,
            })),
            primary_metric: primaryMetric,
          },
          { signal: controller.signal }
        )
        .then((res) => {
          if (controller.signal.aborted) return;
          setVisualData(res.visual_data || {});
          setKpiSummary(res.kpis || null);
        })
        .catch(() => {});
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [widgetQueryKey, datasetId, primaryMetric]);

  useEffect(() => {
    if (dashboardId) {
      api.listDashboardVersions(dashboardId).then(setVersions).catch(() => {});
    }
  }, [dashboardId]);

  const addWidget = (kind: EditorWidget['kind'], type: EditorWidget['type'] = 'bar') => {
    const id = `w_${Date.now()}`;
    const newWidget: EditorWidget = {
      id,
      pageId: activePageId,
      kind,
      type,
      title:
        kind === 'kpi'
          ? `Total ${primaryMetric}`
          : kind === 'text'
          ? 'Executive Note'
          : kind === 'image'
          ? 'Brand Visual'
          : kind === 'shape'
          ? 'Section Divider'
          : `${primaryMetric} by ${catCols[0] || 'Category'}`,
      subtitle: '',
      dimension: catCols[0] || '',
      measure: primaryMetric,
      agg: 'sum',
      span: kind === 'shape' ? 2 : 1,
      color: brandPrimary,
      numberFormat: 'number',
      currencySymbol: '$',
      textContent: kind === 'text' ? 'Add key executive commentary, targets, or methodology notes here.' : '',
      imageUrl: '',
      fontSize: 'base',
      showLegend: true,
    };
    commitWidgets([...widgets, newWidget]);
    setSelectedId(id);
  };

  const updateSelected = (patch: Partial<EditorWidget>) => {
    if (!selectedId) return;
    commitWidgets(widgets.map((w) => (w.id === selectedId ? { ...w, ...patch } : w)));
  };

  const handleSave = async () => {
    const payload = {
      dataset_id: datasetId,
      analysis_id: analysisId,
      name: name.trim() || 'Ready Dash Custom Report',
      template_domain: detectedDomain,
      visuals: widgets,
    };
    let savedId = dashboardId;
    if (dashboardId) {
      await api.updateDashboard(dashboardId, payload);
    } else {
      const created = await api.createDashboard(payload);
      savedId = created.id;
      setDashboardId(created.id);
    }
    if (savedId) {
      api.listDashboardVersions(savedId).then(setVersions).catch(() => {});
      onSaved(savedId, payload.name, widgets);
    }
    setStatusMsg('Saved!');
    setTimeout(() => setStatusMsg(null), 2200);
  };

  const handleResetToAi = () => {
    commitWidgets(aiOriginalSnapshot);
    setStatusMsg('Restored Original AI Layout');
    setTimeout(() => setStatusMsg(null), 2200);
  };

  const handleDropOnWidget = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    const fromIdx = widgets.findIndex((w) => w.id === draggedId);
    const toIdx = widgets.findIndex((w) => w.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const copy = [...widgets];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    commitWidgets(copy);
    setDraggedId(null);
  };

  const pageWidgets = widgets.filter((w) => w.pageId === activePageId);
  const selectedWidget = widgets.find((w) => w.id === selectedId) || null;

  const formatKpiVal = (w: EditorWidget) => {
    const rows = visualData[w.id] || [];
    const total = rows.reduce((acc, r) => acc + (Number(r.value) || 0), 0);
    const val = w.agg === 'mean' && rows.length ? total / rows.length : total || kpiSummary?.total || 0;
    if (w.numberFormat === 'currency') return `${w.currencySymbol || '$'}${val.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
    if (w.numberFormat === 'percent') return `${(val * 100).toFixed(1)}%`;
    return val.toLocaleString(undefined, { maximumFractionDigits: 2 });
  };

  return (
    <div className="space-y-4">
      {/* TOP EDITOR TOOLBAR */}
      <div className="card-surface px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onExit}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg w-48"
          />
          <button
            onClick={handleSave}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
          >
            <Save className="w-3.5 h-3.5" />
            Save
          </button>
          <button
            onClick={handleUndo}
            disabled={past.length === 0}
            title="Undo"
            className="p-1.5 rounded-lg border border-slate-200 text-slate-700 disabled:opacity-35 hover:bg-slate-50"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleRedo}
            disabled={future.length === 0}
            title="Redo"
            className="p-1.5 rounded-lg border border-slate-200 text-slate-700 disabled:opacity-35 hover:bg-slate-50"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => addWidget('chart', 'bar')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
          >
            <Plus className="w-3.5 h-3.5" />
            Visual
          </button>
          <button
            onClick={() => addWidget('kpi')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium hover:bg-slate-50"
          >
            <BarChart3 className="w-3.5 h-3.5 text-blue-600" />
            KPI
          </button>
          <button
            onClick={() => addWidget('text')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium hover:bg-slate-50"
          >
            <Type className="w-3.5 h-3.5" />
            Text
          </button>
          <button
            onClick={() => addWidget('image')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium hover:bg-slate-50"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Image
          </button>
          <button
            onClick={() => addWidget('shape')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium hover:bg-slate-50"
          >
            <Minus className="w-3.5 h-3.5" />
            Divider
          </button>
        </div>

        <div className="flex items-center gap-2">
          {statusMsg && <span className="text-xs font-medium text-emerald-600">{statusMsg}</span>}
          <button
            onClick={handleResetToAi}
            title="Reset to Original AI Snapshot"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset AI
          </button>
          {dashboardId && (
            <button
              onClick={() => setShowVersions((s) => !s)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50"
            >
              <History className="w-3.5 h-3.5" />
              Versions ({versions.length})
            </button>
          )}
          <button
            onClick={() => setPreviewMode((p) => !p)}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium ${
              previewMode ? 'bg-indigo-600 text-white' : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {previewMode ? <Pencil className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {previewMode ? 'Edit Mode' : 'Preview'}
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium"
          >
            <Printer className="w-3.5 h-3.5" />
            Export
          </button>
        </div>
      </div>

      {/* VERSION HISTORY DRAWER */}
      {showVersions && dashboardId && (
        <div className="card-surface p-4 space-y-2 print:hidden">
          <div className="text-xs font-semibold text-slate-700">Saved Version History</div>
          <div className="flex flex-wrap gap-2">
            {versions.map((v) => (
              <button
                key={v.id}
                onClick={async () => {
                  const restored = await api.restoreDashboardVersion(dashboardId, v.id);
                  if (restored.visuals) setWidgets(restored.visuals);
                  setShowVersions(false);
                  setStatusMsg(`Restored v${v.version_number}`);
                  setTimeout(() => setStatusMsg(null), 2200);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs hover:bg-blue-50 hover:border-blue-300"
              >
                <b>v{v.version_number}</b> — {v.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 3-PANE POWER BI DESKTOP WORKSPACE */}
      <div className={`grid gap-4 ${previewMode ? 'grid-cols-1' : 'grid-cols-1 xl:grid-cols-12'}`}>
        {/* LEFT PANE: DATA FIELDS & VISUALIZATION GALLERY */}
        {!previewMode && (
          <div className="xl:col-span-3 space-y-4 print:hidden">
            <div className="card-surface p-4 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Database className="w-3.5 h-3.5 text-blue-600" />
                Data Fields ({datasetName})
              </div>
              <div className="space-y-2 max-h-56 overflow-y-auto text-xs">
                <div>
                  <div className="text-[10px] font-semibold text-slate-400 uppercase mb-1">Numerical (Click → Y-Axis)</div>
                  <div className="flex flex-wrap gap-1">
                    {numCols.map((c) => (
                      <button
                        key={c}
                        onClick={() => updateSelected({ measure: c })}
                        className="px-2 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 text-[11px] font-medium"
                      >
                        # {c}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold text-slate-400 uppercase mb-1">Categorical (Click → X-Axis)</div>
                  <div className="flex flex-wrap gap-1">
                    {catCols.map((c) => (
                      <button
                        key={c}
                        onClick={() => updateSelected({ dimension: c })}
                        className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-[11px] font-medium"
                      >
                        Aa {c}
                      </button>
                    ))}
                  </div>
                </div>
                {dateCols.length > 0 && (
                  <div>
                    <div className="text-[10px] font-semibold text-slate-400 uppercase mb-1">Date Columns</div>
                    <div className="flex flex-wrap gap-1">
                      {dateCols.map((c) => (
                        <span key={c} className="px-2 py-1 rounded bg-amber-50 text-amber-700 text-[11px]">
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="card-surface p-4 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Layers className="w-3.5 h-3.5 text-indigo-600" />
                Visualizations Gallery
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {GALLERY_ITEMS.map((g) => (
                  <button
                    key={g.label}
                    onClick={() => addWidget(g.kind, g.type)}
                    className="px-2 py-1.5 rounded-lg border border-slate-200 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50/50 text-left truncate"
                  >
                    + {g.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* MIDDLE PANE: INTERACTIVE MULTI-PAGE CANVAS */}
        <div className={previewMode ? 'col-span-1' : 'xl:col-span-6'}>
          <div className="card-surface p-5 min-h-[520px] flex flex-col justify-between gap-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pageWidgets.length === 0 ? (
                <div className="md:col-span-2 py-20 text-center text-xs text-slate-400 border-2 border-dashed border-slate-200 rounded-xl">
                  This page is empty. Click any visual in the gallery to add it to the canvas.
                </div>
              ) : (
                pageWidgets.map((w) => {
                  const data = visualData[w.id] || [];
                  const isSel = !previewMode && selectedId === w.id;
                  return (
                    <div
                      key={w.id}
                      draggable={!previewMode}
                      onDragStart={() => setDraggedId(w.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDropOnWidget(w.id)}
                      onClick={() => !previewMode && setSelectedId(w.id)}
                      className={`p-4 rounded-xl border transition-all ${w.span === 2 ? 'md:col-span-2' : ''} ${
                        isSel ? 'border-blue-500 ring-2 ring-blue-500/20 bg-white' : 'border-slate-200/80 bg-white'
                      }`}
                    >
                      {!previewMode && (
                        <div className="flex items-center justify-between mb-2 text-slate-400">
                          <span className="inline-flex items-center gap-1 text-[10px] uppercase font-semibold cursor-grab">
                            <GripVertical className="w-3.5 h-3.5" />
                            {w.kind}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                commitWidgets(widgets.map((x) => (x.id === w.id ? { ...x, span: x.span === 1 ? 2 : 1 } : x)));
                              }}
                              className="p-1 hover:text-slate-800"
                              title="Resize Width"
                            >
                              {w.span === 1 ? <Maximize2 className="w-3 h-3" /> : <Minimize2 className="w-3 h-3" />}
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                commitWidgets([...widgets, { ...w, id: `w_${Date.now()}`, title: `${w.title} (Copy)` }]);
                              }}
                              className="p-1 hover:text-slate-800"
                              title="Duplicate"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                commitWidgets(widgets.filter((x) => x.id !== w.id));
                                if (selectedId === w.id) setSelectedId(null);
                              }}
                              className="p-1 hover:text-rose-600"
                              title="Delete"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      )}

                      {w.kind === 'shape' ? (
                        <div className="py-2">
                          <div className="text-xs font-semibold text-slate-600 mb-1.5">{w.title}</div>
                          <div style={{ backgroundColor: w.color }} className="h-1 rounded-full w-full" />
                        </div>
                      ) : w.kind === 'text' ? (
                        <div>
                          <div className="text-sm font-bold text-slate-900">{w.title}</div>
                          <p className={`mt-1 text-slate-600 ${w.fontSize === 'lg' ? 'text-base' : w.fontSize === 'sm' ? 'text-xs' : 'text-sm'}`}>
                            {w.textContent || 'Click to edit text in the right panel.'}
                          </p>
                        </div>
                      ) : w.kind === 'image' ? (
                        <div className="text-center">
                          <div className="text-xs font-semibold text-slate-700 mb-2">{w.title}</div>
                          {w.imageUrl ? (
                            <img src={w.imageUrl} alt={w.title} className="max-h-40 mx-auto rounded-lg object-contain" />
                          ) : (
                            <div className="py-8 text-xs text-slate-400 bg-slate-50 rounded-lg">Paste an Image URL or upload in Properties →</div>
                          )}
                        </div>
                      ) : w.kind === 'kpi' ? (
                        <div className="relative pt-1">
                          <div style={{ backgroundColor: w.color }} className="h-1 w-12 rounded-full mb-2" />
                          <div className="text-xs font-medium text-slate-500 uppercase">{w.title}</div>
                          <div className="mt-1 text-2xl font-bold text-slate-900">{formatKpiVal(w)}</div>
                          {w.subtitle && <div className="text-[11px] text-slate-400 mt-0.5">{w.subtitle}</div>}
                        </div>
                      ) : (
                        <div>
                          <div className="text-sm font-semibold text-slate-900">{w.title}</div>
                          {w.subtitle && <div className="text-[11px] text-slate-500 mb-2">{w.subtitle}</div>}
                          {w.type === 'table' ? (
                            <div className="mt-2 max-h-48 overflow-y-auto text-xs">
                              <table className="w-full text-left">
                                <thead>
                                  <tr className="border-b border-slate-200 text-slate-500">
                                    <th className="py-1">{w.dimension}</th>
                                    <th className="py-1 text-right">{w.measure}</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {data.map((r, i) => (
                                    <tr key={i} className="border-b border-slate-100">
                                      <td className="py-1">{r.name}</td>
                                      <td className="py-1 text-right font-mono">{Number(r.value).toLocaleString()}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ) : (
                            <div className="h-52 mt-2">
                              <ResponsiveContainer width="100%" height="100%">
                                {w.type === 'bar' ? (
                                  <BarChart data={data}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                                    <YAxis tick={{ fontSize: 10 }} />
                                    <Tooltip />
                                    <Bar dataKey="value" fill={w.color} radius={[4, 4, 0, 0]} />
                                  </BarChart>
                                ) : w.type === 'horizontal_bar' ? (
                                  <BarChart data={data} layout="vertical">
                                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                    <XAxis type="number" tick={{ fontSize: 10 }} />
                                    <YAxis dataKey="name" type="category" width={80} tick={{ fontSize: 10 }} />
                                    <Tooltip />
                                    <Bar dataKey="value" fill={w.color} radius={[0, 4, 4, 0]} />
                                  </BarChart>
                                ) : w.type === 'line' ? (
                                  <LineChart data={data}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                                    <YAxis tick={{ fontSize: 10 }} />
                                    <Tooltip />
                                    <Line type="monotone" dataKey="value" stroke={w.color} strokeWidth={2.5} />
                                  </LineChart>
                                ) : w.type === 'area' ? (
                                  <AreaChart data={data}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                                    <YAxis tick={{ fontSize: 10 }} />
                                    <Tooltip />
                                    <Area type="monotone" dataKey="value" stroke={w.color} fill={w.color} fillOpacity={0.2} />
                                  </AreaChart>
                                ) : w.type === 'radar' ? (
                                  <RadarChart data={data}>
                                    <PolarGrid />
                                    <PolarAngleAxis dataKey="name" tick={{ fontSize: 10 }} />
                                    <Radar dataKey="value" stroke={w.color} fill={w.color} fillOpacity={0.35} />
                                    <Tooltip />
                                  </RadarChart>
                                ) : (
                                  <PieChart>
                                    <Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={w.type === 'donut' ? 40 : 0} outerRadius={72}>
                                      {data.map((_, idx) => (
                                        <Cell key={idx} fill={brandPalette[idx % brandPalette.length]} />
                                      ))}
                                    </Pie>
                                    <Tooltip />
                                    {w.showLegend && <Legend />}
                                  </PieChart>
                                )}
                              </ResponsiveContainer>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* MULTI-PAGE REPORT TABS */}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5 print:hidden">
              {pages.map((p) => (
                <div
                  key={p.id}
                  onClick={() => setActivePageId(p.id)}
                  className={`ra-pill px-3 py-1.5 text-xs cursor-pointer ${
                    activePageId === p.id ? 'ra-pill-selected' : ''
                  }`}
                >
                  <FileText className="w-3 h-3" />
                  <span>{p.name}</span>
                  {pages.length > 1 && !previewMode && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        const remaining = pages.filter((x) => x.id !== p.id);
                        setPages(remaining);
                        commitWidgets(widgets.filter((w) => w.pageId !== p.id));
                        if (activePageId === p.id) setActivePageId(remaining[0].id);
                      }}
                      className="opacity-70 hover:opacity-100"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
              {!previewMode && (
                <button
                  onClick={() => {
                    const id = `page_${Date.now()}`;
                    setPages((prev) => [...prev, { id, name: `Page ${prev.length + 1}` }]);
                    setActivePageId(id);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-dashed border-slate-300 text-xs text-slate-600 hover:bg-slate-50"
                >
                  <Plus className="w-3 h-3" />
                  New Page
                </button>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT PANE: FORMAT & PROPERTIES INSPECTOR */}
        {!previewMode && (
          <div className="xl:col-span-3 print:hidden">
            <div className="card-surface p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-800 border-b border-slate-100 pb-2">
                Format &amp; Properties
              </div>
              {!selectedWidget ? (
                <div className="text-xs text-slate-400">Select any component on the canvas to edit its data and styling.</div>
              ) : (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Title</label>
                    <input
                      value={selectedWidget.title}
                      onChange={(e) => updateSelected({ title: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Subtitle</label>
                    <input
                      value={selectedWidget.subtitle || ''}
                      onChange={(e) => updateSelected({ subtitle: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                    />
                  </div>

                  {(selectedWidget.kind === 'chart' || selectedWidget.kind === 'kpi') && (
                    <>
                      {selectedWidget.kind === 'chart' && (
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">Chart Type</label>
                          <select
                            value={selectedWidget.type}
                            onChange={(e) => updateSelected({ type: e.target.value as any })}
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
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
                        </div>
                      )}
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">X-Axis / Category</label>
                        <select
                          value={selectedWidget.dimension}
                          onChange={(e) => updateSelected({ dimension: e.target.value })}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                        >
                          {catCols.map((c) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">Y-Axis / Measure</label>
                        <select
                          value={selectedWidget.measure}
                          onChange={(e) => updateSelected({ measure: e.target.value })}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                        >
                          {numCols.map((c) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">Aggregation</label>
                        <select
                          value={selectedWidget.agg}
                          onChange={(e) => updateSelected({ agg: e.target.value as any })}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                        >
                          <option value="sum">SUM</option>
                          <option value="mean">AVERAGE</option>
                          <option value="count">COUNT</option>
                          <option value="min">MIN</option>
                          <option value="max">MAX</option>
                        </select>
                      </div>
                    </>
                  )}

                  {selectedWidget.kind === 'kpi' && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">Format</label>
                        <select
                          value={selectedWidget.numberFormat || 'number'}
                          onChange={(e) => updateSelected({ numberFormat: e.target.value as any })}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded-lg"
                        >
                          <option value="number">Number</option>
                          <option value="currency">Currency</option>
                          <option value="percent">Percent</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">Symbol</label>
                        <input
                          value={selectedWidget.currencySymbol || '$'}
                          onChange={(e) => updateSelected({ currencySymbol: e.target.value })}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                  )}

                  {selectedWidget.kind === 'text' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Text Content</label>
                      <textarea
                        rows={4}
                        value={selectedWidget.textContent || ''}
                        onChange={(e) => updateSelected({ textContent: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                      />
                    </div>
                  )}

                  {selectedWidget.kind === 'image' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Image URL</label>
                      <input
                        value={selectedWidget.imageUrl || ''}
                        onChange={(e) => updateSelected({ imageUrl: e.target.value })}
                        placeholder="https://..."
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    <label className="text-[11px] font-medium text-slate-500">Accent Color</label>
                    <input
                      type="color"
                      value={selectedWidget.color}
                      onChange={(e) => updateSelected({ color: e.target.value })}
                      className="w-8 h-7 rounded border border-slate-200 cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
