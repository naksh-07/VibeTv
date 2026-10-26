# VibeTV Mobile — Workspace Invariants & Operating Protocol

Inherits from global `C:\Users\Suraj\.gemini\config\AGENTS.md`.

## 1. Project Identification
- **Canonical Project ID**: proj-liteiptv
- **Application Name**: VibeTV Mobile (formerly LiteIPTV)
- **Package Name**: `com.naksh.liteiptv`
- **Repo Directory**: `c:\Users\Suraj\Documents\antigravity\valiant-bell`
- **Active Branch**: `vibetv-mobile` (Mobile-Only Focus)

## 🚨 MANDATORY AGENT DIRECTIVE: TV APP IS COMPLETE & PERMANENTLY FROZEN
- **TV Status**: The Android TV app is 100% COMPLETE, STABLE, TESTED ON HARDWARE, AND SHIPPED (`release/VibeTv-TV-v1.0.apk`).
- **STRICT AGENT BAN**: NO AGENT IS EVER ALLOWED TO REVERT, REFACTOR, DISCUSS, OR BRING BACK TV CONSTRAINTS (No D-Pad remote logic, no 32-bit armeabi-v7a clamps, no 1GB RAM budget lecturing, no Leanback modifications).

## 🚨 MANDATORY AGENT DIRECTIVE: MOBILE APP IS COMPLETE & PERMANENTLY STABLE
- **Mobile Status**: VibeTV Mobile is 100% COMPLETE, FEATURE-FROZEN, ROCK-SOLID, AND SHIPPED (`release/VibeTv-Mobile-v1.10.0.apk`).
- **STRICT AGENT DIRECTIVE**: DO NOT TOUCH, REFACTOR, OR MODIFY THE MOBILE CODEBASE UNLESS SURAJ (`naksh-07`) EXPLICITLY DIRECTS SPECIFIC CHANGES.
- **Production Invariants & Guarantees**:
  - Sub-400ms startup zapping with elastic live cushion (`15s-30s`).
  - Broadpeak HLS multi-audio group demotion defense ([ADR 012](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/HLS_MULTI_AUDIO_AND_STRIDE_PROTECTION.md)).
  - Transponder PID normalization: Dual-audio feeds mapped to authentic spoken languages (e.g. Travelxp `#506` and Sony BBC Earth `#480`).
  - Origin AES-128-CBC decryption and AES-128-CTR re-encryption in DVR Vault (`DvrManager`).
  - Non-blocking glass DVR HUD & dedicated bottom sheet vault (`DvrVaultBottomSheet`).
  - TextureView fit stride corruption defense.
  - 46/46 passing unit tests (`ClientFeatureAuditTest`, `StreamCipherEngineTest`, `TimeshiftRecorderTest`, `DvrManagerTest`).
  - Zero dead channels, zero memory leaks, and full 24h JioTV micro-EPG integration.

## 2. Target Platform: Modern Android 15 Smartphones
- **Target OS**: Android 8.0 Oreo up to Android 15 (Vanilla Android, OneUI, OxygenOS, HyperOS, Pixel).
- **Architecture**: Modern 64-bit (`arm64-v8a`) + universal (`armeabi-v7a`, `x86_64`).
- **Form Factors**: Modern smartphones (tall aspect ratios 19.5:9, 20:9, punch-holes, dynamic island/camera cutouts, foldable fold/unfold).
- **Input System**: 100% Touch-First UX (Vertical swipe gestures for volume/brightness, double-tap seek, pinch-to-zoom aspect ratios, floating PiP, dynamic bottom sheets).
- **Core Mobile Activities**:
  - `HomeActivity`: Modern discovery hub with Linguistic Pillar selector (`Hindi`, `English`, `Subtitled`, `All`), dynamic category chips, instant live search, and resume cards.
  - `MobilePlayerActivity`: Touch gesture overlay, PiP (Picture-in-Picture), timeshifting/DVR HUD, subtitle switcher, and audio track selector.

## 3. Architecture & Performance Guardrails
1. **Pure Native Kotlin**: AndroidX AppCompat + Media3 / ExoPlayer 1.3.1 + Material 3 + Coil. Zero heavy cross-platform frameworks.
2. **Ultra-Fast Stream Startup**:
   - Elastic buffering: `minBufferMs = 15000`, `maxBufferMs = 30000`, `bufferForPlaybackMs = 250` for sub-400ms zapping.
   - Desktop Chrome User-Agent header bypass (`NetworkConfig.USER_AGENT`).
3. **Curated Catalog & Micro-EPG**:
   - Catalog strictly locked to **38 Universal Elite Channels** across 8 categories.
   - No monolithic XMLTV parsing on client. Micro-EPG fetched from Cloudflare Edge backend (`/v1/epg/now-next`) as ultra-lightweight JSON (~35KB).
4. **Encrypted Timeshifting & DVR**:
   - AES-128/CTR on-the-fly encryption on disk (`StreamCipherEngine`). Zero plaintext video cache.
   - 20-minute rolling sliding window timeshift; 2-hour hard TTL auto-purge on user recordings.
5. **Universal Subtitles**:
   - Media3 CC auto-selection for embedded streams.
   - 1-Tap shortcut to Android Live Caption settings for non-English channels.
