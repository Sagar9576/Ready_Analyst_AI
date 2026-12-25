import React, { useEffect, useState } from 'react';
import { Award, Code2, Play, Table2, TrendingUp } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../lib/api';
import type { AnalysisDashboard } from '../types';

export const BiStudioPage: React.FC<{ analysis: AnalysisDashboard | null }> = ({ analysis }) => {
  const [subTab, setSubTab] = useState<'mis' | 'pivot' | 'sql' | 'forecast'>('mis');
  const [misData, setMisData] = useState<any>(null);
  const [forecastData, setForecastData] = useState<any>(null);

  // Pivot state
  const [indexCol, setIndexCol] = useState('');
  const [valueCol, setValueCol] = useState('');
  const [columnsCol, setColumnsCol] = useState('');
  const [aggfunc, setAggfunc] = useState('sum');
  const [pivotResult, setPivotResult] = useState<{ columns: string[]; rows: Record<string, any>[] } | null>(null);

  // SQL state
  const [sqlQuery, setSqlQuery] = useState('SELECT * FROM data LIMIT 20;');
  const [sqlResult, setSqlResult] = useState<{ columns: string[]; rows: Record<string, any>[]; total_rows: number } | null>(null);
  const [sqlError, setSqlError] = useState<string | null>(null);

  const catCols: string[] = analysis?.understanding?.categorical_columns || [];
  const numCols: string[] = analysis?.understanding?.numerical_columns || [];

  useEffect(() => {
    if (!analysis || analysis.status !== 'completed') return;
    if (catCols[0] && !indexCol) setIndexCol(catCols[0]);
    if (numCols[0] && !valueCol) setValueCol(numCols[0]);
    api.getMisTracker(analysis.id).then(setMisData).catch(() => {});
    api.getForecast(analysis.id, 6).then(setForecastData).catch(() => {});
  }, [analysis?.id, analysis?.status]);

  if (!analysis || analysis.status !== 'completed') {
    return (
      <div className="card-surface p-8 text-center text-sm text-slate-500">
        Complete an analysis to unlock the BI & MIS Studio (Pivot Tables, SQL Lab, Forecasting & KPI Tracker).
      </div>
    );
  }

  const handleRunPivot = async () => {
    if (!indexCol || !valueCol) return;
    const res = await api.buildPivot(analysis.id, {
      index_col: indexCol,
      value_col: valueCol,
      aggfunc,
      columns_col: columnsCol || undefined,
    });
    setPivotResult(res);
  };

  const handleRunSql = async () => {
    setSqlError(null);
    try {
      const res = await api.runSql(analysis.id, sqlQuery);
      setSqlResult(res);
    } catch (err: any) {
      setSqlError(err.message || 'SQL execution failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">BI & MIS Studio</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Executive MIS & Incentive Tracker, Excel-grade Pivot Tables, SQL Query Lab (CTEs & Window Functions), and Forecasting.
        </p>
      </div>

      {/* Sub-navigation */}
      <div className="inline-flex flex-wrap gap-1.5 p-1 rounded-xl bg-white border border-slate-200/80">
        {[
          { id: 'mis', label: 'MIS & Incentive Tracker', icon: Award },
          { id: 'pivot', label: 'Pivot Table Builder', icon: Table2 },
          { id: 'sql', label: 'SQL Query Lab', icon: Code2 },
          { id: 'forecast', label: 'Forecasting', icon: TrendingUp },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id as any)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                subTab === t.id ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* 1. MIS & KPI Incentive Tracker */}
      {subTab === 'mis' && (
        <div className="card-surface p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              KPI Performance & Incentive Tracker ({misData?.dimension} → {misData?.metric})
            </h2>
            <p className="text-xs text-slate-500">
              Benchmark Target: {misData?.benchmark_target?.toLocaleString() ?? '—'} • Conditional formatting highlights top performers and focus areas
            </p>
          </div>
          {misData?.available ? (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">{misData.dimension}</th>
                    <th className="px-3 py-2.5">Records</th>
                    <th className="px-3 py-2.5">Total {misData.metric}</th>
                    <th className="px-3 py-2.5">Average</th>
                    <th className="px-3 py-2.5">Attainment %</th>
                    <th className="px-3 py-2.5">KPI Tier</th>
                    <th className="px-3 py-2.5">Est. Incentive</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {misData.rows.map((r: any, idx: number) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5 font-medium text-slate-900">{r.entity}</td>
                      <td className="px-3 py-2.5">{r.records}</td>
                      <td className="px-3 py-2.5 font-mono">{r.total.toLocaleString()}</td>
                      <td className="px-3 py-2.5 font-mono">{r.average.toLocaleString()}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full font-semibold ${
                            r.attainment_pct >= 120
                              ? 'bg-emerald-100 text-emerald-800'
                              : r.attainment_pct >= 100
                              ? 'bg-blue-100 text-blue-800'
                              : r.attainment_pct >= 80
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {r.attainment_pct}%
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{r.kpi_tier}</td>
                      <td className="px-3 py-2.5 font-mono font-semibold text-emerald-700">
                        {r.estimated_incentive.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-xs text-slate-500">{misData?.message || 'Loading tracker...'}</div>
          )}
        </div>
      )}

      {/* 2. Pivot Table Builder */}
      {subTab === 'pivot' && (
        <div className="card-surface p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Rows (Group By)</label>
              <select
                value={indexCol}
                onChange={(e) => setIndexCol(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              >
                {catCols.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Columns (Optional)</label>
              <select
                value={columnsCol}
                onChange={(e) => setColumnsCol(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              >
                <option value="">None</option>
                {catCols.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Values</label>
              <select
                value={valueCol}
                onChange={(e) => setValueCol(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              >
                {numCols.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Aggregation</label>
              <div className="flex gap-2">
                <select
                  value={aggfunc}
                  onChange={(e) => setAggfunc(e.target.value)}
                  className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  <option value="sum">SUM</option>
                  <option value="mean">AVG</option>
                  <option value="count">COUNT</option>
                  <option value="min">MIN</option>
                  <option value="max">MAX</option>
                </select>
                <button
                  onClick={handleRunPivot}
                  className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                >
                  Build
                </button>
              </div>
            </div>
          </div>

          {pivotResult && (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {pivotResult.columns.map((c) => (
                      <th key={c} className="px-3 py-2 font-semibold text-slate-700">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pivotResult.rows.map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      {pivotResult.columns.map((c) => (
                        <td key={c} className="px-3 py-2 font-mono text-slate-700">
                          {r[c] ?? '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 3. SQL Query Lab */}
      {subTab === 'sql' && (
        <div className="card-surface p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">SQL Query Lab (Table: `data`)</h2>
              <p className="text-xs text-slate-500">Supports SELECT, CTEs (WITH), Subqueries, GROUP BY, and Window Functions.</p>
            </div>
            <button
              onClick={handleRunSql}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
            >
              <Play className="w-3.5 h-3.5" />
              Run SQL
            </button>
          </div>
          <textarea
            value={sqlQuery}
            onChange={(e) => setSqlQuery(e.target.value)}
            rows={4}
            className="w-full font-mono text-xs p-3 rounded-lg border border-slate-200 bg-slate-900 text-emerald-300 focus:outline-none"
          />
          {sqlError && <div className="p-3 rounded-lg bg-rose-50 text-xs text-rose-700">{sqlError}</div>}
          {sqlResult && (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {sqlResult.columns.map((c) => (
                      <th key={c} className="px-3 py-2 font-semibold text-slate-700">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sqlResult.rows.map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      {sqlResult.columns.map((c) => (
                        <td key={c} className="px-3 py-2 font-mono text-slate-700">{r[c] ?? 'null'}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 4. Forecasting */}
      {subTab === 'forecast' && (
        <div className="card-surface p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              6-Period Trend Forecast {forecastData?.metric ? `(${forecastData.metric})` : ''}
            </h2>
            <p className="text-xs text-slate-500">
              {forecastData?.available
                ? `Projected slope: ${forecastData.slope_per_period > 0 ? '+' : ''}${forecastData.slope_per_period} per period (95% confidence band)`
                : forecastData?.message || 'Requires a date column with at least 3 periods.'}
            </p>
          </div>
          {forecastData?.available && (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={forecastData.series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="actual" name="Actual" stroke="#2563eb" strokeWidth={2.5} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="forecast" name="Forecast" stroke="#10b981" strokeWidth={2.5} strokeDasharray="5 5" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
