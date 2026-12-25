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
import type { ChartSpec } from '../types';

const PALETTE = ['#2563eb', '#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];

export const DynamicChart: React.FC<{ spec: ChartSpec }> = ({ spec }) => {
  if (!spec.data || spec.data.length === 0) return null;

  return (
    <div className="card-surface p-5 flex flex-col">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-slate-900">{spec.title}</h3>
        <p className="text-xs text-slate-500 mt-0.5">{spec.subtitle}</p>
      </div>

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {spec.type === 'area' ? (
            <AreaChart data={spec.data}>
              <defs>
                <linearGradient id={`grad-${spec.id}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#2563eb" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey={spec.x_key} tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip />
              <Legend />
              <Area type="monotone" dataKey={spec.y_keys[0]} stroke="#2563eb" strokeWidth={2} fill={`url(#grad-${spec.id})`} />
            </AreaChart>
          ) : spec.type === 'bar' || spec.type === 'histogram' ? (
            <BarChart data={spec.data}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey={spec.x_key} tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip />
              <Legend />
              <Bar dataKey={spec.y_keys[0]} fill={spec.type === 'histogram' ? '#6366f1' : '#2563eb'} radius={[6, 6, 0, 0]} />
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
                  <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          ) : spec.type === 'scatter' ? (
            <ScatterChart>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis type="number" dataKey="x" name={spec.x_label} tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis type="number" dataKey="y" name={spec.y_label} tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip cursor={{ strokeDasharray: '3 3' }} />
              <Scatter name={`${spec.x_label} vs ${spec.y_label}`} data={spec.data} fill="#2563eb" />
            </ScatterChart>
          ) : (
            <BarChart data={spec.data}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="metric" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="q25" fill="#94a3b8" name="Q1 (25%)" />
              <Bar dataKey="median" fill="#2563eb" name="Median" />
              <Bar dataKey="q75" fill="#6366f1" name="Q3 (75%)" />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
};
