<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Status: 13 Elite Channels (Catalog v6, Authentic EPG & Stream Fixes)
- **Platform Focus**: VibeTV Mobile on Android 15.
- **Curated 13 Elite Channels**: Real JioTV EPG mappings, Tata Play multi-audio Nat Geo Wild HD (Hindi/Eng/Tam/Tel), Rakuten US CuriosityStream, and GPCDN proxy authorization.
- **EPG Calibration & Cache**: All 10 broadcast channels mapped to verified JioTV Infotainment/Lifestyle IDs; `CATALOG_VERSION = 6` set to auto-purge stale cache.
- **Worker Bundle**: 100% self-contained single-file bundle updated at `/storage/emulated/0/Documents/Termux/Reports/vibetv_worker_bundle.js`.
- **Tests**: Cloudflare Worker 15/15 tests passing.

## Completed Milestones
- [x] Swapped Curiosity NOW (2282) to authentic US Rakuten CuriosityStream feed.
- [x] Added `gpcdn.net` to Worker `ALLOWED_PROXY_DOMAINS` for Discovery streams.
- [x] Corrected `JIO_CHANNEL_MAP` in Worker with verified authentic live JioTV Infotainment IDs.
- [x] Integrated Tata Play 1080p 50fps multi-audio stream (Hindi/Eng/Tam/Tel) for Nat Geo Wild HD.
- [x] Bumped `CURRENT_CATALOG_VERSION = 6` in `ChannelRepository.kt`.
- [x] Regenerated self-contained worker bundle and verified 15/15 tests passing.

## Immediate Next Steps
- [ ] Push changes to git and deploy worker / compile APK via Codespace as instructed.

## Non-Negotiable Invariants
- **Default Startup Pillar**: Hindi (`🇮🇳 Hindi`) is the default active pillar on app launch.
- **Universal UA**: `NetworkConfig.USER_AGENT` must remain Desktop Chrome to bypass FAST token blocks.
- **Zero Plaintext Video**: Stored timeshift chunks and DVR recordings MUST be AES-128 encrypted.


