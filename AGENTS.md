# VibeTV Mobile — Workspace Invariants & Operating Protocol

Inherits from global `C:\Users\Suraj\.gemini\config\AGENTS.md`.

## 1. Project Identification
- **Canonical Project ID**: proj-liteiptv
- **Application Name**: VibeTV Mobile (formerly LiteIPTV)
- **Package Name**: `com.naksh.liteiptv`
- **Repo Directory**: `c:\Users\Suraj\Documents\Antigravity\vibeTv`
- **Active Branch**: `feat/mobile-v252-pc-fixes` (remote tracking branches: `master`, `vibetv-mobile`)

## 🚨 MANDATORY AGENT DIRECTIVE: TV APP IS COMPLETE & PERMANENTLY FROZEN
- **TV Status**: The Android TV app is 100% COMPLETE, STABLE, TESTED ON HARDWARE, AND SHIPPED (`release/VibeTv-TV-v1.0.apk`).
- **STRICT AGENT BAN**: NO AGENT IS EVER ALLOWED TO REVERT, REFACTOR, DISCUSS, OR BRING BACK TV CONSTRAINTS (No D-Pad remote logic, no 32-bit armeabi-v7a clamps, no 1GB RAM budget lecturing, no Leanback modifications).

## 🚨 MANDATORY AGENT DIRECTIVE: MOBILE APP IS COMPLETE & PERMANENTLY STABLE
- **Mobile Status**: VibeTV Mobile is actively maintained at **`v2.5.2` (`versionCode = 29`, `compileSdk/targetSdk = 35`, `minSdk = 26`)**. See [ANDROID_PLAYBACK_AND_RELEASE_GUARDRAILS.md](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/docs/ANDROID_PLAYBACK_AND_RELEASE_GUARDRAILS.md) and [AUDIT_REMEDIATION_V2_5_3.md](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/docs/AUDIT_REMEDIATION_V2_5_3.md).
- **Production Invariants & Guarantees**:
  - Sub-400ms startup zapping with elastic live cushion (`15s-30s`), capped live-window/watchdog retries, and 10 s sustained `STATE_READY` before resetting error counts.
  - Broadpeak HLS multi-audio group demotion defense ([ADR 012](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/docs/HLS_MULTI_AUDIO_AND_STRIDE_PROTECTION.md)).
  - Transponder PID normalization: Dual-audio feeds mapped to authentic spoken languages (e.g. Travelxp `#506` and Sony BBC Earth `#480`).
  - Origin AES-128-CBC decryption and AES-128-CTR re-encryption in DVR Vault (`DvrManager`), with Android Keystore AES-GCM key wrapping (`StreamCipherEngine`) and post-redirect `finalUrl` preservation (`HlsManifestUtils`).
  - Android 15 `DvrRecordingService` (`dataSync` FGS with bounded `onTimeout()` + null-action foreground handling) and `AudioOnlyPlaybackService` (`mediaPlayback` FGS).
  - Fail-fast release signing (`keystore.properties` or `RELEASE_*` env vars — zero silent debug fallback) + strict release Lint (`UnsafeOptInUsageError` suppressed only).
  - **79/79** Android unit tests, **29/29** Cloudflare Worker tests, **0** `lintMobileDebug` errors, and `compileTvDebugKotlin` green (25 TV-only files isolated in `app/src/tv/`).

## 2. Target Platform: Modern Android 15 Smartphones
- **Target OS**: Android 8.0 Oreo up to Android 15 (Vanilla Android, OneUI, OxygenOS, HyperOS, Pixel).
- **Architecture**: Modern 64-bit (`arm64-v8a`) + universal (`armeabi-v7a`, `x86_64`).
- **Form Factors**: Modern smartphones (tall aspect ratios 19.5:9, 20:9, punch-holes, dynamic island/camera cutouts, foldable fold/unfold).
- **Input System**: 100% Touch-First UX (Vertical swipe gestures for volume/brightness, double-tap seek, pinch-to-zoom aspect ratios, floating PiP, dynamic bottom sheets).
- **Core Mobile Activities**:
  - `HomeActivity`: Modern discovery hub with Linguistic Pillar selector (`Hindi`, `English`, `Subtitled`, `All`), dynamic category chips, instant live search, and resume cards.
  - `MobilePlayerActivity`: Touch gesture overlay, PiP (Picture-in-Picture), timeshifting/DVR HUD, subtitle switcher, and audio track selector.

## 3. Architecture & Performance Guardrails
1. **Pure Native Kotlin**: AndroidX AppCompat + Media3 / ExoPlayer `1.7.1` + `nextlib-media3ext:1.7.1-0.9.0` + `sherpa-onnx-2.0.4.aar` (local gitignored) + Material 3 + Coil. Zero heavy cross-platform frameworks.
2. **Ultra-Fast Stream Startup**:
   - Elastic buffering via `AdaptiveStreamLoadControl` + `StreamTier` (`ELITE_FAST`, `RELAY_MANAGED`, `RAW_JUGAAD`, `DTH_SATELLITE`).
   - Desktop Chrome User-Agent header bypass (`NetworkConfig.USER_AGENT`).
3. **Curated Catalog & Micro-EPG**:
   - Canonical curated catalog aligned to **35 channels** across all 6 JSON sources (`assets/channels.json`, `dist/*`, `cloudflare-worker/src/fallback_channels*.json`).
   - No monolithic XMLTV parsing on client. Micro-EPG fetched from Cloudflare Edge backend (`/v1/epg/now-next`) as ultra-lightweight JSON (~35KB).
4. **Encrypted Timeshifting & DVR**:
   - AES-128/CTR on-the-fly encryption on disk (`StreamCipherEngine`, Keystore AES-GCM wrapped). Zero plaintext video cache.
   - 15-minute rolling sliding window timeshift (`maxBufferDurationSec = 900.0`); 2-hour hard TTL auto-purge on quick recordings.
5. **Universal Subtitles & On-Device Captions**:
   - Media3 CC auto-selection for embedded streams.
   - On-device offline captions via `sherpa-onnx-2.0.4.aar` (Parakeet TDT v2 gated on 64-bit ABI + ≥1.2 GB free RAM, Zipformer `FAST` fallback).
