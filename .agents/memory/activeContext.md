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

## Non-Negotiable Invariants
- **TV Status**: Android TV app is frozen (`release/VibeTv-TV-v1.0.apk`). DO NOT modify or revert TV code.
- **Mobile Status**: VibeTV Mobile is officially declared LATEST STABLE & SHIPPED (`release/VibeTv-Mobile-v1.10.1.apk`). Do not touch or refactor unless explicitly requested.
- **Universal UA**: `NetworkConfig.USER_AGENT` Chrome header injection across all network requests.
- **Buffer Stability**: Fast startup sub-400ms zapping with zero black-screen decodes.
- **Memory Ceiling**: Strict <= 150 lines cap on `activeContext.md`.
