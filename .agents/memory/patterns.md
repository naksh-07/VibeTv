# Design Patterns & Idioms — LiteIPTV / VibeTV Mobile

## 1. VibeTV Mobile Low-Latency & Ultra-Smooth Playback Architecture
- **Buffer Clamping (Sub-400ms Zapping)**:
  - `minBufferMs = 1500` (1.5s), `maxBufferMs = 3500` (3.5s)
  - `bufferForPlaybackMs = 350` (0.35s), `bufferForPlaybackAfterRebufferMs = 1000` (1.0s)
  - Ensures near-instant startup without memory pressure or rebuffering churn.
- **Universal User-Agent Injection**:
  - All stream network requests (`DefaultHttpDataSource.Factory`) inject Desktop Chrome User-Agent:
    `"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"`.
  - Bypasses Cloudflare anti-bot checks, Akamai token barriers, and ISP ISP-level User-Agent blockades.
- **SurfaceView Rendering Over TextureView**:
  - `PlayerView` is configured with `app:surface_type="surface_view"`.
  - Direct hardware plane composition on Android 15 GPUs (Adreno / Mali) saving ~30MB VRAM and zero frame copying.
- **Audio Codec Standard (Hardware AAC over MP2)**:
  - Mobile chipsets lack `audio/mpeg-L2` hardware decoders. Primary streams MUST use AAC (AAC-LC / HE-AAC) or AC-3 to guarantee audible playback.
- **Dynamic Multi-Audio Track Selection**:
  - Uses Media3 `TrackSelectionParameters.Builder().setPreferredAudioLanguage("hin")`.
  - For Broadpeak multi-audio feeds (e.g., Sony BBC Earth, Travelxp), Hindi audio track PID is selected by default; if absent, falls back to English (`"eng"`).
- **Unsupported-Codec Auto-Failover**:
  - `PlayerEngine` listens to `onTracksChanged`. If unsupported video/audio tracks cause a decoder init crash, the engine automatically catches `PlaybackException.ERROR_CODE_DECODER_INIT_FAILED` and falls back to mirror streams instantly.

## 2. Legacy Android TV D-Pad Remote Handling (Frozen)
- **Full Screen Focus Trap**: Root view captures `onKeyDown(keyCode, event)`.
- `KEYCODE_DPAD_UP` / `DOWN`: Channel zapping.
- `KEYCODE_DPAD_CENTER`: Left channel list drawer toggle.
- `KEYCODE_BACK`: Drawer dismissal or double-back app exit.

