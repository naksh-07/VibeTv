export const EMBEDDED_CUE_MAX_HOLD_MS = 6500;

export type SubtitleSelection =
  | { source: "none"; id: -1 }
  | { source: "hls"; id: number }
  | { source: "native"; id: number };

export const SUBTITLE_NONE: SubtitleSelection = { source: "none", id: -1 };

const ENTITY_MAP: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&#x27;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
};

/**
 * Strips WebVTT/CEA/ASS formatting tags and decodes common HTML entities safely
 * (plain text only — never injected via dangerouslySetInnerHTML).
 */
export function sanitizeCueText(raw: string): string {
  if (!raw) return "";
  let s = raw
    // ASS/SSA override blocks like {\an8} or {\pos(10,20)}
    .replace(/\{[^}]*\}/g, "")
    // WebVTT/HTML tags like <c.yellow>, </c>, <i>, <v Speaker>, <00:01:02.000>
    .replace(/<[^>]+>/g, "")
    // Decode HTML entities safely in a single pass
    .replace(/&(?:amp|lt|gt|quot|#39|#x27|apos|nbsp);/gi, (m) => ENTITY_MAP[m.toLowerCase()] ?? m);

  // Clean each line and collapse excess spaces while preserving intentional line breaks
  const lines = s
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t\f\v]+/g, " ").trim())
    .filter(Boolean);

  return dedupeCueLines(lines);
}

/**
 * Removes adjacent/rolling duplicate broadcast lines (common in live CEA-608/WebVTT)
 * and caps output to at most 3 lines so broken feeds can never flood the viewport.
 */
export function dedupeCueLines(lines: string[]): string {
  const out: string[] = [];
  for (const line of lines) {
    const clean = line.trim();
    if (!clean) continue;
    const prev = out[out.length - 1];
    if (prev && prev.toLowerCase() === clean.toLowerCase()) continue;
    out.push(clean);
  }
  if (out.length > 3) {
    return out.slice(-3).join("\n");
  }
  return out.join("\n");
}

/**
 * Extracts clean combined display text from a TextTrack's activeCues list.
 */
export function extractActiveCueText(track: TextTrack | null | undefined): string {
  if (!track || !track.activeCues || track.activeCues.length === 0) return "";
  const lines: string[] = [];
  for (let i = 0; i < track.activeCues.length; i++) {
    const cue = track.activeCues[i] as TextTrackCue & { text?: string };
    const text = typeof cue?.text === "string" ? sanitizeCueText(cue.text) : "";
    if (!text) continue;
    for (const part of text.split("\n")) {
      if (part) lines.push(part);
    }
  }
  return dedupeCueLines(lines);
}

export function isSubOrCaptionTrack(track: TextTrack): boolean {
  return track.kind === "subtitles" || track.kind === "captions";
}

/**
 * Reads a TextTrack's readable label, matching broadcast/ISO names cleanly.
 */
export function formatNativeTrackLabel(track: TextTrack, idx: number): string {
  const lbl = (track.label || "").trim();
  const lang = (track.language || "").trim().toUpperCase();
  if (lbl && lang && !lbl.toUpperCase().includes(lang)) {
    return `${lbl} (${lang})`;
  }
  if (lbl) return lbl;
  if (lang) return track.kind === "captions" ? `CC (${lang})` : lang;
  return track.kind === "captions" ? `Closed Captions ${idx + 1}` : `Subtitle ${idx + 1}`;
}
