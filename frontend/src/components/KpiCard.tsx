import React from 'react';

interface KpiCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  icon: React.ReactNode;
  accent?: 'blue' | 'emerald' | 'amber' | 'rose' | 'indigo' | 'slate';
}

const ACCENT_MAP = {
  emerald: 'bg-emerald-500/15 text-emeraldBrand-primary border border-emerald-500/25',
  blue: 'bg-blue-500/15 text-blue-500 border border-blue-500/25',
  amber: 'bg-amber-500/15 text-amber-500 border border-amber-500/25',
  rose: 'bg-rose-500/15 text-rose-500 border border-rose-500/25',
  indigo: 'bg-violet-500/15 text-violet-500 border border-violet-500/25',
  slate: 'bg-ra-bgSecondary text-ra-textSecondary border border-ra-border',
};

export const KpiCard: React.FC<KpiCardProps> = ({ label, value, subtext, icon, accent = 'emerald' }) => {
  return (
    <div className="card-surface p-4 flex items-start justify-between hover:border-emeraldBrand-primary/40 transition-all">
      <div className="min-w-0">
        <div className="text-[11px] font-semibold text-ra-textMuted uppercase tracking-wider">{label}</div>
        <div className="mt-1.5 text-2xl font-bold text-ra-text tracking-tight tabular-nums">{value}</div>
        {subtext && <div className="mt-1 text-xs text-ra-textSecondary">{subtext}</div>}
      </div>
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${ACCENT_MAP[accent]}`}>
        {icon}
      </div>
    </div>
  );
};
