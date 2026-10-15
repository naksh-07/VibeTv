# VibeTV Mobile 📱⚡

> **Next-Gen, Zero-Bloat Native IPTV Player Built for Android 15 Smartphones**

### 📥 Downloads
- 📱 **[VibeTv Mobile v1.6.0 (release/VibeTv-Mobile-v1.0.apk)](release/VibeTv-Mobile-v1.0.apk)** — **67.2 MB** (Active Development: Android 8.0 to Android 15, Touch Gestures, PiP, Native Subtitles, Live Caption Integration, JioTV Synchronized 24h EPG, Encrypted Timeshift & DVR)
- 📺 **[VibeTv TV v1.0 (release/VibeTv-TV-v1.0.apk)](release/VibeTv-TV-v1.0.apk)** — **18.5 MB** (✅ **Completed & Frozen**: Android TV 9+ / 1GB RAM DTH Remote Edition)

> [!IMPORTANT]
> **TV Platform Status**: The Android TV edition is **100% complete, stable, and frozen**. All ongoing active development is strictly dedicated to **VibeTV Mobile** for modern Android smartphones.

---

## 📱 Mobile Platform Capabilities (Android 15 Target)

| Feature | Mobile Specification |
| :--- | :--- |
| **Target OS** | Android 8.0 Oreo up to **Android 15 (Vanilla, OneUI, OxygenOS, HyperOS, Pixel)** |
| **CPU Architecture** | Modern 64-bit (`arm64-v8a`) + universal fallback (`armeabi-v7a`, `x86_64`) |
| **Display Support** | High refresh rates (90Hz / 120Hz / 144Hz AMOLED), Edge-to-Edge, Display cutouts / Punch-holes |
| **Input UX** | 100% Touch-First: Vertical swipe for brightness & volume, double-tap seek, pinch-to-zoom aspect ratios |
| **Subtitles** | In-stream WebVTT/CEA-608 with Android `CaptioningManager` integration + Universal Volume Key Live Caption guide |
| **Micro-EPG & 24h TV Guide** | Calibrated 24h programme timetable + "Now Playing" live progress + "Next Up" + Full interactive Programme Catalogue Bottom Sheet |
| **Multitasking** | Seamless Picture-in-Picture (PiP) on swipe up/home gesture |
| **Offline DVR** | AES-128/CTR encrypted timeshifting & local recording with 2-hour hard auto-purge |

---

## 🏗️ Architectural Guardrails

### 1. Pure Native Kotlin + AndroidX Leanback + Media3
- Strictly **BANNED**: Flutter (30MB+ baseline runtime bloat), React Native, WebViews, Jetpack Compose for TV.
- Standard Android View hierarchy with `PlayerView` and lightweight custom `RecyclerView`.

### 2. Aggressive Media3 Buffer Clamping (`PlayerEngine.kt`)
Default ExoPlayer buffers up to 50 seconds of video (~50MB heap), triggering Android's Low Memory Killer (LMK). LiteIPTV clamps buffers strictly:
```kotlin
val loadControl = DefaultLoadControl.Builder()
    .setBufferDurationsMs(
        minBufferMs = 2500,                    // 2.5 seconds
        maxBufferMs = 5000,                    // 5.0 seconds
        bufferForPlaybackMs = 1500,            // 1.5 seconds
        bufferForPlaybackAfterRebufferMs = 2500
    )
    .setPrioritizeTimeOverSizeThresholds(true)
    .setBackBuffer(0, false)                   // 0 back-buffer drops played frames instantly
    .build()
```
- Sub-800ms instant channel zapping.
- Video buffer clamped to ~4–8 MB in RAM.

### 3. Direct Hardware SurfaceView Overlay
- Configured with `app:surface_type="surface_view"`.
- Bypasses TextureView OpenGL texture copies, rendering video straight to MediaTek hardware overlay plane and saving ~15MB GPU/CPU RAM.

### 4. 720p Native Track Clamping
- `DefaultTrackSelector` clamps max video resolution to `1280x720` (`setMaxVideoSize(1280, 720)`).
- Prevents adaptive HLS master playlists from switching to heavy 1080p60/4K renditions that would choke the Cortex-A53 CPU and Mali-470 GPU.

### 5. Curated Favorites Bank & Streaming Whitelist Filter
- Bundles 2,800+ globally curated, verified channels in `assets/channels.json` with dynamic linguistic filtering (`🇮🇳 Hindi`, `🌍 English`, `💬 Subtitled`, `🌟 All`).

### 6. 4-Tier Stream Auto-Healing & Cloudflare Edge Shield
- **Cascade Recovery**: Automatically attempts `Direct Primary` -> `Direct Backups` -> `Edge Proxy Primary` -> `Edge Proxy Backups`.
- **Cloudflare Edge Proxy**: Deployed at `vibetv-backend.riyasaksena502.workers.dev` with residential IP geo-spoofing (`X-Forwarded-For`, `CF-Connecting-IP`), origin synthesis, and unroutable port guards.
- **Graceful Unrecoverable UI**: Displays a clean glass overlay with single-tap `[NEXT CHANNEL]` zap if a feed is genuinely discontinued at source.

### 7. Encrypted Live TV Timeshifting & 2-Hour Auto-Purge DVR Engine
- **Zero-Plaintext Video Vault**: All timeshift chunks and recordings are encrypted on disk with AES-128/CTR (`AES/CTR/NoPadding`). External media players or file extractors cannot play the stored files.
- **On-Demand Timeshifting**: Activated on Pause. Media3's `EncryptedMediaDataSource` decrypts streams directly in-memory, allowing instant resume from behind-live without jumping to live edge.
- **20-Min Rolling Eviction**: Oldest cached segments are pruned automatically to cap disk buffer usage to $\le 200$ MB.
- **2-Hour Hard TTL Auto-Purge**: Background janitor permanently purges expired DVR recordings after 2 hours.
- *Detailed Architecture & Math*: See **[docs/TIMESHIFT_AND_DVR_ENGINE.md](docs/TIMESHIFT_AND_DVR_ENGINE.md)**.

### 8. Production 24-Hour Micro-EPG & Programme Guide Engine
- **Authentic Real-Time JioTV 24h Programme Schedules**: Built-in direct client query engine (`fetchJioChannelCatalogue`) pulls official 24-hour schedules straight from the JioTV CDN (`jiotv.data.cdn.jio.com`) with zero caching lag, synchronizing Home screen channel cards, Player HUD banners, and the 24-hour TV Guide bottom sheet into a single source of truth.
- **Player HUD Logo Badge & Visual Stream Verification**: The player HUD displays the authentic channel logo directly adjacent to the channel name, eliminating stream/metadata ambiguity.
- **Interactive 24-Hour TV Guide Programme Catalogue**: Tapping the calendar button (`@drawable/ic_calendar_guide`) in the Player HUD (`btnTvGuide`) or Home header (`ivHomeTvGuide`), or long-pressing any channel card, opens the interactive `EpgCatalogueBottomSheet`.
- **Full Timetable Features**: Switch between channels via top tabs, view full program descriptions and duration pills, see real-time `● LIVE NOW` highlights with live progress bars, and benefit from smooth auto-scroll to the current broadcast.
- **Dual-Source Zero-Latency Fetching**: Direct JioTV API integration on device with automatic edge fallback via Cloudflare Worker (`/v1/epg/catalogue`) and bundled asset `epg_lineups.json` for resilient offline operation.
- *Detailed Architecture & Schedules*: See **[docs/7_ELITE_KNOWLEDGE_CHANNELS_AND_24H_EPG.md](docs/7_ELITE_KNOWLEDGE_CHANNELS_AND_24H_EPG.md)**.

### 9. High-Fidelity Subtitle & Translation Engine
- **Media3 Native Demuxing**: Full hardware-composited demuxing for WebVTT, CEA-608, CEA-708, and TTML with custom high-contrast typography and drop shadows.
- **On-Device Neural Audio Translation**: Real-time 16kHz PCM audio tap via `TeeAudioProcessor`, RMS Voice Activity Detection (VAD) gating, and Google ML Kit On-Device Translation (`com.google.mlkit:translate`) offline models for Japanese (Tokyo MX, TV Tokyo) and Italian (Rai Italia) feeds.
- *Master Architecture Specification*: See **[docs/ARCHITECTURE_EPG_AND_SUBTITLES.md](docs/ARCHITECTURE_EPG_AND_SUBTITLES.md)**.

---

## 🎮 Set-Top Box (DTH) Remote Control Experience

LiteIPTV mimics the immediate, frictionless experience of a traditional Tata Play / Airtel Digital TV set-top box:

```
[ TV Powered On / App Launched ]
              │
              ▼
   ┌──────────────────────────────────────────────┐
   │  Boot directly to fullscreen live playback   │
   │      (Resumes last tuned channel)            │
   └──────────────────────────────────────────────┘
              │
    ┌─────────┴─────────┬───────────────────┐
    ▼                   ▼                   ▼
[DPAD UP / DOWN]   [DPAD CENTER / OK]    [BACK BUTTON]
    │                   │                   │
    ▼                   ▼                   ▼
Instant Zapping     Toggle Translucent      If Drawer Open:
(3s HUD Banner)     Channel Drawer          Dismiss Drawer.
                    (D-Pad Navigation)      If Drawer Closed:
                                            "Press Back again to exit"
```

- **Numeric Keypad (0–9)**: Direct channel number jumping for remotes with numeric keys.

---

---

## 📺 Curated 13 Elite Knowledge & Infotainment Channels (Locked & Verified Lineup)

VibeTV Mobile features a laser-focused, verified, bloat-free catalog of **13 Elite Infotainment, Documentary & Lifestyle Channels** configured for Android 15 smartphones:

| # | Channel Name | Category | Origin | Audio Lang | Target Stream | Subtitles | Stream Infrastructure |
|---|---|---|:---:|:---:|:---:|:---:|---|
| **127** | **National Geographic Wild HD** *(Priority #1)* | Wildlife & Nature | 🇮🇳 IN | Hindi (`hin`) | India (IN) | — | 1080p H.264 Tata Play DTH Relay (`103.151.60.162:2122`) Multi-Track (`hin` mp2, `eng` eac3) |
| **125** | **National Geographic HD** | Science & Exploration | 🇮🇳 IN | Hindi (`hin`) | India (IN) | — | 1080p H.264 Tata Play DTH Relay (`103.151.60.162:2122`) Multi-Track (`hin` mp2, `eng` eac3) |
| **480** | **Sony BBC Earth HD** | Nature & Science | 🇮🇳 IN | Hindi (`hin`) | India (IN) | — | 1080p H.264 SPNI Playout (`103.185.24.134:3001`) |
| **1503** | **Animal Planet HD** | Wildlife & Nature | 🇮🇳 IN | Hindi (`hin`) | India (IN) | — | 1080p H.264 JioTV CDN (`drk6xq0vhn.gpcdn.net`) |
| **844** | **Discovery HD** | Science & Exploration | 🇮🇳 IN | Hindi (`hin`) | India (IN) | — | 1080p H.264 JioTV CDN (`drk6xq0vhn.gpcdn.net`) |
| **279** | **Discovery Science** | Science & Exploration | 🇮🇳 IN | Hindi (`hin`) | India (IN) | — | 1080p H.264 JioTV CDN (`drk6xq0vhn.gpcdn.net`) |
| **158** | **Food Food** | Lifestyle & Food | 🇮🇳 IN | Hindi (`hin`) | India (IN) | — | 1080p H.264 PiShow CDN (`cdn.pishow.tv`) |
| **505** | **GOOD TiMES** | Lifestyle & Food | 🇮🇳 IN | Hindi (`hin`) | India (IN) | — | 1080p H.264 Akamai Live Edge (`akamaized.net`) |
| **506** | **Travelxp** | Travel & Culture | 🇮🇳 IN | Hindi (`hin`) | India (IN) | **Yes** (SUB) | 1080p H.264 Amagi Samsung TV Plus India |
| **121** | **History TV18 HD** | History & Society | 🇮🇳 IN | English (`eng`) | India (IN) | — | 1080p H.264 Amagi Samsung TV Plus India |
| **2282** | **Curiosity NOW** | Knowledge & Discoveries | 🇺🇸 US | English (`eng`) | India (IN) | **Yes** (SUB) | 1080p H.264 Amagi Rakuten FAST US |
| **1506** | **Bloomberg Originals** | AI & Technology | 🇺🇸 US | English (`eng`) | India (IN) | — | 1080p H.264 Bloomberg Global HLS Edge |
| **478** | **RT Documentary** | History & Society | 🇷🇺 RU | English (`eng`) | India (IN) | **Yes** (SUB) | 1080p H.264 RT Global Live DVR Feed |

### 🗄️ Multi-Tier Catalog Architecture
- 📱 **Mobile Active Catalog (`app/src/main/assets/channels.json` & `dist/channels_mobile.json`)**: Curated 13 Elite Channels with `CURRENT_CATALOG_VERSION = 12`.
- ⚡ **Edge Worker Sync (`cloudflare-worker/src/fallback_channels.json`)**: Synchronized and deployed on Cloudflare Workers (`vibetv-backend.riyasaksena502.workers.dev`) with cache key `catalog_rev = 7_elite_curated_v3`.
- 🏛️ **Master Archive (`dist/master_catalog.backup_full.json`)**: Fully indexed international feeds for archival reference.
- 📋 **Detailed 24h Program Schedules**: See **[docs/7_ELITE_KNOWLEDGE_CHANNELS_AND_24H_EPG.md](docs/7_ELITE_KNOWLEDGE_CHANNELS_AND_24H_EPG.md)**.

---

## 🛠️ Building & Deploying

### Prerequisites
- JDK 17 (Microsoft OpenJDK / Eclipse Temurin)
- Android SDK Platform 34 & Build-Tools 34.0.0

### Build Release APK
```powershell
$env:JAVA_HOME = "C:\Users\Suraj\.jdks\jdk-17.0.12+7"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
.\gradlew.bat assembleRelease
```
Output APK: `app/build/outputs/apk/release/app-release.apk` (**4.88 MB**)

### Deploy to TV via Wi-Fi ADB
```powershell
.\deploy_to_tv.ps1
```
Or manually:
```powershell
adb connect 10.70.63.184:5555
adb -s 10.70.63.184:5555 install -r app/build/outputs/apk/release/app-release.apk
adb -s 10.70.63.184:5555 shell am start -n com.naksh.liteiptv/.ui.PlayerActivity
```

### Inspect TV Memory Footprint
```powershell
adb -s 10.70.63.184:5555 shell dumpsys meminfo com.naksh.liteiptv
```

---

## 📄 License
Internal custom build for `naksh-07`. Open-source compatible under Apache 2.0.
