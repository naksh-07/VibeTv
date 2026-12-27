# VibeTV PC Desktop (`v2.5.1`) — Bug Fixes, Hardening & Mobile Parity

Release engineering record for **`vibetv-desktop` `v2.5.1`**, covering the P0 mute-safe pre-gain Web Audio capture graph, sidecar and local proxy hardening, storage/DVR/scheduler reliability fixes, frontend state & theme polish, automated test coverage, and NSIS release verification.

---

## 1. Release Metadata & Parity Contracts

| Surface | Verified State (`v2.5.1`) | Source of Truth |
|---|---|---|
| **App Version** | `2.5.1` aligned across npm, Cargo, and Tauri | [package.json](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/package.json#L4), [Cargo.toml](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/Cargo.toml#L3), [tauri.conf.json](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/tauri.conf.json#L4) |
| **Channel Catalog** | **35** channels (`#4611` Epic Bharat excluded on PC via `PC_EXCLUDED_CHANNEL_IDS`) | [channels.json](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/public/channels.json), [sync_desktop_assets.py](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/scripts/sync_desktop_assets.py#L16), [api.ts](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/services/api.ts#L152) |
| **JioTV EPG Contract** | `JIO_EPG_MAP` strictly locked to `[{ channelId: 506, jioId: 164 }]` (Travelxp HD) | [api.ts](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/services/api.ts#L224) |
| **Daily Highlights** | Zero client AI keys; Daily Top 5 fetched exclusively from `{workerBaseUrl}/v1/epg/highlights` | [highlights.ts](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/services/highlights.ts#L131) |
| **Personal Sync** | `/v1/sync?code=XXXXXX` with 10-key schema, `amoled` → `dark`, alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, 16 KB UTF-8 cap | [sync.ts](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/services/sync.ts#L3-L197) |
| **NSIS Installer** | `desktop/src-tauri/target/release/bundle/nsis/VibeTV_2.5.1_x64-setup.exe` (`4.12 MiB`, `4,319,496` bytes) | [tauri.conf.json](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/tauri.conf.json#L34-L49) |

> [!NOTE]
> **Personal Sync 10-Key Schema**: `favorites`, `followedShows`, `dismissedShows`, `themeMode`, `sessionBudgetMin`, `windDownHour`, `lastChannelId`, `audioDspMode`, `dataSaverHeight`, `autoCcOnMute`. Desktop-only fields (`dvrDir`, `volume`, `aiCaptionsEnabled`, `captionModel`, `startWithWindows`, `autoRecordShows`, `notifiedChannelIds`, `dvrBudgetGb`, `proxyShieldMode`, `workerBaseUrl`, `workerApiKey`) are explicitly preserved across cloud pulls.
>
> **Build Toolchain Note**: In shells where `npm`/`npx` strips Cargo from `PATH`, `npx tauri build` requires `C:\Users\Suraj\.cargo\bin` on `PATH`.

---

## 2. P0 Fix — Mute-Safe Pre-Gain Audio Graph (`PlayerView.tsx`)

### Root Cause
In Chromium / WebView2, setting `video.muted = true` or `video.volume = 0` causes `MediaElementAudioSourceNode` to emit silence (all zeros). As a result, turning on **Mute** or triggering **Auto-CC on Mute** starved `faster-whisper` of speech frames and suppressed live AI captions.

### Resolution
Audio routing in [PlayerView.tsx](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/components/PlayerView.tsx#L80-L83) now attaches a `WeakMap`-cached graph (`mediaAudioGraphCache`, surviving React StrictMode double-mounts) and keeps the underlying `<video>` element unmuted at full gain:

```mermaid
flowchart LR
  V["video (volume=1, muted=false)"] --> S["MediaElementAudioSourceNode"]
  S --> DSP["DSP Chain (Off / Dialogue / Night)"]
  DSP --> MG["masterGain (setTargetAtTime, tau=0.015s)"]
  MG --> OUT["ctx.destination"]
  S --> AA["BiquadFilter lowpass (7200 Hz, Q=0.707)"]
  AA --> PROC["ScriptProcessorNode (2048) -> 16 kHz s16le PCM"]
  PROC --> SINK["sinkGain (gain=0)"]
  SINK --> OUT
  PROC -. "200 ms chunks" .-> HTTP["POST /s/:token/captions/pcm"]
```

- **Pre-Gain AI Caption Tap** ([PlayerView.tsx](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/components/PlayerView.tsx#L429-L486)): Taps `source` directly *before* `masterGain` and the DSP chain through a `7200 Hz` (`Q = 0.707`) Butterworth low-pass anti-aliasing filter into the fractional linear-interpolation 16 kHz resampler.
- **Click-Free Gain Control** ([PlayerView.tsx](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/components/PlayerView.tsx#L275-L290)): User volume and mute state are applied exclusively on `masterGain.gain` via `setTargetAtTime(target, ctx.currentTime, 0.015)`.
- **Unmount Persistence Flush** ([PlayerView.tsx](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/components/PlayerView.tsx#L529-L536)): Any pending debounced `volSaveTimerRef` volume save is flushed synchronously on player unmount.

---

## 3. P1 Fixes — Live Captions Sidecar & Asset Script

### Sidecar Manager ([captions.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/captions.rs))
- **Serialized Lifecycle**: Both `start()` and `stop()` acquire `lifecycle_mu` ([captions.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/captions.rs#L157-L319)), preventing orphaned Python processes during rapid `V` toggles or app quit.
- **Deadlock-Free `stderr` Tail Buffer**: Child `stderr` is continuously drained into a bounded `1024`-byte UTF-8 char-boundary-safe tail buffer ([captions.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/captions.rs#L222-L246)), preventing pipe deadlocks on verbose CUDA or Hugging Face logs.
- **Unexpected EOF Surface**: If Python `stdout` closes without a prior JSON `error` event, the reader task emits `vibetv://caption-status` with the last non-empty `stderr` snippet (or a retry prompt) so the HUD never stalls indefinitely on `"Warming up..."` ([captions.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/captions.rs#L294-L308)).
- **Warm Reuse State Sync**: Reusing an already-running worker for the same model immediately re-emits the cached `"ready"` or `"loading"` state to the frontend ([captions.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/captions.rs#L161-L166)).
- **Pure Event Classifier & Tests**: Extracted `WorkerEvent` and `classify_worker_event(line: &str)` ([captions.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/captions.rs#L14-L83)) with unit tests (`classifies_utf8_caption_status_error_and_clear_events`, `ignores_malformed_and_oversized_worker_lines`) covering Hinglish/UTF-8 text, status/error/clear lines, non-JSON warnings, and `>64 KB` line rejection.

### Python Caption Worker ([caption_worker.py](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/sidecar/caption_worker.py))
- **Startup Import Guard**: Defined `emit()` above dependency imports, removed the duplicate `emit()`, and wrapped `ctranslate2`, `numpy`, and `faster_whisper` imports in `try/except` to emit a structured JSON `{"type": "error", ...}` before exiting ([caption_worker.py](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/sidecar/caption_worker.py#L45-L58)).
- **Immediate Zap Reset**: Checked `reset_file` *before* the `step_sec` inference throttle ([caption_worker.py](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/sidecar/caption_worker.py#L255-L274)) so LocalAgreement-2 buffers clear immediately on channel change.
- **Accurate Fallback Model Reporting**: `load_model()` returns `(m, actual_model, device, ctype)` so `ready` status reports `actual_model` (e.g., `small.en`) when CUDA initialization falls back to CPU ([caption_worker.py](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/sidecar/caption_worker.py#L148-L197)).

### Asset Sync Script ([sync_desktop_assets.py](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/scripts/sync_desktop_assets.py))
- Added missing `import json` ([sync_desktop_assets.py](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/scripts/sync_desktop_assets.py#L7)), resolving an immediate `NameError` crash during asset sync.

---

## 4. P1 Fixes — Local Proxy, Storage, DVR, Scheduler & Boot

### Localhost Streaming Proxy ([proxy.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/proxy.rs))
- **UTF-8 BOM Stripping**: Stripped leading `\u{feff}` in `rewrite_manifest` ([proxy.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/proxy.rs#L347)), `handle_proxy` ([proxy.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/proxy.rs#L468)), and `resolve_remux_inputs` ([proxy.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/proxy.rs#L610)).
- **`206` Redirect Manifest Refetch**: When a redirected feed (such as `jmp2.uk`) returns `206 Partial Content` for an `.m3u8` manifest after receiving a `Range` header, `handle_proxy` refetches cleanly without `Range` ([proxy.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/proxy.rs#L443-L463)).
- **Attribute Boundary Enforcement**: `extract_quoted_attr` ([proxy.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/proxy.rs#L565-L584)) and `find_uri_attr` ([proxy.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/proxy.rs#L280-L300)) require delimiter boundaries (`:`, `,`, space, tab) so `SUB-AUDIO=` or `MYGROUP-ID=` cannot false-match `AUDIO=` or `GROUP-ID=`.
- **Remux Shutdown Race & Async Hygiene**: `handle_remux` checks `*srx.borrow()` prior to `tokio::select!` ([proxy.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/proxy.rs#L876-L883)); `handle_timeshift` uses `tokio::fs::canonicalize` ([proxy.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/proxy.rs#L940-L943)); `handle_dvr` offloads store/path validation to `tokio::task::spawn_blocking` and eliminates all 4 non-test `.unwrap()` calls ([proxy.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/proxy.rs#L978-L1052)); `start_proxy_server` wires `with_graceful_shutdown` to `shutdown_tx` ([proxy.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/proxy.rs#L1123-L1131)); added `type DnsCacheMap` alias ([proxy.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/proxy.rs#L214)).
- **Unit Tests**: Added `strips_utf8_bom_blocks_encoded_ssrf_and_enforces_attr_boundaries` ([proxy.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/proxy.rs#L1285-L1313)) validating BOM removal, decimal/hex/octal SSRF blocking (`2130706433`, `0x7f000001`, `0177.0.0.1`), `ads.service_id` query retention, and attribute boundaries.

### Settings & Bookmark Store ([store.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/store.rs))
- **Sanitization & Normalization**: `normalize_settings` resets non-finite (`NaN`/`±inf`) `volume` to `1.0` ([store.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/store.rs#L309-L313)) and normalizes `caption_model` ([store.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/store.rs#L314-L319)). `export_settings_sanitized` clears `last_sync_at = 0` ([store.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/store.rs#L341)), while `import_settings_json` preserves the machine's active `last_sync_at` ([store.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/store.rs#L356)).
- **Writability Probe & Bookmark Hygiene**: Added `ensure_dvr_dir_writable` using a `.vibetv_write_*.tmp` create/delete probe ([store.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/store.rs#L205-L220)), `prune_orphan_dvr_bookmarks` ([store.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/store.rs#L455-L468)), and `impl Default` for `AppSettings` and `AppStore`.
- **Unit Tests**: Added `normalizes_amoled_and_prunes_orphan_bookmarks` and `ensure_dvr_dir_writable_validates_dir_and_rejects_file` ([store.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/store.rs#L757-L802)).

### DVR Manager ([dvr.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/dvr.rs))
- **Pre-Flight Folder Validation**: `start_recording_impl` validates `ensure_dvr_dir_writable(&settings)?` before spawning FFmpeg ([dvr.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/dvr.rs#L286)).
- **Structured Params & Clean Stop**: Introduced `StartRecordingParams` ([dvr.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/dvr.rs#L66-L74)); `stop_recording_inner` drops `stdin` after flushing `q\n` before `wait()` ([dvr.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/dvr.rs#L375-L379)).
- **Janitor Hardening**: `run_storage_janitor` accumulates freed bytes with `saturating_add` and prunes pre-existing orphan bookmarks ([dvr.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/dvr.rs#L530-L587)); fixed clippy `let r = exited?;` in `reap_if_exited` ([dvr.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/dvr.rs#L208)).
- **Unit Test**: Added `janitor_purges_temp_2h_keeps_pinned_and_cleans_orphan_bookmarks` ([dvr.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/dvr.rs#L604-L671)).

### Scheduler & Boot ([scheduler.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/scheduler.rs), [lib.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/lib.rs))
- **Pure Scheduler Classifiers**: Extracted `classify_alert` and `classify_schedule` ([scheduler.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/scheduler.rs#L33-L59)) with unit tests covering the 2 s alert lead window, 24 h already-fired dedupe, >10 m stale sleep-past cutoff, midnight UTC rollover, expired schedule cancellation, 3 s start window, and ignoring non-`PENDING` rows.
- **Boot Recovery & Window Vibrancy**: [lib.rs](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src-tauri/src/lib.rs#L534-L619) resets stale `"RECORDING"` schedules to `"FAILED"` at boot, evaluates `tauri::Theme::Light` when `theme_mode == "system"` for frame-0 acrylic tint, falls back to `apply_blur` if `apply_acrylic` fails, and marks `start_dvr_recording` with `#[allow(clippy::too_many_arguments)]` to preserve the Tauri IPC signature.

---

## 5. P1/P2 Frontend Fixes & Visual/UX Polish

| Area | Change Summary | Location |
|---|---|---|
| **Boot Theme & Automations** | Added `settingsLoaded` gate so `DEFAULT_SETTINGS` never overwrites pre-painted theme; `syncAutomationsFromEpg` cancels pending `FOLLOW_RULE` schedules and prunes stale `auto_*` alerts on unfollow/unnotify while preserving manual reminders; re-runs sync inside `handleToggleFollow` | [App.tsx](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/App.tsx#L78-L295), [App.tsx](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/App.tsx#L807-L826) |
| **Dismissed Shows Parity** | Case-insensitive `dismissedShows` lookup for mixed-case keys synced from mobile | [TodayView.tsx](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/components/TodayView.tsx#L50-L60) |
| **Sync Cap & Picks Dedupe** | Pre-`fetch` 16 KB UTF-8 byte-length guard; deduplication by `(channelId, startEpoch)` and `(channelId, lowercased title)` | [sync.ts](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/services/sync.ts#L210-L217), [highlights.ts](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/services/highlights.ts#L60-L76) |
| **Pre-Paint Theme & A11y CSS** | Removed hardcoded `class="dark"` & `text-white` in `index.html`; CSP-safe `localStorage`/`matchMedia` theme boot in `main.tsx`; added `@media (prefers-reduced-transparency: reduce)` & `@media (prefers-reduced-motion: reduce)` | [index.html](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/index.html), [main.tsx](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/main.tsx#L6-L17), [theme.css](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/styles/theme.css#L519-L547) |
| **Player HUD Polish** | `max-w-[min(82vw,860px)]` subtitle width cap for ultrawide displays; Top-HUD `AI CC` / `AUTO AI CC` / `CC` pill; active ring + green dot on Subtitles button; compact `w-20 lg:w-24` volume slider for `960x600` | [PlayerView.tsx](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/components/PlayerView.tsx#L2117-L2519) |
| **Banner, TitleBar & Modals** | `bottom-24` banner clearance (`darkOverlay && !isPip`); TitleBar focus/blur opacity dip & `Esc` search clear/blur with `stopPropagation()`; `EpgGuideModal` Retry (`retryRev`), `aria-label` + `maxLength={6}` inputs, `select:not([disabled])` focus trap, updated `ShortcutsModal` (`G` in Player, `Enter`/`Space` in Channel Grid) | [GlassBanner.tsx](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/components/GlassBanner.tsx#L21), [TitleBar.tsx](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/components/TitleBar.tsx#L50-L133), [Modals.tsx](file:///c:/Users/Suraj/Documents/Antigravity/vibeTv/desktop/src/components/Modals.tsx#L36-L787) |

---

## 6. Build, Test & Release Verification

| Check | Result |
|---|---|
| `cd desktop && npm run build` (`tsc --noEmit && vite build`) | **PASS** (`dist/index.html` 0.48 kB, CSS 41.77 kB, JS 922.45 kB) |
| `cd desktop && npm test` (`vitest run`) | **PASS** (15/15 across 2 test files) |
| `cargo test --manifest-path desktop/src-tauri/Cargo.toml` | **PASS** (19/19 in 0.12s) |
| `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml --all-targets` | **PASS** (0 warnings) |
| `python -m py_compile desktop/sidecar/caption_worker.py scripts/sync_desktop_assets.py` | **PASS** |
| NSIS Release Bundle (`npx tauri build` with `C:\Users\Suraj\.cargo\bin` on `PATH`) | **PASS** (`VibeTV_2.5.1_x64-setup.exe`, `4.12 MiB` / `4,319,496` bytes) |
| Frozen Scope Guard (`app/src/`, `release/`, `cloudflare-worker/`, `dist/`, `tools/`) | **VERIFIED** (zero edits) |

---

## 7. Manual Hardware Smoke-Test Checklist

- [ ] **RTX CUDA + Mute-Safe AI Captions**: Press `V` on a live English feed, mute audio (`M` or slider `0`), verify `masterGain` silences speakers while `AI CC` / `AUTO AI CC` continues streaming words, then zap channels and confirm immediate LocalAgreement-2 reset.
- [ ] **Samsung IN / HEVC / Travelxp `#506`**: Verify `#506` Travelxp HD plays smoothly (including `/remux` on WebView2 without HEVC hardware decode), JioTV 24h EPG (`jioId: 164`) loads, and `ads.service_id` Samsung FAST feeds stream without `206` manifest errors.
- [ ] **PC ↔ Phone `/v1/sync`**: Generate/enter a 6-character code in Settings, Push and Pull between Phone and Desktop, and confirm `amoled` maps to `dark`, mixed-case `dismissedShows` stay dismissed, and desktop-only settings (`dvrDir`, `volume`, `captionModel`) remain intact.
- [ ] **Windows 11/10 DWM Acrylic + Tray Quit**: Test Light, Dark, and System themes on frame-0 launch; close window to System Tray, start/stop a recording, and click **Quit VibeTV** in tray to verify zero orphan `ffmpeg.exe` or `python.exe` processes remain.
- [ ] **Unwritable `dvrDir` Handling**: Point `dvrDir` to a read-only path or existing file path and attempt recording; confirm `ensure_dvr_dir_writable` rejects cleanly with a clear error banner and does not spawn FFmpeg.
- [ ] **Search `Esc` & Guide Retry**: Focus search (`Ctrl+K`), type a query, press `Esc` once to clear text and a second time to blur without closing the app; trigger an offline state in `EpgGuideModal`, restore network, and click **Retry**.
- [ ] **DPI Scaling & Ultrawide Layout**: Verify `960x600` minimum window size (compact volume slider, no HUD overflow), mixed-DPI Mini PiP placement, and `max-w-[min(82vw,860px)]` subtitle line width on ultrawide monitors.
