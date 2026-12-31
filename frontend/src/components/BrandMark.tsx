import React from 'react';

export const BrandMark: React.FC<{ compact?: boolean; showTagline?: boolean }> = ({
  compact = false,
  showTagline = false,
}) => (
  <div className="flex items-center gap-2.5 select-none">
    {/* Minimal Abstract Data Intelligence Mark */}
    <div
      className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-[#174B3A]/15"
      style={{ backgroundColor: '#174B3A' }}
      aria-hidden="true"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
        <rect x="3.5" y="13.5" width="3.5" height="6.5" rx="1" fill="#B9D6C5" />
        <rect x="10.25" y="9" width="3.5" height="11" rx="1" fill="#FDFDFC" />
        <rect x="17" y="4.5" width="3.5" height="15.5" rx="1" fill="#E6B878" />
        <path d="M5 10.5L12 6.5L18.75 3" stroke="#B9D6C5" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </div>
    {!compact && (
      <div className="min-w-0">
        <div className="font-display text-[15px] font-bold tracking-tight text-ed-ink leading-tight">
          Ready Analyst <span className="text-ed-forest">AI</span>
        </div>
        <div className="text-[11px] font-medium text-ed-inkMuted truncate">
          {showTagline ? 'Your Data. Your AI Analyst. Your Decisions.' : 'Editorial Intelligence Workspace'}
        </div>
      </div>
    )}
  </div>
);
