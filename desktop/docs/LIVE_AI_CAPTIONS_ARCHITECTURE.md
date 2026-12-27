# VibeTV PC — Live AI English Captions Architecture (`v2.4.1-pc-stable`)

Real-time, 100% local, zero-cloud, zero-API-cost **English-for-English subtitles** tuned for heavy accents (British, Scottish, Australian, regional US, wildlife documentaries over background music/engines).

Works identically across:
- Live HLS streams (`hls.js`)
- Backup mirrors & Cloudflare Worker proxy feeds
- On-demand HEVC → H.264 fMP4 `/remux` streams
- 30-minute Live TV Pause timeshift ring buffer
- Saved offline `.mp4` DVR Vault recordings

---

## 1. End-to-End Pipeline (Zero Drift, Zero Extra Stream Connections)

```text
<video crossOrigin="anonymous">
  │  (All streams pass through http://127.0.0.1:<port> with CORS locked to http://tauri.localhost)
  ▼
Web Audio API (AudioContext + createMediaElementSource)
  │  • Audio passes unmodified to ctx.destination
  │  • ScriptProcessorNode(2048) runs ONLY while captions are ON & video is playing
  │  • Fractional phase-accumulator linear-interpolation resampler → 16 kHz mono s16le PCM
  │  • Flushes every ~200 ms (3,200 samples = 6.4 KB)
  ▼
POST http://127.0.0.1:<port>/captions/pcm  (Axum, 256 KB body cap, CORS-restricted)
  ▼
Rust CaptionManager (desktop/src-tauri/src/captions.rs)
  │  • Bounded mpsc::channel(64) → non-blocking pipe to sidecar stdin
  │  • Spawns isolated Python venv with kill_on_drop(true) & clean quit shutdown
  ▼
desktop/sidecar/caption_worker.py (embedded via include_str! into binary)
  │  • Auto-registers pip-installed nvidia-cublas-cu12 / nvidia-cudnn-cu12 DLLs
  │  • Uses CUDA float16 (RTX 4050 etc.); falls back gracefully to CPU int8
  │  • Non-zero 1.5s speech-band warmup eliminates first-utterance CUDA JIT stall
  │  • Silero VAD (vad_filter=True) + RMS energy gate (0.0065)
  │  • LocalAgreement-2 streaming word commitment (0.25s step, beam_size=1)
  │  • Zero audio overlap + dedupe_overlap() strips repeated boundary words
  │  • Whisper hallucination filter + 3.2s silence auto-clear
  ▼
stdout JSON-lines: {"type":"caption","confirmed":"...","live":"...","text":"...","ms":275}
  ▼
Tauri Events: vibetv://caption | vibetv://caption-status | vibetv://caption-clear
  ▼
PlayerView.tsx Apple TV+ Frosted Subtitle HUD
  • Confirmed words locked in bright white (text-white)
  • Live in-progress words in soft white (text-white/75)
  • Auto-lifts above player HUD controls (bottom-28 vs bottom-9); compact in Mini PiP
```

---

## 2. Models & Verified Benchmarks

Measured on **Intel Core i5-13450HX + NVIDIA GeForce RTX 4050 Laptop GPU (6 GB VRAM)** using real **Bloomberg Originals** audio (`word_timestamps=True, vad_filter=True`):

| UI Label | Model ID | Device / Precision | 3s Clip Latency | Role |
|---|---|---|---|---|
| **Accents** *(default)* | `distil-medium.en` | RTX 4050 `float16` | **172 ms** | Best accuracy on thick British/Scottish/Australian accents |
| **Balanced** | `small.en` | RTX 4050 `float16` | **125 ms** | Great accuracy, slightly lower VRAM/latency |
| **Fastest** | `base.en` | RTX 4050 `float16` | **77 ms** | Ultra-lightweight, fastest response |

### Real-Time 200 ms-Paced Streaming Proof (`distil-medium.en` `float16`)
- Model load + CUDA kernel warmup: **5.4 s** (one-time per caption session start)
- First word on screen: **`+0.7 s`**
- Streaming updates over 10 s clip: **`14` updates**
- Average inference latency: **`275 ms`** (as low as **`171 ms`**)
- Consecutive duplicate boundary words: **`[]` (zero)**

### Why `v2.4.0` Failed & What `v2.4.1` Fixed
| Issue in `v2.4.0` | Fix in `v2.4.1` |
|---|---|
| Ran `small.en` on CPU competing with 1080p/4K video decode | Unlocked RTX 4050 CUDA `float16` via lightweight `nvidia-cublas-cu12` + `nvidia-cudnn-cu12` (no PyTorch bloat) |
| Sliding `4.5s` window re-transcribed & flickered words | Switched to **LocalAgreement-2** confirmed/live word split (`0.25s` step) |
| Zero-filled warmup skipped CUDA decoding → `1.7s` first-word stall | Non-zero `1.5s` 220 Hz sine warmup runs encoder + decoder + DTW before speech arrives |
| `0.2s` audio overlap repeated boundary words (`keep keep`) | Zero overlap + `dedupe_overlap()` strips up to 4 matching boundary words |
| `Math.floor(len / ratio)` resampling dropped samples / distorted pitch | Fractional phase-accumulator linear-interpolation resampler (clean 16 kHz at 44.1/48 kHz) |
| `500 ms` JS batch + small `mpsc(16)` queue | **`200 ms`** flush + `mpsc(64)` queue |

---

## 3. Controls & Idle Overhead
- **Keyboard shortcut**: Press **`V`** inside the player to toggle AI English Captions on/off (also listed in **`?`** Shortcuts guide).
- **UI control**: Open **`CC`** Subtitles popover → toggle `Auto English (V)` and choose `Accents` / `Balanced` / `Fastest` (displays `· GPU` badge when CUDA is active).
- **Idle overhead**: When captions are OFF or the player is closed, `caption_worker.py` is terminated immediately (**0% CPU, 0 MB VRAM**). VibeTV Desktop remains at **~38 MB RAM** idle.
- **Installer size**: Unchanged (**4.03 MiB** NSIS) because Python venv, CUDA wheels, and Hugging Face model weights live outside the app binary in `%LOCALAPPDATA%\VibeTV\captions-venv`.

---

## 4. Fresh Windows PC Setup

```powershell
# 1. Create isolated Python 3.11 venv (requires uv)
uv venv "$env:LOCALAPPDATA\VibeTV\captions-venv" --python 3.11

# 2. Install faster-whisper (CPU int8 works out of the box)
uv pip install --python "$env:LOCALAPPDATA\VibeTV\captions-venv\Scripts\python.exe" faster-whisper

# 3. Optional (recommended for NVIDIA GPUs): enable CUDA float16 without PyTorch
uv pip install --python "$env:LOCALAPPDATA\VibeTV\captions-venv\Scripts\python.exe" nvidia-cublas-cu12 nvidia-cudnn-cu12
```

Models (`distil-medium.en`, `small.en`, `base.en`) auto-download on first selection into `%USERPROFILE%\.cache\huggingface\hub\`.

---

## 5. Key Source Files
- [caption_worker.py](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/sidecar/caption_worker.py) — CUDA DLL registration, warmup, Silero VAD, LocalAgreement-2, dedupe & hallucination filter
- [captions.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/captions.rs) — sidecar lifecycle, stdin PCM pipe, stdout JSON-lines → Tauri events
- [proxy.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/proxy.rs) — localhost `POST /captions/pcm` (256 KB cap, CORS-locked)
- [PlayerView.tsx](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/components/PlayerView.tsx) — Web Audio anti-aliased resampler, `V` shortcut, `CC` popover, Apple TV+ frosted subtitle HUD
- [store.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/store.rs) — persists `aiCaptionsEnabled` and `captionModel`

---

## 6. v2.5.1 Hardening & Mute-Safe Capture Updates

- **Mute-Safe Pre-Gain Audio Graph** ([PlayerView.tsx](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/components/PlayerView.tsx#L80-L486)): Chromium/WebView2 silences `MediaElementAudioSourceNode` when `video.muted = true` or `video.volume = 0`. Once attached via `mediaAudioGraphCache` (`WeakMap`), `<video>` remains at `volume = 1, muted = false`; playback routes `source -> DSP chain -> masterGain -> ctx.destination` with click-free `masterGain.gain.setTargetAtTime(..., 0.015)`, while AI caption PCM taps `source` pre-`masterGain` through a `7200 Hz` (`Q = 0.707`) Butterworth low-pass anti-aliasing filter so **Mute** and **Auto-CC on Mute** receive full-level speech.
- **Sidecar Lifecycle & Error Surfacing** ([captions.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/captions.rs#L14-L319)): Serialized `start()` and `stop()` under `lifecycle_mu`, drained `stderr` into a bounded `1 KB` UTF-8 tail buffer (zero pipe deadlock), surfaced unexpected stdout EOF as a `vibetv://caption-status` error instead of hanging on `"Warming up..."`, re-emitted cached `ready`/`loading` state on process reuse, and added unit-tested `WorkerEvent` / `classify_worker_event` parsing.
- **Python Worker Startup, Reset & Fallback Reporting** ([caption_worker.py](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/sidecar/caption_worker.py#L45-L274)): Moved `emit()` above dependency imports (removing the duplicate definition) and wrapped `ctranslate2`/`numpy`/`faster_whisper` imports in `try/except` JSON error emission; moved `reset_file` handling ahead of the `step_sec` throttle for instant LocalAgreement-2 reset on zap; and emitted `actual_model` on CUDA-to-CPU fallback (`small.en`).
- **Cinema HUD & Store Normalization**: Added `max-w-[min(82vw,860px)]` subtitle width cap for ultrawide monitors, Top-HUD `AI CC` / `AUTO AI CC` / `CC` indicator, active green dot/ring on the Subtitles button, and `caption_model` normalization in [store.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/store.rs#L314-L319). See [V2_5_1_BUGFIX_HARDENING_AND_PARITY.md](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/docs/V2_5_1_BUGFIX_HARDENING_AND_PARITY.md) for the full `v2.5.1` release record.
