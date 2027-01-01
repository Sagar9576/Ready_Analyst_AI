import React, { useEffect, useState } from 'react';
import { Award, BrainCircuit, Clock, Code2, Play, Table2, Trash2, TrendingUp } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../lib/api';
import type { AnalysisDashboard } from '../types';

export const BiStudioPage: React.FC<{
  analysis: AnalysisDashboard | null;
  initialMode?: 'bi' | 'automation';
}> = ({ analysis, initialMode = 'bi' }) => {
  const [subTab, setSubTab] = useState<'mis' | 'pivot' | 'sql' | 'forecast' | 'advanced' | 'automation'>(
    initialMode === 'automation' ? 'automation' : 'mis'
  );

  useEffect(() => {
    setSubTab(initialMode === 'automation' ? 'automation' : 'mis');
  }, [initialMode]);
  const [misData, setMisData] = useState<any>(null);
  const [forecastData, setForecastData] = useState<any>(null);
  const [advData, setAdvData] = useState<any>(null);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [schedName, setSchedName] = useState('Daily Quality & KPI Refresh');
  const [schedCadence, setSchedCadence] = useState('daily');
  const [schedThreshold, setSchedThreshold] = useState(80);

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
    setMisData(null);
    setForecastData(null);
    setAdvData(null);
    if (!analysis || analysis.status !== 'completed') return;
    if (catCols[0] && !indexCol) setIndexCol(catCols[0]);
    if (numCols[0] && !valueCol) setValueCol(numCols[0]);
  }, [analysis?.id, analysis?.status]);

  // Lazy-fetch each heavy backend BI endpoint only when its tab is active (prevents Render 0.1 CPU saturation)
  useEffect(() => {
    if (!analysis || analysis.status !== 'completed') return;
    if (subTab === 'mis' && !misData) {
      api.getMisTracker(analysis.id).then(setMisData).catch(() => {});
    } else if (subTab === 'forecast' && !forecastData) {
      api.getForecast(analysis.id, 6).then(setForecastData).catch(() => {});
    } else if (subTab === 'advanced' && !advData) {
      api.getAdvancedAnalytics(analysis.id).then(setAdvData).catch(() => {});
    } else if (subTab === 'automation') {
      api.listSchedules().then(setSchedules).catch(() => {});
    }
  }, [analysis?.id, analysis?.status, subTab, misData, forecastData, advData]);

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
      {initialMode === 'automation' ? (
        <div>
          <h1 className="text-xl font-bold text-slate-900">Automation &amp; Scheduled Monitoring</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Configure recurring daily, weekly, and monthly quality audits, automated dataset refreshes, and threshold alerts.
          </p>
        </div>
      ) : (
        <>
          <div>
            <h1 className="text-xl font-bold text-slate-900">BI &amp; MIS Studio</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Executive MIS &amp; Incentive Tracker, Excel-grade Pivot Tables, SQL Query Lab (CTEs &amp; Window Functions), and Forecasting.
            </p>
          </div>

          {/* Sub-navigation */}
          <div className="inline-flex flex-wrap gap-1.5 p-1 rounded-xl bg-ed-surface border border-ed-border" role="tablist" aria-label="BI Studio tabs">
            {[
              { id: 'mis', label: 'MIS & Incentive Tracker', icon: Award },
              { id: 'pivot', label: 'Pivot Table Builder', icon: Table2 },
              { id: 'sql', label: 'SQL Query Lab', icon: Code2 },
              { id: 'forecast', label: 'Forecasting', icon: TrendingUp },
              { id: 'advanced', label: 'Advanced Analytics', icon: BrainCircuit },
            ].map((t) => {
              const Icon = t.icon;
              const active = subTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSubTab(t.id as any)}
                  className={`ra-tab-item px-3.5 py-2 text-xs ${active ? 'ra-tab-item-active' : ''}`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </>
      )}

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

      {/* 5. Advanced Analytics (Regression, K-Means Clustering, Spearman, Chi-Square, Anomalies) */}
      {subTab === 'advanced' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="card-surface p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Linear Regression Feature Drivers</h2>
            {advData?.regression?.available ? (
              <div className="space-y-2 text-xs">
                <div className="p-2.5 rounded-lg bg-blue-50 text-blue-900">
                  Target: <b>{advData.regression.target}</b> • R² = <b>{advData.regression.r2_score}</b> • RMSE = <b>{advData.regression.rmse}</b> (n={advData.regression.sample_size})
                </div>
                {advData.regression.drivers.map((d: any) => (
                  <div key={d.feature} className="flex justify-between py-1 border-b border-slate-100">
                    <span className="font-medium text-slate-700">{d.feature}</span>
                    <span className="font-mono text-blue-700">{d.standardized_coef > 0 ? '+' : ''}{d.standardized_coef}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-500">{advData?.regression?.reason || 'Not enough numeric data for regression.'}</div>
            )}
          </div>

          <div className="card-surface p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">K-Means Segmentation (Clustering)</h2>
            {advData?.clustering?.available ? (
              <div className="space-y-2 text-xs">
                {advData.clustering.segments.map((s: any) => (
                  <div key={s.segment} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 flex justify-between">
                    <span className="font-semibold text-slate-800">{s.segment} ({s.count} rows · {s.percent}%)</span>
                    <span className="font-mono text-slate-600">
                      {Object.entries(s.means).map(([k, v]: any) => `${k}: ${Number(v).toLocaleString()}`).join(' | ')}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-500">{advData?.clustering?.reason || 'Requires >= 10 rows and 2 numeric columns.'}</div>
            )}
          </div>

          <div className="card-surface p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Spearman Rank Correlations &amp; Chi-Square Tests</h2>
            <div className="space-y-1.5 text-xs">
              {(advData?.spearman_correlations || []).slice(0, 4).map((c: any, i: number) => (
                <div key={i} className="flex justify-between py-1 border-b border-slate-100">
                  <span>{c.feature_a} ↔ {c.feature_b}</span>
                  <span className="font-mono">ρ={c.spearman_rho} (p={c.p_value})</span>
                </div>
              ))}
              {(advData?.chi_square_tests || []).map((t: any, i: number) => (
                <div key={`chi-${i}`} className="p-2 rounded bg-slate-50 text-slate-700">{t.summary}</div>
              ))}
            </div>
          </div>

          <div className="card-surface p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Isolation Forest Anomaly Detection</h2>
            {advData?.anomalies?.available ? (
              <div className="text-xs space-y-2">
                <div className="text-slate-600">Flagged <b>{advData.anomalies.count}</b> anomalous records ({advData.anomalies.percent}%).</div>
                <div className="max-h-40 overflow-y-auto space-y-1">
                  {advData.anomalies.records.slice(0, 5).map((r: any, i: number) => (
                    <div key={i} className="p-2 rounded bg-rose-50/60 border border-rose-200/60 font-mono text-[11px] truncate">
                      {JSON.stringify(r)}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-500">Requires at least 10 numeric rows for anomaly detection.</div>
            )}
          </div>
        </div>
      )}

      {/* 6. Automation & Scheduled Monitoring */}
      {subTab === 'automation' && (
        <div className="card-surface p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Scheduled Analysis &amp; Data Quality Monitoring</h2>
            <p className="text-xs text-slate-500">100% self-hosted zero-cost automation schedules for {analysis.dataset_name}.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
            <input
              value={schedName}
              onChange={(e) => setSchedName(e.target.value)}
              placeholder="Schedule Name"
              className="px-3 py-2 border border-slate-200 rounded-lg sm:col-span-2"
            />
            <select
              value={schedCadence}
              onChange={(e) => setSchedCadence(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-lg"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
            <button
              onClick={async () => {
                await api.createSchedule({
                  dataset_id: analysis.dataset_id,
                  name: schedName,
                  cadence: schedCadence,
                  quality_alert_threshold: schedThreshold,
                });
                setSchedules(await api.listSchedules());
              }}
              className="px-3 py-2 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700"
            >
              Create Schedule
            </button>
          </div>
          <div className="space-y-2 text-xs">
            {schedules.length === 0 ? (
              <div className="text-slate-400">No active schedules yet.</div>
            ) : (
              schedules.map((s) => (
                <div key={s.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200/70 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-slate-900">{s.name} ({s.cadence})</div>
                    <div className="text-slate-500">Dataset: {s.dataset_name} • Runs: {s.run_count} • Status: {s.last_status}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={async () => {
                        await api.runScheduleNow(s.id);
                        setSchedules(await api.listSchedules());
                      }}
                      className="px-2.5 py-1 rounded bg-emerald-600 text-white font-medium hover:bg-emerald-700"
                    >
                      Run Now
                    </button>
                    <button
                      onClick={async () => {
                        await api.deleteSchedule(s.id);
                        setSchedules(await api.listSchedules());
                      }}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
