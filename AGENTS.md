# VibeTV Mobile — Workspace Invariants & Operating Protocol

Inherits from global `C:\Users\Suraj\.gemini\config\AGENTS.md`.

## 1. Project Identification
- **Canonical Project ID**: proj-liteiptv
- **Application Name**: VibeTV Mobile (formerly LiteIPTV)
- **Package Name**: `com.naksh.liteiptv`
- **Repo Directory**: `c:\Users\Suraj\Documents\antigravity\valiant-bell`
- **Active Branch**: `vibetv-mobile` (Mobile-First / Mobile-Only Focus)

## 2. Target Platform & Mobile Invariants
- **Target Platform**: Modern Android Smartphones (Android 8.0 Oreo up to Android 15, API 26–35).
- **Architecture**: 64-bit primary (`arm64-v8a`) + universal (`armeabi-v7a`, `x86_64`).
- **Input System**: 100% Touch-First UX (Vertical swipe for brightness/volume, double-tap seek, pinch-to-zoom/aspect ratio, bottom sheets, search filter).
- **Core Activities**:
  - `HomeActivity`: Mobile discovery hub with Linguistic Pillar selector (`Hindi`, `English`, `Subtitled`, `All`), dynamic category chips, instant live search, and resume cards.
  - `MobilePlayerActivity`: Touch gesture overlay, PiP (Picture-in-Picture), timeshifting/DVR HUD, subtitle switcher, and audio track selector.
- **TV Platform Status**: TV code and flavors are frozen/deprioritized. All active development is strictly focused on VibeTV Mobile.

## 3. Architecture & Performance Guardrails
1. **Pure Native Kotlin**: AndroidX AppCompat + Media3 / ExoPlayer 1.3.1 + Material 3 + Coil. Zero heavy cross-platform frameworks.
2. **Ultra-Fast Stream Startup**:
   - `minBufferMs = 1500`, `maxBufferMs = 3500`, `bufferForPlaybackMs = 350` for sub-400ms zapping.
   - Desktop Chrome User-Agent header bypass (`NetworkConfig.USER_AGENT`).
3. **Curated Catalog & Micro-EPG**:
   - Catalog strictly locked to **114 Universal Elite Channels** across 8 categories.
   - No monolithic XMLTV parsing on client. Micro-EPG fetched from Cloudflare Edge backend (`/v1/epg/now-next`) as ultra-lightweight JSON (~35KB).
4. **Encrypted Timeshifting & DVR**:
   - AES-128/CTR on-the-fly encryption on disk (`StreamCipherEngine`). Zero plaintext video cache.
   - 20-minute rolling sliding window timeshift; 2-hour hard TTL auto-purge on user recordings.
5. **Universal Subtitles**:
   - Media3 CC auto-selection for embedded streams.
   - 1-Tap shortcut to Android Live Caption settings for non-English channels.
