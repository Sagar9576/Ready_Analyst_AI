import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CHART_PALETTE, EDITORIAL_CHART_THEME } from '../../lib/theme';

function shouldAnimateCharts(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface StudioMonthlyChartProps {
  chartType: 'bar' | 'line' | 'area';
  metric: 'revenue' | 'profit' | 'orders';
  color: string;
  data: any[];
  chartKey: string;
}

export const StudioMonthlyChart: React.FC<StudioMonthlyChartProps> = React.memo(
  ({ chartType, metric, color, data, chartKey }) => {
    const ct = EDITORIAL_CHART_THEME;
    const animate = shouldAnimateCharts();
    return (
      <ResponsiveContainer key={chartKey} width="100%" height="100%">
        {chartType === 'bar' ? (
          <BarChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
            <XAxis dataKey="month" tick={{ fontSize: 11, fill: ct.tick }} />
            <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
            <Tooltip />
            <Bar
              dataKey={metric}
              fill={color}
              radius={[5, 5, 0, 0]}
              isAnimationActive={animate}
              animationDuration={620}
              animationEasing="ease-out"
            />
          </BarChart>
        ) : chartType === 'line' ? (
          <LineChart data={data} margin={{ top: 10, right: 18, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
            <XAxis dataKey="month" tick={{ fontSize: 11, fill: ct.tick }} />
            <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
            <Tooltip />
            <Line
              type="monotone"
              dataKey={metric}
              stroke={color}
              strokeWidth={2.8}
              dot={{ r: 4, fill: color }}
              isAnimationActive={animate}
              animationDuration={680}
              animationEasing="ease-out"
            />
          </LineChart>
        ) : (
          <AreaChart data={data} margin={{ top: 10, right: 18, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
            <XAxis dataKey="month" tick={{ fontSize: 11, fill: ct.tick }} />
            <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
            <Tooltip />
            <Area
              type="monotone"
              dataKey={metric}
              stroke={color}
              strokeWidth={2.4}
              fill={metric === 'profit' ? '#D8A76A' : '#C7D8C5'}
              fillOpacity={0.5}
              isAnimationActive={animate}
              animationDuration={680}
              animationEasing="ease-out"
            />
          </AreaChart>
        )}
      </ResponsiveContainer>
    );
  }
);

export const StudioRegionalChart: React.FC<{ metric: string; data: any[]; chartKey?: string }> = React.memo(
  ({ metric, data, chartKey }) => {
    const ct = EDITORIAL_CHART_THEME;
    const animate = shouldAnimateCharts();
    return (
      <ResponsiveContainer key={chartKey || metric} width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
          <XAxis dataKey="region" tick={{ fontSize: 11, fill: ct.tick }} />
          <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
          <Tooltip />
          <Bar
            dataKey={metric}
            fill="#2E8060"
            radius={[5, 5, 0, 0]}
            isAnimationActive={animate}
            animationDuration={620}
            animationEasing="ease-out"
          />
        </BarChart>
      </ResponsiveContainer>
    );
  }
);

export const IndustryBenchmarkChart: React.FC<{ domainKey: string; data: any[] }> = React.memo(
  ({ domainKey, data }) => {
    const ct = EDITORIAL_CHART_THEME;
    const animate = shouldAnimateCharts();
    return (
      <ResponsiveContainer key={domainKey} width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
          <XAxis dataKey="name" tick={{ fontSize: 11, fill: ct.tick }} />
          <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
          <Tooltip />
          <Bar
            dataKey="current"
            name="Current Period"
            fill={CHART_PALETTE[0]}
            radius={[5, 5, 0, 0]}
            isAnimationActive={animate}
            animationDuration={620}
            animationEasing="ease-out"
          />
          <Bar
            dataKey="prior"
            name="Prior Period"
            fill={CHART_PALETTE[2]}
            radius={[5, 5, 0, 0]}
            isAnimationActive={animate}
            animationDuration={680}
            animationEasing="ease-out"
          />
        </BarChart>
      </ResponsiveContainer>
    );
  }
);

export const AnalystMiniChart: React.FC<{ data: { name: string; val: number }[] }> = React.memo(({ data }) => {
  const ct = EDITORIAL_CHART_THEME;
  const animate = shouldAnimateCharts();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 6, right: 10, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
        <XAxis dataKey="name" tick={{ fontSize: 10.5, fill: ct.tick }} />
        <YAxis tick={{ fontSize: 10.5, fill: ct.tick }} />
        <Tooltip />
        <Bar
          dataKey="val"
          fill="#174B3A"
          radius={[4, 4, 0, 0]}
          isAnimationActive={animate}
          animationDuration={520}
          animationEasing="ease-out"
        />
      </BarChart>
    </ResponsiveContainer>
  );
});
