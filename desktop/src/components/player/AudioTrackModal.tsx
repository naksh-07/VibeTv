import React from 'react';
import { X, Check, Volume2 } from 'lucide-react';

interface AudioTrack {
  id: number;
  name: string;
  lang: string;
}

interface AudioTrackModalProps {
  isOpen: boolean;
  onClose: () => void;
  tracks: AudioTrack[];
  activeTrackId: number;
  onSelectTrack: (trackId: number) => void;
}

export const AudioTrackModal: React.FC<AudioTrackModalProps> = ({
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
        <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
          <div className="flex items-center gap-2">
            <Volume2 className="w-5 h-5 text-indigo-400" />
            <h3 className="text-base font-bold text-white">Audio Tracks</h3>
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
          {tracks.length === 0 ? (
            <p className="text-sm text-gray-400 py-4 text-center">
              Standard Stereo Broadcast Track
            </p>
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
                    <span className="capitalize">{t.name}</span>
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
