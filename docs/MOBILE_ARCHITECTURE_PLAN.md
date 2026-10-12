# VibeTv Mobile — "Best-in-the-Breed" Ultra-Lean Architecture

## 1. Executive Vision
Ek aisi Android Mobile IPTV app jo industry standard apps (IPTV Smarters, Tivimate, OTT Navigator) se **5x halki** aur **3x fast** ho:
- **Target App PSS RAM**: `< 25 MB` during live 1080p HLS playback.
- **Cold Boot to First Frame**: `< 400ms`.
- **Channel Zap Latency**: `< 250ms` (Instant switch on 4G/5G/Wi-Fi).
- **APK Size**: `< 4.5 MB` (Zero bloat libraries, ProGuard/R8 strip).
- **Battery Drain**: Zero CPU rendering, 100% Hardware Passthrough (`SurfaceView` + HWC).

---

## 2. Core Pillars of Extreme Performance

### Pillar 1: Pure Native Stack (Zero Bloat Ban)
- **Framework**: Pure Native Kotlin (`minSdk 24`, `targetSdk 34`).
- **Strictly Banned**:
  - ❌ Jetpack Compose (Compose runtime + compiler adds ~25MB heap overhead & frame drops on budget phones).
  - ❌ Flutter / React Native / WebView (Hybrid wrappers 100MB+ RAM waste karte hain).
  - ❌ Heavy SQLite / Room EPG parsers (Massive XMLTV scraping memory leak ban).
- **UI Architecture**: Flat View Hierarchy (`FrameLayout` + Custom `SurfaceView` + `GestureDetector`). View inflation time = **0ms**.

### Pillar 2: Hardware-Plane Video Pipeline (`SurfaceView` vs `TextureView`)
- **`TextureView` ki problem**: Android OpenGL pipeline mein har frame ko sample karta hai, jisse 12-18% continuous GPU usage aur battery drain hoti hai.
- **`SurfaceView` advantage**: Video decoder direct hardware compositor plane (SurfaceFlinger / HWC) ko frames supply karta hai.
  - App-level GPU overhead = **0%**.
  - Battery consumption **40% lower**.

### Pillar 3: Sub-Second Zapping Engine (Single-Instance Player Pool)
- **Zero Re-instantiation**: Channel change par kabhi bhi `ExoPlayer.release()` call nahi hoga. Ek hi persistent warm player instance reuse hoga:
  ```kotlin
  player.setMediaItem(nextMediaItem)
  player.prepare()
  ```
- **Aggressive Mobile LoadControl Clamp**:
  ```kotlin
  val loadControl = DefaultLoadControl.Builder()
      .setBufferDurationsMs(
          /* minBufferMs = */ 1500,       // 1.5s
          /* maxBufferMs = */ 3500,       // 3.5s
          /* bufferForPlaybackMs = */ 350,// Starts immediately at 350ms buffer!
          /* bufferForPlaybackAfterRebufferMs = */ 1000
      )
      .setBackBuffer(0, false)
      .build()
  ```

### Pillar 4: Precision Touch Gestures (Zero Third-Party Gesture Libraries)
Custom lightweight `OnTouchListener` with Android's native `GestureDetector`:
1. **Left Screen Vertical Drag**: Instant Screen Brightness (via `Window.attributes.screenBrightness`).
2. **Right Screen Vertical Drag**: System Media Volume (via `AudioManager.STREAM_MUSIC`).
3. **Horizontal Swipe (Left/Right)**: Instant Channel Zapping (with haptic feedback tick `VibrationEffect`).
4. **Double Tap (Center)**: Aspect Ratio Switch (`FIT` 16:9 ↔ `FILL` Stretch ↔ `ZOOM` 21:9 Crop).
5. **Single Tap**: Minimalist Cupertino floating HUD (Auto-hide in 3 seconds).

### Pillar 5: Native Android PiP & Background Audio
- **Seamless Picture-in-Picture**: User home swipe ya doosra app kholne par native `enterPictureInPictureMode(params)` trigger hoga (Zero frame lag).
- **Screen-Off Audio Mode**: Lock screen par bhi bina video render kiye audio chalegi (Battery saver for news & music channels).

### Pillar 6: High-Speed Channel Drawer & Search
- `RecyclerView` with pre-cached ViewHolders and `DiffUtil`.
- In-memory 132+ channel list filtering via Trie/Prefix indexing (< 1ms search response).
- Category filter pills (Movies, Entertainment, Sports, Kids, Wildlife, Music, Food).

---

## 3. Comparison Benchmark

| Metric | IPTV Smarters Pro | Tivimate Mobile | **VibeTv Mobile (Target)** |
| :--- | :--- | :--- | :--- |
| **APK Size** | ~85 MB | ~22 MB | **< 4.5 MB** |
| **RAM (PSS)** | ~180 - 240 MB | ~110 - 150 MB | **< 25 MB** |
| **Startup Time** | 2.5s - 4.0s | 1.2s - 1.8s | **< 400ms** |
| **Channel Zap Time** | 1.2s - 2.5s | 800ms - 1.2s | **< 300ms** |
| **Battery Drain / hr** | 14 - 18% | 9 - 12% | **5 - 7%** |
| **UI Stack** | Cluttered XML/Web | Complex Leanback port | **Ultra-flat SurfaceView + Pure Native** |

---

## 4. Implementation Steps (Phased Rollout)
1. **Phase 1: Multi-Module / Flavor Setup**:
   - `app/src/tv`: Current TV codebase (D-Pad, Leanback, HUD banner).
   - `app/src/mobile`: New Mobile codebase sharing `core-streaming` & `channels.json`.
2. **Phase 2: Mobile Player Activity & Gestures**:
   - Flat `MobilePlayerActivity` with `SurfaceView` and gesture detector.
3. **Phase 3: Bottom Sheet Channel Drawer & Instant Search**:
   - Smooth 120Hz drawer with category pills and search.
4. **Phase 4: PiP Mode & Background Playback**:
   - Native Android `PictureInPictureParams`.
