# LiteIPTV — Workspace Invariants & Operating Protocol

Inherits from global `C:\Users\Suraj\.gemini\config\AGENTS.md`.

## 1. Project Identification
- **Canonical Project ID**: proj-liteiptv
- **Application Name**: LiteIPTV
- **Package Name**: `com.naksh.liteiptv`
- **Repo Directory**: `c:\Users\Suraj\Documents\antigravity\valiant-bell`

## 2. Target Hardware & Platform Invariants (Strict Constraints)
- **Target Device**: Realme Smart TV / Changhong AI PONT (Model: DVB91RM, Board: `ikebukuro`).
- **SoC**: MediaTek m5621 (Quad-Core ARM Cortex-A53).
- **Architecture**: Strictly 32-bit `armeabi-v7a` ONLY. `ndk.abiFilters 'armeabi-v7a'` is mandatory. No 64-bit bloat.
- **System Memory**: 1 GB Physical RAM (~900 MB usable). Target App PSS RAM budget is **< 35-40 MB total** during live 1080p/720p HLS playback.
- **GPU**: ARM Mali-470 MP (OpenGL ES 2.0 only, NO OpenGL ES 3.0 or Vulkan). Flat 2D rendering only; no GPU blurs, complex shaders, or overdraw.
- **Display Resolution**: 1280x720 (720p HD Ready, Density 213).
- **Target OS**: Android 9 (Pie, API Level 28), Kernel 4.9.118+.
- **Input System**: 100% Android TV D-Pad Remote (`DPAD_UP`, `DPAD_DOWN`, `DPAD_LEFT`, `DPAD_RIGHT`, `DPAD_CENTER`, `BACK`). Zero touch input assumptions.
- **Deployment Endpoint**: `10.70.63.184:5555` via ADB over Wi-Fi.

## 3. Architecture & Anti-Bloat Guardrails
1. **Pure Native Kotlin**:
   - AndroidX Leanback + AndroidX Media3 / ExoPlayer 1.3.1.
   - Strictly BANNED: Flutter, React Native, WebView, Compose for TV (Compose runtime and compiler bloat memory on 1GB RAM Android 9 devices).
2. **ExoPlayer Low-Memory Buffer Clamp**:
   - `DefaultLoadControl` configured with:
     - `minBufferMs = 2500` (2.5 seconds)
     - `maxBufferMs = 5000` (5.0 seconds)
     - `bufferForPlaybackMs = 1500`
     - `bufferForPlaybackAfterRebufferMs = 2500`
   - Fast zapping (< 800ms) with minimal heap usage.
3. **Hardware Video Decoding**:
   - Hardware AVC (`OMX.MTK.VIDEO.DECODER.AVC` / H.264) prioritized via `MediaCodecSelector.DEFAULT`. Disable software decoder fallback.
4. **Zero EPG / XMLTV Scraping**:
   - Never load or parse massive XMLTV files or multi-megabyte SQLite databases into memory.
   - Channels defined cleanly in `assets/channels.json` (20-50 curated FTA channels).
5. **Set-Top Box (DTH) User Experience**:
   - Boot directly to fullscreen playback of the last played channel.
   - `DPAD_UP` / `DPAD_DOWN`: Instant channel zapping with 3-second lightweight HUD banner.
   - `DPAD_CENTER` / `OK`: Minimal translucent channel drawer.
   - `BACK`: Close drawer if open, else exit confirmation toast ("Press Back again to exit").
