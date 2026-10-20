import { useEffect } from 'react';

export interface ShortcutHandlers {
  onPlayPause?: () => void;
  onToggleFullscreen?: () => void;
  onToggleMute?: () => void;
  onVolumeUp?: () => void;
  onVolumeDown?: () => void;
  onSeekBackward?: () => void;
  onSeekForward?: () => void;
  onPrevChannel?: () => void;
  onNextChannel?: () => void;
  onTogglePip?: () => void;
  onToggleGuide?: () => void;
  onToggleChannels?: () => void;
  onToggleSubtitles?: () => void;
  onEscape?: () => void;
}

export function useKeyboardShortcuts(handlers: ShortcutHandlers, enabled: boolean = true) {
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept shortcuts if user is typing in an input or textarea
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        if (e.key === 'Escape') {
          target.blur();
          handlers.onEscape?.();
        }
        return;
      }

      switch (e.code) {
        case 'Space':
        case 'KeyK':
          e.preventDefault();
          handlers.onPlayPause?.();
          break;
        case 'KeyF':
          e.preventDefault();
          handlers.onToggleFullscreen?.();
          break;
        case 'KeyM':
          e.preventDefault();
          handlers.onToggleMute?.();
          break;
        case 'ArrowUp':
          e.preventDefault();
          handlers.onVolumeUp?.();
          break;
        case 'ArrowDown':
          e.preventDefault();
          handlers.onVolumeDown?.();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          handlers.onSeekBackward?.();
          break;
        case 'ArrowRight':
          e.preventDefault();
          handlers.onSeekForward?.();
          break;
        case 'BracketLeft':
          e.preventDefault();
          handlers.onPrevChannel?.();
          break;
        case 'BracketRight':
          e.preventDefault();
          handlers.onNextChannel?.();
          break;
        case 'KeyP':
          e.preventDefault();
          handlers.onTogglePip?.();
          break;
        case 'KeyG':
          e.preventDefault();
          handlers.onToggleGuide?.();
          break;
        case 'KeyC':
          e.preventDefault();
          handlers.onToggleChannels?.();
          break;
        case 'KeyS':
          e.preventDefault();
          handlers.onToggleSubtitles?.();
          break;
        case 'Escape':
          e.preventDefault();
          handlers.onEscape?.();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handlers, enabled]);
}
