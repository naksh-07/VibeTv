<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Status: 12 Elite Channels (Incl. Food Food) & Player HUD Logo Badge
- **Platform Focus**: VibeTV Mobile on Android 15.
- **Curated 12 Elite Channels**: Added Food Food (Sanjeev Kapoor & Ranveer Brar 24/7), Animal Planet HD, Discovery HD, History TV18 HD, Discovery Science alongside original 7.
- **Player HUD Logo Badge**: Direct channel logo (`ivPlayerChannelLogo`) bound in Player HUD to eliminate stream confusion.
- **EPG Calibration & Cache**: All 12 channels calibrated to 1,440-minute IST midnight lineups; `CATALOG_VERSION = 4` set to auto-purge stale cache.
- **Tests**: Cloudflare Worker 15/15 tests passing.

## Completed Milestones
- [x] Expanded catalog to 12 elite channels (including Food Food, Animal Planet, Discovery, History, Disc Science).
- [x] Calibrated 24-hour EPG lineups (1,440 min) aligned to IST midnight for all 12 channels.
- [x] Added `ivPlayerChannelLogo` to `activity_mobile_player.xml` and bound in `MobilePlayerActivity.kt`.
- [x] Bumped `CURRENT_CATALOG_VERSION = 4` in `ChannelRepository.kt`.
- [x] Cloudflare Worker tests updated and verified 15/15 passing.

## Non-Negotiable Invariants
- **Default Startup Pillar**: Hindi (`🇮🇳 Hindi`) is the default active pillar on app launch.
- **Universal UA**: `NetworkConfig.USER_AGENT` must remain Desktop Chrome to bypass FAST token blocks.
- **Zero Plaintext Video**: Stored timeshift chunks and DVR recordings MUST be AES-128 encrypted.

