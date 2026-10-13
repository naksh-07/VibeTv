# VibeTv 📺📱⚡

> **Ultra-Lean, Zero-Bloat Native IPTV Player for Android TV & Mobile**

### 📥 Direct APK Downloads
- 📱 **[VibeTv Mobile v1.0 (release/VibeTv-Mobile-v1.0.apk)](release/VibeTv-Mobile-v1.0.apk)** — **4.14 MB** (Android 8.0+, Touch Gestures, PiP, Sub-ms Search, 4-Tier Auto-Healing, Encrypted Timeshift & DVR)
- 📺 **[VibeTv TV v1.0 (release/VibeTv-TV-v1.0.apk)](release/VibeTv-TV-v1.0.apk)** — **6.61 MB** (Android TV / 1GB RAM Clamped, DTH Remote Zapping, Timeshifting & DVR)

---

## 🎯 Target Hardware Specifications & Invariants

| Attribute | Specification |
| :--- | :--- |
| **Target Device** | Realme Smart TV / Changhong AI PONT (Model: DVB91RM, Board: `ikebukuro`) |
| **SoC** | MediaTek m5621 (Quad-Core ARM Cortex-A53) |
| **CPU Architecture** | Strictly 32-bit `armeabi-v7a` (`ndk.abiFilters 'armeabi-v7a'`) |
| **System Memory** | 1 GB Physical RAM (~900 MB usable, ~270 MB free) |
| **Target App RAM** | **< 35–40 MB Total PSS** during live playback |
| **GPU** | ARM Mali-470 MP (OpenGL ES 2.0 only; zero GPU blur/heavy shaders) |
| **Screen Resolution** | 1280x720 (720p HD Ready, Density 213) |
| **Operating System** | Android 9 (Pie, API Level 28) |
| **Input System** | 100% Android TV D-Pad Remote (`UP`, `DOWN`, `LEFT`, `RIGHT`, `CENTER`, `BACK`) |
| **Deployment** | ADB over Wi-Fi (`10.70.63.184:5555`) |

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

## 📺 Curated Channel Lineup

| # | Channel Name | Category | Resolution |
| :-: | :--- | :--- | :-: |
| **01** | Animax Asia India | Animation | 1080p |
| **02** | DD National HD | National | 1080p |
| **03** | DD Kisan | Infotainment | 1080p |
| **04** | DD Sports | Sports | 720p / 1080p |
| **05** | Gyandarshan | Education | 720p |
| **06** | Food Food | Lifestyle | 576p |
| **07** | History TV18 HD | Documentary | 1080p |
| **08** | Sony BBC Earth HD | Documentary | 1080p |
| **09** | National Geographic HD | Documentary | 1080p |
| **10** | National Geographic Wild HD | Documentary | 1080p |
| **11** | INFAST | Lifestyle | 1080p |
| **12** | INWILD | Documentary | 1080p |
| **13** | InWonder | Science | 1080p |
| **14** | Travelxp HD | Travel | 1080p |
| **15** | NDTV Good Times | Lifestyle | 1080p |
| **16** | Zee Comedy Nation | Entertainment | 1080p |
| **17** | The Pet Collective India | Entertainment | 1080p |
| **18** | WeatherSpy (India) | Infotainment | 1080p |
| **19** | MediBizTV | Education | 720p |
| **20** | TV BRICS English | General | 1080p |
| **21** | Aaj Tak HD | News | 1080p |
| **22** | ABP News | News | 1080p |
| **23** | India TV | News | 720p |
| **24** | 9X Jalwa | Music | 1080p |
| **25** | B4U Music | Music | 1080p |
| **26** | Mastiii | Music | 576p |
| **27** | Sansad TV 1 HD | Legislative | 1080p |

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
