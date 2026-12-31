import React from 'react';

interface KpiCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  icon: React.ReactNode;
  accent?: 'blue' | 'emerald' | 'amber' | 'rose' | 'indigo' | 'slate';
}

const ACCENT_MAP = {
  emerald: 'bg-ed-sage text-ed-forest border border-[#C8D8CC]',
  blue: 'bg-[#B8D2E8]/45 text-[#2D5A85] border border-[#B8D2E8]',
  amber: 'bg-[#E6B878]/30 text-[#8C5E1A] border border-[#E6B878]/60',
  rose: 'bg-[#C65C55]/15 text-[#A3423C] border border-[#C65C55]/30',
  indigo: 'bg-[#D9C9E8]/55 text-[#5D4978] border border-[#D9C9E8]',
  slate: 'bg-ed-surfaceAlt text-ed-inkSecondary border border-ed-border',
};

export const KpiCard: React.FC<KpiCardProps> = ({ label, value, subtext, icon, accent = 'emerald' }) => {
  return (
    <div className="card-surface p-4 flex items-start justify-between hover:border-ed-emerald/45 transition-all">
      <div className="min-w-0">
        <div className="text-[10px] font-semibold text-ed-inkMuted uppercase tracking-widest">{label}</div>
        <div className="font-editorial mt-1.5 text-2xl font-semibold text-ed-ink tracking-tight tabular-nums">
          {value}
        </div>
        {subtext && <div className="mt-1 text-xs text-ed-inkSecondary">{subtext}</div>}
      </div>
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${ACCENT_MAP[accent]}`}>
        {icon}
      </div>
    </div>
  );
};
