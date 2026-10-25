<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTV Mobile (LiteIPTV)

## Current Status & Verification
- **Target OS**: Android 8.0 Oreo up to Android 15 (Modern 64-bit / universal ARM & x86_64).
- **Core Activities**: `HomeActivity` (Discovery hub, linguistic chips, instant search) & `MobilePlayerActivity` (Touch gestures, dual-tier HUD, PiP, timeshift, multi-audio & subtitles).
- **Recent Milestones**:
  - [x] **EDGE SSOT & DUMB-CLIENT ARCHITECTURE (ADR 009)**: Cloudflare Worker backend deployed (`fast_elite_curated_v8`), dynamic JSON catalog & micro-EPG (~35KB), dumb client.
  - [x] **ZERO-BUFFER PERCEPTION ENGINE (ADR 010)**: Sonic WSOLA micro-rate time-warping, debounced ghost-frame hold, and proactive starvation cutover.
  - [x] **BEST-IN-BREED EDGE PROXY ARCHITECTURE (ADR 011)**: Manifest-only smart passthrough offloading 99% bandwidth, TCP socket client for domestic ISP relays.
  - [x] **MOBILE QUALITY-OF-LIFE & APPLE TV COZY UI (v1.8.4 - v1.8.6)**: Favorites engine (`FavoritesManager`), bedtime sleep timer, tactile micro-press physics, acrylic glass HUD capsules, user-selection latch pattern for audio/subtitle tracks, 48dp touch targets, lock-unlock lifecycle resume.
  - [x] **ZERO-PROXY INDIA ARCHITECTURE (v1.8.7)**: Direct-only routing for Indian target audience, bypassing Cloudflare free-tier proxy CPU/bandwidth clamps.
  - [x] **LIVE STREAM BUFFER TIERS & BEHIND-LIVE RECOVERY (v1.8.8)**:
    - Fixed root cause of `BehindLiveWindowException`: calibrated `minBufferMs = 10,000–15,000ms` and `maxBufferMs = 25,000–30,000ms` (cushioning 3–5 segments) while keeping `startBufferMs = 250–700ms` for instant zapping.
    - Handled `BehindLiveWindowException` & `PlaylistResetException` in `PlayerEngine.kt` by seeking to live edge and resetting watchdog starvation ticks.
    - Bypassed forced `APPLICATION_M3U8` MIME type on raw TS streams so Media3's sniffer detects MPEG-TS `0x47` sync bytes automatically.
    - Tested & verified on both `emulator-5554` and real phone `Infinix X663`.
  - [x] **HLS MULTI-AUDIO STRIDE DISTORTION FIX & 5XX JITTER DEFENSE (v1.8.9 - ADR 012)**:
    - Diagnosed root cause of audio language switch video distortion on #480 Sony BBC Earth HD: Broadpeak dual audio group trap (`audio-aacl-33` downscaled video to 320x180, causing hardware decoder stride/pitch mismatch).
    - Locked `DefaultTrackSelector.setMinVideoSize(640, 360)` to permanently ban 320x180 thumbnail variant demotion.
    - Updated `getAudioTracks()` and `selectAudioTrack()` to score, prioritize, and override to high-quality (`audio-aacl-98`) audio groups.
    - Configured `TextureView` with `fit` mode and added transient HTTP 5xx retry logic in `PlayerEngine.kt`.
    - Bumped `versionCode = 11`, `versionName = "1.8.9"`, assembled APK `release/VibeTv-Mobile-v1.8.9.apk`, and verified on `emulator-5554`: 100% full-frame 1080p rendering when toggling Hindi, Tamil, and English.

  - [x] **AUDIO TRACK AUTHENTICITY MAPPING & ENCRYPTED DVR VAULT REDESIGN (v1.9.0 - ADR 013)**:
    - Fixed audio language mismatch across dual-audio feeds: Sun Direct transponder PID inverted mapping on Travelxp `#506` (`hi` <-> `en`) and Sony BBC Earth `#480` (`hi`/`ta` -> English, `en`/`te` -> Tamil) in `PlayerEngine.kt`.
    - Redesigned Live Play/Pause: Replaced broken segment swapper with presentation-level pause/resume; shows `[⏸ PAUSED 00:xx]` ticker with `[🔴 GO LIVE]` pill and seamless snap back to live edge on $> 10$s resume without buffer starvation.
    - Origin AES-128-CBC Decryption & AES-128-CTR Private Re-encryption: In `DvrManager.kt`, on-the-fly decrypts origin packager AES-128-CBC segments using upstream keys and re-encrypts clean MPEG-TS (`0x47` sync bytes) via `StreamCipherEngine`, eliminating `ParserException: Cannot find sync byte`.
    - VOD Playlist `#EXT-X-ENDLIST` guarantee in `DvrManager` and `PlayerEngine.playRecording()` to prevent `PlaylistStuckException`.
    - Non-blocking glass DVR notification banner with `[▶ WATCH]` and `[📁 VAULT]` buttons; built dedicated `DvrVaultBottomSheet` for session management and 1-tap playback with `🔴 RETURN TO LIVE`.
    - Bumped `versionCode = 12`, `versionName = "1.9.0"`, 46/46 unit tests passing, assembled and verified on `emulator-5554` (`release/VibeTv-Mobile-v1.9.0.apk`).

## Non-Negotiable Invariants
- **TV Status**: Android TV app is frozen (`release/VibeTv-TV-v1.0.apk`). DO NOT modify or revert TV code.
- **Mobile Status**: VibeTV Mobile is officially declared LATEST STABLE & FROZEN (`release/VibeTv-Mobile-v1.9.0.apk`). Do not touch or refactor unless explicitly requested.
- **Universal UA**: `NetworkConfig.USER_AGENT` Chrome header injection across all network requests.
- **Buffer Stability**: Fast startup sub-400ms zapping with zero black-screen decodes.
- **Memory Ceiling**: Strict <= 150 lines cap on `activeContext.md`.
