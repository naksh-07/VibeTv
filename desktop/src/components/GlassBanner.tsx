import React from "react";

interface GlassBannerProps {
  message: string;
  isPip?: boolean;
  actionLabel?: string;
  onAction?: () => void;
  onClose?: () => void;
}

export const GlassBanner: React.FC<GlassBannerProps> = ({
  message,
  isPip = false,
  actionLabel,
  onAction,
  onClose,
}) => {
  return (
    <div
      className={`fixed left-1/2 -translate-x-1/2 z-[100] animate-sheet pointer-events-auto max-w-[92vw] ${
        isPip ? "top-11" : "bottom-6"
      }`}
    >
      <div className="glass-panel rounded-full pl-5 pr-2.5 py-2 flex items-center gap-3.5 text-[13.5px] font-medium text-white shadow-2xl">
        <span>{message}</span>
        {actionLabel && onAction && (
          <button
            onClick={onAction}
            className="h-7 px-3.5 rounded-full bg-white text-black text-[12.5px] font-bold hover:bg-white/90 transition-colors"
          >
            {actionLabel}
          </button>
        )}
        {onClose && (
          <button
            onClick={onClose}
            className="w-6 h-6 rounded-full hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center text-xs"
            aria-label="Dismiss"
          >
            ×
          </button>
        )}
      </div>
    </div>
  );
};
