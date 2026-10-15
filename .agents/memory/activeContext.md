<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Status: 13 Elite Channels (Incl. Food Food & GOOD TiMES) & New APK
- **Platform Focus**: VibeTV Mobile on Android 15.
- **Curated 13 Elite Channels**: Added GOOD TiMES (NDTV Good Times HD 1080p: Rocky & Mayur, Kunal Kapur, Vicky Ratnani) alongside Food Food and original knowledge channels.
- **EPG Calibration & Cache**: All 13 channels calibrated to 1,440-minute IST midnight lineups; `CATALOG_VERSION = 5` set to auto-purge stale cache.
- **Release APK**: Compiled in Codespace and synced to phone `/storage/emulated/0/Download/VibeTv-Mobile-v1.0.apk`.
- **Worker Bundle**: 100% self-contained single-file bundle generated at `/storage/emulated/0/Documents/Termux/Reports/vibetv_worker_bundle.js`.
- **Tests**: Cloudflare Worker 15/15 tests passing.

## Completed Milestones
- [x] Integrated GOOD TiMES (NDTV Good Times HD - channel 505) with 1080p Akamai CDN stream.
- [x] Calibrated 24h EPG schedule (1,440 min) aligned to IST midnight for GOOD TiMES.
- [x] Bumped `CURRENT_CATALOG_VERSION = 5` in `ChannelRepository.kt`.
- [x] Compiled release APK in Codespace and copied to phone Download folder.
- [x] Generated self-contained single-file bundle for Cloudflare worker deployment.
- [x] Cloudflare Worker tests updated and verified 15/15 passing.

## Non-Negotiable Invariants
- **Default Startup Pillar**: Hindi (`🇮🇳 Hindi`) is the default active pillar on app launch.
- **Universal UA**: `NetworkConfig.USER_AGENT` must remain Desktop Chrome to bypass FAST token blocks.
- **Zero Plaintext Video**: Stored timeshift chunks and DVR recordings MUST be AES-128 encrypted.

