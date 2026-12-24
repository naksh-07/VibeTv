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
}) => {
  const win = getCurrentWindow();

  return (
    <header
      className="h-16 px-5 flex items-center gap-4 border-b border-white/[0.06] bg-black/50 backdrop-blur-2xl shrink-0 z-30"
      data-tauri-drag-region
    >
      {/* Brand mark */}
      <div className="flex items-center gap-2.5 shrink-0 pointer-events-none" data-tauri-drag-region>
        <img src="/vibetv-icon.png" alt="VibeTV" className="w-7 h-7 rounded-lg shadow-md" />
        <div className="text-[17px] font-bold tracking-[0.06em] leading-none">
          <span className="text-white">VIBE</span>
          <span className="text-white/45 font-medium">TV</span>
        </div>
        {isRecording && (
          <span className="ml-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-accent-live/20 border border-accent-live/40 text-[11px] font-semibold text-accent-live">
            <span className="w-1.5 h-1.5 rounded-full bg-accent-live animate-pulse" />
            REC
          </span>
        )}
      </div>

      {/* Centered Segmented Pill */}
      <nav className="no-drag flex items-center p-1 rounded-full bg-white/[0.07] border border-white/[0.08] ml-2">
        {(
          [
            ["live", "Live"],
            ["today", "Today"],
            ["library", "Library"],
          ] as [ActiveTab, string][]
        ).map(([id, label]) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => onTabChange(id)}
              className={`px-4 py-1.5 rounded-full text-[13px] font-semibold transition-all duration-150 ${
                active
                  ? "bg-white text-black shadow-sm"
                  : "text-white/65 hover:text-white"
              }`}
            >
              {label}
            </button>
          );
        })}
      </nav>

      {/* Drag spacer */}
      <div className="flex-1 h-full" data-tauri-drag-region />

      {/* Search pill (Ctrl+K) */}
      <div className="no-drag relative flex items-center w-60 lg:w-72 h-9 px-3 rounded-full bg-white/[0.07] border border-white/[0.08] focus-within:border-white/25 focus-within:bg-white/[0.1] transition-colors">
        <Icon name="ic_search" size={15} className="text-text-tertiary mr-2" />
        <input
          ref={searchRef}
          value={searchQuery}
          onChange={(e) => {
            onSearchChange(e.target.value);
            if (activeTab === "library") onTabChange("live");
          }}
          placeholder="Search channels or shows... (Ctrl+K)"
          className="w-full bg-transparent text-[13px] text-white placeholder:text-white/35 outline-none"
        />
        {searchQuery && (
          <button
            onClick={() => onSearchChange("")}
            className="ml-1 p-0.5 rounded-full hover:bg-white/10 text-text-tertiary"
            title="Clear"
          >
            <Icon name="ic_close" size={13} />
          </button>
        )}
      </div>

      {/* Header Action Buttons */}
      <div className="no-drag flex items-center gap-1.5">
        <button
          onClick={onOpenGuide}
          title="24h TV Guide (G)"
          className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.08] flex items-center justify-center transition-colors"
        >
          <Icon name="ic_calendar_guide" size={17} />
        </button>
        <button
          onClick={onSync}
          title="Sync EPG & Channels"
          className={`w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.08] flex items-center justify-center transition-colors ${
            syncing ? "animate-spin" : ""
          }`}
        >
          <Icon name="ic_sync" size={17} />
        </button>
        <button
          onClick={onOpenSettings}
          title="Settings"
          className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.08] flex items-center justify-center transition-colors"
        >
          <Icon name="ic_settings" size={17} />
        </button>
      </div>

      {/* Native Window Controls (Close hides silently to System Tray!) */}
      <div className="no-drag flex items-center gap-1 pl-2 ml-1 border-l border-white/[0.08]">
        <button
          onClick={() => win.minimize()}
          title="Minimize"
          className="w-8 h-8 rounded-full hover:bg-white/[0.1] flex items-center justify-center text-white/70 hover:text-white transition-colors"
        >
          <span className="w-3 h-[1.5px] bg-current rounded-full" />
        </button>
        <button
          onClick={() => win.toggleMaximize()}
          title="Maximize"
          className="w-8 h-8 rounded-full hover:bg-white/[0.1] flex items-center justify-center text-white/70 hover:text-white transition-colors"
        >
          <span className="w-2.5 h-2.5 border-[1.5px] border-current rounded-[2px]" />
        </button>
        <button
          onClick={() => win.close()}
          title="Close to Tray (keeps Auto-Record active)"
          className="w-8 h-8 rounded-full hover:bg-accent-live/80 flex items-center justify-center text-white/70 hover:text-white transition-colors"
        >
          <Icon name="ic_close" size={14} className="[&>svg>path]:stroke-current" />
        </button>
      </div>
    </header>
  );
};
