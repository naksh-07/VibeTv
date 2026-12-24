import React from "react";

// Load all 34 exact v2.3.0 SF-Symbols SVGs via Vite raw import
const rawIcons = import.meta.glob("../assets/icons/*.svg", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const iconMap: Record<string, string> = {};
for (const [k, v] of Object.entries(rawIcons)) {
  const m = k.match(/\/([^/]+)\.svg$/);
  if (m) iconMap[m[1]] = v;
}

export type IconName =
  | "ic_arrow_back"
  | "ic_aspect_ratio"
  | "ic_audio_language"
  | "ic_audio_track"
  | "ic_bookmark"
  | "ic_brightness"
  | "ic_calendar_guide"
  | "ic_channels"
  | "ic_check"
  | "ic_close"
  | "ic_lock"
  | "ic_more"
  | "ic_notifications"
  | "ic_notifications_off"
  | "ic_pause"
  | "ic_pip"
  | "ic_play_arrow"
  | "ic_record"
  | "ic_rotate_screen"
  | "ic_search"
  | "ic_settings"
  | "ic_skip_next"
  | "ic_skip_previous"
  | "ic_sleep_timer"
  | "ic_sparkle"
  | "ic_star_filled"
  | "ic_star_outline"
  | "ic_stat_vibetv"
  | "ic_stop"
  | "ic_subtitles"
  | "ic_sync"
  | "ic_unlock"
  | "ic_vault"
  | "ic_volume";

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
}

export const Icon: React.FC<IconProps> = ({ name, size = 18, className = "" }) => {
  const svg = iconMap[name];
  if (!svg) return null;
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 [&>svg]:w-full [&>svg]:h-full ${className}`}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
};
