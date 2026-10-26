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

  - [x] **AUDIO TRACK AUTHENTICITY MAPPING & ENCRYPTED DVR VAULT REDESIGN (v1.9.0 - ADR 013 & ADR 014)**:
    - Zero Hardcoded Channel IDs in Client (ADR 009/014): Eliminated all `currentChId` branches from `PlayerEngine.kt`. Dynamic dumb client maps manifest audio tracks (`hi`, `en`, `ta`, `te`) to authentic display titles (Hindi, English, Tamil, Telugu) with HD auto-promotion (`audio-aacl-98`).
    - Cloudflare Edge SSoT Catalog Alignment: Synchronized `dist/master_catalog.json`, `fallback_channels*.json`, and `assets/channels.json`. Reclassified #127 (Nat Geo Wild US cable) & #1503 (Animal Planet) as English; authentic 10 Hindi channels preserved in Linguistic Pillar.
    - Cloudflare Worker Deployed: Deployed self-contained bundled worker (`catalog_rev=fast_elite_curated_v9`) with instant Edge cache invalidation.
    - Presentation-Level Pause & Encrypted DVR Vault: Live pause/resume with `[⏸ PAUSED 00:xx]` ticker and `[🔴 GO LIVE]` pill; origin AES-128-CBC decryption and AES-128-CTR private re-encryption in `DvrManager.kt`; `DvrVaultBottomSheet` for session playback.
    - Bumped `versionCode = 12`, `versionName = "1.9.0"`, 46/46 unit tests passing, assembled APK (`release/VibeTv-Mobile-v1.9.0.apk`).

  - [x] **TATA PLAY DTH RELAY FORENSIC DISCOVERY & MP2 DECODER AUDIT (103.151.60.162:2122)**:
    - Scanned and verified 39 active raw DTH satellite transport streams (MPEG-TS over HTTP) directly from provider TCV (Tata Play).
    - Verified Discovery HD (`a01k`), Discovery Science (`a01j`), Sony MAX HD (`a014`), Sony SET HD (`a015`), Colors HD (`a02q`), Star Gold 2 HD (`a01v`), Travelxp HD (`a01s`), TEN 3 (`a01t`), Zee TV (`a01u`) with authentic Hindi audio.
    - Diagnosed MP2 (`audio/mpeg-L2`) hardware silence in Android MediaCodec vs VLC's bundled CPU software decoding (`libavcodec`).
    - Integrated `nextlib-media3ext:1.7.1-0.9.0` with `NextRenderersFactory` for native software MP2/AC3 decoding.

  - [x] **DEDICATED DTH_SATELLITE STREAM TIER & BUFFER CALIBRATION**:
    - Created `StreamTier.DTH_SATELLITE` tailored for continuous raw MPEG-TS over HTTP sockets (`startBufferMs = 500ms`, `minBufferMs = 15000ms`, `maxBufferMs = 30000ms`, `rebufferMs = 1500ms`, `watchdogToleranceTicks = 12` [6.0s]).
    - Wired `satelliteControl` in `AdaptiveStreamLoadControl.kt`.
    - Clamped HTTP read timeout to 8000ms (down from 15000ms) for fast socket stall recovery.
    - Diagnosed transponder PTS audio timestamp jumps (`UnexpectedDiscontinuityException`) and tuned watchdog tolerance to 6.0s to allow seamless re-sync.
    - Verified live playback and instant zapping on rooted emulator `Rooted_Pixel7_API34` across Discovery HD and Sony MAX HD with crystal-clear Hindi audio.

  - [x] **CATALOG CURATION & GODI MEDIA PURGE (v1.10.0 prep)**:
    - Purged CNBC Awaaz (1447) from client fallback `assets/channels.json` (37 channels) and worker backend.
    - Added 17 curated Tata Play DTH channels across Category 1 (Hindi Elite), Category 4 (Kids & Animation), and Category 5 (English Movies & Entertainment) to Edge Worker (`cloudflare-worker/src/fallback_channels.json`, 54 channels total).
    - Bumped `catalog_rev = "fast_elite_curated_v11"` and bundled self-contained worker (147KB).
    - 52/52 mobile tests passing; 16/16 worker tests passing; release APK assembled.

  - [x] **ADR 015 & MASTER AUDIT DOCUMENTATION COMPLETE**:
    - Created [`docs/DTH_SATELLITE_AND_FFMPEG_AUDIO_DECODING.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/DTH_SATELLITE_AND_FFMPEG_AUDIO_DECODING.md) (ADR 015).
    - Updated [`docs/EDGE_SSOT_AND_DUMB_CLIENT_ARCHITECTURE.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/EDGE_SSOT_AND_DUMB_CLIENT_ARCHITECTURE.md) with 54-channel catalog matrix and dynamic preset negotiation.
    - Updated [`docs/AUDIT_FINDINGS_LEDGER.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/AUDIT_FINDINGS_LEDGER.md) with VIBE-SEC-01 through VIBE-SEC-07 security resolutions.
    - Synchronized `.agents/memory/decisions.md` with ADR 015.

## Non-Negotiable Invariants
- **TV Status**: Android TV app is frozen (`release/VibeTv-TV-v1.0.apk`). DO NOT modify or revert TV code.
- **Mobile Status**: VibeTV Mobile is officially declared LATEST STABLE & SHIPPED (`release/VibeTv-Mobile-v1.10.0.apk`). Do not touch or refactor unless explicitly requested.
- **Universal UA**: `NetworkConfig.USER_AGENT` Chrome header injection across all network requests.
- **Buffer Stability**: Fast startup sub-400ms zapping with zero black-screen decodes.
- **Memory Ceiling**: Strict <= 150 lines cap on `activeContext.md`.
