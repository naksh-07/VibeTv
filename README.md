# VibeTV Mobile 📱⚡

> **Next-Gen, Zero-Bloat Native IPTV Player Built for Android 15 Smartphones**

[![Android 15](https://img.shields.io/badge/Android-15%20(API%2035)-34A853?style=flat&logo=android&logoColor=white)](https://developer.android.com/about/versions/15)
[![Status](https://img.shields.io/badge/Status-v1.10.4%20Production%20Stable-success?style=flat&logo=checkmarx&logoColor=white)](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/release/VibeTv-Mobile-v1.10.4.apk)
[![Media3](https://img.shields.io/badge/Media3-1.3.1%20%2B%20NextLib%201.7.1-4285F4?style=flat&logo=google&logoColor=white)](https://developer.android.com/media/media3)
[![Kotlin](https://img.shields.io/badge/Kotlin-1.9.22-7F52FF?style=flat&logo=kotlin&logoColor=white)](https://kotlinlang.org/)
[![Cloudflare Edge](https://img.shields.io/badge/Cloudflare-Workers%20Edge%20SSoT-F38020?style=flat&logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Channels](https://img.shields.io/badge/Channels-64%20Elite%20(100%25%20Playable)-FF6F00?style=flat)](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/assets/channels.json)
[![Memory Profiling](https://img.shields.io/badge/Memory-0%20View%20Leaks%20(Dumpsys)-00C853?style=flat)](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/V1_10_3_FORENSIC_REMEDIATION_AND_HARDWARE_AUDIT.md)
[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)

---

### 📥 Downloads

- 📱 **[VibeTv Mobile v1.10.4 (release/VibeTv-Mobile-v1.10.4.apk)](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/release/VibeTv-Mobile-v1.10.4.apk)** — **91.2 MB** (`versionCode = 17`, R8 minified & shrink-wrapped)
  *(Latest Production Release: Android 8.0 to Android 15, Broadpeak Transponder Audio Inversion Normalization & Auto-Selection [ADR 021], Hindi Linguistic Pillar Purity, Zero View Leaks [ADR 017], HLS 404 Live-Edge Re-Sync & SampleQueue Delay Defense [ADR 018], Catalog Truncation Defense [ADR 019], Cryptographic Salted IV Derivation [ADR 020], 64 Curated Universal Elite Channels with Dual Hindi/English DTH Feeds, NextLib FFmpeg In-App MP2/AC3 Audio Decoding [ADR 015], 5-Tier Origin Calibration [ADR 016], Sub-400ms Zapping, 2-Tier Touch HUD, Seamless PiP, Encrypted DVR Vault, JioTV 24h EPG)*
- 📺 **[VibeTv TV v1.0 (release/VibeTv-TV-v1.0.apk)](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/release/VibeTv-TV-v1.0.apk)** — **18.5 MB**
  *(Android TV 9+ / 1GB RAM DTH Remote Edition — Complete & permanently frozen)*

> [!IMPORTANT]
> **Platform Status**:
> - 📱 **VibeTV Mobile Edition**: 100% complete, rock-solid, and permanently stabilized as the Latest Production Release (`release/VibeTv-Mobile-v1.10.4.apk`).
> - 📺 **Android TV Edition**: Complete and permanently frozen (`release/VibeTv-TV-v1.0.apk`).

---

## 📱 Mobile Platform Capabilities (Android 15 Target)

| Feature | Mobile Specification |
| :--- | :--- |
| **Target OS** | Android 8.0 Oreo up to **Android 15 (Vanilla, OneUI, OxygenOS, HyperOS, Pixel)** |
| **CPU Architecture** | Modern 64-bit (`arm64-v8a`) + universal fallback (`armeabi-v7a`, `x86_64`) |
| **Display Optimization** | High refresh rates (90Hz / 120Hz / 144Hz AMOLED), Edge-to-Edge immersion, Display Cutouts / Punch-holes |
| **Touch UX** | 100% Touch-First: Vertical swipe (Brightness left, Volume right), double-tap seek, pinch-to-zoom aspect ratios |
| **Memory Isolation** | **0 View Leaks Confirmed** ([ADR 017](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/V1_10_3_FORENSIC_REMEDIATION_AND_HARDWARE_AUDIT.md#adr-017-memory-leak-insetsplayerviewcallback-severing-defense)): DecorView insets unhooked, PlayerView callbacks unlinked, circular listener closures severed (`Activities: 1, Views: 119` on dumpsys) |
| **Live HLS Resiliency** | **Chunk Eviction 404 & Audio Queue Re-Sync** ([ADR 018](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/V1_10_3_FORENSIC_REMEDIATION_AND_HARDWARE_AUDIT.md#adr-018-hls-rolling-window-chunk-eviction-404--audio-samplequeue-live-edge-re-sync)): Seamless in-place `seekToDefaultPosition()` recovery on live chunk 404 eviction and audio PID delay, plus automated `backupUrls` mirror failover |
| **Broadpeak Audio Transponder Normalization** | **Transponder Inversion Remapping & Hindi Pillar Purity** ([ADR 021](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/ADR_021_BROADPEAK_TRANSPONDER_LANGUAGE_NORMALIZATION.md)): Empirical speech-to-text verified remapping of Broadpeak BkS350 inverted audio PID metadata on #506 Travelxp and #480 Sony BBC Earth, plus purification of the Hindi linguistic pillar |
| **Audio & Stride Defense** | HLS Multi-Audio Demotion Defense & TextureView Stride Protection ([ADR 012](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/HLS_MULTI_AUDIO_AND_STRIDE_PROTECTION.md)) + NextLib Media3 FFmpeg software decoding for MP2/AC3/EAC3 ([ADR 015](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/DTH_SATELLITE_AND_FFMPEG_AUDIO_DECODING.md)) |
| **Perception Engine** | Zero-Buffer Perception Engine ([ADR 010](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/ZERO_BUFFER_PERCEPTION_ENGINE.md)): Asymmetric Elastic Buffer (`bufferForPlaybackMs = 400ms`), Sonic WSOLA micro-rate time-warping ($0.95\times - 1.05\times$), 800ms debounced ghost-frame hold |
| **Edge Proxy Shield** | Best-in-Breed Edge Proxy ([ADR 011](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/BEST_IN_BREED_EDGE_PROXY_ARCHITECTURE.md)): Manifest-Only HLS Smart Passthrough (99% bandwidth offload), raw TCP socket client (`cloudflare:sockets`) for custom raw IP origins (Nat Geo HD `:8080`), 301/302 Location rewriting |
| **Catalog Protection** | **Catalog Truncation Defense** ([ADR 019](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/V1_10_3_FORENSIC_REMEDIATION_AND_HARDWARE_AUDIT.md#adr-019-catalog-truncation-defense-parsedsize--35-threshold-invariant)): Invariant assertion $\ge 35$ channels prevents remote payloads from downgrading or wiping curated channel cache |
| **Encrypted DVR Vault** | AES-128/CTR on-the-fly private re-encryption with **SHA-256 Domain-Separated IV** ([ADR 020](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/V1_10_3_FORENSIC_REMEDIATION_AND_HARDWARE_AUDIT.md#adr-020-cryptographic-iv-domain-separation-sha-256--salt-and-async-timeshift-io)), origin AES-128-CBC decryption, 20-min rolling buffer, 2-hour hard auto-purge, and asynchronous segment deletion |
| **Player HUD** | 2-Tier Ergonomic Touch HUD with haptic feedback, 4s auto-hide, TV Guide, Subtitle, Audio, Aspect Ratio, and DVR Record controls |
| **Micro-EPG & 24h Guide**| Ultra-lightweight JSON (~35KB) from Cloudflare Edge (`/v1/epg/now-next`), live progress bar, and interactive 24-hour programme timetable bottom sheet (`EpgCatalogueBottomSheet`) |
| **Subtitles & Translation** | In-stream WebVTT/CEA-608 with Android `CaptioningManager` integration + Universal Volume Key Live Caption guide + On-Device Google ML Kit translation |
| **Multitasking** | Seamless Picture-in-Picture (PiP) on home navigation with automated HUD & DVR indicator suppression |

---

## 🏗️ Core Mobile Architectural Innovations

### 1. Edge Single Source of Truth (SSoT) & Dynamic Dumb-Client ([ADR 009](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/EDGE_SSOT_AND_DUMB_CLIENT_ARCHITECTURE.md))

VibeTV decouples catalog curation from the client binary by establishing the Cloudflare Worker as the authoritative Single Source of Truth (SSoT). The mobile app acts as a dynamic "dumb client" that ingests live channel definitions and EPG schedules dynamically.

```mermaid
flowchart TD
    CF["Cloudflare Edge Worker<br/>vibetv-backend.workers.dev"] -->|GET /v1/channels| CR[ChannelRepository]
    CF -->|GET /v1/epg/now-next| EPG[Micro-EPG Engine]
    
    subgraph VibeTV Mobile Client
        CR -->|Dynamic Ingestion| CH["64 Verified Elite Channels<br/>(Hindi, English, Subtitled)"]
        CR -.->|Offline Fallback| DISK[(channels_cache.json)]
        CH --> HA[HomeActivity Discovery Hub]
        CH --> PE[PlayerEngine Media3]
        EPG --> HUD[2-Tier Player HUD]
        EPG --> BS[EpgCatalogueBottomSheet]
    end
```

- **Zero-Recompile Catalog Updates**: Channels can be updated, re-ranked, or added remotely without rebuilding the APK.
- **Whitelist Ingestion Clamp Purged**: Removed legacy hardcoded client ID clamps (`ALLOWED_ELITE_IDS`), enabling seamless dynamic expansion.
- **Catalog Truncation Defense ([ADR 019](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/V1_10_3_FORENSIC_REMEDIATION_AND_HARDWARE_AUDIT.md#adr-019-catalog-truncation-defense-parsedsize--35-threshold-invariant))**: Remote payloads must contain $\ge 35$ channels and cannot shrink active channel count, protecting against corrupt remote syncs.
- **Fail-Safe Offline Caching**: Channels and EPG are cached locally (`channels_cache.json`) to guarantee offline and airplane-mode resilience.

---

### 2. Zero-Buffer Perception Engine & Asymmetric Elastic Buffering ([ADR 010](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/ZERO_BUFFER_PERCEPTION_ENGINE.md))

Live HLS feeds use 4-second to 6-second target durations. Rigid buffer clamps inherited from legacy 1GB Android TV caused frequent starvation stalls on mobile networks. The **Zero-Buffer Perception Engine** eliminates perceived buffering entirely:

```mermaid
flowchart LR
    subgraph Layer 1: Elastic Buffer
        S["Startup: 250-400ms<br/>Sub-400ms Fast Zap"] --> M["Safety Moat: 15,000ms<br/>Min Buffer Cushion"]
        M --> C["Buffer Ceiling: 30,000ms<br/>Network Jitter Moat"]
    end
    
    subgraph Layer 2: Sonic WSOLA
        SW["Speed Control: 0.95x - 1.05x<br/>Pitch-Preserving Audio Stretch"]
    end
    
    subgraph Layer 3: UI Perception
        GF["800ms Debounce Window<br/>Ghost-Frame Freeze Hold"]
    end
    
    subgraph Layer 4: Watchdog
        WD["Safe Live-Edge Watchdog: 10s<br/>In-Place Zero-Language Hijack"]
    end
```

- **Asymmetric Elastic Buffer**: Sub-400ms fast zapping startup (`bufferForPlaybackMs = 250-400ms`) paired with a deep 15-30s background safety moat.
- **Sonic WSOLA Micro-Rate Time-Warping**: Injected `DefaultLivePlaybackSpeedControl` smoothly shifts playback speed between $0.95\times$ and $1.05\times$ via pitch-preserving Sonic WSOLA, silently extending buffer life during cellular network drops without audible pitch changes.
- **800ms Debounced Ghost-Frame Hold**: Replaces instant loading spinner flashing with an 800ms debounce window. During transient packet dips, the player freezes cleanly on the last decoded frame, absorbing 80% of micro-jitters without displaying alarming spinner UI.
- **Safe In-Place Live-Edge Watchdog ([ADR 016](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/FIVE_TIER_STREAM_ORIGIN_AND_PLAYBACK_AUDIT.md))**: Evaluates stalls post-playback and triggers in-place live edge re-sync without swapping URLs or altering audio languages.

---

### 3. Forensic Memory Isolation & Zero View Leaks ([ADR 017](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/V1_10_3_FORENSIC_REMEDIATION_AND_HARDWARE_AUDIT.md#adr-017-memory-leak-insetsplayerviewcallback-severing-defense))

In previous versions, returning from `MobilePlayerActivity` to `HomeActivity` retained the activity and 102 views per session. In v1.10.3, surgical teardown eliminates all retention vectors:

```mermaid
flowchart TD
    D["MobilePlayerActivity.onDestroy()"] --> A["1. ViewCompat Insets Listener = null<br/>(Clears DecorView Window Reference)"]
    D --> B["2. PlayerView.player = null<br/>(Unlinks Media3 Callbacks & Surface)"]
    D --> C["3. Handlers & Coroutines Cancelled<br/>(epgTicker, tuneJob, hudHandler)"]
    D --> E["4. PlayerEngine Lambdas = null<br/>(Severs Circular Closure Graph)"]
    E --> F["dumpsys meminfo: Activities 1, Views 119<br/>(0 Leaked Views Verified)"]
```

---

### 4. Live HLS 404 Eviction & SampleQueue Delay Defense ([ADR 018](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/V1_10_3_FORENSIC_REMEDIATION_AND_HARDWARE_AUDIT.md#adr-018-hls-rolling-window-chunk-eviction-404--audio-samplequeue-live-edge-re-sync))

On live streaming CDNs with rolling 12-second segment windows (e.g., GPCDN Discovery HD `#844`), delayed chunk requests previously caused fatal 404 unrecoverable errors. Furthermore, transponders with initial audio multiplexing delays threw `SampleQueueMappingException` (`#8021` Cartoon Network HD). 

V1.10.3 intercepts these exceptions in `PlayerEngine.kt`, executes an in-place `player.seekToDefaultPosition(); player.prepare(); player.play()`, and falls back to verified backup mirrors (`channel.backupUrls`), providing uninterrupted playback.

---

## 📺 Curated 64 Universal Elite Channels (100% Playable)

VibeTV Mobile features a verified catalog of **64 Universal Elite Channels** across 8 categories, 100% playable on real hardware and emulators with zero dead feeds:

### 🌟 Linguistic Pillars Breakdown
- 🇮🇳 **Hindi Pillar (32 channels)**: High-demand authentic Hindi DTH feeds (Sony SAB HD, Sony MAX HD, Colors HD, Star Gold HD, Discovery Hindi, Animal Planet Hindi, TLC Hindi, Cartoon Network Hindi, Nat Geo India HD, Hungama TV, Sony YAY!, Star Sports 1 HD, B4U Movies, etc.).
- 🌍 **English Pillar (29 channels)**: Premier international feeds (Discovery HD, Animal Planet HD, TLC HD, Cartoon Network HD, Nat Geo Wild HD, Star Movies Select HD, Star Sports Select 1 HD, Top Gear, Bloomberg Originals, Red Bull TV, etc.).
- 💬 **Subtitled Pillar (21 channels)**: Dedicated WebVTT and CEA-608 subtitle tracks for global cinema, documentary, and anime (Animax, RetroCrush, Love Nature 4K, DUST, Paramount Movies, etc.).
- 🌟 **All Channels (64 channels)**: Complete curated catalog with zero bloat and zero dead channels.

### 🎭 Dual-Feed Set-Top Box Experience
Just like traditional Indian satellite DTH set-top boxes (Tata Play / Airtel Digital TV), VibeTV Mobile provides dedicated authentic **SD Hindi feeds** alongside premier **HD English feeds** for top channels:

| Network | Authentic Hindi Feed | Premier English HD Feed |
| :--- | :--- | :--- |
| **Discovery** | `#845` Discovery Channel (Hindi) | `#844` Discovery HD |
| **Animal Planet** | `#1504` Animal Planet (Hindi) | `#1503` Animal Planet HD |
| **TLC Lifestyle** | `#8018` TLC (Hindi) | `#8017` TLC HD |
| **Cartoon Network** | `#8010` Cartoon Network (Hindi) | `#8021` Cartoon Network HD |
| **National Geographic** | `#8022` Nat Geo (India HD, Hindi) | `#127` Nat Geo Wild HD (English 60fps) |

---

### Complete 64-Channel Lineup

| # | Channel Name | Category | Origin | Audio Lang | Quality | Subtitles | Stream Tier & Infrastructure |
|:---:|:---|:---|:---:|:---:|:---:|:---:|:---|
| **127** | **National Geographic Wild HD** | Wildlife & Nature | 🇺🇸 US | English (`eng`) | 720p 60fps | — | DTH Satellite Feed / Transponder |
| **125** | **National Geographic HD** | Science & Exploration | 🇺🇸 US | English (`eng`) | 1080p | — | DTH Satellite Feed (`:8080`) |
| **2282** | **Curiosity NOW** | Knowledge & Discoveries | 🇺🇸 US | English (`eng`) | 1080p | **Yes** (SUB) | Amagi Rakuten FAST US |
| **1506** | **Bloomberg Originals** | AI & Technology | 🇺🇸 US | English (`eng`) | 1080p | **Yes** (SUB) | Bloomberg Global HLS Edge |
| **478** | **RT Documentary** | History & Society | 🇷🇺 RU | English (`eng`) | 1080p | — | RT Global Live DVR Feed |
| **480** | **Sony BBC Earth HD** | Nature & Science | 🇮🇳 IN | Hindi (`hin` multi) | 1080p | — | Broadpeak HLS Multi-Audio (`:3500`) |
| **506** | **Travelxp HD** | Travel & Culture | 🇮🇳 IN | Hindi (`hin` dual) | 1080p | — | Broadpeak HLS Multi-Audio (`:3500`) |
| **1503** | **Animal Planet HD** | Wildlife & Nature | 🇮🇳 IN | English (`eng`) | 720p HD | — | JioTV GPCDN (English Global Feed) |
| **844** | **Discovery HD** | Science & Exploration | 🇮🇳 IN | English (`eng`) | 1080p | — | JioTV GPCDN (English Global Feed) |
| **158** | **Food Food** | Lifestyle & Food | 🇮🇳 IN | Hindi (`hin`) | 576p | — | PiShow CDN Sanjeev Kapoor Special |
| **121** | **History TV18 HD** | History & Society | 🇮🇳 IN | Hindi (`hin`) | 1080p | — | Amagi Samsung TV Plus India |
| **279** | **Discovery Science** | Science & Exploration | 🇮🇳 IN | English (`eng`) | 720p | — | JioTV GPCDN Indian Feed |
| **505** | **GOOD TiMES** | Lifestyle & Food | 🇮🇳 IN | English (`eng`) | 1080p FHD | — | Akamai Live Edge |
| **2000** | **Epic TV** | History & Culture | 🇮🇳 IN | Hindi (`hin`) | 1080p | — | Samsung TV Plus FAST Relay |
| **1009** | **9XM** | Music | 🇮🇳 IN | Hindi (`hin`) | 1080p | — | Samsung TV Plus FAST Relay |
| **2040** | **DocuBay** | Knowledge & Discoveries | 🇮🇳 IN | English (`eng`) | 1080p | — | Samsung TV Plus FAST Relay |
| **1474** | **Bloomberg TV+ HD** | News | 🇺🇸 US | English (`eng`) | 1080p | **Yes** (SUB) | Samsung TV Plus FAST Relay |
| **1276** | **Animax FAST** | Entertainment | 🇯🇵 JP | Japanese (`jpn`) | 1080p | **Yes** (SUB) | Samsung TV Plus FAST Anime |
| **1230** | **AutoCar India** | Entertainment | 🇮🇳 IN | English (`eng`) | 1080p | — | Samsung TV Plus FAST Relay |
| **4609** | **Red Bull TV** | Sports | 🇦🇹 AT | English (`eng`) | 1080p | **Yes** (SUB) | Samsung TV Plus Action Sports |
| **4574** | **Reuters Now** | News | 🇬🇧 GB | English (`eng`) | 1080p | **Yes** (SUB) | Samsung TV Plus Global News |
| **4502** | **WaterBear Network** | Wildlife & Nature | 🇬🇧 GB | English (`eng`) | 1080p | **Yes** (SUB) | Samsung TV Plus Climate Docs |
| **2515** | **Top Gear** | Entertainment | 🇬🇧 GB | English (`eng`) | 720p | **Yes** (SUB) | Pluto TV FAST |
| **3533** | **WildEarth Live** | Wildlife & Nature | 🇺🇸 US | English (`eng`) | 1080p | — | Samsung TV Plus 24/7 Safari |
| **3532** | **Love Nature 4K** | Wildlife & Nature | 🇺🇸 US | English (`eng`) | 2160p / 1080p | **Yes** (SUB) | Samsung TV Plus UHD Nature |
| **2372** | **beIN SPORTS XTRA** | Sports | 🇺🇸 US | English (`eng`) | 1080p | **Yes** (SUB) | Amagi FAST Football |
| **3207** | **RetroCrush** | Entertainment | 🇺🇸 US | Japanese (`jpn`) | 1080p | **Yes** (SUB) | Frequency / Cineverse Retro Anime |
| **3050** | **DUST** | Movies | 🇺🇸 US | English (`eng`) | 1080p | **Yes** (SUB) | CloudFront Sci-Fi Cinema |
| **2400** | **Fuel TV** | Sports | 🇺🇸 US | English (`eng`) | 1080p | **Yes** (SUB) | Amagi FAST Action Sports |
| **2450** | **Nautical Channel** | Sports | 🇺🇸 US | English (`eng`) | 720p | **Yes** (SUB) | Klowd TV FAST |
| **3565** | **NOVA / PBS America** | Science & Exploration | 🇺🇸 US | English (`eng`) | 1080p | **Yes** (SUB) | Samsung TV Plus PBS Science |
| **2106** | **Foodxp** | Lifestyle & Food | 🇮🇳 IN | Hindi (`hin`) | 1080p | — | Samsung TV Plus Culinary |
| **1001** | **The Movie Club** | Movies | 🇮🇳 IN | Hindi (`hin`) | 1080p | **Yes** (SUB) | Samsung TV Plus Bollywood |
| **1123** | **Hollywood Desi** | Movies | 🇮🇳 IN | Hindi (`hin`) | 1080p | — | Samsung TV Plus Dubbed Cinema |
| **1250** | **Paramount Movie Channel** | Movies | 🇺🇸 US | English (`eng`) | 720p | **Yes** (SUB) | Pluto TV FAST Paramount |
| **1050** | **WB TV Movies (Warner Bros)** | Movies | 🇺🇸 US | English (`eng`) | 720p | **Yes** (SUB) | Pluto TV FAST Warner Bros |
| **1080** | **Sony Cine / Sony Canal** | Movies | 🇺🇸 US | Spanish (`spa`) | 720p | — | Klowd TV FAST Sony Pictures |
| **8001** | **Sony SAB HD** | Entertainment | 🇮🇳 IN | Hindi (`hin`) | 1080p | — | Balaji Cable DTH Satellite Feed |
| **8002** | **Star Movies Select HD** | Movies | 🇮🇳 IN | English (`eng`) | 1080p | — | Balaji Cable DTH Satellite Feed |
| **8003** | **Sony MAX HD** | Movies | 🇮🇳 IN | Hindi (`hin`) | 1080p | — | Balaji Cable DTH Satellite Feed |
| **8004** | **Colors HD** | Entertainment | 🇮🇳 IN | Hindi (`hin`) | 1080p | — | Balaji Cable DTH Satellite Feed |
| **8005** | **Star Gold HD** | Movies | 🇮🇳 IN | Hindi (`hin`) | 1080p | — | Balaji Cable DTH Satellite Feed |
| **8006** | **Sony Sports TEN 3** | Sports | 🇮🇳 IN | Hindi (`hin`) | 1080p | — | Balaji Cable DTH Satellite Feed |
| **8007** | **Star Sports Select 1 HD** | Sports | 🇮🇳 IN | English (`eng`) | 1080p | — | Balaji Cable DTH Satellite Feed |
| **8008** | **Zee Action** | Movies | 🇮🇳 IN | Hindi (`hin`) | 576p | — | Balaji Cable DTH Satellite Feed |
| **8009** | **Sony SET HD** | Entertainment | 🇮🇳 IN | Hindi (`hin`) | 1080p | — | Astra Cesbo DTH Relay |
| **8010** | **Cartoon Network (Hindi)** | Kids & Animation | 🇮🇳 IN | Hindi (`hin`) | 720p | — | GPCDN Authentic Dubbed Feed |
| **8011** | **Pogo** | Kids & Animation | 🇮🇳 IN | Hindi (`hin`) | 720p | — | GPCDN Authentic Indian Feed |
| **8012** | **Nickelodeon** | Kids & Animation | 🇮🇳 IN | Hindi (`hin`) | 1080p | — | Balaji Cable DTH Satellite Feed |
| **8013** | **Disney Channel** | Kids & Animation | 🇮🇳 IN | Hindi (`hin`) | 1080p | — | Balaji Cable DTH Satellite Feed |
| **8014** | **Disney Junior** | Kids & Animation | 🇮🇳 IN | Hindi (`hin`) | 1080p | — | Balaji Cable DTH Satellite Feed |
| **8015** | **Discovery Kids** | Kids & Animation | 🇮🇳 IN | Hindi (`hin`) | 720p | — | GPCDN Authentic Indian Feed |
| **8016** | **Discovery Turbo** | Science & Exploration | 🇮🇳 IN | Hindi (`hin`) | 720p | — | GPCDN Authentic Indian Feed |
| **8017** | **TLC HD** | Lifestyle & Food | 🇮🇳 IN | English (`eng`) | 720p | — | GPCDN English Global Feed |
| **845** | **Discovery Channel (Hindi)** | Science & Exploration | 🇮🇳 IN | Hindi (`hin`) | 720p | — | GPCDN Authentic Indian Feed |
| **1504** | **Animal Planet (Hindi)** | Wildlife & Nature | 🇮🇳 IN | Hindi (`hin`) | 720p | — | GPCDN Authentic Indian Feed |
| **8018** | **TLC (Hindi)** | Lifestyle & Food | 🇮🇳 IN | Hindi (`hin`) | 720p | — | GPCDN Authentic Indian Feed |
| **8019** | **Investigation Discovery (ID)** | Science & Exploration | 🇮🇳 IN | Hindi (`hin`) | 720p HD | — | GPCDN Crime & Mystery Feed |
| **8021** | **Cartoon Network HD** | Kids & Animation | 🇮🇳 IN | English (`eng`) | 1080p HD | — | GPCDN English Global Feed |
| **8022** | **National Geographic (India HD)**| Science & Exploration | 🇮🇳 IN | Hindi (`hin`) | 1080p FHD | — | SunDirect DTH Satellite Transponder |
| **8023** | **Hungama TV** | Kids & Animation | 🇮🇳 IN | Hindi (`hin`) | 1080p | — | DTH Satellite Transponder Feed |
| **8024** | **Sony YAY!** | Kids & Animation | 🇮🇳 IN | Hindi (`hin`) | 1080p | — | DTH Satellite Transponder Feed |
| **8025** | **Star Sports 1 HD** | Sports | 🇮🇳 IN | Hindi (`hin`) | 1080p FHD | — | SunDirect DTH Satellite Transponder |
| **8026** | **B4U Movies** | Movies | 🇮🇳 IN | Hindi (`hin`) | 1080p | — | DTH Satellite Transponder Feed |

---

## 🛠️ Building & Deploying

### Prerequisites
- **JDK**: Java 17 (Microsoft OpenJDK / Eclipse Temurin)
- **Android SDK**: Platform 34 & Build-Tools 34.0.0
- **Node.js**: v18+ (for Cloudflare Worker testing and deployment)

### 1. Build Mobile Release APK
```powershell
$env:JAVA_HOME = "C:\Users\Suraj\.jdks\jdk-17.0.12+7"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
.\gradlew.bat assembleMobileRelease
```
- **Output Artifact**: [`release/VibeTv-Mobile-v1.10.3.apk`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/release/VibeTv-Mobile-v1.10.3.apk) (**64.2 MB**, R8 minified & shrink-wrapped)

### 2. Deploy to Android Device / Emulator via ADB
```powershell
# Install on running device or emulator
adb install -r release/VibeTv-Mobile-v1.10.3.apk

# Launch VibeTV Mobile
adb shell am start -n com.naksh.liteiptv/com.naksh.liteiptv.mobile.HomeActivity
```

### 3. Run Android Unit Tests
```powershell
$env:PATH = ($env:PATH -split ';' | Where-Object { $_ -notmatch 'Program Files' }) -join ';'
.\gradlew.bat testMobileDebugUnitTest
```
*(57/57 passing unit tests covering ClientFeatureAuditTest, StreamCipherEngineTest, TimeshiftRecorderTest, DvrManagerTest, and playback engines)*

### 4. Deploy Cloudflare Edge Backend
```powershell
cd cloudflare-worker
npm test               # 17/17 unit tests passing
npx wrangler deploy    # Deploys to vibetv-backend.workers.dev (catalog fast_elite_curated_v15)
```

---

## 📚 Master Documentation Ledger

All engineering specifications, architectural decision records, and audit reports are maintained in the [`docs/`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs) directory:

| Specification Document | Focus Area | Architectural Reference |
|:---|:---|:---:|
| **[`docs/V1_10_3_FORENSIC_REMEDIATION_AND_HARDWARE_AUDIT.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/V1_10_3_FORENSIC_REMEDIATION_AND_HARDWARE_AUDIT.md)** | Memory Leak Severing (0 View Leak Verified on Dumpsys), Live HLS 404 Eviction Recovery, Catalog Truncation Defense, Salted IV Derivation, Rooted Pixel 7 Live Hardware Audit | ADR 017, ADR 018, ADR 019, ADR 020 |
| **[`docs/AUDIT_FINDINGS_LEDGER.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/AUDIT_FINDINGS_LEDGER.md)** | Master Vulnerability Ledger, Resolution Status for F-01 through F-07 and ARCH-01 through ARCH-03 | Master Security Ledger |
| **[`docs/FIVE_TIER_STREAM_ORIGIN_AND_PLAYBACK_AUDIT.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/FIVE_TIER_STREAM_ORIGIN_AND_PLAYBACK_AUDIT.md)** | 5-Tier Stream Origins, Broadpeak AES-128 In-Flight Decryption, Safe In-Place Live-Edge Re-Sync Watchdog | ADR 016 |
| **[`docs/DTH_SATELLITE_AND_FFMPEG_AUDIO_DECODING.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/DTH_SATELLITE_AND_FFMPEG_AUDIO_DECODING.md)** | In-App NextLib Media3 FFmpeg MP2/AC3 Software Decoding, Open-GOP Non-IDR Optimization, StreamTier.DTH_SATELLITE | ADR 015 |
| **[`docs/AUDIO_AUTHENTICITY_AND_ENCRYPTED_DVR_VAULT.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/AUDIO_AUTHENTICITY_AND_ENCRYPTED_DVR_VAULT.md)** | Audio Transponder PID Mapping, Presentation-Level Pause & Live Snap, Origin AES-128-CBC Decryption & Private Re-encryption DVR Vault | ADR 013 |
| **[`docs/HLS_MULTI_AUDIO_AND_STRIDE_PROTECTION.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/HLS_MULTI_AUDIO_AND_STRIDE_PROTECTION.md)** | HLS Multi-Audio Demotion Defense, TextureView Stride Protection, High-bitrate audio scoring, HTTP 5xx Jitter Resilience | ADR 012 |
| **[`docs/ZERO_BUFFER_PERCEPTION_ENGINE.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/ZERO_BUFFER_PERCEPTION_ENGINE.md)** | Zero-Buffer Perception Engine, Asymmetric Elastic Buffer, Sonic WSOLA time-warping, 800ms debounce hold, 4 Jugaad Shields | ADR 010 |
| **[`docs/BEST_IN_BREED_EDGE_PROXY_ARCHITECTURE.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/BEST_IN_BREED_EDGE_PROXY_ARCHITECTURE.md)** | Best-in-Breed Edge Proxy, Manifest-Only Smart Passthrough, raw TCP socket client, 301/302 Location rewriting | ADR 011 |
| **[`docs/EDGE_SSOT_AND_DUMB_CLIENT_ARCHITECTURE.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/EDGE_SSOT_AND_DUMB_CLIENT_ARCHITECTURE.md)** | Edge Single Source of Truth (SSoT), dynamic dumb-client, zero-recompile catalog updates | ADR 009 |
| **[`docs/TIMESHIFT_AND_DVR_ENGINE.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/TIMESHIFT_AND_DVR_ENGINE.md)** | AES-128/CTR encrypted video vault, channel zap auto-save, PiP overlay suppression, 20-min buffer | Core Security |
| **[`docs/7_ELITE_KNOWLEDGE_CHANNELS_AND_24H_EPG.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/7_ELITE_KNOWLEDGE_CHANNELS_AND_24H_EPG.md)** | Direct JioTV CDN synchronization, 24-hour programme guide timetable, timetable bottom sheet | Micro-EPG |
| **[`docs/ARCHITECTURE_EPG_AND_SUBTITLES.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/ARCHITECTURE_EPG_AND_SUBTITLES.md)** | WebVTT/CEA-608 native demuxing, on-device neural audio translation via Google ML Kit | Subtitles & Audio |
| **[`docs/VIBETV_MOBILE_ANDROID15_SPEC.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/VIBETV_MOBILE_ANDROID15_SPEC.md)** | Android 15 Mobile platform specifications, touch gesture ergonomics, edge-to-edge layout | Mobile Platform |
| **[`docs/CHANNEL_PLAYBACK_RUNBOOK.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/CHANNEL_PLAYBACK_RUNBOOK.md)** | Operational verification runbook, failover order, mirror testing procedures | Operations |
| **[`docs/UNIVERSAL_PLAYBACK_ARCHITECTURE.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/UNIVERSAL_PLAYBACK_ARCHITECTURE.md)** | Media3 ExoPlayer configuration, codec compatibility, hardware rendering | Player Engine |
| **[`docs/DESIGN_SYSTEM_LIGHT.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/DESIGN_SYSTEM_LIGHT.md)** | Mobile UI typography, Material 3 glassmorphism, accent colors, touch targets | Design System |
| **[`.agents/memory/decisions.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/.agents/memory/decisions.md)** | Complete Architectural Decision Records (ADR 001 through ADR 020) and Release Milestones | Architecture Ledger |

---

## 📄 License

Internal custom build for `naksh-07`. Open-source compatible under the [Apache 2.0 License](LICENSE).
