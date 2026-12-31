import React from 'react';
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
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CHART_PALETTE, getChartTheme, useTheme } from '../lib/theme';
import type { ChartSpec } from '../types';

export const DynamicChart: React.FC<{ spec: ChartSpec }> = ({ spec }) => {
  const { resolvedTheme } = useTheme();
  const ct = getChartTheme(resolvedTheme);

  if (!spec.data || spec.data.length === 0) return null;

  const tooltipStyle = {
    backgroundColor: ct.tooltipBg,
    borderColor: ct.tooltipBorder,
    borderRadius: '10px',
    color: ct.tooltipText,
    fontSize: '12px',
  };

  return (
    <div className="card-surface p-5 flex flex-col hover:border-emeraldBrand-primary/35 transition-colors">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-ra-text">{spec.title}</h3>
        <p className="text-xs text-ra-textSecondary mt-0.5">{spec.subtitle}</p>
      </div>

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {spec.type === 'area' ? (
            <AreaChart data={spec.data}>
              <defs>
                <linearGradient id={`grad-${spec.id}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={ct.primarySeries} stopOpacity={0.3} />
                  <stop offset="95%" stopColor={ct.primarySeries} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
              <XAxis dataKey={spec.x_key} tick={{ fontSize: 11, fill: ct.tick }} stroke={ct.grid} />
              <YAxis tick={{ fontSize: 11, fill: ct.tick }} stroke={ct.grid} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: '12px', color: ct.tick }} />
              <Area
                type="monotone"
                dataKey={spec.y_keys[0]}
                stroke={ct.primarySeries}
                strokeWidth={2.2}
                fill={`url(#grad-${spec.id})`}
              />
            </AreaChart>
          ) : spec.type === 'bar' || spec.type === 'histogram' ? (
            <BarChart data={spec.data}>
              <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
              <XAxis dataKey={spec.x_key} tick={{ fontSize: 11, fill: ct.tick }} stroke={ct.grid} />
              <YAxis tick={{ fontSize: 11, fill: ct.tick }} stroke={ct.grid} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: '12px', color: ct.tick }} />
              <Bar
                dataKey={spec.y_keys[0]}
                fill={spec.type === 'histogram' ? CHART_PALETTE[1] : ct.primarySeries}
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          ) : spec.type === 'pie' ? (
            <PieChart>
              <Pie
                data={spec.data}
                dataKey={spec.y_keys[0]}
                nameKey={spec.x_key}
                cx="50%"
                cy="50%"
                innerRadius={52}
                outerRadius={88}
                paddingAngle={2}
              >
                {spec.data.map((_, idx) => (
                  <Cell key={idx} fill={CHART_PALETTE[idx % CHART_PALETTE.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: '12px', color: ct.tick }} />
            </PieChart>
          ) : spec.type === 'scatter' ? (
            <ScatterChart>
              <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
              <XAxis type="number" dataKey="x" name={spec.x_label} tick={{ fontSize: 11, fill: ct.tick }} stroke={ct.grid} />
              <YAxis type="number" dataKey="y" name={spec.y_label} tick={{ fontSize: 11, fill: ct.tick }} stroke={ct.grid} />
              <Tooltip cursor={{ strokeDasharray: '3 3' }} contentStyle={tooltipStyle} />
              <Scatter name={`${spec.x_label} vs ${spec.y_label}`} data={spec.data} fill={ct.primarySeries} />
            </ScatterChart>
          ) : (
            <BarChart data={spec.data}>
              <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
              <XAxis dataKey="metric" tick={{ fontSize: 11, fill: ct.tick }} stroke={ct.grid} />
              <YAxis tick={{ fontSize: 11, fill: ct.tick }} stroke={ct.grid} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: '12px', color: ct.tick }} />
              <Bar dataKey="q25" fill={CHART_PALETTE[6]} name="Q1 (25%)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="median" fill={CHART_PALETTE[0]} name="Median" radius={[4, 4, 0, 0]} />
              <Bar dataKey="q75" fill={CHART_PALETTE[1]} name="Q3 (75%)" radius={[4, 4, 0, 0]} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
};
