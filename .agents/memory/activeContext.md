<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Status: TV App 1GB RAM Optimization & Elite Channel Feature Parity Complete
- **Platform Coverage**:
  - **VibeTV Mobile**: Shipped and released at [**v1.5.0**](https://github.com/naksh-07/VibeTv/releases/tag/v1.5.0) (`VibeTv-Mobile-v1.0.apk`).
  - **VibeTV Android TV**: Built, tested, and assembled as `release/VibeTv-TV-v1.0.apk` (18.5 MB).
- **Android TV 1GB RAM Enhancements**:
  1. **Canonical 13 Elite Channels Locked**:
     - Strict lock to the identical 13 elite channels (Nat Geo Wild HD, Nat Geo HD, Animal Planet HD, Discovery HD, Discovery Science, Sony BBC Earth HD, Travelxp HD, History TV18 HD, Food Food, GOOD TiMES, Curiosity Stream, Bloomberg Originals, RT Documentary).
  2. **1GB RAM Architectural Safety ($\le$ 35MB Total PSS)**:
     - Pure native Kotlin + Media3 + SurfaceView hardware overlay.
     - Clamped LoadControl buffers (`minBufferMs = 2500`, `maxBufferMs = 5000`, `bufferForPlaybackMs = 500`) prevent Out-Of-Memory (OOM) and OS Low Memory Killer (LMK) terminations on low-end 1GB RAM Android TVs (Realme Smart TV, Mi Box, Fire TV Stick).
     - Single 32-bit `armeabi-v7a` native footprint (R8 shrunk to 18.5 MB).
  3. **Multi-Digit DTH Remote Dialing**:
     - Added `directDialBuffer` with 1200ms debounce timer for numeric keys 0-9.
     - Displays floating top-right HUD pill (`[ 127 ]`) and tunes directly to multi-digit channel IDs (#127, #2282, #1506).
     - Immediate commit on `DPAD_CENTER` / `ENTER` / `NUMPAD_ENTER` and cancellation on `BACK`.
  4. **Aspect Ratio Cycling**:
     - 1-Key aspect ratio toggle (`FIT 16:9` $\to$ `ZOOM Crop` $\to$ `STRETCH`) via `KEYCODE_MEDIA_FAST_FORWARD` or `KEYCODE_PROG_GREEN`.
  5. **Channel Recall / Previous Channel**:
     - Last watched channel swap via `KEYCODE_DPAD_LEFT` (during fullscreen video playback) or dedicated `KEYCODE_LAST_CHANNEL` remote key.
  6. **EPG Mini-Banner & Badges**:
     - Live program title, timing, and dynamic progress bar rendered on channel zapping banner.
     - Displays origin country badge (`IN`, `US`, `RU`) and Orange `SUB` badge in banner and channel drawer.
  7. **Physical Remote Key Support**:
     - Support for physical remote rockers `KEYCODE_CHANNEL_UP` and `KEYCODE_CHANNEL_DOWN`.
     - Support for `KEYCODE_INFO` and `KEYCODE_GUIDE` to inspect channel and EPG banner.

## Completed Milestones
- [x] Switched Nat Geo HD (#125) to authentic 1080p English Broadcast feed (`http://181.119.66.28:8081/NATGEO-HD/index.m3u8`) with automatic English AAC audio track selection (`hin`/`eng`).
- [x] Verified Nat Geo Wild HD (#127) remains untouched on original working 1080p stream (`http://103.185.24.134:3001/NATGEO-WILD-HD/index.m3u8`).
- [x] Bumped `CURRENT_CATALOG_VERSION` to 14 in `ChannelRepository.kt` to force immediate stale cache invalidation on installed apps.
- [x] Redeployed Cloudflare Worker to edge production (`vibetv-backend.riyasaksena502.workers.dev`) with passing tests.
- [x] Verified 24-hour EPG ("mpeg") calibration for Nat Geo HD (#125) and all 13 channels in `Asia/Kolkata` timezone with live indicators and progress.
- [x] Built release APKs for Mobile (`VibeTv-Mobile-v1.0.apk`, 67.2 MB) and Android TV (`VibeTv-TV-v1.0.apk`, 18.5 MB).
- [x] Pushed all commits to `origin/vibetv-mobile` and uploaded both release binaries to GitHub Release `v1.6.0`.

## Immediate Next Steps
- [ ] User testing on device/non-rooted emulator.

## Non-Negotiable Invariants
- **1GB RAM TV Budget**: Total PSS $\le 35$MB on TV flavor; no heavy ML Kit or background daemon tasks.
- **Universal UA**: `NetworkConfig.USER_AGENT` must remain Desktop Chrome to bypass FAST token blocks.
- **Zero Plaintext Video**: Stored timeshift chunks and DVR recordings MUST be AES-128 encrypted.
