import React from "react";

interface GlassBannerProps {
  message: string;
  isPip?: boolean;
  darkOverlay?: boolean;
  actionLabel?: string;
  onAction?: () => void;
  onClose?: () => void;
}

export const GlassBanner: React.FC<GlassBannerProps> = ({
  message,
  isPip = false,
  darkOverlay = false,
  actionLabel,
  onAction,
  onClose,
}) => {
  return (
    <div
      className={`fixed left-1/2 -translate-x-1/2 z-[100] animate-sheet pointer-events-auto max-w-[92vw] ${
        isPip ? "top-11" : darkOverlay ? "bottom-24" : "bottom-6"
      } ${isPip || darkOverlay ? "dark-hud-scope" : ""}`}
    >
      <div
        className="glass-panel rounded-full pl-5 pr-2.5 py-2 flex items-center gap-3.5 text-[13.5px] font-medium shadow-2xl"
        style={{ color: "var(--text-primary)" }}
      >
        <span>{message}</span>
        {actionLabel && onAction && (
          <button
            onClick={onAction}
            className="vibe-cta h-7 px-3.5 rounded-full text-[12.5px] font-bold transition-colors"
          >
            {actionLabel}
          </button>
        )}
        {onClose && (
          <button
            onClick={onClose}
            className="w-6 h-6 rounded-full flex items-center justify-center text-xs transition-colors"
            style={{ color: "var(--text-secondary)" }}
            aria-label="Dismiss"
          >
            ×
          </button>
        )}
      </div>
    </div>
  );
};
