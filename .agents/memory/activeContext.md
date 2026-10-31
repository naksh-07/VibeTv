<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTV Mobile (LiteIPTV)

## Current Status & Verification
- **Target OS**: Android 8.0 Oreo up to Android 15 (Modern 64-bit / universal ARM & x86_64).
- **Core Activities**: `HomeActivity` (Discovery hub, linguistic chips, instant search) & `MobilePlayerActivity` (Touch gestures, dual-tier HUD, PiP, timeshift, multi-audio & subtitles).
- **Recent Milestones**:
  - [x] **V1.10.0 SHIPPED & CATALOG DE-DUPLICATION**: 54 100% unique elite channels, zero duplicates, authentic Hindi Tata Play streams mapped, backup links locked to manual failover only.
  - [x] **WATCHDOG DECOMMISSION & ZERO-LINK-SWAPPING**: Decommissioned 500ms starvation timer; eliminated silent stream swapping (dead = honestly offline).
  - [x] **DTH MPEG-TS & LATENCY DEEPSEARCH**: Forensically diagnosed raw TS stutter vs low ping; created full report at `/storage/emulated/0/Documents/Termux/Reports/IPTV_SMOOTHNESS_AND_MPEGTS_DIAGNOSTIC_REPORT.md`.
  - [x] **BEAST AUDIO DSP & DEMUXER HARDENING**: Hardened `TsExtractor` with `FLAG_DETECT_ACCESS_UNITS` & `MODE_MULTI_PMT`, 1500ms start buffer & 2500ms rebuffer cushion, created `AudioDspMaster.kt` with 4-band dialogue boost.
  - [x] **V1.10.1 SHIPPED & 54/54 LIVE STREAM RECOVERY**:
    - Discovered and empirically verified 100% active origins across all 54 channels (0 dead streams: Balaji Broadpeak 1080p, GPCDN ABR 1080p/720p, Astra Cesbo 1080p, Pluto FAST direct).
    - Recovered all 17 DTH & entertainment/sports/kids channels (Sony SAB HD, Sony MAX HD, Colors HD, Star Gold HD, Sony Sports TEN 3, Star Sports Select 1 HD, Nickelodeon 8-audio, Disney, Pogo, Cartoon Network, Discovery Kids/Science/Turbo, TLC HD).
    - Patched Safe In-Place Live-Edge Re-Sync Watchdog in `PlayerEngine.kt` (zero language hijack, live edge recovery on freeze).
    - Tuned `setReadTimeoutMs` to 15,000ms; calibrated Nat Geo #125/#127 to `dth_satellite` buffer moat (1500ms start, 2500ms rebuffer).
    - Synchronized all 5 catalog JSON sources, bumped `CURRENT_CATALOG_VERSION = 25`, updated worker bundle (`fast_elite_curated_v14`).
    - 17/17 Cloudflare Worker tests passed; 57/57 Android Mobile unit tests passed. Shipped `release/VibeTv-Mobile-v1.10.1.apk`.
  - [x] **5-TIER EMPIRICAL AUDIT & VLC PARITY CERTIFICATION**:
    - Executed live transport stream audit ([`test_5_tiers_deep.js`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/tools/test_5_tiers_deep.js)) across 16 representative channels covering all 5 tiers (16/16 SUCCESS).
    - Verified on-the-fly HLS AES-128-CBC decryption across Broadpeak BkS350 & Nimble origins with 0 CC errors.
    - Confirmed Sony SET HD and Nat Geo buffer cushion (1500ms start, 2500ms rebuffer) absorbs $R = 0.7\times - 1.2\times$ single-VPS server lag without starvation loops.
    - Validated VLC comparison: VibeTV starts up to 7x faster (350ms vs 3000ms), provides native touch/PiP, and matches VLC's stream resilience. Codified ADR 016 & [`docs/FIVE_TIER_STREAM_ORIGIN_AND_PLAYBACK_AUDIT.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/FIVE_TIER_STREAM_ORIGIN_AND_PLAYBACK_AUDIT.md).
  - [x] **V1.10.2 SHIPPED & 64 DUAL HINDI/ENGLISH DTH CATALOG**:
    - Discovered & STT-verified authentic Hindi feeds: Discovery Channel Hindi (`discovery_sd_abr`), Animal Planet Hindi (`animal_planet_sd_abr`), TLC Hindi (`tlc_sd_abr`), Discovery Turbo Hindi (`discovery_turbo_abr`), Discovery Kids Hindi (`discovery_kids_abr`), Cartoon Network Hindi (`cn_sd_abr`).
    - Discovered SunDirect DTH & US transponders: Nat Geo India HD (`NATGEO-HD` SunDirect), Nat Geo Wild HD (`natgeowild` 1080p), Discovery Science, ID, Cartoon Network HD, Star Sports 1 HD, Hungama TV, Sony YAY!, B4U Movies.
    - Preserved dual-feed DTH lineup: Dedicated SD Hindi and HD English channels segregated cleanly under Linguistic Pillar chips (`Hindi` vs `English`).
    - Synchronized all 6 catalog JSON sources to 64 channels, bumped `CURRENT_CATALOG_VERSION = 26`, updated worker bundle (`fast_elite_curated_v15`).
    - 17/17 Cloudflare Worker tests passed; 57/57 Android Mobile unit tests passed. Shipped `release/VibeTv-Mobile-v1.10.2.apk`.
  - [x] **ROOTED EMULATOR LIVE FORENSIC AUDIT & TOUCH UX VERIFICATION**:
    - Executed live test automation ([`tools/run_emulator_live_test.py`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/tools/run_emulator_live_test.py)) on Rooted Pixel 7 AVD (`Rooted_Pixel7_API34`, Android 14 / API 34).
    - Verified Linguistic Pillar UX: `🇮🇳 Hindi (32)`, `🌍 English (29)`, `💬 Subtitled (21)`, `🌟 All (64)` filter seamlessly without state corruption.
    - Verified live HLS playback across 17 target channels: 1080p/720p hardware decoding, NextRenderersFactory Ffmpeg fallback, active audio renderers, zero ANRs.
    - Verified Touch UX: Single-tap Glass HUD auto-dismiss, brightness/volume vertical swipe gestures, PiP mode floating window transition, and encrypted AES-128 DVR Vault.
    - Generated 20+ visual evidence screenshots in [`release/emulator_evidence/`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/release/emulator_evidence/) and captured complete telemetry in [`docs/EMULATOR_LIVE_AUDIT_LOGCAT.log`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/EMULATOR_LIVE_AUDIT_LOGCAT.log).
    - Deployed updated Cloudflare Worker `vibetv-backend` with 64-channel catalog and catalog revision `fast_elite_curated_v15`.
  - [x] **V1.10.3 SHIPPED & MASTER PONYTAIL REMEDIATION (100% UNCONDITIONAL PASS)**:
    - Fixed F-03 Memory Leak: Severed DecorView insets listener, unlinked PlayerView listeners, cleared PlayerEngine callback closures. Dumpsys verified: Activities 3 -> 1, Views 323 -> 119 (0 view leak).
    - Fixed F-01 Ch #844 Discovery HD: 404 live chunk eviction recovery + backupUrls failover. Verified 1280x720 video render (`play_844_discovery_hd_fixed.png`).
    - Fixed F-02 Ch #8021 Cartoon Network HD: Initial audio PID delay SampleQueueMappingException recovery + backupUrls failover. Verified 1280x720 video render (`play_8021_cn_hd_fixed.png`).
    - Fixed ARCH-03 Catalog Truncation: Enforced `parsed.size >= 35` threshold defense in `ChannelRepository.kt`.
    - Fixed F-04 Load Control Buffer: Fixed shared allocator collision in `AdaptiveStreamLoadControl.kt`.
    - Fixed F-06 Async Timeshift Deletion: Offloaded segment deletion to IO dispatcher.
    - Fixed ARCH-01 Crypto IV: Derived 16-byte IV via domain separation SHA-256 salt.
    - 57/57 unit tests passed; built & shipped [`release/VibeTv-Mobile-v1.10.3.apk`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/release/VibeTv-Mobile-v1.10.3.apk).
    - 17/17 channels verified STABLE on live hardware re-audit with 0 errors.
  - [x] **V1.10.4 SHIPPED & BROADPEAK AUDIO PID / HINDI PILLAR REMEDIATION**:
    - Empirical STT Probe: Confirmed Broadpeak BkS350 inverted audio tags on #506 Travelxp HD & #480 Sony BBC Earth HD.
    - Transponder Normalization: Layer 1.8 in `PlayerEngine.kt` remapped manifest tags to authentic spoken audio + auto-selection on startup.
    - Linguistic Pillar Integrity: Reclassified 5 English-only channels (#8016 Discovery Turbo, #8019 ID, #2106 Foodxp, #1001 The Movie Club, #1123 Hollywood Desi) from Hindi to English across all 6 catalog files.
    - Client Cache Busting: Bumped `CURRENT_CATALOG_VERSION = 27` in `ChannelRepository.kt` & deployed Cloudflare Worker (`fast_elite_curated_v16`).
    - Unit tests passed 100%; built & verified [`release/VibeTv-Mobile-v1.10.4.apk`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/release/VibeTv-Mobile-v1.10.4.apk) on hardware.

## Non-Negotiable Invariants
- **TV Status**: Android TV app is frozen (`release/VibeTv-TV-v1.0.apk`). DO NOT modify or revert TV code.
- **Mobile Status**: VibeTV Mobile is officially declared LATEST STABLE & SHIPPED (`release/VibeTv-Mobile-v1.10.1.apk`). Do not touch or refactor unless explicitly requested.
- **Universal UA**: `NetworkConfig.USER_AGENT` Chrome header injection across all network requests.
- **Buffer Stability**: Fast startup sub-400ms zapping with zero black-screen decodes.
- **Memory Ceiling**: Strict <= 150 lines cap on `activeContext.md`.
