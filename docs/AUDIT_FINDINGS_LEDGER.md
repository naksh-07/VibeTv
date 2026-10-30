# VibeTV Mobile — Master Audit Findings & Vulnerability Ledger

**Audited Systems**: Android 15 Mobile Client (`com.naksh.liteiptv`), Cloudflare Worker Edge Backend (`vibetv-backend`)  
**Audit Swarm**: 4 Adversarial Domain Specialists (Concurrency, Android 15 UX, Media3 Streaming, Cloudflare Edge)  
**Total Defects Identified**: 15 P0 (Critical), 24 P1 (Major), 12 P2 (Minor) — 100% Resolved

---

## 1. Executive Heatmap & Priority Matrix

| Category | P0 (Critical Blocker) | P1 (Major Friction/Defect) | P2 (Minor Polish) | Total |
| :--- | :---: | :---: | :---: | :---: |
| **Concurrency & Memory** | 5 | 5 | 4 | **14** |
| **Android 15 UX & Ergonomics** | 3 | 6 | 2 | **11** |
| **Media3 ExoPlayer & Subtitles** | 4 | 6 | 3 | **13** |
| **Cloudflare Edge & EPG Backend** | 1 | 3 | 2 | **6** |
| **Security, Sandbox & Native Decoders** | 2 | 4 | 1 | **7** |
| **Total** | **15** | **24** | **12** | **51** |

---

## 2. P0: Critical Flaws (Must Fix Immediately)

### A. Media & Playback Engine
1. **[P0-MED-01] Codec Allocation Exhaustion on Rapid Zapping**
   - **File**: [`PlayerEngine.kt:284`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/player/PlayerEngine.kt#L284)
   - **Bug**: `setMediaItem()` invoked without `player.stop()`. Rapid zapping leaves hardware decoders in transit across Android `MediaCodec` HAL until `0xfffffc0e` exhaustion crash or black screen freeze.
   - **Fix**: Call `player.stop()` and `player.clearMediaItems()` before loading the next channel.

2. **[P0-MED-02] Asynchronous Error Race Hijacking Channel State**
   - **File**: [`PlayerEngine.kt:139`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/player/PlayerEngine.kt#L139)
   - **Bug**: Stale `onPlayerError` from a previously zapped channel mutates the failover state of the newly tuned channel, wrongly triggering `onStreamUnrecoverable`.
   - **Fix**: Tag media items with monotonic generation `sessionId` and reject errors matching stale IDs.

3. **[P0-MED-03] Zombie Timeshift Background Capture Leak**
   - **File**: [`PlayerEngine.kt:261`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/player/PlayerEngine.kt#L261)
   - **Bug**: Zapping while paused leaves `TimeshiftRecorder` coroutine downloading and encrypting the previous channel indefinitely.
   - **Fix**: Check `timeshiftRecorder.isCapturing.get()` on channel switch and explicitly stop capture.

4. **[P0-MED-04] Unbounded Disk Storage Fill in DVR Vault**
   - **File**: [`DvrManager.kt:277`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/player/timeshift/DvrManager.kt#L277)
   - **Bug**: Active recording loop has zero max-duration cap or active storage quota. It runs until 0 bytes free disk space, destabilizing OS services.
   - **Fix**: Enforce hard 2-hour max recording limit and stop recording if usable space $< 500\text{ MB}$.

### B. Concurrency, Memory & Lifecycle
5. **[P0-CON-01] Missing `onStop()` Lifecycle Teardown (Runaway Background Streaming)**
   - **File**: [`MobilePlayerActivity.kt:781`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/mobile/java/com/naksh/liteiptv/mobile/MobilePlayerActivity.kt#L781)
   - **Bug**: `MobilePlayerActivity` has no `onStop()`. When screen locks or user switches apps without PiP, ExoPlayer continues decoding 1080p video, locking decoders and bleeding battery/data.
   - **Fix**: Implement `onStop()` and pause playback when `!isInPictureInPictureMode`.

6. **[P0-CON-02] Native Statement Handle Leak in `EpgDatabaseHelper`**
   - **File**: [`EpgDatabaseHelper.kt:78`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/data/epg/EpgDatabaseHelper.kt#L78)
   - **Bug**: `db.compileStatement()` in `upsertBatch` is never closed, leaking native SQLite memory until `too many open statements` crash.
   - **Fix**: Wrap `compileStatement` in `.use {}`.

7. **[P0-CON-03] Activity Context Leak via `hudHandler`**
   - **File**: [`MobilePlayerActivity.kt:824`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/mobile/java/com/naksh/liteiptv/mobile/MobilePlayerActivity.kt#L824)
   - **Bug**: Pending 4-second `hideHudRunnable` retains destroyed `MobilePlayerActivity` in main `Looper` queue.
   - **Fix**: Call `hudHandler.removeCallbacksAndMessages(null)` in `onDestroy()`.

8. **[P0-CON-04] Socket & File Descriptor Leak on Network Exceptions**
   - **File**: [`EpgRepository.kt:124`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/data/EpgRepository.kt#L124), [`ChannelRepository.kt:165`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/data/ChannelRepository.kt#L165)
   - **Bug**: `conn.disconnect()` inside `try` block. On socket timeout or JSON parse error, disconnect is skipped, leaking sockets.
   - **Fix**: Move `conn?.disconnect()` into `finally {}`.

9. **[P0-CON-05] Concurrent SQLite Write Collisions**
   - **File**: [`EpgDatabaseHelper.kt:78`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/data/epg/EpgDatabaseHelper.kt#L78)
   - **Bug**: Background sync and UI fallback threads trigger concurrent `beginTransaction()`, throwing `SQLiteDatabaseLockedException`.
   - **Fix**: Synchronize `upsertBatch` with an atomic write lock.

### C. Android 15 UX & Ergonomics
10. **[P0-UX-01] Camera Punch-Hole Cutout Overlap on Back Button**
    - **File**: [`activity_mobile_player.xml:49`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/mobile/res/layout/activity_mobile_player.xml#L49), [`AndroidManifest.xml`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/mobile/AndroidManifest.xml)
    - **Bug**: In landscape mode, `btnMobileBack` is drawn directly under the physical camera punch-hole cutout because `shortEdges` cutout mode and window insets are missing.
    - **Fix**: Set `windowLayoutInDisplayCutoutMode="shortEdges"` and apply dynamic insets to `topControlsHud`.

11. **[P0-UX-02] Channel Zap Gesture Intercepting Android 15 Predictive Back**
    - **File**: [`CustomPlayerView.kt:147`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/mobile/java/com/naksh/liteiptv/mobile/CustomPlayerView.kt#L147)
    - **Bug**: `onFling` does not check edge exclusion zones. Swiping inward from the left screen edge to go back switches channels instead of exiting the player.
    - **Fix**: Add a 40dp edge guard in `onFling` to ignore flings originating in system back gesture zones.

12. **[P0-UX-03] Player HUD Action Buttons Violate 48dp Minimum Touch Target**
    - **File**: [`activity_mobile_player.xml:50-204`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/mobile/res/layout/activity_mobile_player.xml#L50-L204)
    - **Bug**: All 6 HUD buttons are $40 \times 40\text{dp}$, causing frequent mis-taps during active motion.
    - **Fix**: Expand view bounds to $48 \times 48\text{dp}$ with internal padding.

### D. Cloudflare Edge Backend
13. **[P0-CLD-01] Subrequest Wall Exhaustion (50-Ceiling Trap)**
    - **File**: [`cloudflare-worker/src/index.js:485`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/cloudflare-worker/src/index.js#L485)
    - **Bug**: 50 live tasks scheduled on free tier. Any 302 redirect from Jio/Pluto CDN pushes subrequests past 50, crashing the worker with `Too many subrequests`.
    - **Fix**: Clamp live upstream tasks to 16–20 channels, leaving $\ge 30$ subrequests headroom.

---

## 3. P1: Major Flaws (High-Impact Defects)

1. **[P1-01] Cold Edge Latency Waterfall**: Edge miss takes $> 4.5\text{s}$, tripping the Android client 3.5s timeout. Fix: Return instant deterministic schedule ($< 1\text{ms}$), warm live EPG asynchronously via `ctx.waitUntil()`.
2. **[P1-02] Synchronous SQLite Query on Main Thread Every 1s**: `startEpgTicker()` reads disk on `Dispatchers.Main`. Fix: Shift disk query to `withContext(Dispatchers.IO)`.
3. **[P1-03] Leaked EPG Ticker in HomeActivity**: Restarts 15-second loop while activity is paused. Fix: Guard with `lifecycle.currentState.isAtLeast(RESUMED)`.
4. **[P1-04] Subtitles Never Auto-Dismiss on Silence**: Last translated line freezes permanently on screen. Fix: Add 3.5s auto-dismiss handler on silence.
5. **[P1-05] WCAG 2.1 AA Contrast Failure**: `text_tertiary` `#9CA3AF` on white is 2.52:1 (fails 4.5:1). Fix: Update to `#64748B` (4.72:1).
6. **[P1-06] Typography Clipping under Font Scaling (1.3x–2.0x)**: Fixed 20–22dp badge heights truncate text. Fix: Change to `wrap_content` + `minHeight`.
7. **[P1-07] HLS Audio Pops & Stalls on Rendition Switch**: Buffer window (1.5s–3.5s, 0 back-buffer) too tight. Fix: Calibrate to 3.5s–8.0s forward, 2.0s back-buffer.
8. **[P1-08] Orphaned `.tmp` Chunks in Timeshift**: Network failures leave unmanaged temp chunks. Fix: Delete `.tmp` in catch blocks.
9. **[P1-09] SSRF Vulnerability in `/v1/proxy`**: Open HTTP proxy with no domain allowlist. Fix: Enforce streaming CDN domain allowlist.
10. **[P1-10] Midnight Rollover Drop on JioTV**: `fetchJioEpgLive` misses offset 1 between 23:30–23:59 IST. Fix: Add offset 1 fallback.
11. **[P1-11] Bottom Sheet Occluded by Navigation Bar**: Missing window insets. Fix: Apply navigation bar padding dynamically.
12. **[P1-12] `notifyDataSetChanged()` Main-Thread Stutter**: Invalidates 114 items every 15s. Fix: Use payload updates.
13. **[P1-13] Non-Thread-Safe Channel List Mutation**: Raw `ArrayList` modified on IO thread while iterated on main thread. Fix: Make list immutable or volatile copy.
14. **[P1-14] Leaked Background Janitor in `DvrManager`**: CoroutineScope never cancelled. Fix: Add `DvrManager.release()`.
15. **[P1-15] ML Kit Download Hang on Slow Networks**: Missing timeout. Fix: Wrap in `withTimeout(6000L)`.
16. **[P1-16] Black Notch Letterboxing in Video**: Missing `LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES`. Fix: Set attribute in window.
17. **[P1-17] Undersized Search Clear & Sync Buttons**: 24dp / 32dp. Fix: Expand to 48dp.
18. **[P1-18] Secondary Action Buttons Undersized**: `btnGoLive`, `btnRetry` 32–36dp. Fix: Set `minHeight="48dp"`.

---

## 4. Expanded FAST & Movie Channels Forensic Audit (2026-10-22)

Following the initial 13-channel hardware lockdown, the catalog was expanded with 26 FAST and premium movie channels. An adversarial multi-subagent forensic audit uncovered the following flaws:

### 1. **[P0-EXP-01] Hardcoded Ingestion Clamp in `ChannelRepository.kt`**
- **Location**: [`ChannelRepository.kt:30`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/data/ChannelRepository.kt#L30)
- **Defect**: `ALLOWED_ELITE_IDS` contained a static Set of the original 13 IDs (`setOf(127, 125, 2282, ...)`). Any channel fetched from Cloudflare Worker or bundled in `assets/channels.json` outside this set was silently dropped at runtime.
- **Root Cause**: Premature whitelist clamp introduced during 13-channel verification that was never removed.
- **Resolution**: Permanently deleted `ALLOWED_ELITE_IDS` filter. The repository now adopts a dynamic Edge-First dumb-client architecture.

### 2. **[P0-EXP-02] Dead Stream Uplink on `#1225 The Q (Curated)`**
- **Location**: `http://103.175.73.12:8080/live/25/25_0.m3u8`
- **Defect**: Stream socket connection timed out after 5,000ms. Server completely dead.
- **Resolution**: Permanently purged `#1225` from `dist/master_catalog.json`, `app/src/main/assets/channels.json`, Cloudflare Worker `fallback_channels.json`, and `fallback_channels_mobile.json`. Total active catalog locked to 38 channels.

### 3. **[P1-EXP-01] Language Misclassification on `#1080 Sony Cine`**
- **Location**: `https://a-cdn.klowdtv.com/live1/cine_720p/playlist.m3u8`
- **Defect**: Channel was marked as `language: "eng"` and `target_lang: "English"` based on the Sony branding, but live acoustic STT and packet capture confirmed 100% Spanish spoken dialogue (*"triángulo de hierro de consejeros..."*).
- **Resolution**: Corrected metadata across all catalogs to `language: "spa"` and `target_lang: "Spanish"`.

### 4. **[P1-EXP-02] Conflated Audio & Subtitle Dialogs in `MobilePlayerActivity`**
- **Location**: [`MobilePlayerActivity.kt:742`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/mobile/java/com/naksh/liteiptv/mobile/MobilePlayerActivity.kt#L742)
- **Defect**: `showTrackSelectorDialog()` merged Media3 audio tracks and subtitle tracks into a single confusing menu under `"Audio Tracks"`.
- **Resolution**: Decoupled dialogs so `showTrackSelectorDialog()` handles only `TRACK_TYPE_AUDIO`, and `showSubtitleSelectorDialog()` handles `TRACK_TYPE_TEXT` (WebVTT / CC).

### 5. **[P1-EXP-03] Generic Indian EPG Titles Leaking onto Hollywood & Spanish Movie Channels**
- **Location**: [`cloudflare-worker/src/epg_lineups.js`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/cloudflare-worker/src/epg_lineups.js)
- **Defect**: Cloudflare Worker lacked schedule definitions for channels #1001, #1050, #1080, #1123, #1250, causing them to fall back to generic Bollywood entertainment titles (*"The Kapil Sharma Show"*).
- **Resolution**: Implemented 24-hour calibrated schedule lineups with authentic Hollywood titles, classic Westerns, and Spanish cinema. Deployed live to Cloudflare Edge (`fast_elite_curated_v7`).

### 6. **[P2-EXP-01] Missing WebVTT Closed Caption Flags on 11 Channels**
- **Defect**: Channels #1001, #1474, #4609, #2515, #3532, #2400, #3565, #1250, #1050, #3207, #3050 had native WebVTT subtitle tracks in their HLS manifests, but were missing `isSubtitled: true` in catalog metadata, preventing the Subtitled filter chip and auto-selection from activating.
- **Resolution**: Set `isSubtitled: true` across all 11 channels.

---

## 5. DTH Satellite, Media3 1.7.1 & Comprehensive Security Audit (2026-10-26)

Following the discovery and integration of 39 raw DTH satellite transponders (`103.151.60.162:2122`) and the integration of `io.github.anilbeesetti:nextlib-media3ext:1.7.1-0.9.0`, an adversarial security and streaming QA audit was conducted across the mobile client and edge worker. The following 7 vulnerabilities were cataloged and resolved:

### 1. **[VIBE-SEC-01] Plaintext Broadcast Video Storage & Cache Extraction**
- **Severity**: P1 (High)
- **Location**: [`StreamCipherEngine.kt`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/player/timeshift/StreamCipherEngine.kt), [`DvrManager.kt`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/player/timeshift/DvrManager.kt)
- **Defect**: Raw recorded `.ts` video segments stored on device flash memory could be extracted by external file managers or malicious applications granted storage permissions, exposing unencrypted broadcast content.
- **Root Cause**: Upstream Broadpeak AES-128-CBC segments were downloaded without private device-bound re-encryption.
- **Resolution**: Enforced AES-128-CTR hardware-accelerated private re-encryption on-the-fly (`StreamCipherEngine`). Broadpeak AES-128-CBC ciphertext is decrypted in memory via `CipherInputStream` and immediately re-encrypted into private AES-128-CTR before touching physical flash. Zero plaintext bytes touch disk.

### 2. **[VIBE-SEC-02] Storage Exhaustion Denial-of-Service via Unbounded DVR Recording**
- **Severity**: P0 (Critical)
- **Location**: [`DvrManager.kt:277`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/player/timeshift/DvrManager.kt#L277)
- **Defect**: The active recording loop lacked hard duration caps and active disk space monitoring. A continuous recording could exhaust 100% of internal storage, destabilizing Android system processes.
- **Root Cause**: Reliance on manual user intervention to stop DVR capture sessions.
- **Resolution**: Implemented a hard 2-hour maximum recording cap. Injected proactive storage checks: if usable internal flash storage drops below 500MB, recording is gracefully terminated with an on-screen warning. Scheduled an automated 2-hour TTL auto-purge background janitor.

### 3. **[VIBE-SEC-03] Local File Path Traversal & Sandbox Escape in `EncryptedMediaDataSource`**
- **Severity**: P0 (Critical)
- **Location**: [`EncryptedMediaDataSource.kt:68-77`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/player/timeshift/EncryptedMediaDataSource.kt#L68-L77)
- **Defect**: When resolving local `.enc` timeshift and DVR segment URIs (`file:///...`), the data source accepted arbitrary paths without verifying that they were confined to the application's private sandbox. A crafted media item URI with directory traversal characters (`../../../../data/data/...`) could lead to arbitrary local file disclosure.
- **Root Cause**: Direct instantiation of `File(uri.path)` without canonical path boundary validation.
- **Resolution**: Implemented strict canonical path boundary checks:
  ```kotlin
  val canonicalPath = file.canonicalPath
  val allowedVault = java.io.File(context.filesDir, "dvr_vault").canonicalPath
  val allowedTimeshift = java.io.File(context.cacheDir, "timeshift").canonicalPath
  val isInsideSandbox = canonicalPath.startsWith(allowedVault) || canonicalPath.startsWith(allowedTimeshift)
  if (!isInsideSandbox) {
      throw SecurityException("Access to local path outside DVR sandbox denied: $path")
  }
  ```

### 4. **[VIBE-SEC-04] SSRF & Cloudflare Free Tier Subrequest Wall in `/v1/proxy`**
- **Severity**: P1 (High)
- **Location**: [`cloudflare-worker/src/index.js`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/cloudflare-worker/src/index.js)
- **Defect**: The `/v1/proxy` gateway could be abused to probe internal Cloudflare worker metadata services (`169.254.169.254`) or private subnets, while uncontrolled upstream redirects risked exceeding Cloudflare Free Tier's 50-subrequest ceiling.
- **Root Cause**: Unbounded `fetch()` calls on user-supplied URLs without IP range filtering.
- **Resolution**: Implemented private IP blocking and host allowlist validation. Clamped live subrequests to $\le 20$ tasks, reserving $\ge 30$ subrequests headroom for downstream redirects.

### 5. **[VIBE-SEC-05] HTTP Request Smuggling & Header Injection (CRLF Injection) in Raw TCP Sockets**
- **Severity**: P1 (High)
- **Location**: [`cloudflare-worker/src/index.js:1102-1110`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/cloudflare-worker/src/index.js#L1102-L1110), [`cloudflare-worker/src/bundled_worker.js:1643-1651`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/cloudflare-worker/src/bundled_worker.js#L1643-L1651)
- **Defect**: In `fetchViaTcpSocket`, unsanitized target URL paths and custom headers were directly interpolated into raw TCP HTTP/1.1 request strings (`GET ${path} HTTP/1.1\r\nHost: ${parsed.host}\r\n`). If a query parameter contained `\r\n` (CRLF) characters, an attacker could split the HTTP request, inject malicious headers, or achieve request smuggling over the raw TCP socket.
- **Root Cause**: Direct template literal string interpolation without input sanitization.
- **Resolution**: Implemented mandatory CRLF stripping across paths and headers before writing to `socket.writable`:
  ```javascript
  const sanitizeHeader = (val) => String(val || "").replace(/[\r\n]/g, "");
  let reqStr = `GET ${sanitizeHeader(path)} HTTP/1.1\r\nHost: ${sanitizeHeader(parsed.host)}\r\n`;
  for (const [k, v] of Object.entries(customHeaders)) {
    reqStr += `${sanitizeHeader(k)}: ${sanitizeHeader(v)}\r\n`;
  }
  ```

### 6. **[VIBE-SEC-06] Permissive Placeholder Domains in Edge Proxy Allowlist**
- **Severity**: P2 (Medium)
- **Location**: [`cloudflare-worker/src/index.js:1022`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/cloudflare-worker/src/index.js#L1022)
- **Defect**: `ALLOWED_PROXY_DOMAINS` contained overly generic placeholder domains (`"cdn.com"`, `"other.com"`) from early prototyping, permitting arbitrary third-party traffic routing through the worker.
- **Root Cause**: Forgotten testing placeholders in production proxy configuration.
- **Resolution**: Permanently deleted `"cdn.com"` and `"other.com"` from `ALLOWED_PROXY_DOMAINS`. Proxying is strictly restricted to verified broadcaster origins (`amagi.tv`, `akamaized.net`, `cloudfront.net`, `gpcdn.net`, `balajibroadband.com`).

### 7. **[VIBE-SEC-07] R8/ProGuard Native Library Stripping & ABI Symbol Incompatibility**
- **Severity**: P1 (High)
- **Location**: [`app/proguard-rules.pro:78-84`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/proguard-rules.pro#L78-L84), [`app/build.gradle.kts:45-55`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/build.gradle.kts#L45-L55)
- **Defect**: Bundling NextLib Media3 FFmpeg native decoders introduces JNI entry points for `io.github.anilbeesetti.nextlib`. Under release minification, R8 could obfuscate or strip these JNI classes, resulting in runtime `UnsatisfiedLinkError` on production builds and silently breaking MP2 software decoding.
- **Root Cause**: Missing ProGuard keep rules for external FFmpeg decoder AAR.
- **Resolution**: Injected explicit keep rules in `app/proguard-rules.pro`:
  ```proguard
  # NextLib Media3 FFmpeg native decoders
  -keep class io.github.anilbeesetti.nextlib.** { *; }
  -dontwarn io.github.anilbeesetti.nextlib.**
  ```
  Declared explicit ABI filters (`arm64-v8a`, `armeabi-v7a`, `x86_64`) and updated `compileSdk` to 35 with `-Xskip-metadata-version-check`.

### 8. **[VIBE-MED-08] Multi-Tier Origin Starvation & Destructive Language Hijack in Live Watchdog**
- **Severity**: P0 (Critical / Behavioral)
- **Location**: [`PlayerEngine.kt:130-180`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/player/PlayerEngine.kt#L130-L180), [`AdaptiveStreamLoadControl.kt:25-75`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/app/src/main/java/com/naksh/liteiptv/player/AdaptiveStreamLoadControl.kt#L25-L75)
- **Defect**: 
  1. High-jitter raw IP feeds (Sony SET HD #8009, Nat Geo #125, #127) exhibit download rates slower than realtime ($R = 0.7\times$), causing immediate buffer starvation under default 250ms buffer clamps.
  2. The recovery watchdog previously reloaded the channel or failed over to English mirrors, hijacking the user's authentic Hindi audio commentary.
- **Root Cause**: Uniform buffer thresholds across heterogeneous origins and destructive failover logic.
- **Resolution**:
  1. Implemented **Safe In-Place Live-Edge Re-Sync**: Watchdog invokes `player.seekToDefaultPosition()` without URL swap or stream recreation, preserving the selected audio language.
  2. Calibrated volatile transcoders to `stream_preset: "dth_satellite"`, providing a **1500ms start buffer** and **2500ms rebuffer cushion**.
  3. Increased `setReadTimeoutMs` to 15,000ms to absorb multi-second transcoder lag spikes.
- **Master Reference**: [`docs/FIVE_TIER_STREAM_ORIGIN_AND_PLAYBACK_AUDIT.md`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/docs/FIVE_TIER_STREAM_ORIGIN_AND_PLAYBACK_AUDIT.md).



