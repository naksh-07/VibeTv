<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Status: 13-Channel Full Scale Audit & High-Reliability Overhaul Complete
- **Platform Coverage**:
  - **VibeTV Mobile**: Shipped and updated at `release/VibeTv-Mobile-v1.0.apk` (67.2 MB, Catalog v15).
  - **VibeTV Android TV**: Built and assembled as `release/VibeTv-TV-v1.0.apk` (18.5 MB) [PERMANENTLY FROZEN].
  - **VibeTV PC**: Full 1:1 portable release at `release/VibeTV-PC-v1.0-Portable/VibeTV.exe`.
  - **Cloudflare Edge Worker**: Deployed to production (`vibetv-backend.riyasaksena502.workers.dev`).

## 13-Channel Audit & Calibration Matrix (Catalog v15)
- [x] **History TV18 HD (#121)**: Upgraded from English stream to authentic **1080p Full HD Hindi** (`historychannelhindi-samsungin` on Amagi Samsung TV Plus India) with 1080p English as instant auto-failover.
- [x] **GOOD TiMES (#505)**: Promoted from 360p potato feed (`ndtvgoodtimeselemarchana.akamaized.net`) to authentic **1080p Full HD** (`amg01448-samsungin-ndtvgoodtimes-samsungin` on Amagi).
- [x] **National Geographic HD (#125)**: Purged dead primary IP (`181.119.66.28:8081`), set working **1080p H.264 Hindi** feed (`103.185.24.134:3001/NATGEO-HD/index.m3u8`).
- [x] **National Geographic Wild HD (#127)**: Retained verified **1080p H.264 Hindi** stream with live 1080p HEVC backup on `:80`.
- [x] **Sony BBC Earth HD (#480)**: Verified **1080p H.264 Hindi** stream with live backup on `:80`.
- [x] **Travelxp (#506)**: Verified **1080p Full HD Hindi** stream on Amagi Samsung TV Plus India.
- [x] **Discovery HD (#844) & Animal Planet HD (#1503) & Discovery Science (#279)**: Verified stable **720p H.264** streams on `gpcdn.net`.
- [x] **Food Food (#158)**: Verified **576p SD (1024x576, 2.34 Mbps)** Hindi cooking broadcast on PiShow OTT.
- [x] **Curiosity NOW (#2282), Bloomberg (#1506), RT Doc (#478)**: Verified pristine **1080p Full HD** English feeds with subtitles.

## Infrastructure & Edge Resilience
- [x] **Cloudflare Edge Worker (`vibetv-backend`)**:
  - Expanded `ALLOWED_PROXY_DOMAINS` to include `88.212.15.29` and `103.185.24.134`.
  - All 15 unit tests passed (`test/worker.test.js`).
  - Deployed to live production edge (`vibetv-backend.riyasaksena502.workers.dev`).
  - Edge endpoint `/v1/channels` verified live (HTTP 200, 13 channels returned).
- [x] **Client Catalog Version Bump**:
  - Bumped `CURRENT_CATALOG_VERSION = 15` in `ChannelRepository.kt` to force immediate stale cache invalidation across all installed Android apps.
  - Synchronized `app/src/main/assets/channels.json`, `cloudflare-worker/src/fallback_channels.json`, `cloudflare-worker/src/fallback_channels_mobile.json`, and `dist/master_catalog.json`.
- [x] **Mobile Release Assembly**:
  - Successfully built `app-mobile-release.apk` (67.2 MB) and updated `release/VibeTv-Mobile-v1.0.apk`.

## Non-Negotiable Invariants
- **TV Status**: Android TV app is frozen.
- **Universal UA**: `NetworkConfig.USER_AGENT` Chrome header injection across all network requests.
- **Buffer Stability**: Fast startup sub-400ms zapping with zero black-screen MPEG-2 decodes.
