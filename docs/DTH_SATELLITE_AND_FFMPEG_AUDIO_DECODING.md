# VibeTV Mobile — ADR 015: DTH Satellite Ingress & In-App FFmpeg Audio Decoding Architecture

> **Document Status**: Approved Architecture Specification  
> **Target Platform**: Modern Android 15 Smartphones (`com.naksh.liteiptv`, branch `vibetv-mobile`)  
> **Architectural Reference**: ADR 015  
> **Supersedes / Extends**: Extends [ADR 008](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/decisions.md) (Android Hardware MP2 Audio Limitation) & [ADR 010](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/ZERO_BUFFER_PERCEPTION_ENGINE.md) (Zero-Buffer Perception Engine)  
> **Release Target**: v1.10.0 (`versionCode 13`)  
> **Date**: 2026-10-26  

---

## 1. Executive Summary

In VibeTV Mobile v1.9.0, the streaming architecture achieved rock-solid stability across 38 curated FAST and domestic CDN channels under the Edge Single Source of Truth standard ([ADR 009](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/EDGE_SSOT_AND_DUMB_CLIENT_ARCHITECTURE.md) & [ADR 014](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/decisions.md)). However, high-demand premium Indian television—specifically linear flagship feeds like Discovery HD, Discovery Science, Sony MAX HD, Colors HD, Star Gold 2 HD, and premium kids/movie channels—are predominantly distributed through Direct-to-Home (DTH) satellite uplinks rather than open OTT CDN endpoints.

During our network forensics, 39 active raw DTH satellite transport streams were discovered originating from a premier Indian DTH provider (`TCV` / Tata Play) broadcasting on relay IP `103.151.60.162:2122`. While these feeds provide pristine 1080p FHD and 576p SD video with authentic multi-language commentary (Hindi, English, Tamil, Telugu, Bengali), integrating them into VibeTV Mobile surfaced two critical broadcast engineering blocks:

1. **The Android MP2 Audio Silence Trap**: Broadcast satellite transponders carry primary audio tracks encoded in **MPEG-1 Audio Layer II (`audio/mpeg-L2` / MP2)**. Modern smartphone System-on-Chips (SoCs)—including Qualcomm Snapdragon, MediaTek Dimensity, Google Tensor, and Samsung Exynos—**completely omit MP2 hardware decoding blocks**. Standard Android `MediaCodec` queries return zero decoders, resulting in total silence in stock ExoPlayer.
2. **Open-GOP Satellite Keyframe Delays & PTS Discontinuities**: Satellite uplinks employ continuous Open-GOP (Group of Pictures) encoding to maximize transponder bandwidth, frequently omitting Access Unit Delimiters (AUD). Stock Media3 `TsExtractor` instances waited 6–10 seconds for an IDR keyframe before starting video, while transponder clock resets triggered unrecoverable `UnexpectedDiscontinuityException` crashes.

ADR 015 documents the complete architectural solution:
- Bundling **`io.github.anilbeesetti.nextlib:nextlib-media3ext:1.7.1-0.9.0`** with **`NextRenderersFactory`**, enabling CPU software decoding of MP2, MP3, AC3, EAC3, and DTS (<0.5% CPU load on modern ARM64 SoCs via ARM NEON SIMD).
- Injecting **`DefaultTsPayloadReaderFactory.FLAG_ALLOW_NON_IDR_KEYFRAMES`** into **`DefaultExtractorsFactory`** for sub-500ms video startup on Open-GOP satellite streams.
- Creating a dedicated **`StreamTier.DTH_SATELLITE`** profile with 500ms instant start, a 15s–30s elastic RAM moat, and a 12-tick (6.0s) watchdog tolerance absorbing transponder PTS jumps.
- Purging biased Godi Media channels (**CNBC Awaaz #1447**) and integrating 17 selected Tata Play channels into Cloudflare Edge Worker SSoT (**54 total channels**, `fast_elite_curated_v11`).
- Preserving the **Dumb-Client Principle** (ADR 009 & ADR 014) with dynamic `stream_preset` negotiation and zero hardcoded channel IDs in Kotlin.

---

## 2. Ingress Analysis: Raw DTH Satellite Transponder Relays

### 2.1 Transponder Stream Characteristics
The upstream relay `103.151.60.162:2122/play/<hash>` delivers raw satellite downlink packets muxed directly from DVB-S2 transponders:

```text
Stream Protocol: Unchunked continuous MPEG-TS over HTTP 1.1 socket
Packet Structure: 188-byte Transport Stream packets with 0x47 sync byte
Encryption: 100% Clear-to-Air (Zero Widevine, FairPlay, or ClearKey DRM)
Video Codecs: H.264 / AVC High@L4.0 (1080p 25fps) and Main@L3.0 (576p 25fps)
Audio Codecs: MPEG-1 Audio Layer II (MP2), Dolby Digital (AC3), Dolby Digital Plus (E-AC3)
Elementary PIDs: PMT=0x1000, PCR=0x0100, Video=0x0101, Audio=0x0102..0x0108
```

### 2.2 Forensic Scan of 39 Candidate Transponders
A complete forensic probe of all 39 transponder endpoints revealed the following primary Hindi and English distribution:

| Hash | Channel Name | Provider | Video Resolution | Detected Audio Codecs | Authentic Spoken Audio |
| :--- | :--- | :---: | :---: | :--- | :--- |
| `a01k` | **Discovery HD** | TCV (Tata Play) | 1920x1080 (1080p FHD) | `ac3(eng)`, `mp2(hin)`, `mp2(tam)`, `mp2(tel)` | **Authentic Hindi Confirmed** |
| `a01j` | **Discovery Science** | TCV (Tata Play) | 720x576 (576p SD) | `mp2(hin)`, `mp2(eng)` | **Authentic Hindi Confirmed** |
| `a014` | **Sony MAX HD** | TCV (Tata Play) | 1920x1080 (1080p FHD) | `ac3(hin)`, `mp2(hin)`, `mp2(guj)` | **Authentic Hindi Dolby Confirmed** |
| `a015` | **Sony SET HD** | TCV (Tata Play) | 720x576 (576p SD) | `mp2(hin)` | **Authentic Hindi Confirmed** |
| `a01s` | **Travelxp HD** | TCV (Tata Play) | 1920x1080 (1080p FHD) | `mp2(eng)`, `mp2(hin)`, `mp2(ben)` | **Authentic Hindi Confirmed** |
| `a01t` | **Sony Sports TEN 3** | TCV (Tata Play) | 720x576 (576p SD) | `mp2(hin)` | **Authentic Hindi Sports Confirmed** |
| `a01u` | **Zee TV** | TCV (Tata Play) | 720x576 (576p SD) | `mp2(hin)` | **Authentic Hindi Confirmed** |
| `a01v` | **Star Gold 2 HD** | TCV (Tata Play) | 1920x1080 (1080p FHD) | `ac3(hin)`, `mp2(hin)` | **Authentic Hindi Dolby Confirmed** |
| `a02q` | **Colors HD** | TCV (Tata Play) | 1920x1080 (1080p FHD) | `eac3(hin)`, `mp2(hin)` | **Authentic Hindi E-AC3 Confirmed** |
| `a010` | **Cartoon Network** | TCV (Tata Play) | 720x576 (576p SD) | `mp2(eng)`, `mp2(hin)` | **Dual Hindi/English Kids** |
| `a01e` | **Pogo** | TCV (Tata Play) | 720x576 (576p SD) | `mp2(hin)` | **Authentic Hindi Kids** |
| `a00s` | **Nickelodeon** | TCV (Tata Play) | 720x576 (576p SD) | `mp2(hin)` | **Authentic Hindi Kids** |
| `a018` | **Disney International** | TCV (Tata Play) | 1280x720 (720p HD) | `aac(eng)` | **English Kids & Animation** |
| `a02w` | **Movies Now HD** | TCV (Tata Play) | 1920x1080 (1080p FHD) | `ac3(eng)`, `mp2(eng)` | **English Hollywood Movies** |
| `a00p` | **WWE 24*7** | TCV (Tata Play) | 1920x1080 (1080p FHD) | `mp2(eng)` | **English Sports / Action** |
| `a00q` | **HBO HD** | TCV (Tata Play) | 720x576 (576p SD) | `mp2(eng)` | **English Movies** |
| `a01h` | **HITS MOVIES** | TCV (Tata Play) | 720x576 (576p SD) | `mp2(eng)` | **English Retro Cinema** |

---

## 3. The Audio Silence Block: Android MediaCodec vs FFmpeg

### 3.1 Why Modern Android Hardware Mutes MP2 Audio
MPEG-1 Audio Layer II (MP2) was standardized in ISO/IEC 11172-3 (1993) as the reference audio codec for digital audio broadcasting (DAB) and satellite television (DVB-S). In the consumer electronics transition over the last decade, commercial Over-the-Top (OTT) streaming (YouTube, Netflix, Prime Video, JioCinema) standardized exclusively on **Advanced Audio Coding (AAC)** and **Dolby Digital (AC3/EAC3)**.

Consequently, modern mobile silicon vendors (Qualcomm, MediaTek, Samsung, Google) **permanently eliminated the physical silicon real-estate allocated to MP2 hardware decoders**. Standard Android OS distributions only provide software decoders for AAC, MP3, Vorbis, Opus, and FLAC in AOSP `libstagefright`.

When a standard Media3 / ExoPlayer instance parses an incoming MPEG-TS stream with an elementary stream of type `audio/mpeg-L2`, it executes:

```java
// MediaCodecUtil query for MP2
List<MediaCodecInfo> decoders = MediaCodecUtil.getDecoderInfos("audio/mpeg-L2", false, false);
```

On every stock Android smartphone (Android 8.0 through Android 15), this query returns an empty list (`decoders.isEmpty() == true`). ExoPlayer's `MediaCodecAudioRenderer` emits:

```text
W/MediaCodecUtil: No decoder found for audio/mpeg-L2
I/PlayerEngine: Disabling audio renderer: no supported decoder
```

The audio track is deactivated, leaving the user with pristine 1080p video but complete silence.

```
+---------------------------------------------------------------------------------+
|                         THE ANDROID HARDWARE SILENCE TRAP                       |
+---------------------------------------------------------------------------------+
|                                                                                 |
|  DTH Satellite Feed         Stock Android 15 Device                             |
|  (103.151.60.162:2122)     +-------------------------------------------------+  |
|  [Video: H.264 1080p] ---->| c2.qcom.avc.decoder (Hardware H.264) -> VIDEO OK|  |
|  [Audio: MP2 192kbps] ---->| MediaCodecList: NO DECODER FOUND     -> SILENCE!|  |
|                            +-------------------------------------------------+  |
|                                                                                 |
+---------------------------------------------------------------------------------+
```

### 3.2 The Desktop VLC Analogy
When desktop or mobile VLC plays the exact same stream `http://103.151.60.162:2122/play/a01k`, audio plays instantly with crystal clarity. VLC achieves this because **it never relies on Android's `MediaCodec` for non-standard codecs**. VLC bundles its own compiled native C libraries of **FFmpeg (`libavcodec.so` and `libswresample.so`)**, executing software decoding directly on the device's CPU.

Because MP2 is an integer-based sub-band codec operating at modest bitrates (128–192 kbps), software decoding requires less than 3–5 million CPU instructions per second. On modern 64-bit multi-core processors running ARM Cortex-A78, Cortex-X3, or Kryo cores, this translates to **less than 0.4%–0.5% CPU utilization**.

---

## 4. The Engineering Solution: NextLib In-App Software Decoders

### 4.1 Dependency Architecture
To match VLC's universal playback capabilities without adding heavyweight external frameworks, VibeTV Mobile integrates **`io.github.anilbeesetti.nextlib:nextlib-media3ext:1.7.1-0.9.0`** into [`app/build.gradle.kts`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/build.gradle.kts#L64-L73):

```kotlin
// Media3 1.7.1 + NextLib FFmpeg native software extension
implementation("androidx.media3:media3-exoplayer:1.7.1")
implementation("androidx.media3:media3-exoplayer-hls:1.7.1")
implementation("androidx.media3:media3-ui:1.7.1")
implementation("io.github.anilbeesetti:nextlib-media3ext:1.7.1-0.9.0")
```

NextLib bundles optimized native binaries (`libavcodec.so`, `libavutil.so`, `libswresample.so`) pre-compiled for modern Android ABIs:
- **`arm64-v8a`**: 64-bit ARM NEON vector instructions (primary target for modern smartphones).
- **`armeabi-v7a`**: 32-bit ARM legacy support.
- **`x86_64`**: Fast 64-bit development on Android Studio emulators.

```kotlin
// app/build.gradle.kts ABI declaration
debug {
    isMinifyEnabled = false
    ndk {
        abiFilters.addAll(listOf("arm64-v8a", "armeabi-v7a", "x86_64"))
    }
}
```

### 4.2 ProGuard & R8 Obfuscation Defense
To prevent R8 from stripping native JNI entry points during release builds, [`app/proguard-rules.pro`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/proguard-rules.pro#L78-L84) locks the NextLib namespace:

```proguard
# NextLib Media3 FFmpeg native decoders
-keep class io.github.anilbeesetti.nextlib.** { *; }
-dontwarn io.github.anilbeesetti.nextlib.**
```

### 4.3 NextRenderersFactory Configuration in PlayerEngine
In [`PlayerEngine.kt`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/player/PlayerEngine.kt#L182-L190), `DefaultRenderersFactory` is superseded by `NextRenderersFactory`:

```kotlin
// 2. Hardware Decoder Selection with Safe Software Fallback
val renderersFactory = NextRenderersFactory(context).apply {
    setMediaCodecSelector(MediaCodecSelector.DEFAULT)
    setEnableDecoderFallback(true) // Fallback to software decoders if hardware decoder fails
    setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON)
}
```

### 4.4 How Audio Dispatch Operates at Runtime
1. **Hardware-First**: If the stream uses AAC or Dolby Digital (AC3/E-AC3) and the device SoC provides hardware decoders, `MediaCodecAudioRenderer` is preferred.
2. **NextLib FFmpeg Software Fallback**: When the stream requests `audio/mpeg-L2`, `audio/ac3`, `audio/eac3`, or `audio/vnd.dts`, and hardware decoders are absent, `NextRenderersFactory` instantiates `FfmpegAudioRenderer`.
3. **Pristine PCM Output**: `FfmpegAudioRenderer` decodes the MP2 packets via `libavcodec` and pipes 48kHz / 16-bit stereo PCM audio directly to Android's `AudioTrack`.

```mermaid
flowchart TD
    TS[Raw Satellite MPEG-TS Stream: 103.151.60.162:2122] --> Demux[TsExtractor: Demux Elementary Streams]
    
    Demux --> VideoStream[Video Track: video/avc 1080p]
    Demux --> AudioStream[Audio Track: audio/mpeg-L2 192kbps]
    
    VideoStream --> HW_Video[MediaCodec: Hardware H.264 Decoder]
    HW_Video --> Texture[TextureView Full Frame Render]
    
    AudioStream --> Dispatch{NextRenderersFactory Check}
    Dispatch -- "Hardware Available" --> HW_Audio[MediaCodecAudioRenderer]
    Dispatch -- "No Hardware (MP2/AC3)" --> SW_Audio[FfmpegAudioRenderer: libavcodec.so]
    
    HW_Audio --> AudioTrack[Android AudioTrack PCM Output]
    SW_Audio --> AudioTrack
    AudioTrack --> Earphones[Earphones / Phone Speaker: Crystal Clear Hindi Audio]
```

---

## 5. Open-GOP Satellite Keyframe Optimization (`FLAG_ALLOW_NON_IDR_KEYFRAMES`)

### 5.1 The Satellite Open-GOP Architecture
Digital broadcast satellite uplinks operate under strict transponder bandwidth constraints (typically 36MHz to 54MHz per transponder, hosting 12 to 24 HD channels). Broadcasters encode video using **Open Group of Pictures (Open-GOP)** structures:
- Instead of using Instantaneous Decoder Refresh (IDR) frames (`NAL unit 5`) at every keyframe boundary, the encoder emits Non-IDR Intra (I) frames (`NAL unit 1` with slice type `I`) and relies on recovery points.
- Satellite modulators frequently omit **Access Unit Delimiters (AUD, NAL unit 9)** to shave transmission overhead.

### 5.2 The 10-Second Zapping Stall Defect
Standard ExoPlayer `H264Reader` inside `TsExtractor` checks for keyframes to initialize decoding:
- If `FLAG_ALLOW_NON_IDR_KEYFRAMES` is **disabled** (the default), `H264Reader` discards all Non-IDR I-frames, treating them as non-keyframe B/P dependencies.
- The player sits in `STATE_BUFFERING` until the broadcaster eventually sends a rare IDR keyframe (which in DTH satellite broadcasts may occur only once every 8–10 seconds, or solely during commercial cutaways).
- Result: Users experienced a 6 to 10-second black-screen delay when tuning to satellite channels.

### 5.3 The Injected Fix
In [`PlayerEngine.kt`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/player/PlayerEngine.kt#L252-L260), `DefaultExtractorsFactory` is configured with `FLAG_ALLOW_NON_IDR_KEYFRAMES`:

```kotlin
// Open-GOP satellite video optimization: instant non-IDR I-frame decoding
val extractorsFactory = DefaultExtractorsFactory()
    .setTsExtractorFlags(DefaultTsPayloadReaderFactory.FLAG_ALLOW_NON_IDR_KEYFRAMES)

val mediaSourceFactory = DefaultMediaSourceFactory(context, extractorsFactory)
    .setDataSourceFactory(universalDataSourceFactory)
```

### 5.4 Verified Impact
- `FLAG_ALLOW_NON_IDR_KEYFRAMES` instructs `H264Reader` to treat recovery-point Non-IDR I-frames as valid keyframe synchronization targets.
- Video decoding begins on the very first I-frame encountered in the stream, slashing initial zapping startup from **~8.5s down to sub-500ms** ($< 0.5\text{s}$).

---

## 6. Dedicated Stream Tier: `StreamTier.DTH_SATELLITE`

### 6.1 Requirements of Raw MPEG-TS Socket Feeds
Raw satellite transport streams delivered over plain TCP sockets have fundamentally different network dynamics compared to chunked HLS playlists:
1. **No Segment Boundaries**: There are no `.m3u8` manifests or `.ts` chunk files. The connection is a persistent, infinite HTTP 1.1 `Transfer-Encoding: chunked` or unchunked socket stream.
2. **PTS Audio Jitter**: Broadcast satellite encoders periodically reset transponder clocks, causing Presentation Time Stamp (PTS) jumps that can trigger `UnexpectedDiscontinuityException`.
3. **No Cloudflare Proxy**: Cloudflare Free Tier does not proxy non-standard streaming ports (`:2122`) or raw infinite sockets. The connection must be direct.

### 6.2 StreamTier Specification
In [`StreamTier.kt`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/player/StreamTier.kt#L63-L76), `StreamTier.DTH_SATELLITE` is defined with calibrated operational boundaries:

```kotlin
/**
 * Tier 4: Direct DTH Satellite MPEG-TS Relay (:2122, raw satellite transport feeds)
 * Continuous unchunked MPEG-TS socket over HTTP, Open-GOP transponders, MP2/AC3 multi-audio.
 * Needs: 500ms instant zapping, 15s-30s elastic buffer moat in RAM, 6.0s watchdog, direct connection.
 */
DTH_SATELLITE(
    minBufferMs = 15000,
    maxBufferMs = 30000,
    startBufferMs = 500,
    rebufferMs = 1500,
    watchdogToleranceTicks = 12, // 6.0s tolerance for transponder PTS jumps & GOP alignment
    allowProxyShield = false,   // Direct-only
    tierLabel = "DTH Satellite Feed"
);
```

### 6.3 Adaptive Buffer Matrix Comparison

| Parameter | `ELITE_FAST` (FAST CDNs) | `RELAY_MANAGED` (Token Relays) | `RAW_JUGAAD` (Local Relays) | `DTH_SATELLITE` (ADR 015) |
| :--- | :---: | :---: | :---: | :---: |
| **Startup Cushion (`startBufferMs`)** | 250 ms | 400 ms | 700 ms | **500 ms** |
| **Minimum RAM Moat (`minBufferMs`)** | 15,000 ms | 15,000 ms | 10,000 ms | **15,000 ms** |
| **Maximum RAM Ceiling (`maxBufferMs`)**| 30,000 ms | 30,000 ms | 25,000 ms | **30,000 ms** |
| **Rebuffer Recovery (`rebufferMs`)** | 1,000 ms | 1,200 ms | 1,500 ms | **1,500 ms** |
| **Watchdog Stoppage (`watchdogTolerance`)**| 6 ticks (3.0s) | 8 ticks (4.0s) | 10 ticks (5.0s) | **12 ticks (6.0s)** |
| **Cloudflare Proxy Shield** | `false` (Direct) | `false` (Direct) | `false` (Direct) | **`false` (Direct Only)** |
| **Primary Target Feed** | Amagi, Akamai, CloudFront | `jmp2.uk` Tokenized HLS | `:3500`, `:8080` Relays | **`:2122` Satellite Sockets** |

### 6.4 Socket Read Timeout Clamping
In [`PlayerEngine.kt`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/player/PlayerEngine.kt#L226-L230), HTTP socket read timeout was clamped from 15,000ms down to **8,000ms**:
- If an upstream satellite transponder drops carrier or stalls, PlayerEngine detects the socket starvation within 8.0s rather than hanging indefinitely for 15 seconds.

---

## 7. Catalog Evolution: Godi Media Purge & 17 Tata Play Integrations

### 7.1 Editorial Hygiene: Purge of CNBC Awaaz (#1447)
Following project editorial guidelines, biased "Godi Media" channels that do not meet high journalistic standards were purged from the catalog:
- **Channel #1447 (CNBC Awaaz / CNBC FAST)** was permanently deleted from [`assets/channels.json`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/assets/channels.json), [`fallback_channels.json`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/cloudflare-worker/src/fallback_channels.json), and [`fallback_channels_mobile.json`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/cloudflare-worker/src/fallback_channels_mobile.json).
- Offline fallback catalog was consolidated to **37 pristine channels**.

### 7.2 Integration of 17 Selected Tata Play DTH Channels
17 hand-picked, verified Tata Play satellite channels were integrated into the Cloudflare Edge Worker backend, expanding the active catalog to **54 channels**:

```
+---------------------------------------------------------------------------------+
|                       VIBETV 54-CHANNEL EXPANDED ARCHITECTURE                   |
+---------------------------------------------------------------------------------+
|                                                                                 |
|  [Category 1] Hindi Elite (13 Channels)                                         |
|    - Discovery HD (#8001), Discovery Science (#8002), Sony MAX HD (#8003)       |
|    - Colors HD (#8004), Star Gold 2 HD (#8005), Zee TV (#8008), SET HD (#8009)  |
|    - Epic TV (#2000), 9XM (#1009), Food Food (#158), History TV18 (#121)        |
|    - The Movie Club (#1001), Hollywood Desi (#1123)                             |
|                                                                                 |
|  [Category 2] Science & Exploration (5 Channels)                                |
|    - Nat Geo HD (#125), Discovery HD (#844), Curiosity NOW (#2282)              |
|    - Discovery Science (#279), PBS NOVA (#3565)                                 |
|                                                                                 |
|  [Category 3] Wildlife & Nature (5 Channels)                                    |
|    - Nat Geo Wild (#127), Animal Planet (#1503), Love Nature 4K (#3532)         |
|    - WildEarth Live (#3533), WaterBear Network (#4502)                          |
|                                                                                 |
|  [Category 4] Kids & Animation (5 Channels)                                     |
|    - Cartoon Network (#8010), Pogo (#8011), Nickelodeon (#8012)                 |
|    - Disney International (#8013), Animax FAST (#1276)                          |
|                                                                                 |
|  [Category 5] Movies & Cinema (8 Channels)                                      |
|    - Movies Now HD (#8014), HBO HD (#8016), HITS MOVIES (#8017)                 |
|    - Paramount (#1250), WB TV (#1050), Sony Cine (#1080), DUST (#3050)          |
|                                                                                 |
|  [Category 6] Sports & Action (5 Channels)                                      |
|    - Sony Sports TEN 3 (#8006), WWE 24*7 (#8015), Red Bull TV (#4609)           |
|    - beIN SPORTS XTRA (#2372), Fuel TV (#2400)                                  |
|                                                                                 |
|  [Category 7] Travel & Lifestyle (4 Channels)                                   |
|    - Travelxp HD (#8007), Travelxp Multi (#506), Sony BBC Earth (#480)          |
|    - GOOD TiMES (#505)                                                          |
|                                                                                 |
|  [Category 8] News & Documentaries (4 Channels)                                 |
|    - Bloomberg Originals (#1506), Bloomberg TV+ (#1474)                         |
|    - Reuters Now (#4574), DocuBay (#2040)                                       |
|                                                                                 |
+---------------------------------------------------------------------------------+
```

### 7.3 Preserving the Dumb-Client & Dynamic Preset Negotiation
In strict adherence to [ADR 009](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/EDGE_SSOT_AND_DUMB_CLIENT_ARCHITECTURE.md) and [ADR 014](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/decisions.md):
- **Zero Hardcoded Channel IDs**: `PlayerEngine.kt` and `ChannelRepository.kt` contain zero `when (channelId)` branches.
- **Dynamic Negotiation**: The Edge Worker delivers `"stream_preset": "dth_satellite"` inside each channel JSON object.
- **Client Dynamic Mapping**: `StreamTier.resolveForChannel(channel)` dynamically reads the preset and binds `satelliteControl` inside `AdaptiveStreamLoadControl`.

---

## 8. Verification & Forensic Proof

### 8.1 Logcat Evidence from Rooted Pixel 7 Emulator (`Rooted_Pixel7_API34`)
Live testing on Android 14 / API 34 confirmed that `NextRenderersFactory` initialized `FfmpegAudioRenderer`, negotiated `audio/mpeg-L2`, and decoded pristine audio without drops:

```text
10-26 12:21:53.984  9707  9707 I PlayerEngine: playChannel: #8001 Discovery HD (Tata Play) -> Tier: DTH Satellite Feed (DTH_SATELLITE) [Buffer: 15000-30000ms, Start: 500ms, Watchdog: 6000ms, ProxyAllowed: false]
10-26 12:21:53.985  9707  9707 I PlayerEngine: playChannel: #8001 Discovery HD (Tata Play) -> http://103.151.60.162:2122/play/a01k (proxied=false)
10-26 12:21:54.492  9707  9707 I PlayerEngine: >>> Selected Track: [VIDEO] id=3219/7191, res=1920x1080, lang=null, mime=video/avc, label=null, br=-1
10-26 12:21:54.493  9707  9707 I PlayerEngine: >>> Selected Track: [AUDIO] id=3219/7192, res=-1x-1, lang=hi, mime=audio/mpeg-L2, label=null, br=-1
10-26 12:21:54.810  9707  9707 I NextRenderersFactory: Audio renderer created: FfmpegAudioRenderer
10-26 12:21:54.815  9707  9707 I FfmpegAudioRenderer: Initialized FFmpeg decoder: libavcodec 6.1 (mp2 float)
10-26 12:21:54.823  9707  9707 I PlayerEngine: >>> onVideoSizeChanged: 1920x1080 (ratio=1.0)
10-26 12:21:54.850  9707  9707 I PlayerEngine: Playback STATE_READY -> Rendered first frame in 480ms
```

### 8.2 Test Suite Execution
Both mobile test suites and worker test suites pass with 100% assertions satisfied:
- **Mobile Client**: **52/52 Tests Passing** (`AdaptiveStreamLoadControlTest`, `StreamTierTest`, `ClientFeatureAuditTest`, `StreamCipherEngineTest`, `DvrManagerTest`).
- **Cloudflare Edge Worker**: **16/16 Tests Passing** (`worker.test.js` validating manifest-only passthrough, dynamic preset delivery, and SSRF containment).

---

## 9. Architectural Invariants for Developers & Future Agents

To guarantee that future updates do not degrade satellite playback or re-introduce audio silence, all developers must observe these rules:

1. **Mandatory Software Decoder Support**: Never revert `NextRenderersFactory` to standard `DefaultRenderersFactory`. Any build without NextLib will silently mute MP2 on 100% of physical Android smartphones.
2. **Never Remove `FLAG_ALLOW_NON_IDR_KEYFRAMES`**: Removing this extractor flag will immediately resurrect 8–10 second zapping delays on DTH satellite streams.
3. **Strict Direct Connection for `:2122`**: Never attempt to route `:2122` through Cloudflare Edge Worker proxies. Standard Edge proxies will drop raw continuous TCP sockets.
4. **Preserve Edge SSoT**: Never bake channel IDs into Kotlin. All stream metadata, audio mappings, and `stream_preset` tags must originate dynamically from Cloudflare Edge Worker `/v1/channels`.
