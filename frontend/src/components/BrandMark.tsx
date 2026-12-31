import React from 'react';

export const BrandMark: React.FC<{ compact?: boolean; showTagline?: boolean }> = ({
  compact = false,
  showTagline = false,
}) => (
  <div className="flex items-center gap-2.5 select-none">
    <div className="w-9 h-9 rounded-lg overflow-hidden shrink-0 bg-white border border-[#D9E1DA] p-0.5 shadow-sm flex items-center justify-center">
      <img
        src="/logo.jpg"
        alt="Ready Analyst AI logo"
        className="w-full h-full object-contain"
      />
    </div>
    {!compact && (
      <div className="min-w-0">
        <div className="font-display text-[15px] font-bold tracking-tight text-[#25352D] leading-tight">
          Ready Analyst <span className="text-[#174B3A]">AI</span>
        </div>
        <div className="text-[11px] font-medium text-[#5B6A62] truncate">
          {showTagline ? 'From Raw Data to Real Intelligence' : 'From Raw Data to Real Intelligence'}
        </div>
      </div>
    )}
  </div>
);
