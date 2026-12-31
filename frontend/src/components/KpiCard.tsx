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
  const isTextStatus = typeof value === 'string' && /^[A-Z\s_-]+$/.test(value) && value.length >= 6;

  return (
    <div className="card-surface p-4 flex items-start justify-between gap-2.5 overflow-hidden hover:border-ed-emerald/45 transition-all min-w-0">
      <div className="min-w-0 flex-1">
        <div
          className="font-sans text-[10px] font-semibold text-ed-inkMuted uppercase tracking-[0.03em] leading-tight truncate"
          title={label}
        >
          {label}
        </div>
        <div
          className={`font-display mt-1.5 font-bold text-ed-ink tracking-[-0.02em] tabular-nums leading-tight truncate ${
            isTextStatus ? 'text-[13px] tracking-normal text-ed-forest' : 'text-xl'
          }`}
          title={String(value)}
        >
          {value}
        </div>
        {subtext && (
          <div className="font-sans mt-1 text-[11px] text-ed-inkSecondary leading-snug break-words">{subtext}</div>
        )}
      </div>
      <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${ACCENT_MAP[accent]}`}>
        {icon}
      </div>
    </div>
  );
};
