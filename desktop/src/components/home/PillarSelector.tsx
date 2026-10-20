import React from 'react';
import { LinguisticPillar } from '../../types/channel';

interface PillarSelectorProps {
  activePillar: LinguisticPillar;
  onSelectPillar: (pillar: LinguisticPillar) => void;
  counts: Record<LinguisticPillar, number>;
}

export const PillarSelector: React.FC<PillarSelectorProps> = ({
  activePillar,
  onSelectPillar,
  counts
}) => {
  const pillars: { id: LinguisticPillar; label: string }[] = [
    { id: 'hindi', label: 'Hindi Priority' },
    { id: 'english', label: 'English' },
    { id: 'subtitled', label: 'Subtitled' },
    { id: 'all', label: 'All Channels' }
  ];

  return (
    <div className="flex items-center gap-2 p-1 bg-vibe-muted/60 rounded-xl border border-vibe-hairline max-w-fit">
      {pillars.map((p) => {
        const isActive = activePillar === p.id;
        const count = counts[p.id] || 0;
        return (
          <button
            key={p.id}
            onClick={() => onSelectPillar(p.id)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 transition-all duration-150 cursor-pointer ${
              isActive
                ? 'bg-vibe-indigo text-white shadow-sm'
                : 'text-vibe-textSecondary hover:text-vibe-textPrimary hover:bg-white/80'
            }`}
          >
            <span>{p.label}</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-extrabold ${
                isActive ? 'bg-white/25 text-white' : 'bg-vibe-muted text-vibe-textTertiary'
              }`}
            >
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
};
