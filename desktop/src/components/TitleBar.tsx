import React from "react";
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
  onSync,
  onOpenGuide,
  onOpenSettings,
  onOpenShortcuts,
}) => {
  const win = getCurrentWindow();

  return (
    <header
      className="h-16 px-3 lg:px-5 flex items-center gap-2 lg:gap-3.5 border-b border-white/[0.08] bg-black/35 backdrop-blur-2xl shrink-0 z-30 select-none"
      data-tauri-drag-region
    >
      {/* Brand mark */}
      <div className="flex items-center gap-2.5 shrink-0 pointer-events-none">
        <img src="/vibetv-icon.png" alt="VibeTV" className="w-7 h-7 rounded-lg shadow-md" />
        <div className="text-[17px] font-bold tracking-[0.06em] leading-none">
          <span className="text-white">VIBE</span>
          <span className="text-white/55 font-medium">TV</span>
        </div>
        {isRecording && (
          <span className="ml-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-accent-live/20 border border-accent-live/40 text-[11px] font-semibold text-accent-live">
            <span className="w-1.5 h-1.5 rounded-full bg-accent-live animate-pulse" />
            REC
          </span>
        )}
      </div>

      {/* Centered Segmented Pill (1 / 2 / 3) */}
      <nav className="flex items-center p-1 rounded-full bg-white/[0.07] border border-white/[0.09] ml-0.5 lg:ml-1 shrink-0" aria-label="Main sections">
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
              className={`px-3 lg:px-4 py-1.5 rounded-full text-[13px] font-semibold transition-all duration-150 ${
                active
                  ? "bg-white text-black shadow-sm"
                  : "text-white/70 hover:text-white"
              }`}
            >
              {label}
            </button>
          );
        })}
      </nav>

      {/* Drag spacer */}
      <div className="flex-1 h-full min-w-[8px]" data-tauri-drag-region />

      {/* Search pill (Ctrl+K) */}
      <div className="relative flex items-center w-36 lg:w-64 h-9 px-3 rounded-full bg-white/[0.07] border border-white/[0.1] focus-within:border-white/35 focus-within:bg-white/[0.11] transition-colors shrink-0">
        <Icon name="ic_search" size={15} className="text-white/55 mr-2" />
        <input
          ref={searchRef}
          type="text"
          aria-label="Search channels or shows"
          value={searchQuery}
          onChange={(e) => {
            onSearchChange(e.target.value);
            if (activeTab !== "live") onTabChange("live");
          }}
          placeholder="Search... (Ctrl+K)"
          className="w-full bg-transparent text-[13px] text-white placeholder:text-white/55 outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange("")}
            className="ml-1 p-0.5 rounded-full hover:bg-white/15 text-white/60 hover:text-white transition-colors"
            title="Clear search"
            aria-label="Clear search"
          >
            <Icon name="ic_close" size={13} className="[&>svg>path]:stroke-current" />
          </button>
        )}
      </div>

      {/* Header Action Buttons */}
      <div className="flex items-center gap-1 lg:gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onOpenShortcuts}
          title="Keyboard Shortcuts (?)"
          aria-label="Keyboard Shortcuts"
          className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 border border-white/[0.09] flex items-center justify-center text-[13px] font-bold text-white/80 hover:text-white transition-all"
        >
          ?
        </button>
        <button
          type="button"
          onClick={onOpenGuide}
          title="24h TV Guide (G)"
          aria-label="24h TV Guide"
          className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 border border-white/[0.09] flex items-center justify-center transition-all"
        >
          <Icon name="ic_calendar_guide" size={17} />
        </button>
        <button
          type="button"
          onClick={onSync}
          title="Sync EPG & Library (R)"
          aria-label="Sync EPG and Library"
          className={`w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 border border-white/[0.09] flex items-center justify-center transition-all ${
            syncing ? "animate-spin" : ""
          }`}
        >
          <Icon name="ic_sync" size={17} />
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          title="Settings (S)"
          aria-label="Settings"
          className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 border border-white/[0.09] flex items-center justify-center transition-all"
        >
          <Icon name="ic_settings" size={17} />
        </button>
      </div>

      {/* Window Controls */}
      <div className="flex items-center gap-1 pl-2 ml-1 border-l border-white/[0.1] shrink-0">
        <button
          type="button"
          onClick={() => win.minimize()}
          title="Minimize"
          aria-label="Minimize window"
          className="w-8 h-8 rounded-full hover:bg-white/[0.12] flex items-center justify-center text-white/75 hover:text-white transition-colors"
        >
          <span className="w-3 h-[1.5px] bg-current rounded-full" />
        </button>
        <button
          type="button"
          onClick={() => win.toggleMaximize()}
          title="Maximize"
          aria-label="Maximize window"
          className="w-8 h-8 rounded-full hover:bg-white/[0.12] flex items-center justify-center text-white/75 hover:text-white transition-colors"
        >
          <span className="w-2.5 h-2.5 border-[1.5px] border-current rounded-[2px]" />
        </button>
        <button
          type="button"
          onClick={() => win.close()}
          title="Hide to System Tray (keeps Auto-Record active)"
          aria-label="Hide to System Tray"
          className="w-8 h-8 rounded-full hover:bg-accent-live/85 flex items-center justify-center text-white/75 hover:text-white transition-colors"
        >
          <Icon name="ic_close" size={14} className="[&>svg>path]:stroke-current" />
        </button>
      </div>
    </header>
  );
};
