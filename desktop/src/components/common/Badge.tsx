import React from 'react';

interface BadgeProps {
  type: 'live' | 'quality' | 'sub' | 'country';
  text?: string;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({ type, text, className = '' }) => {
  switch (type) {
    case 'live':
      return (
        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-vibe-live text-white uppercase tracking-wider shadow-sm ${className}`}>
          <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse"></span>
          LIVE
        </span>
      );

    case 'quality':
      return (
        <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-vibe-muted text-vibe-textSecondary border border-vibe-hairline ${className}`}>
          {text || '1080p'}
        </span>
      );

    case 'sub':
      return (
        <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-vibe-indigoLight text-vibe-indigo border border-vibe-indigo/20 ${className}`}>
          SUB
        </span>
      );

    case 'country':
      return (
        <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-vibe-muted text-vibe-textSecondary border border-vibe-hairline uppercase ${className}`}>
          {text || 'IN'}
        </span>
      );

    default:
      return null;
  }
};
