# Architecture Spec: Edge Single Source of Truth (SSoT) & Dynamic Dumb-Client

## 1. Problem Statement & Anti-Pattern Analysis
Baking channel lineups, stream URLs, audio track lists, hardcoded channel whitelists (`ALLOWED_ELITE_IDS`), and static EPG mappings into the Android APK is an anti-pattern:
1. **APK Recompilation Friction**: Modifying a stream URL or adding 1 channel requires recompiling, signing, transferring, and installing a new APK.
2. **Hardcoded Ingestion Clamps**: `ChannelRepository.kt` maintained a hardcoded `ALLOWED_ELITE_IDS` set (13 IDs) that silently discarded 26 valid channels at runtime.
3. **Stale Metadata & Drift**: Changes in live stream audio tracks or languages cannot be updated without a client release.

## 2. Target Architecture: Ponytail Edge-First Standard

```
                     +---------------------------------------+
                     |  Cloudflare Edge Network (Free Tier)   |
                     |  100,000 req/day (Global Anycast CDN) |
                     +---------------------------------------+
                                    |
          +-------------------------+-------------------------+
          |                                                   |
+----------------------+                            +----------------------+
| Worker 1 (Primary)   |                            | Worker 2 (Secondary) |
| Catalog & EPG Gateway| (Optional Failover/Health) | Health & Stream Ping |
| /v1/channels         | <------------------------> | /v1/health-check     |
| /v1/epg/now-next     |                            | /v1/probe            |
+----------------------+                            +----------------------+
          |
          | HTTP GET (JSON, cached on device)
          v
+-------------------------------------------------------------+
| VibeTV Mobile (Android 15 Dumb-Client)                       |
| - ChannelRepository: loads /v1/channels directly             |
| - Zero hardcoded ID whitelist (ALLOWED_ELITE_IDS deleted)    |
| - Single disk fallback: channels_cache.json (offline safety) |
| - ExoPlayer: binds directly to dynamic catalog               |
+-------------------------------------------------------------+
```

### Multi-Worker Strategy (Free Tier Optimization)
- **Daily Quota**: 100,000 requests/day per worker on Cloudflare Free Tier.
- **Personal Consumption**: ~300-500 requests/day total. One worker is more than enough for primary operations.
- **Modular Multi-Worker Topology**:
  - **Worker A (`vibetv-backend`)**: Serves `/v1/channels` and `/v1/epg/now-next` (Primary Gateway).
  - **Worker B (`vibetv-failover` / `vibetv-health`)**: Periodic headless cron health-checker (runs every 60 min to probe stream endpoints, marking `isHealthy: false` on dead feeds before clients attempt playback).

---

## 3. The 5 Target Bug Fixes (Ponytail Minimal Diff)

| # | Bug / Anti-Pattern | Root Cause | Ponytail Minimal Fix | Scope / Affected Files |
|---|---|---|---|---|
| 1 | **Dead Stream `#1225 The Q`** | IP relay `103.175.73.12:8080` times out after 5s | Purge entry completely from catalog & worker fallback | `channels.json`, `dist/master_catalog.json`, `fallback_channels*.json` |
| 2 | **`#1080 Sony Cine` Language Misclassification** | Tagged as `"eng"` / `"English"`, but audio is 100% Spanish (`es-ES`) | Update metadata to `language: "spa"`, `target_lang: "Spanish"` | `channels.json`, `dist/master_catalog.json`, `fallback_channels*.json` |
| 3 | **Client Ingestion Clamp Bug** | `ChannelRepository.ALLOWED_ELITE_IDS` whitelist clamps catalog to 13 channels | Delete whitelist filter; load all parsed channels directly from remote / cache / asset | `ChannelRepository.kt`, `ClientFeatureAuditTest.kt` |
| 4 | **EPG Generic Bollywood Mismatch** | `epg_lineups.js` lacks lineups for channels 1001, 1050, 1080, 1250 | Add genre-specific schedules (`Movies (Hollywood)`, `Movies (Spanish)`, `Anime`) | `cloudflare-worker/src/epg_lineups.js`, `index.js` |
| 5 | **Audio Dialog Bundling Subtitles** | `MobilePlayerActivity.showTrackSelectorDialog` mixes audio & subtitle items under `"Audio Tracks"` | Filter dialog strictly to `audioTracks` | `MobilePlayerActivity.kt` |

---

## 4. Migration & Execution Sequence
1. **Document**: Codify in ADR 009 and project memory.
2. **Worker & Catalog Update**: Purge #1225, fix #1080 language, add calibrated EPG lineups, deploy Cloudflare Worker.
3. **Android Client Refactor**: Remove `ALLOWED_ELITE_IDS` clamp in `ChannelRepository.kt`, decouple player audio dialog in `MobilePlayerActivity.kt`.
4. **Verification**: Run unit test suite (`ClientFeatureAuditTest.kt`), rebuild APK (`assembleMobileDebug`), and verify on emulator.
