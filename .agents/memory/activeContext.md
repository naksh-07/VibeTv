<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Status: 13 Elite Channels (Catalog v7, Direct Jio EPG Engine, English Nat Geo)
- **Platform Focus**: VibeTV Mobile on Android 15.
- **TV-Level EPG Engine**: Direct-from-device high-precision JioTV CDN query engine implemented in `EpgRepository.kt`, bypassing Cloudflare datacenter HTTP 450 blocks.
- **Nat Geo Audio Fix**: Swapped Nat Geo & Nat Geo Wild to verified 720p 60fps English streams (`198.58.104.90`), demoting Bengali NBox operator feed to backup.
- **ExoPlayer Audio Priority**: Configured `.setPreferredAudioLanguages("hin", "hi", "eng", "en")` in `PlayerEngine.kt`.
- **Cache & Versioning**: `CURRENT_CATALOG_VERSION = 7` with automatic SQLite EPG table purge on startup.

## Completed Milestones
- [x] Swapped Nat Geo HD (125) and Wild HD (127) to 720p 60fps English streams (Bengali issue solved).
- [x] Added `setPreferredAudioLanguages("hin", "hi", "eng", "en")` to `PlayerEngine.kt`.
- [x] Implemented direct Jio CDN fetch in `EpgRepository.kt` (`fetchLiveChannelSchedule` & `syncJioCdnChannels`).
- [x] Wired `MobilePlayerActivity.kt` to trigger direct live schedule on channel tune.
- [x] Bumped `CURRENT_CATALOG_VERSION = 7` and added auto-purge for stale SQLite EPG database.
- [x] Re-deployed Cloudflare Worker (`ce90e094-e26a-49bc-8eea-190b77e8b791`) and passed 15/15 tests.
- [x] Compiled `VibeTv-Mobile-v1.0.apk` via Codespace and copied to phone Download folder.

## Immediate Next Steps
- [ ] User testing on phone hardware.

## Non-Negotiable Invariants
- **Default Startup Pillar**: Hindi (`🇮🇳 Hindi`) is the default active pillar on app launch.
- **Universal UA**: `NetworkConfig.USER_AGENT` must remain Desktop Chrome to bypass FAST token blocks.
- **Zero Plaintext Video**: Stored timeshift chunks and DVR recordings MUST be AES-128 encrypted.


