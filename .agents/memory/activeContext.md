<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: LiteIPTV

## Current Focus: Mission Accomplished & Hardware Verified
LiteIPTV has been deployed directly to Realme Smart TV / Changhong AI PONT (10.70.63.184:5555). Real hardware verification confirmed 27.1 MB Total PSS RAM during live HD playback.

## Active Tracks
- [x] Target TV Environment Inspection via ADB: Verified 10.70.63.184:5555 (AI PONT, m5621, armeabi-v7a, Android 9 / API 28, 1280x720@213dpi, 907MB RAM).
- [x] Host Tooling Setup: Android SDK cmdline-tools 11076708, OpenJDK 17.0.12, Gradle 8.6.
- [x] Curated Channel Bank: Embedded 27 favorite channels in `assets/channels.json` (Animax Asia, DD National HD, DD Sports, History TV18, Sony BBC Earth, Nat Geo, Travelxp, Zee Comedy, etc.).
- [x] Lean Architecture Implementation: Clamped Media3 LoadControl (2.5s-5.0s, 0 back-buffer, 720p max track), SurfaceView overlay, DTH remote state machine (zapping, banner, drawer, back exit).
- [x] Audio & Subtitle Switcher (DPAD_RIGHT): Built native right drawer with live track enumeration and preference storage.
- [x] Build & Package Verification: Release APK generated at 4.88 MB (under 12 MB budget), single DEX, armeabi-v7a target.
- [x] TV Deployment & Live Hardware Verification: Deployed via Wi-Fi ADB. Measured Total PSS = 27.1-35.4 MB (< 35-40 MB budget), hardware AVC acceleration confirmed, D-Pad zapping, left drawer, and right audio drawer verified live with screenshots.

## Current TV & Session State
- TV is currently offline due to power outage (lite chali gayi).
- Target APK is already installed and verified on TV storage.
- Immediate actions while TV is off: Clean Git commit, doc consolidation, remote channel bank sync configuration.
