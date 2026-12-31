import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemeMode } from '../lib/theme';

export const BrandMark: React.FC<{ compact?: boolean; showTagline?: boolean }> = ({
  compact = false,
  showTagline = false,
}) => (
  <div className="flex items-center gap-2.5 select-none">
    <div
      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-emerald-glow"
      style={{
        background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
      }}
      aria-hidden="true"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
        <path
          d="M4 18V12M9.5 18V8M15 18V10.5M20 18V5"
          stroke="#FFFFFF"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx="20" cy="5" r="2.2" fill="#A7F3D0" />
      </svg>
    </div>
    {!compact && (
      <div className="min-w-0">
        <div className="text-sm font-bold tracking-tight text-ra-text leading-tight">
          Ready Analyst <span className="text-emeraldBrand-primary">AI</span>
        </div>
        <div className="text-[11px] text-ra-textMuted truncate">
          {showTagline ? 'Your Data. Your AI Analyst. Your Decisions.' : 'Autonomous BI Platform'}
        </div>
      </div>
    )}
  </div>
);

export const ThemeSwitcher: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { mode, setMode } = useTheme();
  const options: { id: ThemeMode; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dark', label: 'Dark', icon: Moon },
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'system', label: 'System', icon: Monitor },
  ];

  return (
    <div
      role="group"
      aria-label="Theme selector"
      className="inline-flex items-center p-0.5 rounded-lg border border-ra-border bg-ra-bgSecondary"
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = mode === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => setMode(opt.id)}
            title={`${opt.label} theme`}
            aria-pressed={active}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors ${
              active
                ? 'bg-ra-surface text-emeraldBrand-primary shadow-sm'
                : 'text-ra-textMuted hover:text-ra-text'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {!compact && <span className="hidden sm:inline">{opt.label}</span>}
          </button>
        );
      })}
    </div>
  );
};
