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

  - [x] **BEAST AUDIO DSP & DEMUXER HARDENING**:
    - Hardened `TsExtractor` in `PlayerEngine.kt` with `FLAG_DETECT_ACCESS_UNITS` and `MODE_MULTI_PMT` to eliminate transponder demuxer stalls.
    - Calibrated `StreamTier.DTH_SATELLITE` with 1500ms start buffer & 2500ms rebuffer cushion (1.5MB RAM moat).
    - Created `AudioDspMaster.kt` utilizing Android native `DynamicsProcessing` (API 28+) for 4-band dialogue clarity boost & EBU R128 peak limiter.
    - Synced deep blueprint to `/storage/emulated/0/Documents/Termux/Reports/NEXTGEN_BEAST_PLAYER_AND_AI_ENHANCEMENT_BLUEPRINT.md`.

## Non-Negotiable Invariants
- **TV Status**: Android TV app is frozen (`release/VibeTv-TV-v1.0.apk`). DO NOT modify or revert TV code.
- **Mobile Status**: VibeTV Mobile is officially declared LATEST STABLE & SHIPPED (`release/VibeTv-Mobile-v1.10.0.apk`). Do not touch or refactor unless explicitly requested.
- **Universal UA**: `NetworkConfig.USER_AGENT` Chrome header injection across all network requests.
- **Buffer Stability**: Fast startup sub-400ms zapping with zero black-screen decodes.
- **Memory Ceiling**: Strict <= 150 lines cap on `activeContext.md`.
