# VibeTV Mobile — Android 15 UI & Feature Specification

> **Target Architecture**: Android 8.0 Oreo up to Android 15 (Vanilla, OneUI, OxygenOS, HyperOS, Pixel)  
> **Status**: Mobile-First / Mobile-Only Architecture Spec  
> **Date**: October 2026

---

## 1. Executive Direction: Mobile Unchained
The Android TV edition is **100% complete, stable, and frozen**. We are no longer constrained by 1GB RAM limits, MediaTek Mali-470 OpenGL 2.0 restrictions, or D-Pad directional remotes.

Modern Android 15 smartphones have:
- Octa-core 64-bit SoCs (Snapdragon 8 Gen 2/3, Dimensity 9200+, Tensor G3/G4)
- 8GB–16GB RAM
- 120Hz/144Hz AMOLED HDR displays with edge-to-edge glass
- Native OS accessibility engines (Live Caption & Audio Live Translate)

VibeTV Mobile will be refined to feel like an **ultra-premium, gesture-driven native mobile streaming app** (on par with YouTube/Netflix/VLC) while preserving our core identity: **Sub-400ms startup, zero bloat, zero tracking, and 114 curated elite channels**.

---

## 2. Core UI/UX Vision for Android 15

### A. Edge-to-Edge Immersive Visuals (`enableEdgeToEdge()`)
- Android 15 enforces edge-to-edge rendering by default.
- Navigation bar and status bar are fully transparent.
- Modern glassmorphic gradient overlays (`LinearGradient` with scrim protection) so content extends behind system bars and display camera cutouts/punch-holes.
- Dynamic theme supporting true AMOLED Pitch Black (`#0B0D13`) with subtle neon indigo/violet accents.

### B. Discovery Hub (`HomeActivity`)
1. **Linguistic Pillars (Top Sticky Carousel)**:
   - `[ 🇮🇳 Hindi ]` (Default on launch)
   - `[ 🌍 English ]`
   - `[ 💬 Subtitled ]` (Dedicated filter for Japanese anime, Italian & foreign culture)
   - `[ 🌟 All ]`
2. **Micro-EPG Live Show Tickers on Channel Cards**:
   - Instead of static channel logos, each channel card displays:
     - Channel logo + HD badge
     - Current Live Program name (*e.g. "Taarak Mehta Ka Ooltah Chashmah"*)
     - Mini live progress bar indicator (*35% completed, ends in 18 min*)
     - Up Next preview pill (*Next: Wagle Ki Duniya*)
3. **Instant Filter & Search**:
   - Zero-latency debounced search across channel names, genres, and currently playing show titles.
4. **"Resume Watching" Quick Access**:
   - Persistent top carousel card showing the last watched channel with 1-tap instant resume.

### C. Touch-First Gesture Player (`MobilePlayerActivity`)
1. **Vertical Edge Swipes**:
   - **Left Half Vertical Swipe**: Screen Brightness (0% to 100% with smooth on-screen HUD pill).
   - **Right Half Vertical Swipe**: System Media Volume (0% to 100% with haptic feedback).
2. **Double-Tap Seek**:
   - Double-tap left: -10s rewind into timeshift buffer.
   - Double-tap right: +10s forward toward live edge.
3. **Pinch-to-Zoom / Aspect Ratio Toggle**:
   - Standard 16:9 Fit, 21:9 Ultra-wide Crop/Fill, and Original Stream aspect ratio.
4. **Seamless PiP (Picture-in-Picture)**:
   - `enterPictureInPictureMode(params)` triggered automatically on Home swipe or via HUD icon.
   - Compact floating player with play/pause and next-channel buttons in PiP window.

---

## 3. Subtitles & Live Translation Pipeline

### A. In-Stream Closed Captions (`[CC]` HUD Toggle)
- Expose a visible `[CC]` toggle in the player HUD.
- Queries Media3 `trackSelectionParameters` for embedded WebVTT / EIA-608 tracks and selects English (`en`).

### B. 1-Tap Android 15 Live Caption / Live Translate Launcher
- Foreign language channels (Tokyo MX, TV Tokyo, Fuji TV, Rai Italia) display an unobtrusive HUD badge:
  `[ 💬 Live Subtitles ]`.
- Tapping it triggers `Intent("com.android.settings.action.live_caption")` (or fallback `Settings.ACTION_CAPTIONING_SETTINGS`).
- System-level Live Caption immediately transcribes and translates audio in real time via Android 15's native on-device audio model.

---

## 4. 114-Channel Micro-EPG Architecture

### A. Cloudflare Worker Edge Aggregator (`/v1/epg/now-next`)
- Runs automated periodic updates for our 114 channels across:
  1. JioTV API (39 Indian entertainment/sports channels)
  2. Pluto TV API (18 English comedy/drama feeds)
  3. Samsung/Amagi Guide CDN (25 lifestyle/news channels)
  4. IPTV-Org / EPGShare (Targeted Japanese/Italian channels)
- Caches a single **~35 KB JSON payload** at the edge.

### B. Client EPG Repository
- Fetched asynchronously in background on app launch and cached in-memory (`EpgRepository.kt`).
- Refreshes every 5 minutes with zero UI stutter.
- Feeds live progress into both `HomeActivity` list items and `MobilePlayerActivity` player HUD.

---

## 5. Implementation Roadmap

| Phase | Focus Area | Deliverables |
|---|---|---|
| **Phase 1** | **Backend Micro-EPG** | Deploy `/v1/epg/now-next` route on Cloudflare Worker for all 114 channels |
| **Phase 2** | **Subtitles & Live Caption** | Add Media3 `[CC]` track switcher & 1-Tap Live Caption setting intent in `MobilePlayerActivity` |
| **Phase 3** | **Player HUD & Timeline** | Wire `EpgRepository` into player HUD: live show title, schedule time, progress bar, up next |
| **Phase 4** | **Home Screen UI Polish** | Display live show titles and progress bars on `HomeChannelAdapter` cards |
| **Phase 5** | **Android 15 Polish & Release** | Edge-to-edge verification, PiP lifecycle polish, release APK build |
