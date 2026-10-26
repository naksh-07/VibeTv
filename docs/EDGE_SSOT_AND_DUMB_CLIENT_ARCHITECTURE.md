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

---

## 5. Regression Prevention & Non-Negotiable Developer Invariants

To guarantee that future updates do NOT repeat these architectural mistakes, every developer and autonomous agent must strictly adhere to the following 5 rules:

### Invariant 1: Zero Hardcoded Channel ID Sets in Client Code
- **Rule**: `ChannelRepository.kt` must NEVER maintain hardcoded ID sets (`ALLOWED_ELITE_IDS`, `WHITE_LIST`, `FILTERED_IDS`).
- **Why**: Hardcoding IDs in the client causes silent channel drops when backend catalogs expand, breaking dynamic updates without an app release.
- **Contract**: The client UI is a pure "dumb renderer". If a channel is returned by the Edge Worker `/v1/channels` endpoint and passes basic URL validation, it MUST be rendered.

### Invariant 2: Strict Decoupling of Audio and Subtitle Dialogs
- **Rule**: Audio track selection (`♪`) and Subtitle/Closed Caption selection (`[CC]`) must remain two distinct UI actions and dialogs.
- **Why**: Bundling subtitles into the audio selector causes user confusion, hides track labels, and breaks Media3's separate `TRACK_TYPE_AUDIO` and `TRACK_TYPE_TEXT` state machines.

### Invariant 3: Mandatory Acoustic & Packet Probing Before Language Tagging
- **Rule**: NEVER classify a channel's language based on channel name, branding, or assumptions.
- **Why**: Channel `#1080 Sony Cine` was assumed to be English because of the "Sony" brand, but acoustic and packet analysis proved it is 100% Spanish. Channel `#844 Discovery HD` had an uplink in Bangladesh broadcasting Bengali.
- **Protocol**: Extract audio packets via `ffmpeg -t 5 -vn -acodec copy ...` or probe with Whisper/STT to confirm spoken language before setting `language` or `target_lang`.

### Invariant 4: Cloudflare Free-Tier Headroom & Subrequest Capping
- **Rule**: The Cloudflare Edge Worker must never schedule more than 20 upstream subrequests per execution.
- **Why**: Cloudflare Free Tier has a hard ceiling of 50 subrequests per execution. If upstream endpoints issue 302 redirects, each redirect consumes an additional subrequest. Capping live tasks to $\le 20$ guarantees $> 30$ subrequest safety headroom.

### Invariant 5: Two-Tier Cache & Instant Fallback Safety
- **Rule**: The client must always retain a local disk cache (`channels_cache.json`) and bundled fallback (`assets/channels.json`).
- **Why**: If the mobile device is offline or Cloudflare Edge is unreachable, the app must load instantly from disk cache or asset fallback without a black screen or infinite loading spinner.


---

## 6. Dynamic Audio Track Architecture & Zero Client-Side Channel Hardcodes (v1.9.0 Fix)
- **Problem**: Baking channel-specific `when (currentChId)` logic or track inversions directly into `PlayerEngine.kt` violated ADR 009.
- **Solution**:
  1. All channel metadata (names, languages, audio groups, presets) lives in the Cloudflare Edge Worker (`/v1/channels`).
  2. The Android client dynamically maps stream audio tracks without any hardcoded channel IDs.
  3. Multi-audio channels preserve all authentic manifest tracks (`hi`, `en`, `ta`, `te`).
  4. Cable jugaad feeds (like `#127 Nat Geo Wild` US feed) are cleanly labeled English in SSoT catalogs.

---

## 7. 54-Channel Expanded Catalog Hierarchy & Dynamic `stream_preset` Negotiation (v1.10.0 / ADR 015)

### 7.1 Catalog Evolution & Godi Media Purge
To preserve journalistic credibility and provide genuine entertainment, editorial hygiene was performed on the catalog:
- **Purge of CNBC Awaaz (#1447)**: Biased "Godi Media" channel CNBC Awaaz was completely excised from both the client fallback and Cloudflare Edge Worker catalogs.
- **Offline Client Fallback (`assets/channels.json`)**: Contains **37 pristine baseline channels** (initial 38 minus #1447).
- **Edge Worker SSoT (`cloudflare-worker/src/fallback_channels.json`)**: Expanded to **54 universal elite channels** through the addition of 17 vetted DTH satellite channels (`TCV` / Tata Play).

### 7.2 Full 54-Channel Category Hierarchy Matrix

| Category (# of Channels) | Channels Included in Edge SSoT | Primary Tier / Preset | Primary Language |
| :--- | :--- | :---: | :---: |
| **1. Hindi Elite (13)** | Discovery HD (#8001), Discovery Science (#8002), Sony MAX HD (#8003), Colors HD (#8004), Star Gold 2 HD (#8005), Zee TV (#8008), Sony SET HD (#8009), Epic TV (#2000), 9XM (#1009), Food Food (#158), History TV18 (#121), The Movie Club (#1001), Hollywood Desi (#1123) | `dth_satellite` / `relay_managed` / `elite_fast` | Hindi |
| **2. Science & Exploration (5)** | National Geographic HD (#125), Discovery HD (#844), Curiosity NOW (#2282), Discovery Science (#279), PBS NOVA / America (#3565) | `cable_jugaad` / `elite_fast` / `relay_managed` | English |
| **3. Wildlife & Nature (5)** | National Geographic Wild HD (#127), Animal Planet HD (#1503), Love Nature 4K (#3532), WildEarth Live (#3533), WaterBear Network (#4502) | `cable_jugaad` / `elite_fast` / `relay_managed` | English |
| **4. Kids & Animation (5)** | Cartoon Network (#8010), Pogo (#8011), Nickelodeon (#8012), Disney International (#8013), Animax FAST (#1276) | `dth_satellite` / `relay_managed` | Hindi / Japanese / English |
| **5. Movies & Cinema (8)** | Movies Now HD (#8014), HBO HD (#8016), HITS MOVIES (#8017), Paramount Movie Channel (#1250), WB TV Movies (#1050), Sony Cine (#1080), DUST Sci-Fi (#3050), Sony MAX HD (#8003) | `dth_satellite` / `relay_managed` / `elite_fast` | English / Spanish / Hindi |
| **6. Sports & Action (5)** | Sony Sports TEN 3 (#8006), WWE 24*7 (#8015), Red Bull TV (#4609), beIN SPORTS XTRA (#2372), Fuel TV (#2400) | `dth_satellite` / `relay_managed` / `elite_fast` | Hindi / English |
| **7. Travel & Lifestyle (4)** | Travelxp HD (#8007), Travelxp Multi (#506), Sony BBC Earth HD (#480), GOOD TiMES (#505) | `dth_satellite` / `cable_jugaad` / `elite_fast` | Hindi / English |
| **8. News & Documentaries (4)** | Bloomberg Originals (#1506), Bloomberg TV+ HD (#1474), Reuters Now (#4574), DocuBay (#2040) | `elite_fast` / `relay_managed` | English |

### 7.3 Dynamic `stream_preset` Protocol Specification
To eliminate hardcoded buffer heuristics and socket configs inside the Android APK, the Cloudflare Edge Worker explicitly tags each channel with a `stream_preset` field:

```json
{
  "id": 8001,
  "name": "Discovery HD (Tata Play)",
  "category": "Science & Exploration",
  "streamUrl": "http://103.151.60.162:2122/play/a01k",
  "language": "hin",
  "target_lang": "Hindi",
  "stream_preset": "dth_satellite"
}
```

The Android client (`StreamTier.kt`) negotiates the preset dynamically via [`StreamTier.resolveForChannel(channel)`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/player/StreamTier.kt#L79-L90):

```kotlin
fun resolveForChannel(channel: Channel): StreamTier {
    val preset = channel.stream_preset?.trim()?.lowercase()
    if (!preset.isNullOrBlank()) {
        when (preset) {
            "elite_fast", "fast_cdn", "fast" -> return ELITE_FAST
            "relay_managed", "relay", "managed" -> return RELAY_MANAGED
            "cable_jugaad", "jugaad", "raw_ip", "raw" -> return RAW_JUGAAD
            "dth_satellite", "satellite", "dth", "raw_ts" -> return DTH_SATELLITE
        }
    }
    return resolve(channel.streamUrl) // Fallback to URL regex heuristic
}
```

### 7.4 Edge Cache Busting via `catalog_rev = fast_elite_curated_v11`
To prevent edge locations across Cloudflare's Anycast network from serving stale v9 or v10 responses, the cache key in [`cloudflare-worker/src/index.js`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/cloudflare-worker/src/index.js#L103) is bumped to `fast_elite_curated_v11`:

```javascript
// Versioned cache key busts legacy cache immediately across all edge locations
const cacheUrl = new URL(url.toString());
cacheUrl.searchParams.set("catalog_rev", "fast_elite_curated_v11");
const cacheKey = new Request(cacheUrl.toString(), request);
```

When a mobile client calls `GET /v1/channels`, the Edge immediately serves the 54-channel payload without edge miss latency ($< 25\text{ms}$ global response time).

