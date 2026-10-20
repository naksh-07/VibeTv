import React, { useState, useEffect } from 'react';
import { Minus, Square, Copy, X, Pin, ArrowLeft } from 'lucide-react';

interface TitleBarProps {
  onBackToHome?: () => void;
  showBack?: boolean;
}

export const TitleBar: React.FC<TitleBarProps> = ({ onBackToHome, showBack }) => {
  const [isMaximized, setIsMaximized] = useState(false);
  const [isPinned, setIsPinned] = useState(false);

  useEffect(() => {
    if (window.electronAPI) {
      window.electronAPI.isMaximized().then(setIsMaximized);
      window.electronAPI.isPinned().then(setIsPinned);
    }
  }, []);

  const handleMinimize = () => window.electronAPI?.minimize();
  const handleMaximize = async () => {
    if (window.electronAPI) {
      const state = await window.electronAPI.maximize();
      setIsMaximized(state);
    }
  };
  const handleClose = () => window.electronAPI?.close();
  const handleTogglePin = async () => {
    if (window.electronAPI) {
      const pinned = await window.electronAPI.togglePin();
      setIsPinned(pinned);
    }
  };

  const isPlayer = showBack;

  return (
    <header
      className={`h-9 w-full flex items-center justify-between px-3 select-none z-50 fixed top-0 left-0 right-0 transition-colors ${
        isPlayer
          ? 'bg-black/85 backdrop-blur-md border-b border-white/10 text-white'
          : 'bg-white/95 backdrop-blur-md border-b border-vibe-hairline text-vibe-textPrimary shadow-sm'
      }`}
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      {/* Left: Brand / App Identity matching mobile header */}
      <div className="flex items-center gap-2" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
        {showBack && (
          <button
            onClick={onBackToHome}
            className="text-xs px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-white font-semibold flex items-center gap-1.5 transition-colors mr-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Catalog</span>
          </button>
        )}
        <div className="flex items-center gap-1.5 cursor-pointer" onClick={onBackToHome}>
          <span className={`font-extrabold text-sm tracking-wide ${isPlayer ? 'text-white' : 'text-vibe-textPrimary'}`}>
            VIBE
          </span>
          <span className="font-extrabold text-sm tracking-wide text-vibe-indigo">
            TV
          </span>
          <span className="text-[9px] uppercase tracking-wider font-extrabold px-1.5 py-0.2 bg-vibe-live text-white rounded">
            LIVE
          </span>
          <span className={`text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.2 rounded border ${
            isPlayer
              ? 'bg-white/10 text-gray-300 border-white/10'
              : 'bg-vibe-muted text-vibe-textSecondary border-vibe-hairline'
          }`}>
            PC
          </span>
        </div>
      </div>

      {/* Middle: Live Status */}
      <div className={`hidden sm:flex items-center gap-1.5 text-xs ${isPlayer ? 'text-gray-400' : 'text-vibe-textSecondary'}`}>
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
        <span className="text-[11px] font-semibold tracking-wide">13 Elite Channels • Cloudflare Edge</span>
      </div>

      {/* Right: Window Controls */}
      <div className="flex items-center space-x-1" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
        <button
          onClick={handleTogglePin}
          title={isPinned ? "Unpin Window" : "Pin Always-On-Top"}
          className={`p-1.5 rounded transition-colors cursor-pointer ${
            isPinned
              ? 'text-vibe-indigo bg-vibe-indigoLight'
              : isPlayer
              ? 'text-gray-400 hover:text-white hover:bg-white/10'
              : 'text-vibe-textTertiary hover:text-vibe-textPrimary hover:bg-vibe-muted'
          }`}
        >
          <Pin className={`w-3.5 h-3.5 ${isPinned ? 'rotate-45' : ''}`} />
        </button>

        <button
          onClick={handleMinimize}
          title="Minimize"
          className={`p-1.5 rounded transition-colors cursor-pointer ${
            isPlayer
              ? 'text-gray-400 hover:text-white hover:bg-white/10'
              : 'text-vibe-textTertiary hover:text-vibe-textPrimary hover:bg-vibe-muted'
          }`}
        >
          <Minus className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={handleMaximize}
          title={isMaximized ? "Restore" : "Maximize"}
          className={`p-1.5 rounded transition-colors cursor-pointer ${
            isPlayer
              ? 'text-gray-400 hover:text-white hover:bg-white/10'
              : 'text-vibe-textTertiary hover:text-vibe-textPrimary hover:bg-vibe-muted'
          }`}
        >
          {isMaximized ? <Copy className="w-3 h-3" /> : <Square className="w-3 h-3" />}
        </button>

        <button
          onClick={handleClose}
          title="Close"
          className={`p-1.5 rounded hover:bg-red-600 hover:text-white transition-colors cursor-pointer ${
            isPlayer ? 'text-gray-400' : 'text-vibe-textTertiary'
          }`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
