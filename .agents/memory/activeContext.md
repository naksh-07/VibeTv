<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Status: 7 Elite Whitelist, Cache Fortification & Logo Badges
- **Platform Focus**: VibeTV Mobile on Android 15.
- **Root Cause Remediations**:
  1. **114 Channels Bug**: Legacy remote worker response was overwriting local assets and persisting to `channels_cache.json`. Resolved by bumping `CATALOG_VERSION = 3`, auto-purging legacy cache, and clamping `syncRemoteChannels()` and `loadChannels()` to strictly `ALLOWED_ELITE_IDS`.
  2. **Stream Drift & 19-20 Channel Mismatch**: Nat Geo HD had Nat Geo Wild in `backupUrls`, causing auto-healing failover to switch broadcasts mid-stream. Cleansed all backup URLs to strictly verified channel mirrors.
  3. **High-Res Logos**: Added verified PNG logos for all 7 channels across Home cards, Player Bottom Sheet, and 24h TV Guide tabs.
- **Tests**: Cloudflare Worker 15/15 green. ChannelRepositoryTest updated with logo integrity assertions.

## Completed Milestones
- [x] Clamped catalog to 7 elite channels with Nat Geo Wild HD as Priority #1.
- [x] Calibrated 24-hour EPG lineups (1,440 min) aligned to IST midnight.
- [x] Created 24h TV Guide catalogue bottom sheet for Mobile Player & Home.
- [x] Fortified ChannelRepository against legacy 114 channels & auto-purged cache.
- [x] Eliminated cross-channel backup URL drift and added high-res channel logos.
- [x] Compiling new VibeTv-Mobile-v1.0.apk via Codespace.

## Non-Negotiable Invariants
- **Default Startup Pillar**: Hindi (`🇮🇳 Hindi`) is the default active pillar on app launch.
- **Universal UA**: `NetworkConfig.USER_AGENT` must remain Desktop Chrome to bypass FAST token blocks.
- **Zero Plaintext Video**: Stored timeshift chunks and DVR recordings MUST be AES-128 encrypted.

