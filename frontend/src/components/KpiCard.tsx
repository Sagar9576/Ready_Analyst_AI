import React from 'react';

interface KpiCardProps {
  label: string;
  value?: string | number;
  subtext?: string;
  icon: React.ReactNode;
  accent?: 'blue' | 'emerald' | 'forest' | 'amber' | 'rose' | 'indigo' | 'slate';
  /** Optional compact status badge instead of an oversized numeral (e.g. COMPLETED) */
  badge?: {
    label: string;
    tone?: 'success' | 'info' | 'warning' | 'error';
  };
  /** Optional 0–100 progress bar (e.g. Data Quality Score) */
  progress?: number;
  /** Subtle surface emphasis for key hero KPIs */
  highlight?: 'none' | 'sage';
}

const ACCENT_MAP = {
  forest: 'bg-[#174B3A] text-white border border-[#174B3A]',
  emerald: 'bg-ed-sage text-ed-forest border border-[#C8D8CC]',
  blue: 'bg-[#B8D2E8]/45 text-[#2D5A85] border border-[#B8D2E8]',
  amber: 'bg-[#E6B878]/30 text-[#8C5E1A] border border-[#E6B878]/60',
  rose: 'bg-[#C65C55]/14 text-[#A3423C] border border-[#C65C55]/30',
  indigo: 'bg-[#D9C9E8]/55 text-[#5D4978] border border-[#D9C9E8]',
  slate: 'bg-ed-surfaceAlt text-ed-inkSecondary border border-ed-border',
};

const BADGE_TONE_MAP = {
  success: 'bg-ed-sage text-ed-forest border border-[#B9D6C5]',
  info: 'bg-[#B8D2E8]/40 text-[#2D5A85] border border-[#B8D2E8]',
  warning: 'bg-[#E6B878]/30 text-[#8C5E1A] border border-[#E6B878]/60',
  error: 'bg-[#C65C55]/15 text-[#A3423C] border border-[#C65C55]/35',
};

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  subtext,
  icon,
  accent = 'emerald',
  badge,
  progress,
  highlight = 'none',
}) => {
  const clampedProgress =
    typeof progress === 'number' ? Math.max(0, Math.min(100, progress)) : undefined;

  return (
    <div
      className={`h-full rounded-xl border p-5 flex flex-col justify-between gap-4 transition-all ${
        highlight === 'sage'
          ? 'bg-ed-sage/55 border-[#C4D6C9] shadow-editorial'
          : 'bg-ed-surface border-ed-border shadow-editorial hover:border-[#B9D6C5]'
      }`}
    >
      {/* Row 1: Uppercase label + upper-right icon (never overlaps value) */}
      <div className="flex items-center justify-between gap-3">
        <span className="ra-meta truncate">{label}</span>
        <div
          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${ACCENT_MAP[accent]}`}
          aria-hidden="true"
        >
          {icon}
        </div>
      </div>

      {/* Row 2: Main numeral OR compact status badge + optional progress bar */}
      <div className="space-y-2.5">
        {badge ? (
          <div className="pt-0.5">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold tracking-wide uppercase ${
                BADGE_TONE_MAP[badge.tone || 'success']
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  badge.tone === 'error'
                    ? 'bg-[#C65C55]'
                    : badge.tone === 'warning'
                    ? 'bg-[#C58B35]'
                    : badge.tone === 'info'
                    ? 'bg-[#5586B8]'
                    : 'bg-[#26845A]'
                }`}
              />
              {badge.label}
            </span>
          </div>
        ) : (
          <div className="font-display text-[28px] sm:text-[32px] font-bold text-ed-ink tracking-[-0.025em] leading-none tabular-nums">
            {value}
          </div>
        )}

        {clampedProgress !== undefined && (
          <div className="w-full h-1.5 rounded-full bg-ed-surface border border-[#C8D8CC] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#174B3A] transition-all duration-300"
              style={{ width: `${clampedProgress}%` }}
            />
          </div>
        )}
      </div>

      {/* Row 3: Supporting description */}
      {subtext && (
        <div className="text-[12.5px] leading-[1.45] text-ed-inkSecondary">{subtext}</div>
      )}
    </div>
  );
};
