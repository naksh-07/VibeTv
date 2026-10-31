# ADR 021: Broadpeak MPEG-TS Transponder Language Tag Normalization & Linguistic Pillar Accuracy (v1.10.4)

## Status
Accepted and Implemented

## Context
1. **Linguistic Pillar Pollution**:
   - In previous builds, several channels that only broadcast in English (Discovery Turbo `#8016`, Investigation Discovery `#8019`, Foodxp `#2106`, The Movie Club `#1001`, and Hollywood Desi `#1123`) were misconfigured with `language: "hin"` / `target_lang: "Hindi"`.
   - As a result, when users selected the "Hindi" linguistic pillar in `HomeActivity`, these English-only channels were listed alongside authentic Hindi channels like Discovery Channel Hindi (`#845`).
2. **Upstream Broadpeak MPEG-TS Transponder Language Inversion**:
   - On `#506 Travelxp HD` and `#480 Sony BBC Earth HD` (relayed via Balaji Broadband / Broadpeak BkS350 packagers), upstream satellite transponder audio PID encapsulation reversed the ISO 639 language metadata tags:
     - For `#506 Travelxp HD`: Manifest tag `LANGUAGE="hi"` was mapped to elementary stream PID carrying English spoken audio; manifest tag `LANGUAGE="en"` was mapped to elementary stream PID carrying authentic Hindi spoken audio (empirically confirmed via live audio capture and Speech-to-Text transcription).
     - For `#480 Sony BBC Earth HD`: Manifest tag `LANGUAGE="en"` carried authentic Hindi audio; manifest tag `LANGUAGE="te"` carried English audio; `LANGUAGE="hi"` carried Tamil; `LANGUAGE="ta"` carried Telugu.
   - When a user selected "Hindi" in the audio track sheet, ExoPlayer selected the stream tagged `hi`, causing English audio to play.

## Decision
1. **Catalog Alignment & Revision Invalidation**:
   - Reclassified `#8016`, `#8019`, `#2106`, `#1001`, and `#1123` to `language: "eng"` and `target_lang: "English"` across all 6 repository and edge worker catalogs (`app/src/main/assets/channels.json`, `dist/channels.json`, `dist/channels_mobile.json`, `dist/master_catalog.json`, `cloudflare-worker/src/fallback_channels.json`, and `cloudflare-worker/src/fallback_channels_mobile.json`).
   - Bumped `CURRENT_CATALOG_VERSION` from `26` to `27` in `ChannelRepository.kt` to force immediate invalidation of cached channel data on client devices.
   - Deployed updated catalog and cache key `fast_elite_curated_v16` to Cloudflare Worker `vibetv-backend`.
2. **Deterministic PlayerEngine Transponder Remapping**:
   - Implemented Layer 1.8 Broadpeak Transponder Normalization in `PlayerEngine.kt` (`getAudioTracks`):
     - For `#506`: Maps manifest code `en` -> display label `Hindi (Original)` (`hi`), and manifest code `hi` -> display label `English` (`eng`).
     - For `#480`: Maps manifest code `en` -> display label `Hindi (Original)` (`hi`), manifest code `te` -> display label `English` (`eng`), manifest code `hi` -> display label `Tamil` (`ta`), and manifest code `ta` -> display label `Telugu` (`te`).
   - In `PlayerEngine.kt` `onTracksChanged`, immediately invoked `autoSelectAudioTrackForChannel(channel)` so that if a Hindi preferred track exists (under the normalized mapping), it is automatically selected on playback startup.

## Consequences
- **Zero Linguistic Pollution**: The Hindi tab now displays only verified 100% Hindi-speaking channels (27 channels). English-only channels appear cleanly under the English tab.
- **Accurate Audio Track Selection**: Clicking "Hindi" on Travelxp HD or Sony BBC Earth HD plays authentic Hindi audio. Clicking "English" plays authentic English audio.
- **Instant Client Cache Migration**: Users updating to v1.10.4 have their local `channels_cache.json` refreshed automatically on launch.
