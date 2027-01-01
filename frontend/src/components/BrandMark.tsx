import React from 'react';

export const BrandMark: React.FC<{ compact?: boolean; showTagline?: boolean; tone?: 'light' | 'dark' }> = ({
  compact = false,
  showTagline = false,
  tone = 'light',
}) => (
  <div className="flex items-center gap-2.5 select-none">
    <img
      src={tone === 'dark' ? '/logo-dark.svg' : '/logo.svg'}
      alt="Ready Analyst AI logo"
      className="w-8 h-8 shrink-0 object-contain"
    />
    {!compact && (
      <div className="min-w-0">
        <div
          className={`font-display text-[15px] font-bold tracking-tight leading-tight ${
            tone === 'dark' ? 'text-white' : 'text-[#25352D]'
          }`}
        >
          Ready Analyst <span className={tone === 'dark' ? 'text-[#A7D8B7]' : 'text-[#174B3A]'}>AI</span>
        </div>
        <div
          className={`text-[11px] font-medium truncate ${
            tone === 'dark' ? 'text-[#C7D8C5]' : 'text-[#5B6A62]'
          }`}
        >
          {showTagline ? 'From Raw Data to Real Intelligence' : 'From Raw Data to Real Intelligence'}
        </div>
      </div>
    )}
  </div>
);
