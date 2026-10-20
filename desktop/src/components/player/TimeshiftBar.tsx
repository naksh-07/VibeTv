import React from 'react';
import { Radio } from 'lucide-react';

interface TimeshiftBarProps {
  behindLiveSeconds: number;
  onGoLive: () => void;
}

export const TimeshiftBar: React.FC<TimeshiftBarProps> = ({ behindLiveSeconds, onGoLive }) => {
  const isBehind = behindLiveSeconds > 5;

  const formatOffset = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `-${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="flex items-center gap-3">
      {isBehind ? (
        <div className="flex items-center gap-2 bg-amber-500/20 border border-amber-500/30 px-2.5 py-1 rounded-lg backdrop-blur-sm">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span>
          <span className="text-xs font-mono font-bold text-amber-300">
            {formatOffset(behindLiveSeconds)} Behind Live
          </span>
          <button
            onClick={onGoLive}
            className="ml-1 px-2 py-0.5 rounded bg-vibe-live hover:bg-red-600 text-white text-[11px] font-bold uppercase tracking-wider flex items-center gap-1 shadow-sm transition-colors cursor-pointer"
          >
            <Radio className="w-3 h-3 animate-pulse" />
            Go Live
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-500/10 border border-red-500/20">
          <span className="w-2 h-2 rounded-full bg-vibe-live animate-ping"></span>
          <span className="text-xs font-bold text-red-400 uppercase tracking-wider">
            Live Stream
          </span>
        </div>
      )}
    </div>
  );
};
