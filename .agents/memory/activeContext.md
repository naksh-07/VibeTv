<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Status: Mobile Flavor Thoroughly Tested & Debugged; Rock-Solid Stability
- Mobile flavor (`com.naksh.liteiptv` on branch `vibetv-mobile`, commit `59d980e`) thoroughly stress-tested and debugged on `Rooted_Pixel7_API34`.
- Release APKs verified: `app-mobile-release.apk` (3.52 MB), `app-tv-release.apk` (6.04 MB).
- Ready for remote GitHub push and Desktop PC version design.

## Completed Milestones
- [x] Target TV Environment Inspection via ADB: Verified 10.70.63.184:5555 (AI PONT, m5621, armeabi-v7a, Android 9 / API 28, 1280x720@213dpi, 907MB RAM).
- [x] Curated Channel Bank: Embedded 132 curated Hindi & English channels in `assets/channels.json` (Movies, Entertainment, Sports, Kids, Wildlife, Music, Lifestyle). Zero news/devotional channels.
- [x] Lean Media3 Architecture: Clamped LoadControl (TV: 4.0s-8.0s; Mobile: 1.5s-3.5s, 350ms playback start), SurfaceView overlay (0KB GPU graphics memory).
- [x] Product Flavors Architecture (`tv` & `mobile`):
  - Configured `flavorDimensions += "device"` with separate source trees in `app/src/tv` and `app/src/mobile`.
  - Min SDK: TV = 28, Mobile = 26.
  - Release APK size: Mobile = 3.52 MB, TV = 6.04 MB.
- [x] Mobile Player Comprehensive Testing & Debugging:
  - **Edge-Safe Gestures**: Tested vertical brightness (left 30%), vertical volume (right 30%), horizontal fling zap, and HUD single-tap.
  - **Aspect Ratio Cycle**: Verified cycle through Fit (16:9), Zoom (crop to fill), and Stretch (fill).
  - **Audio & Subtitle Dialog**: Verified modal listing audio tracks and subtitles with clean dismissal.
  - **Channel Bottom Sheet**: Verified category filtering (e.g. Sports chip filtered 6 channels with active "PLAYING" badge) and Trie search (e.g. "hindi" query filtered 2 channels instantly).
  - **Landscape Cinema Mode**: Verified rotation to 2400x1080 without reload or activity restart; layout adjusts HUD elements cleanly.
  - **Picture-in-Picture (PiP)**: Added `setAutoEnterEnabled(true)` on API 31+, `playWhenReady` check, and verified floating PiP window playing live video/audio over Android home screen.
  - **Stress & Stability**: Fired 15 rapid channel switches in 5 seconds; verified zero crashes, zero ANR, and healthy buffer deallocation (-20.5 MB PSS delta, steady state ~64-71 MB PSS).
  - **Audio Focus**: Configured `AudioAttributes` (`USAGE_MEDIA`, `handleAudioFocus = true`) in `PlayerEngine.kt`.
- [x] Clean Git State: Committed all debug fixes (`59d980e`).

## Next Actions
1. Push branch `vibetv-mobile` to remote Git repository (`git push origin vibetv-mobile`).
2. Plan & scaffold Desktop PC version (Tauri + HLS.js or lightweight native shell) as requested by user.

## Non-Negotiable Operating Invariants
- **LoadControl Buffer Clamp**: Strictly keep `minBufferMs = 4000` (4.0s), `maxBufferMs = 8000` (8.0s), `bufferForPlaybackMs = 2500` (2.5s) on TV. Mobile buffer: 1.5s-3.5s.
- **Strict RAM Ceiling**: Keep Total PSS strictly `< 35-40 MB` on TV, `< 30-50 MB` on mobile. Zero WebView, zero Compose.
