<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Status: Mobile Home Dashboard & Full Channel Scroll Live & Verified; Pushed to Remote
- Mobile flavor (`com.naksh.liteiptv` on branch `vibetv-mobile`, commit `5dbc81e`) updated with dedicated `HomeActivity`.
- Release APK `VibeTv-Mobile-v1.0.apk` (3.52 MB) updated on GitHub Release `v1.0.0`.
- Emulator `Rooted_Pixel7_API34` running live with interactive GUI window on screen.

## Completed Milestones
- [x] Target TV Environment Inspection via ADB: Verified 10.70.63.184:5555 (AI PONT, m5621, armeabi-v7a, Android 9 / API 28, 1280x720@213dpi, 907MB RAM).
- [x] Curated Channel Bank: Embedded 132 curated Hindi & English channels in `assets/channels.json` (Movies, Entertainment, Sports, Kids, Wildlife, Music, Lifestyle). Zero news/devotional channels.
- [x] Lean Media3 Architecture: Clamped LoadControl (TV: 4.0s-8.0s; Mobile: 1.5s-3.5s, 350ms playback start), SurfaceView overlay (0KB GPU graphics memory).
- [x] Product Flavors Architecture (`tv` & `mobile`):
  - TV: boots directly to fullscreen Set-Top Box mode (`PlayerActivity`). Untouched invariants.
  - Mobile: boots to modern, responsive `HomeActivity` dashboard.
- [x] Mobile Home Screen Implementation (`HomeActivity`):
  - **Brand Header**: VIBE TV LIVE branding with live channel count pill.
  - **Real-Time Search Bar**: Instant Trie/prefix filter matching channel name, category, or number with one-tap clear button (`X`).
  - **Category Chips**: Horizontal scrolling pills ("All", "Movies", "Sports", etc.) with active pill state.
  - **Last Watched / Resume Banner**: Reads `last_channel_id` from preferences; displays "#11 Goldmines Action" with high-contrast "RESUME ▶" pill.
  - **2-Column Responsive Channel Grid**: Vertical recycling grid cards displaying channel badge (#), live indicator, title, category, and play arrow.
- [x] Channel BottomSheet Scroll Bug Resolution:
  - Root Cause Diagnosed: `BottomSheetBehavior.findScrollingChild` was latching onto the first child implementing `NestedScrollingChild` (`rvCategories`), blocking vertical scroll events on `rvBottomSheetChannels`.
  - Fix: Set `rvCategories.isNestedScrollingEnabled = false`, `rvBottomSheetChannels.isNestedScrollingEnabled = true`, and `behavior.peekHeight = targetHeight` (80% display height). Smooth vertical scrolling fully restored.
- [x] Verified Navigation:
  - Tapping any channel tile or Resume banner launches `MobilePlayerActivity` tuning directly to that channel.
  - Tapping Back arrow (`btnMobileBack`) or device Back gesture cleanly finishes player and returns to `HomeActivity`, instantly updating the Resume card.
- [x] Git & Release Synchronization: Committed all changes (`5dbc81e`), pushed to `origin/vibetv-mobile`, and updated `VibeTv-Mobile-v1.0.apk` on GitHub Release `v1.0.0`.

## Next Actions
1. Verify user feedback on mobile app experience.
2. Plan & scaffold Desktop PC version as requested.

## Non-Negotiable Operating Invariants
- **LoadControl Buffer Clamp**: Strictly keep `minBufferMs = 4000` (4.0s), `maxBufferMs = 8000` (8.0s), `bufferForPlaybackMs = 2500` (2.5s) on TV. Mobile buffer: 1.5s-3.5s.
- **Strict RAM Ceiling**: Keep Total PSS strictly `< 35-40 MB` on TV, `< 30-50 MB` on mobile. Zero WebView, zero Compose.
- **Flavor Segregation**: TV flavor MUST remain direct-boot STB; Mobile flavor MUST use `HomeActivity`.
