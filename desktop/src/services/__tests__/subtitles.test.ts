import { describe, expect, it } from "vitest";
import {
  dedupeCueLines,
  extractActiveCueText,
  formatNativeTrackLabel,
  sanitizeCueText,
} from "../subtitles";

describe("subtitles helpers", () => {
  it("strips WebVTT, HTML, ASS tags and decodes entities safely", () => {
    expect(sanitizeCueText("{\\an8}<c.yellow>Hello &amp; <i>welcome</i></c>")).toBe(
      "Hello & welcome"
    );
    expect(sanitizeCueText("<v Host><00:01:02.000>It&apos;s &quot;live&quot;!</v>")).toBe(
      'It\'s "live"!'
    );
    expect(sanitizeCueText("   \n  ")).toBe("");
  });

  it("deduplicates rolling broadcast cue lines and caps at 3 lines", () => {
    expect(dedupeCueLines(["Breaking news", "breaking news", "Live update"])).toBe(
      "Breaking news\nLive update"
    );
    expect(dedupeCueLines(["L1", "L2", "L3", "L4"])).toBe("L2\nL3\nL4");
  });

  it("extracts active cues cleanly from a TextTrack-like object", () => {
    const fakeTrack = {
      activeCues: [
        { text: "<i>First line</i>" },
        { text: "First line" },
        { text: "Second &nbsp;line" },
      ],
    } as unknown as TextTrack;
    expect(extractActiveCueText(fakeTrack)).toBe("First line\nSecond line");
    expect(extractActiveCueText(null)).toBe("");
  });

  it("formats native caption/subtitle track labels cleanly", () => {
    expect(
      formatNativeTrackLabel({ label: "English", language: "en", kind: "captions" } as TextTrack, 0)
    ).toBe("English");
    expect(
      formatNativeTrackLabel({ label: "CC1", language: "en", kind: "captions" } as TextTrack, 0)
    ).toBe("CC1 (EN)");
    expect(
      formatNativeTrackLabel({ label: "", language: "", kind: "captions" } as TextTrack, 1)
    ).toBe("Closed Captions 2");
    expect(
      formatNativeTrackLabel({ label: "Hindi", language: "hi", kind: "subtitles" } as TextTrack, 0)
    ).toBe("Hindi");
  });
});
