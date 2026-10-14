# VibeTV Mobile 📱⚡

> **Next-Gen, Zero-Bloat Native IPTV Player Built for Android 15 Smartphones**

### 📥 Downloads
- 📱 **[VibeTv Mobile v1.3.0 (release/VibeTv-Mobile-v1.0.apk)](release/VibeTv-Mobile-v1.0.apk)** — **67.2 MB** (Active Development: Android 8.0 to Android 15, Touch Gestures, PiP, Native Subtitles, Live Caption Integration, Canonical Micro-EPG, Encrypted Timeshift & DVR)
- 📺 **[VibeTv TV v1.0 (release/VibeTv-TV-v1.0.apk)](release/VibeTv-TV-v1.0.apk)** — **6.48 MB** (✅ **Completed & Frozen**: Android TV 9+ / D-Pad Remote DTH Edition)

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
| **Micro-EPG** | Canonical 114-channel "Now Playing" progress bars + "Next Up" preview powered by 35KB Edge Worker API |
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

### 8. Universal 114-Channel Micro-EPG Engine
- **Multi-Upstream Edge Aggregation**: Cloudflare Worker aggregates real-time schedules across all 114 channels from 6 upstream sources (JioTV CDN, Pluto TV API, Samsung TV Plus/Amagi, EPGShare, Syoboi/NHK Japan, and Rai Italy).
- **Consolidated ~31.9 KB Edge Payload**: Caches a single Brotli-compressed JSON payload in Cloudflare KV with Stale-While-Revalidate and 1500ms circuit breakers. Zero channels are omitted during upstream outages.
- **Zero-Network Mathematical Progress Interpolation**: Android client Room database + 1-second Choreographer ticker computes progress percentages and countdown timers locally with zero battery drain and complete offline survival.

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

## 📺 Universal Elite Channel Lineup (114 Handpicked Channels)

VibeTv features a handpicked, verified, bloat-free catalog of **114 Universal Elite Channels** spanning 8 curated categories:

| Category | Count | Key Featured Channels |
| :--- | :---: | :--- |
| 🎭 **Entertainment** | **29** | Sony SAB HD (TMKOC), Sony TV HD, Colors HD, Zee TV HD, Star Bharat, BBC Drama, BBC Brit, Hell's Kitchen, Mythbusters, Mr Bean, Top Gear, Just for Laughs, Tokyo MX, TV Tokyo, Fuji TV, Nippon TV |
| 🧸 **Kids & Anime** | **16** | Crunchyroll, Naruto (24/7), One Piece (24/7), Hungama TV, Super Hungama, Animax Asia India, Tom & Jerry (24/7), Totally Turtles, Disney Junior, Nick Jr, Disney International |
| 🦁 **Wildlife & Doc** | **14** | Sony BBC Earth HD, Nat Geo Wild HD, Nat Geo HD, Curiosity NOW, Love Nature (NatureTime), Terra Mater WILD, Pluto TV History, Bloomberg Originals, RT Documentary |
| ⚽ **Sports** | **14** | Sony Sports Ten 1 HD (WWE/UCL), Star Sports 2 Hindi HD, Star Sports Select 1 HD, ESPN, Fox Sports 1, F1 Channel (24/7), Cricket Gold (24/7), DD Sports |
| 🎬 **Movies** | **13** | Star Gold HD, Sony Max HD, Zee Cinema HD, Colors Cineplex HD, Star Movies HD, Star Movies Select HD, AMC, Warner TV Asia, USA Network, SYFY |
| 🎵 **Music** | **11** | MTV Biggest Pop, XITE Hits, Deluxe Dance, Music Box 80s, Mastiii, B4U Music, 9X Jalwa, Zoom, YRF Music |
| 📰 **News** | **9** | DW (Deutsche Welle), Bloomberg TV, CNA (Channel NewsAsia), Al Jazeera English, Euronews, ABC News Live, CBS News 24/7, NHK General Tokyo, Weathernews LiVE |
| ✈️ **Lifestyle & Food** | **8** | Travelxp, NDTV Good Times, Tastemade, PBS Travel, NBC LX Home, The Design Network, Superyacht TV |

### 🗄️ Multi-Tier Catalog Architecture
- 📱 **Universal Default (`app/assets/channels.json` & `dist/channels.json`)**: 114 handpicked channels (0 dead, 0 bloat, 0 Godi media, 100% active).
- 📺 **TV Extended Catalog (`dist/channels_tv.json`)**: 403 active channels tailored for Android TV D-Pad navigation.
- 🏛️ **Master Archive (`dist/master_catalog.backup_full.json`)**: 2,435 fully indexed international feeds for archival & future retrieval.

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
