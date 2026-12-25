import React from 'react';

interface KpiCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  icon: React.ReactNode;
  accent?: 'blue' | 'emerald' | 'amber' | 'rose' | 'indigo' | 'slate';
}

const ACCENT_MAP = {
  blue: 'bg-blue-50 text-blue-600',
  emerald: 'bg-emerald-50 text-emerald-600',
  amber: 'bg-amber-50 text-amber-600',
  rose: 'bg-rose-50 text-rose-600',
  indigo: 'bg-indigo-50 text-indigo-600',
  slate: 'bg-slate-100 text-slate-600',
};

export const KpiCard: React.FC<KpiCardProps> = ({ label, value, subtext, icon, accent = 'blue' }) => {
  return (
    <div className="card-surface p-4 flex items-start justify-between">
      <div>
        <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">{label}</div>
        <div className="mt-1.5 text-2xl font-bold text-slate-900 tracking-tight">{value}</div>
        {subtext && <div className="mt-1 text-xs text-slate-500">{subtext}</div>}
      </div>
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${ACCENT_MAP[accent]}`}>
        {icon}
      </div>
    </div>
  );
};
