import React, { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { ActiveTab } from "../types";
import { Icon } from "./Icon";

interface TitleBarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchRef: React.RefObject<HTMLInputElement>;
  syncing: boolean;
  isRecording: boolean;
  syncCode?: string;
  onSync: () => void;
  onOpenGuide: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  activeTab,
  onTabChange,
  searchQuery,
  onSearchChange,
  searchRef,
  syncing,
  isRecording,
  syncCode,
  onSync,
  onOpenGuide,
  onOpenSettings,
  onOpenShortcuts,
}) => {
  const win = getCurrentWindow();
  const trimmedCode = syncCode?.trim();
  const [focused, setFocused] = useState(
    () => (typeof document !== "undefined" ? document.hasFocus() : true)
  );

  useEffect(() => {
    const onFocus = () => setFocused(true);
    const onBlur = () => setFocused(false);
    window.addEventListener("focus", onFocus);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  return (
    <header
      className={`h-16 px-4 lg:px-6 flex items-center gap-2.5 lg:gap-4 backdrop-blur-2xl shrink-0 z-30 select-none transition-[background-color,opacity] duration-150 ${
        focused ? "opacity-100" : "opacity-85"
      }`}
      style={{
        background: "var(--header-bg)",
        borderBottom: "1px solid var(--border-hairline)",
        color: "var(--text-primary)",
      }}
      data-tauri-drag-region
    >
      {/* Brand mark */}
      <div className="flex items-center gap-2.5 shrink-0 pointer-events-none">
        <img src="/vibetv-icon.png" alt="VibeTV" className="w-7 h-7 rounded-[9px] shadow-sm" />
        <div className="text-[16px] font-bold tracking-[0.07em] leading-none">
          <span className="text-vibe-primary">VIBE</span>
          <span className="text-vibe-tertiary font-medium">TV</span>
        </div>
        {isRecording && (
          <span
            className="ml-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold"
            style={{
              background: "var(--accent-live-bg)",
              border: "1px solid var(--accent-live-border)",
              color: "var(--accent-live)",
            }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full animate-pulse"
              style={{ background: "var(--accent-live)" }}
            />
            REC
          </span>
        )}
      </div>

      {/* Apple / VibeTV v2.5.1 Recessed Segmented Control (lifted warm pill in Light mode!) */}
      <nav
        className="vibe-tab-track flex items-center p-[3px] rounded-[14px] ml-0.5 shrink-0"
        aria-label="Main sections"
      >
        {(
          [
            ["live", "Live", "1"],
            ["today", "Today", "2"],
            ["library", "Library", "3"],
          ] as [ActiveTab, string, string][]
        ).map(([id, label, key]) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              title={`${label} (${key})`}
              aria-current={active ? "page" : undefined}
              onClick={() => onTabChange(id)}
              className={`px-3.5 lg:px-4 h-8 rounded-[11px] text-[13px] font-semibold transition-all duration-150 ${
                active
                  ? "vibe-tab-active"
                  : "border border-transparent text-vibe-secondary hover:text-vibe-primary"
              }`}
            >
              {label}
            </button>
          );
        })}
      </nav>

      {/* Drag spacer */}
      <div className="flex-1 h-full min-w-[8px]" data-tauri-drag-region />

      {/* Focus-elevated search input (Ctrl+K) */}
      <div className="vibe-input-wrap relative flex items-center w-40 lg:w-64 h-9 px-3 rounded-[12px] shrink-0">
        <Icon name="ic_search" size={15} className="vibe-icon-muted mr-2" />
        <input
          ref={searchRef}
          type="text"
          aria-label="Search channels or shows"
          value={searchQuery}
          onChange={(e) => {
            onSearchChange(e.target.value);
            if (activeTab !== "live") onTabChange("live");
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              if (searchQuery) {
                onSearchChange("");
              } else {
                e.currentTarget.blur();
              }
            }
          }}
          placeholder="Search... (Ctrl+K)"
          className="w-full bg-transparent text-[13px] text-vibe-primary placeholder:text-vibe-tertiary outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange("")}
            className="ml-1 p-0.5 rounded-full text-vibe-secondary hover:text-vibe-primary transition-colors"
            style={{ background: "transparent" }}
            title="Clear search"
            aria-label="Clear search"
          >
            <Icon name="ic_close" size={13} className="[&>svg>path]:stroke-current" />
          </button>
        )}
      </div>

      {/* Tactile Glass Circle Buttons (matching bg_circle_glass_btn.xml) */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onOpenShortcuts}
          title="Keyboard Shortcuts (?)"
          aria-label="Keyboard Shortcuts"
          className="vibe-circle-btn w-9 h-9 rounded-full active:scale-95 flex items-center justify-center text-[13px] font-bold"
        >
          ?
        </button>
        <button
          type="button"
          onClick={onOpenGuide}
          title="24h TV Guide (G)"
          aria-label="24h TV Guide"
          className="vibe-circle-btn w-9 h-9 rounded-full active:scale-95 flex items-center justify-center"
        >
          <Icon name="ic_calendar_guide" size={16} className="vibe-icon-primary" />
        </button>
        <button
          type="button"
          onClick={onSync}
          title={trimmedCode ? `Sync EPG & Library (R) · Sync Code ${trimmedCode}` : "Sync EPG & Library (R)"}
          aria-label="Sync EPG and Library"
          className={`vibe-circle-btn relative w-9 h-9 rounded-full active:scale-95 flex items-center justify-center ${
            syncing ? "animate-spin" : ""
          }`}
        >
          <Icon name="ic_sync" size={16} className="vibe-icon-primary" />
          {trimmedCode && (
            <span
              className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ring-2 ring-[var(--bg-canvas)]"
              style={{ background: "var(--accent-green)" }}
              aria-hidden="true"
            />
          )}
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          title={trimmedCode ? `Settings (S) · Sync Code ${trimmedCode}` : "Settings (S)"}
          aria-label="Settings"
          className="vibe-circle-btn w-9 h-9 rounded-full active:scale-95 flex items-center justify-center"
        >
          <Icon name="ic_settings" size={16} className="vibe-icon-primary" />
        </button>
      </div>

      {/* Window Controls */}
      <div
        className="flex items-center gap-0.5 pl-2.5 ml-0.5 shrink-0"
        style={{ borderLeft: "1px solid var(--border-hairline)" }}
      >
        <button
          type="button"
          onClick={() => win.minimize()}
          title="Minimize"
          aria-label="Minimize window"
          className="w-8 h-8 rounded-full flex items-center justify-center text-vibe-secondary hover:text-vibe-primary hover:bg-[var(--chip-hover)] transition-colors"
        >
          <span className="w-3 h-[1.5px] bg-current rounded-full" />
        </button>
        <button
          type="button"
          onClick={() => win.toggleMaximize()}
          title="Maximize"
          aria-label="Maximize window"
          className="w-8 h-8 rounded-full flex items-center justify-center text-vibe-secondary hover:text-vibe-primary hover:bg-[var(--chip-hover)] transition-colors"
        >
          <span className="w-2.5 h-2.5 border-[1.5px] border-current rounded-[2px]" />
        </button>
        <button
          type="button"
          onClick={() => win.close()}
          title="Hide to System Tray (keeps Auto-Record active)"
          aria-label="Hide to System Tray"
          className="w-8 h-8 rounded-full flex items-center justify-center text-vibe-secondary hover:text-white hover:bg-[var(--accent-live)] transition-colors"
        >
          <Icon name="ic_close" size={14} className="[&>svg>path]:stroke-current" />
        </button>
      </div>
    </header>
  );
};
