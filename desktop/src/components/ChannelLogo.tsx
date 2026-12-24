import React, { useEffect, useState } from "react";
import type { Channel } from "../types";

interface ChannelLogoProps {
  channel: Channel;
  size?: number;
  className?: string;
}

const PALETTE = ["#27272A", "#334155", "#3F3F46", "#1F2937"];

export const ChannelLogo: React.FC<ChannelLogoProps> = ({ channel, size = 48, className = "" }) => {
  const [stage, setStage] = useState<0 | 1 | 2>(0);

  // Reset fallback stage whenever channel switches (fixes stuck initials on zap!)
  useEffect(() => {
    setStage(0);
  }, [channel.id, channel.logo]);

  const initials =
    channel.name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join("") || "TV";

  const src = stage === 0 ? `/logos/ch_${channel.id}.png` : stage === 1 ? channel.logo : null;

  if (!src) {
    return (
      <div
        className={`rounded-2xl flex items-center justify-center font-bold text-white shrink-0 border border-white/[0.08] select-none ${className}`}
        style={{
          width: size,
          height: size,
          fontSize: Math.round(size * 0.34),
          background: PALETTE[Math.abs(channel.id) % PALETTE.length],
        }}
      >
        {initials}
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl bg-black/50 border border-white/[0.08] flex items-center justify-center overflow-hidden p-1.5 shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
    >
      <img
        src={src}
        alt={channel.name}
        className="w-full h-full object-contain"
        loading="lazy"
        onError={() => setStage((s) => (s === 0 ? 1 : 2))}
      />
    </div>
  );
};
