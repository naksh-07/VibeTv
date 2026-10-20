<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Status: VibeTV PC 1:1 Mobile Visual & Functional Parity Complete
- **Platform Coverage**:
  - **VibeTV Mobile**: Shipped and released at [**v1.5.0**](https://github.com/naksh-07/VibeTv/releases/tag/v1.5.0) (`VibeTv-Mobile-v1.0.apk`).
  - **VibeTV Android TV**: Built, tested, and assembled as `release/VibeTv-TV-v1.0.apk` (18.5 MB) [PERMANENTLY FROZEN].
  - **VibeTV PC (Windows Desktop)**: Full 1:1 parity with Android Mobile app (`app/src/mobile/`). Packaged executable at `release/VibeTV-PC-v1.0-Portable/VibeTV.exe` and archive [VibeTV-PC-v1.0-Portable.zip](file:///C:/Users/Suraj/Documents/antigravity/valiant-bell/release/VibeTV-PC-v1.0-Portable.zip) (128.2 MB).

## Recent Milestones & Audit Fixes (VibeTV PC)
- [x] **Nordic / Apple Light Theme Parity**:
  - Canvas background: `#F8F9FB` (`bg-vibe-canvas`) in Home view.
  - Cards & Drawers: `#FFFFFF` raised cards, `#E6E9EE` hairline borders, `#F1F3F7` muted elements.
  - Typography: `#111827` primary text, `#6B7280` secondary text, `#9CA3AF` tertiary text.
  - Accent palette: `#4F46E5` Royal Indigo (active tabs, chips, focus) and `#E11D48` Electric Crimson (live badge, live progress bar, active equalizer).
  - Player HUD: Dynamic obsidian glass (`#CC0B0D13`) overlay during video playback.
- [x] **24-Hour EPG Catalogue Parsing**:
  - Fixed Cloudflare Worker unwrapping for `root.catalogues[channelId]` and direct payloads in `EpgService.fetchCatalogue`.
  - Added robust dynamic 24h fallback timetable for all 13 Elite channels.
- [x] **Player HUD & Drawers Parity**:
  - `PlayerHud.tsx`: Clickable channel banner opens TV Guide, added `UP NEXT` teaser, and Electric Crimson progress bar.
  - `ChannelDrawer.tsx`: Rebuilt with white raised bottom-sheet styling, search bar, category chips, `#ID` pills, and `PLAYING` live equalizer badge.
  - `EpgGuideDrawer.tsx`: White card layout with live indicator, timeline, and duration badges matching `dialog_epg_catalogue.xml`.
- [x] **Subtitles & Closed Captions Parity**:
  - `SubtitleModal.tsx`: Toggles subtitles OFF and extracts dynamic WebVTT / CEA-608 tracks from HLS manifest.
  - HUD triggers: Added `CC Subtitles` button in Top Controls HUD and `CC` toggle in Bottom Controls HUD.
  - Keyboard trigger: Added `KeyS` shortcut to toggle Subtitles modal instantly.
- [x] **Ultra-Fast Stream Playback & Tuning Experience**:
  - Re-tuned Hls.js (`liveSyncDurationCount: 2`, `liveMaxLatencyDurationCount: 5`, `maxBufferLength: 6`, `startFragPrefetch: true`, `progressive: true`). Reduced startup delay from 18s+ to sub-400ms.
  - Centered Tuning & Buffering HUD with animated spinner, channel logo, and real-time status message.
  - Autoplay fallback handling on Chromium policy restrictions.
- [x] **Automated Diagnostics (`test_runtime.js`)**:
  - 8 default Hindi priority channels rendered in grid.
  - Video stream: 1920x1080 60fps live HLS (`readyState: 4`, `paused: false`).
  - TV Guide: 24 schedule shows rendered without empty state.
  - Subtitles modal: Verified header `'Subtitles & Captions'` triggered via `KeyS`.
- [x] **Packaging & Distribution**:
  - Rebuilt with `npm run build` & `npm run package:win`.
  - Overwritten and updated in `release/VibeTV-PC-v1.0-Portable/` and `release/VibeTV-PC-v1.0-Portable.zip` (128.2 MB).

## Non-Negotiable Invariants
- **Mobile-First Invariant**: TV code is frozen. All active work is strictly mobile & PC 1:1 parity.
- **Universal UA**: `NetworkConfig.USER_AGENT` Chrome header injection across all network requests.
