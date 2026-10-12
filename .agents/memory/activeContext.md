<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Status: Mobile Flavor Completed & Verified; Ready for Remote Push & PC Expansion
- Branch `vibetv-mobile` fully built, verified on Android emulator (`Rooted_Pixel7_API34`), and committed cleanly (`60889a6`).
- TV flavor (`5.11 MB`) and Mobile flavor (`3.52 MB` release R8) verified.
- Session paused per user request due to low battery / power outage. All daemons and processes stopped.

## Completed Milestones
- [x] Target TV Environment Inspection via ADB: Verified 10.70.63.184:5555 (AI PONT, m5621, armeabi-v7a, Android 9 / API 28, 1280x720@213dpi, 907MB RAM).
- [x] Curated Channel Bank: Embedded 132 curated Hindi & English channels in `assets/channels.json` (Movies, Entertainment, Sports, Kids, Wildlife, Music, Lifestyle). Zero news/devotional channels.
- [x] Lean Media3 Architecture: Clamped LoadControl (TV: 4.0s-8.0s; Mobile: 1.5s-3.5s, 350ms playback start), SurfaceView overlay (0KB GPU graphics memory).
- [x] Rebranding & Apple TV (tvOS) Minimalist Redesign: App renamed to **VibeTv** with Cupertino-style brushed silver 'V' icon and Leanback launcher banner.
- [x] Product Flavors Architecture (`tv` & `mobile`):
  - Configured `flavorDimensions += "device"` with separate source trees in `app/src/tv` and `app/src/mobile`.
  - Min SDK: TV = 28, Mobile = 26.
  - Release APK size: Mobile = 3.52 MB, TV = 5.11 MB.
- [x] Mobile Player Implementation:
  - `CustomPlayerView`: Edge-safe gestures (24dp border ignore), brightness/volume swipe, horizontal fling zap, double-tap aspect ratio cycle.
  - `GestureOverlayView`: Floating glass pill HUD indicators with auto-hide.
  - `MobilePlayerActivity`: Fullscreen player activity with auto-PiP, audio track selector, HUD auto-hide.
  - `ChannelBottomSheet`: Sub-millisecond Trie search across 132 channels, category filter chips (Movies, Sports, Kids, etc.), active playing indicator.
- [x] Live Emulator Verification:
  - Installed and verified on `Rooted_Pixel7_API34`.
  - Verified live HLS streaming (&TV International, Sony Sports Ten 1 HD, Star Sports 2).
  - Verified Picture-in-Picture (PiP) background playback over Android launcher.
  - Verified channel search Trie and horizontal fling zapping.
- [x] Clean Git State: Staged and committed all changes (`60889a6`).

## Next Actions (When Resuming)
1. Push branch `vibetv-mobile` to remote repository (`origin` or create `naksh-07/vibetv`).
2. Finalize desktop PC version planning (Tauri + HLS.js or lightweight multiplatform).
3. Merge mobile flavor to main pipeline when requested.

## Non-Negotiable Operating Invariants
- **LoadControl Buffer Clamp**: Strictly keep `minBufferMs = 4000` (4.0s), `maxBufferMs = 8000` (8.0s), `bufferForPlaybackMs = 2500` (2.5s) on TV. Mobile buffer: 1.5s-3.5s.
- **Strict RAM Ceiling**: Keep Total PSS strictly `< 35-40 MB` on TV, `< 30-50 MB` on mobile. Zero WebView, zero Compose.
