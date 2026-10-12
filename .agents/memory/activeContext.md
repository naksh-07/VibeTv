<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Status: Expansion Planning (Mobile & PC Multiplatform)
132-channel curated bank validated on TV. Best-in-breed ultra-lean Mobile architecture formulated and documented in docs/MOBILE_ARCHITECTURE_PLAN.md.

## Completed Milestones
- [x] Target TV Environment Inspection via ADB: Verified 10.70.63.184:5555 (AI PONT, m5621, armeabi-v7a, Android 9 / API 28, 1280x720@213dpi, 907MB RAM).
- [x] Curated Channel Bank: Embedded 27 favorite channels in `assets/channels.json` (Animax Asia, DD National HD, DD Sports, History TV18, Sony BBC Earth, Nat Geo, Travelxp, Zee Comedy, etc.).
- [x] Lean Media3 Architecture: Clamped LoadControl (2.5s-5.0s, 0 back-buffer, 720p max track), SurfaceView overlay (0KB GPU graphics memory), direct boot playback.
- [x] Audio & Subtitle Switcher (`DPAD_RIGHT`): Built native right drawer with live track enumeration and preference storage.
- [x] Rebranding & Apple TV (tvOS) Minimalist Redesign:
  - App renamed to **VibeTv**.
  - Generated Cupertino-style matte graphite brushed silver 'V' icon & 16:9 Leanback launcher banner.
  - Replaced high-contrast neon/crypto theme with Apple TV frosted smoke materials, floating capsule HUD banner, clean typography, and signature pure-white D-Pad focus cards.
- [x] Release Build & Git: Release APK compiled at 5.35 MB (`app-release.apk`), all changes committed cleanly (`4c16c7d`).
- [x] 2.4GHz Wi-Fi Peak Optimization: Tamed TV OS Wi-Fi stack via `optimize-tv-wifi.bat` (`wifi_scan_always_enabled=0`, `ble_scan_always_enabled=0`, `captive_portal_mode=0`, `wifi_sleep_policy=2`).
- [x] Jitter-Proof Buffer Hardening: Media3 LoadControl updated to 4.0s-8.0s with tuned `DefaultHttpDataSource` (8000ms socket timeouts).
- [x] 132 Pristine Channels (Category-Wise Curation): Curated and validated 132 live Hindi & English channels. Excluded 100% of News and Bhakti/Devotional channels. Grouped into Movies (34), Entertainment (36), Sports (6), Kids & Animation (14), Documentary & Wildlife (9), Music (28), and Lifestyle & Food (5).
- [x] Release Build & Live TV Verification: 5.1 MB release APK deployed to TV (`10.70.63.184:5555`). Measured Total PSS = 32.4 MB (< 35-40 MB budget), hardware AVC decoding verified, live video streaming smooth.
- [x] Mobile Architecture Blueprint: Authored `docs/MOBILE_ARCHITECTURE_PLAN.md` covering zero-Compose, SurfaceView direct hardware plane, sub-250ms zapping, and MX-Player grade gestures.

## Current TV & Session State
- TV is online, running live on TV screen with 132 channels in drawer.
- Ready to push changes to remote repository.

## Non-Negotiable Operating Invariants
- **LoadControl Buffer Clamp**: Strictly keep `minBufferMs = 4000` (4.0s), `maxBufferMs = 8000` (8.0s), `bufferForPlaybackMs = 2500` (2.5s), `bufferForPlaybackAfterRebufferMs = 3500` (3.5s), and `backBuffer = 0s`. DO NOT revert or shrink.
- **HttpDataSource Hardening**: Maintain 8000ms connect/read socket timeouts and cross-protocol redirect handling.
- **Strict RAM Ceiling**: Keep Total PSS strictly `< 35-40 MB`. Zero WebView, zero Compose, zero multi-megabyte EPG scrapers.
