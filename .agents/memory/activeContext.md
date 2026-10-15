<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Status: Black Screen Video Issue 100% Solved & Verified On-Device
- **Platform Focus**: VibeTV Mobile on Android 15 (Non-root `Pixel7_API35_PlayStore`).
- **Root Cause Verified & Solved**:
  1. Channels 127 (`Nat Geo Wild HD`) & 125 (`Nat Geo HD`) had legacy MPEG-2 streams (`http://198.58.104.90:8989/...`). Android's native `MediaCodec` does not support `video/mpeg2` on mobile hardware. Audio & subtitles played while the video frame remained black.
  2. The MPEG-2 streams were also lingering in `backupUrls`, which caused PlayerEngine to fail over to MPEG-2 whenever a primary stream was slow to connect.
  3. `PlayerEngine` had strict video dimension bounds and lacked an unsupported-codec listener in `onTracksChanged`, allowing silent black screen playback when a codec wasn't decodable.
- **Implemented Fixes**:
  - Replaced Nat Geo Wild (#127) & Nat Geo HD (#125) with verified 1080p H.264 streams (`http://103.185.24.134:3001/...`) and purged MPEG-2 URLs from `backupUrls`.
  - Replaced Bloomberg Originals (#1506) dead 404 URL with official manifest (`https://www.bloomberg.com/...`).
  - Swapped Food Food (#158) to fast CDN (`https://cdn.pishow.tv/...`) for zero buffer latency.
  - Enhanced [`PlayerEngine.kt`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/player/PlayerEngine.kt):
    - Added `onTracksChanged` detection: if stream has video tracks but none are supported by hardware/software decoder, automatically advances to next mirror or Cloudflare Edge Shield instead of remaining black.
    - Increased HTTP timeouts (`connectTimeoutMs = 10000`, `readTimeoutMs = 15000`) for high-bitrate 1080p stream resilience.
    - Relaxed track selector video constraints to support up to 4K / 1088 coded heights.
  - Bumped `CURRENT_CATALOG_VERSION = 9` in [`ChannelRepository.kt`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/data/ChannelRepository.kt) to auto-invalidate stale device cache.
  - Ran `python tools/deploy_universal_catalog.py` to sync all catalogs.
  - Built & installed release APK `release/VibeTv-Mobile-v1.0.apk`.
- **Live Device Verification Results (Non-Root Android 15)**:
  - `#127 National Geographic Wild HD`: Verified playing full 1080p H.264 video.
  - `#125 National Geographic HD`: Verified playing full 1080p H.264 video.
  - `#1506 Bloomberg Originals`: Verified playing full 1080p H.264 video.
  - `#158 Food Food`: Verified playing full 1080p H.264 video with instant startup.
  - `#480 Sony BBC Earth HD`: Verified playing full 1080p H.264 video.

- **Country & Linguistic Metadata Alignment & Cloudflare Edge Deployment**:
  - Audited all 13 Elite Channels: Origin country (`country`), spoken audio language (`language`), broadcast streaming target (`target_lang`), and subtitle availability (`isSubtitled`).
  - Fixed erroneous entries: Curiosity NOW (`US`, `eng`), Bloomberg Originals (`US`, `eng`), RT Documentary (`RU`, `eng`), History TV18 HD (`IN`, `eng`).
  - Re-bundled and deployed Cloudflare Worker (`vibetv-backend.riyasaksena502.workers.dev`) with cache revision `7_elite_curated_v2`. Edge testing verified 100% accurate live API payload.
  - Bumped `CURRENT_CATALOG_VERSION = 11` in [`ChannelRepository.kt`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/data/ChannelRepository.kt) to purge outdated disk cache.
  - Enhanced Mobile Player HUD and Channel Bottom Sheet drawer to display origin country badge (`IN`, `US`, `RU`) dynamically alongside category.
  - Verified on-device: Home screen shows accurate linguistic pillars (`Hindi (9)`, `English (4)`, `Subtitled (3)`), and channel cards display matching origin badges.

## Completed Milestones
- [x] Booted and tested on non-root Android 15 emulator (`Pixel7_API35_PlayStore`).
- [x] Identified and eliminated MPEG-2 stream URLs and failover traps.
- [x] Built and deployed resilient multi-mirror failover & codec detection in `PlayerEngine`.
- [x] Replaced dead/broken stream URLs (Nat Geo Wild, Nat Geo, Bloomberg, Food Food) with high-bitrate H.264 streams.
- [x] Audited origin vs streaming target countries and aligned all 13 channels.
- [x] Re-bundled and deployed Cloudflare Worker to edge production (`vibetv-backend.riyasaksena502.workers.dev`).
- [x] Verified full 1080p video playback and accurate UI metadata on-device.

## Immediate Next Steps
- [ ] Commit and push changes to branch `vibetv-mobile`.

## Non-Negotiable Invariants
- **Default Startup Pillar**: Hindi (`🇮🇳 Hindi`) is the default active pillar on app launch.
- **Universal UA**: `NetworkConfig.USER_AGENT` must remain Desktop Chrome to bypass FAST token blocks.
- **Zero Plaintext Video**: Stored timeshift chunks and DVR recordings MUST be AES-128 encrypted.
