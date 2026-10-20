import React from 'react';
import { X, Check, Subtitles } from 'lucide-react';

export interface SubtitleTrack {
  id: number;
  name: string;
  lang: string;
}

interface SubtitleModalProps {
  isOpen: boolean;
  onClose: () => void;
  tracks: SubtitleTrack[];
  activeTrackId: number; // -1 means OFF
  onSelectTrack: (trackId: number) => void;
}

export const SubtitleModal: React.FC<SubtitleModalProps> = ({
  isOpen,
  onClose,
  tracks,
  activeTrackId,
  onSelectTrack
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#111827] border border-white/10 rounded-2xl w-full max-w-sm p-5 shadow-2xl animate-in fade-in duration-150">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
          <div className="flex items-center gap-2">
            <Subtitles className="w-5 h-5 text-indigo-400" />
            <h3 className="text-base font-bold text-white">Subtitles & Captions</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2">
          {/* Option: Off / Disable */}
          <button
            onClick={() => {
              onSelectTrack(-1);
              onClose();
            }}
            className={`w-full px-4 py-3 rounded-xl flex items-center justify-between text-sm font-medium transition-all cursor-pointer ${
              activeTrackId === -1
                ? 'bg-indigo-600/30 border border-indigo-500 text-white shadow-xs'
                : 'bg-white/5 hover:bg-white/10 border border-white/5 text-gray-300'
            }`}
          >
            <div className="flex items-center gap-2">
              <span>Off (Disable Subtitles)</span>
            </div>
            {activeTrackId === -1 && <Check className="w-4 h-4 text-indigo-400" />}
          </button>

          {/* In-Stream Subtitle Tracks */}
          {tracks.length === 0 ? (
            <div className="py-3 px-4 rounded-xl bg-white/5 border border-white/5 text-center">
              <span className="text-xs text-gray-400">
                ℹ️ No embedded Closed Captions in this stream. Live captions will render if broadcast.
              </span>
            </div>
          ) : (
            tracks.map((t) => {
              const isSelected = t.id === activeTrackId;
              return (
                <button
                  key={t.id}
                  onClick={() => {
                    onSelectTrack(t.id);
                    onClose();
                  }}
                  className={`w-full px-4 py-3 rounded-xl flex items-center justify-between text-sm font-medium transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-600/30 border border-indigo-500 text-white shadow-xs'
                      : 'bg-white/5 hover:bg-white/10 border border-white/5 text-gray-300'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="capitalize">{t.name || `CC Track ${t.id + 1}`}</span>
                    {t.lang && (
                      <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-white/10 text-gray-300">
                        {t.lang}
                      </span>
                    )}
                  </div>
                  {isSelected && <Check className="w-4 h-4 text-indigo-400" />}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
