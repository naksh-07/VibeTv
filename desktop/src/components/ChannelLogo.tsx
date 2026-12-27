import React, { useEffect, useState } from "react";
import type { Channel } from "../types";

interface ChannelLogoProps {
  channel: Channel;
  size?: number;
  className?: string;
}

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

  const safeRemoteLogo =
    channel.logo && channel.logo.trim().toLowerCase().startsWith("https://")
      ? channel.logo.trim()
      : null;
  const src = stage === 0 ? `/logos/ch_${channel.id}.png` : stage === 1 ? safeRemoteLogo : null;

  // Concentric radius scale matching VibeTV Mobile v2.5.1
  const radius = size >= 72 ? 20 : size >= 46 ? 14 : 11;
  const pad = Math.max(5, Math.round(size * 0.14));

  // Always render channel logos and initials on warm charcoal / obsidian backing tile
  if (!src) {
    return (
      <div
        className={`flex items-center justify-center font-bold text-white shrink-0 select-none ${className}`}
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          fontSize: Math.round(size * 0.33),
          background: "var(--logo-tile-bg)",
          border: "1px solid var(--logo-tile-border)",
          boxShadow: "inset 0 1px 0 rgba(255,255,255,0.08)",
        }}
      >
        {initials}
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-center overflow-hidden shrink-0 select-none ${className}`}
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        padding: pad,
        background: "var(--logo-tile-bg)",
        border: "1px solid var(--logo-tile-border)",
        boxShadow: "inset 0 1px 0 rgba(255,255,255,0.08)",
      }}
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
