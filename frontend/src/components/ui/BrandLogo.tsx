import React from 'react';
import { cn } from '../../lib/utils';

interface BrandLogoProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'dark',
  compact = false,
  className,
}) => {
  const isLight = variant === 'light';
  return (
    <div className={cn('flex items-center gap-2.5 select-none', className)}>
      <div
        className={cn(
          'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border',
          isLight
            ? 'border-teal-400/30 bg-white/10 text-teal-300'
            : 'border-navy-800/10 bg-[#0B1730] text-teal-400 shadow-sm'
        )}
      >
        <svg viewBox="0 0 28 28" className="h-5 w-5" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path
            d="M3.5 15.5H8.5L11.2 9.5L15 19.5L17.8 13.5L20.1 15.5H24.5"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="11.2" cy="9.5" r="1.8" fill="#FFFFFF" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="15" cy="19.5" r="1.8" fill="#2DD4BF" />
        </svg>
      </div>
      {!compact && (
        <div className="leading-none">
          <div
            className={cn(
              'font-display text-[17px] font-bold tracking-tight',
              isLight ? 'text-white' : 'text-[#0B1730]'
            )}
          >
            MED<span className="text-teal-500">TRACE</span>
          </div>
          <div
            className={cn(
              'mt-0.5 text-[10px] font-medium tracking-[0.12em] uppercase',
              isLight ? 'text-slate-300/80' : 'text-slate-500'
            )}
          >
            Clinical Memory
          </div>
        </div>
      )}
    </div>
  );
};
