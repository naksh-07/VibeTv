# VibeTV PC v2.5.1 Parity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the VibeTV PC desktop app (`vibetv-desktop`, currently `v2.4.1` / 21 channels) to full feature, catalog, EPG, theme, backend, and cross-device sync parity with VibeTV Mobile `v2.5.1` (`vibetv-mobile`, 36 channels), while preserving desktop-exclusive RTX CUDA live AI captions and leaving the frozen Android TV & Mobile codebases completely untouched.

**Architecture:** All edits execute on branch `vibetv-desktop` after bringing over the shared backend/catalog/data commits from `vibetv-mobile` (`cloudflare-worker/`, `app/src/main/assets/channels.json`, `dist/`, `tools/sync_live_epg.py`) without modifying `app/` source code. The PC app keeps its Tauri 2.0 + Rust (`axum` proxy, `dvr`, `scheduler`, `store`, `captions`) + React 18 / TypeScript / Tailwind / `hls.js` architecture, adding CSS custom-property theming (`system` / `light` / `dark` / `amoled`), Cloudflare-only Daily Picks, `/v1/sync` personal sync, Web Audio DSP, Sleep Timer, Audio-Only mode, DVR Moments bookmarks, quality cap, and Auto-CC on mute.

**Tech Stack:** Tauri 2.0 (Rust, `axum`, `reqwest`, `window-vibrancy`, `serde`), React 18, TypeScript 5.7, Vite 6, Tailwind CSS 3.4, `hls.js` 1.5, Web Audio API, Vitest (frontend tests), Cargo test (Rust tests), Python `faster-whisper` sidecar (preserved as-is).

**Spec:** Baseline deltas verified directly between `vibetv-desktop` (`b80d439`) and `vibetv-mobile` (`8cdb623`). Key source-of-truth references on `vibetv-mobile`:
- `app/src/main/assets/channels.json` (36 channels)
- `app/src/main/java/com/naksh/liteiptv/data/EpgRepository.kt` (strict `JIO_CHANNEL_MAP`)
- `app/src/main/java/com/naksh/liteiptv/data/NetworkConfig.kt` (prefs & defaults)
- `app/src/main/java/com/naksh/liteiptv/player/audio/AudioDspMaster.kt` (DSP parameters)
- `app/src/mobile/java/com/naksh/liteiptv/mobile/ai/DailyCurationWorker.kt` (`/v1/epg/highlights` contract)
- `app/src/mobile/java/com/naksh/liteiptv/mobile/sync/CloudSyncManager.kt` (`/v1/sync` contract)
- `app/src/mobile/java/com/naksh/liteiptv/mobile/dvr/DvrBookmarkStore.kt` (DVR Moments contract)
- `app/src/mobile/res/values/colors.xml` & `values-night/colors.xml` (Warm Light & Dark tokens)
- `cloudflare-worker/src/ai_highlights.js`, `sync.js`, `index.js`

## Global Constraints

- **Frozen Android Apps:** Do NOT edit any Kotlin/XML/Gradle files under `app/`. Only `desktop/`, `scripts/sync_desktop_assets.py`, and shared JSON/Worker files (when syncing onto `vibetv-desktop`) are in scope.
- **Preserve Desktop Exclusives:** Keep `desktop/src-tauri/src/captions.rs`, `desktop/sidecar/caption_worker.py` (RTX CUDA float16 + LocalAgreement-2), tray icon, single-instance lock, and keyboard navigation working without regression.
- **Zero Client AI Keys:** Daily Top 5 curation must come solely from Cloudflare Worker `{workerBaseUrl}/v1/epg/highlights`. Legacy `geminiApiKey` / `geminiModel` / `aiEnabled` prefs must be ignored and cleared cleanly.
- **Strict Region-Matched EPG:** `JIO_EPG_MAP` must contain ONLY `{ channelId: 506, jioId: 164 }` (Travelxp HD). Never re-add stale JioTV IDs for `#125`, `#127`, or `#1503`.
- **Sync Payload Schema Compatibility:** `/v1/sync?code=XXXXXX` (`^[A-Z0-9]{6}$`, no ambiguous `0/O/1/I` on generation, max 16 KB) must round-trip all 10 keys verbatim (`favorites`, `followedShows`, `dismissedShows`, `themeMode`, `sessionBudgetMin`, `windDownHour`, `lastChannelId`, `audioDspMode`, `dataSaverHeight`, `autoCcOnMute`) so pushing from PC never wipes phone settings.
- **Always-Dark Logo Tile:** Channel logos must render on `#191715` (light mode) / `#101014` (dark/AMOLED) backing tiles so white-ink logos remain legible in Warm Light mode.
- **Version Target:** Bump `desktop/package.json`, `desktop/src-tauri/Cargo.toml`, and `desktop/src-tauri/tauri.conf.json` to `2.5.1`.
- **Zero Secrets:** Never commit API keys, tokens, or private LAN IPs.

## Review Focus

1. **Upgrading an existing `v2.4.1` `settings.json`:** Must deserialize cleanly with new defaults (`themeMode: "system"`, `audioDspMode: "dialogue"`, `dataSaverHeight: 0`, `autoCcOnMute: false`, `syncCode: ""`, `lastSyncAt: 0`) and drop legacy `geminiApiKey` without backing up/wiping favorites or follow rules.
2. **Web Audio DSP + RTX Live Captions sharing `AudioContext`:** Attaching BiquadFilter + DynamicsCompressorNode must never double-call `createMediaElementSource(video)` (which throws `InvalidStateError`) or break PCM capture into `caption_worker.py`.
3. **Syncing from PC to Phone after switching `audioDspMode` / `dataSaverHeight`:** Must preserve exact enum values (`off|dialogue|night`, `0|480|720|1080`, `system|light|dark|amoled`) expected by `cloudflare-worker/src/sync.js` and reject invalid 6-char codes before network calls.
4. **Warm Light mode over Windows 11 DWM acrylic:** Applying dark acrylic tint behind `#ECE6DC` Warm Paper surfaces creates muddy grey washes; DWM tint must switch dynamically when `themeMode` resolves to light vs dark/AMOLED.
5. **Samsung IN FAST stream URLs (`#4610`–`#4624`):** Macro placeholders (`{PSID}`, `{TARGETOPT}`, etc.) and redirects on `sis-global.prod.samsungtv.plus` / `cdn-uw2-prod.tsv2.amagi.tv` / `jmp2.uk` must pass SSRF validation and play cleanly through `proxy.rs` without stripping required `ads.service_id` query parameters.

---

## File Structure Map

- **Branch Sync / Assets:**
  - `desktop/public/channels.json` (21 → 36 channels)
  - `scripts/sync_desktop_assets.py` (sync 36 channels cleanly, keep 21 bundled PNG logos + icons)
  - `cloudflare-worker/`, `dist/`, `tools/sync_live_epg.py` (synced from `vibetv-mobile` onto `vibetv-desktop`)
- **Rust Backend (`desktop/src-tauri/src/`):**
  - `store.rs` — add `v2.5.1` `AppSettings` fields, legacy Gemini field stripping, and `DvrBookmark` store (`dvr_bookmarks.json`, 3s dedupe)
  - `lib.rs` — register `set_window_theme`, `get_dvr_bookmarks`, `add_dvr_bookmark`, `remove_dvr_bookmark`, `sync_push`, `sync_pull` (or frontend `fetch` + Rust `store`—using frontend `fetch` keeps TLS/CORS simple, see Task 4)
  - `proxy.rs` — verify Samsung IN / Amagi / `jmp2.uk` manifest rewriting & tests
- **Frontend Core (`desktop/src/`):**
  - `types.ts` — add `ThemeMode`, `AudioDspMode`, `DataSaverHeight`, `DvrBookmark`, updated `AppSettings`, `AiPick` source metadata
  - `styles/theme.css` — semantic CSS variables for Warm Light, OLED Dark, True AMOLED; replace hardcoded dark glass classes
  - `services/api.ts` — remote channel sync, strict `JIO_EPG_MAP`, Cloudflare `/v1/epg/highlights` parser, `/v1/sync` client (`generateSyncCode`, `normalizeSyncCode`, `pushPersonalSync`, `pullPersonalSync`), bookmark IPC wrappers
  - `services/highlights.ts` — replace `services/gemini.ts` (delete `gemini.ts`)
  - `services/audioDsp.ts` — Web Audio API DSP graph (`off` / `dialogue` / `night`) matching `AudioDspMaster.kt`
- **Frontend Components (`desktop/src/components/`):**
  - `ChannelLogo.tsx` — enforce always-dark logo backing tile across all themes
  - `TitleBar.tsx` — theme-aware tokens + quick sync status / refresh spin feedback
  - `LiveView.tsx` — 36-channel discovery, language/category pills, `Resume Last` pill, remote sync indicator
  - `TodayView.tsx` — Cloudflare Daily Top 5, source badge (`Curated`/`Pick`), dismiss (`dismissedShows`), follow/remind/tune
  - `LibraryView.tsx` — bookmark counts on DVR cards, theme-aware styling
  - `PlayerView.tsx` — DSP mode control, Sleep Timer, Audio-Only overlay, DVR Moments (`B` shortcut + scrubber dots + popover), `hls.autoLevelCapping` (`dataSaverHeight`), Auto-CC on mute, shared `AudioContext`
  - `Modals.tsx` — Settings modal (Theme 4-way selector, Personal Sync card, Audio DSP, Quality Cap, Auto-CC on Mute; remove Gemini API key inputs), ShortcutsModal (`B` bookmark, `A` audio-only, `D` DSP cycle, `Z` sleep timer)
  - `App.tsx` — wire theme resolution (`matchMedia('prefers-color-scheme: dark')` + `set_window_theme`), remote catalog sync on boot, Cloudflare highlights sync, legacy Gemini cleanup, and all new callbacks
- **Tests:**
  - `desktop/src/services/__tests__/v251.test.ts` (Vitest)
  - `desktop/src-tauri/src/store.rs` (`#[cfg(test)] mod tests`)
  - `desktop/src-tauri/src/proxy.rs` (extend existing `#[cfg(test)] mod tests`)

---

### Task 1: Branch Prep, Shared Catalog/Worker Sync & Asset Pipeline

**Files:**
- Branch checkout: `vibetv-desktop` (do not disturb `vibetv-mobile` or untracked release APKs)
- Sync from `vibetv-mobile` onto `vibetv-desktop`: `cloudflare-worker/`, `dist/`, `tools/sync_live_epg.py`, `app/src/main/assets/channels.json` (data only)
- Modify: `scripts/sync_desktop_assets.py`
- Regenerate: `desktop/public/channels.json`
- Test: `desktop/src-tauri/src/proxy.rs` (`#[cfg(test)]` test for Samsung IN / Amagi URLs)

**Interfaces:**
- Produces: 36-channel `desktop/public/channels.json` matching `vibetv-mobile`'s `app/src/main/assets/channels.json` schema (`id`, `name`, `category`, `streamUrl`, `logo`, `language`, `tvgId`, `backupUrls`, `stream_preset`, etc.).

- [ ] **Step 1: Verify clean working tree and switch to `vibetv-desktop`**
  Confirm `git status` shows only untracked APKs or clean tree (stash if needed before switching). Checkout `vibetv-desktop`. Create a working branch if desired: `git checkout -b feat/desktop-v251-parity`.
- [ ] **Step 2: Pull shared data & Worker code from `vibetv-mobile` without touching `app/src/`**
  ```bash
  git checkout vibetv-mobile -- cloudflare-worker dist tools/sync_live_epg.py app/src/main/assets/channels.json
  ```
  Verify `git diff --name-only -- app/src/` is empty.
- [ ] **Step 3: Update `scripts/sync_desktop_assets.py` and run it**
  Ensure the script copies all 36 channels from `app/src/main/assets/channels.json` to `desktop/public/channels.json` without hardcoding "21" in assertions/logs, while keeping all 21 bundled PNG logos and 34 SVG icons synced. Run `python scripts/sync_desktop_assets.py` and verify `desktop/public/channels.json` has 36 entries (`#4610` Wild Flix through `#4624` INWONDER included).
- [ ] **Step 4: Write failing proxy unit test for Samsung IN / Amagi URLs**
  In `desktop/src-tauri/src/proxy.rs`, add test `allows_samsung_in_and_preserves_service_id_query()` verifying `is_safe_remote_url` allows `https://sis-global.prod.samsungtv.plus/v1/tvpprd/sc-ohk7kpeength5.m3u8?ads.service_id=IN460000250` and `https://cdn-uw2-prod.tsv2.amagi.tv/linear/amg00861-terninternation-inwonder-samsungin/playlist.m3u8`, and `rewrite_manifest` preserves query params.
- [ ] **Step 5: Run `cargo test --manifest-path desktop/src-tauri/Cargo.toml proxy::tests`**
  Fix `proxy.rs` only if any assertion fails (e.g., macro/percent-encoding handling). Expected: PASS.
- [ ] **Step 6: Commit**
  ```bash
  git add cloudflare-worker dist tools/sync_live_epg.py app/src/main/assets/channels.json scripts/sync_desktop_assets.py desktop/public/channels.json desktop/src-tauri/src/proxy.rs
  git commit -m "chore(desktop): sync 36-channel catalog, exact EPG data, and Worker v2.5.1"
  ```

---

### Task 2: Rust Backend — `AppSettings` v2.5.1, DVR Bookmarks & Dynamic Window Theme

**Files:**
- Modify: `desktop/src-tauri/src/store.rs`
- Modify: `desktop/src-tauri/src/lib.rs`
- Modify: `desktop/src/types.ts`

**Interfaces:**
- Produces (Rust `AppSettings`, camelCase JSON):
  - `themeMode: "system" | "light" | "dark" | "amoled"` (default `"system"`)
  - `audioDspMode: "off" | "dialogue" | "night"` (default `"dialogue"`)
  - `dataSaverHeight: 0 | 480 | 720 | 1080` (default `0`)
  - `autoCcOnMute: bool` (default `false`)
  - `syncCode: String` (default `""`)
  - `lastSyncAt: i64` (default `0`)
  - Legacy `aiEnabled`, `geminiApiKey`, `geminiModel` removed from struct (serde ignores unknown keys on load, so old `v2.4.1` `settings.json` migrates cleanly and drops them on next save).
- Produces (Rust `DvrBookmark`, stored in `dvr_bookmarks.json` keyed by `recording_id: String`):
  - `{ id: String, positionMs: u64, label: String, createdAtMs: i64 }`
- Produces Tauri commands:
  - `get_dvr_bookmarks(recording_id: String) -> Vec<DvrBookmark>`
  - `add_dvr_bookmark(recording_id: String, position_ms: u64, label: String) -> Result<Vec<DvrBookmark>, String>` (3,000ms deduplication window, sorted by `position_ms`)
  - `remove_dvr_bookmark(recording_id: String, bookmark_id: String) -> Result<Vec<DvrBookmark>, String>`
  - `set_window_theme(theme: String) -> Result<(), String>` (`"light"` | `"dark"` | `"amoled"`)

- [ ] **Step 1: Write failing Rust unit tests in `desktop/src-tauri/src/store.rs`**
  - `migrates_v241_settings_without_losing_favorites()`: parses legacy JSON containing `geminiApiKey: "old-key"`, `favoriteChannelIds: [127, 506]`, missing all new v2.5.1 keys → asserts favorites preserved, defaults applied (`theme_mode == "system"`, `audio_dsp_mode == "dialogue"`, `data_saver_height == 0`, `auto_cc_on_mute == false`, `sync_code == ""`).
  - `dvr_bookmarks_dedupe_within_3s_and_sort()`: adds bookmarks at `15000ms`, `16500ms` (replaces first), and `5000ms` → asserts length 2, sorted `[5000, 16500]`, remove works cleanly.
- [ ] **Step 2: Run `cargo test --manifest-path desktop/src-tauri/Cargo.toml store::tests`**
  Expected: FAIL (fields & bookmark methods not yet defined).
- [ ] **Step 3: Implement `AppSettings` updates, `DvrBookmark` CRUD in `store.rs`, and Tauri commands in `lib.rs`**
  In `set_window_theme`, clear/switch `window_vibrancy` tint cleanly:
  - `"light"` → warm acrylic tint `(236, 230, 220, 235)`
  - `"dark"` → obsidian acrylic tint `(10, 10, 14, 175)`
  - `"amoled"` → clear vibrancy or deep solid `(0, 0, 0, 255)` for true pitch black
  Register all 4 new commands in `tauri::generate_handler![...]`.
- [ ] **Step 4: Update `desktop/src/types.ts`**
  Add `ThemeMode`, `AudioDspMode`, `DataSaverHeight`, `DvrBookmark`, `PersonalSyncPayload`, and update `AppSettings` + `AiPick` (add `source?: string`).
- [ ] **Step 5: Run `cargo test --manifest-path desktop/src-tauri/Cargo.toml store::tests`**
  Expected: PASS.
- [ ] **Step 6: Commit**
  ```bash
  git add desktop/src-tauri/src/store.rs desktop/src-tauri/src/lib.rs desktop/src/types.ts
  git commit -m "feat(desktop): add v2.5.1 settings schema, DVR bookmarks store, and dynamic window theme"
  ```

---

### Task 3: Cloudflare-Only Daily Picks, Remote Catalog Sync & Strict EPG

**Files:**
- Modify: `desktop/src/services/api.ts`
- Create: `desktop/src/services/highlights.ts`
- Delete: `desktop/src/services/gemini.ts`
- Create: `desktop/src/services/__tests__/v251.test.ts` (add Vitest devDep in `desktop/package.json` if absent)

**Interfaces:**
- Produces in `desktop/src/services/api.ts`:
  - `loadChannels(workerBaseUrl: string): Promise<Channel[]>` (tries `/v1/channels` → `raw.githubusercontent.com/.../dist/master_catalog.json` → bundled `/channels.json`; validates non-empty array with `id` and `streamUrl`)
  - `JIO_EPG_MAP = [{ channelId: 506, jioId: 164 }]` (strictly #506 only)
  - `getDvrBookmarks`, `addDvrBookmark`, `removeDvrBookmark`, `setWindowTheme` IPC wrappers
- Produces in `desktop/src/services/highlights.ts`:
  - `parseCloudflareHighlights(rawJson: string, nowMs?: number): DailyAiCuration | null`
  - `fetchCloudflareHighlights(workerBaseUrl: string, nowMs?: number): Promise<DailyAiCuration | null>` (hits `GET {workerBaseUrl}/v1/epg/highlights`)
  - `fetchHighlightsStatus(workerBaseUrl: string): Promise<{ kvBound: boolean; source?: string; updatedAt?: number } | null>`

- [ ] **Step 1: Write failing Vitest unit tests in `desktop/src/services/__tests__/v251.test.ts`**
  - `parseCloudflareHighlights filters expired shows and maps badge from source`: expired show (`end <= nowMs`) dropped; `"gemini"` source gets badge `"Curated"`, heuristic/fallback gets `"Pick"`; junk titles (`"TBA"`, `"HF_A01059143U"`) dropped.
  - `JIO_EPG_MAP contains strictly channel 506 -> 164`.
- [ ] **Step 2: Run `npm --prefix desktop test -- --run`**
  Expected: FAIL (`highlights.ts` missing, stale `JIO_EPG_MAP`).
- [ ] **Step 3: Implement `highlights.ts`, update `api.ts`, and delete `gemini.ts`**
  Match `DailyCurationWorker.kt`'s exact parsing logic (source tagging, IST date formatting, junk title regex `/^[A-Z0-9]{2,}_[A-Z0-9]{4,}$/`). Ensure `fetchNowNextEpg` still cleanly merges `dist/epg_live.json` + `#506` JioTV + Worker `/v1/epg/now-next`.
- [ ] **Step 4: Run `npm --prefix desktop test -- --run` and `npm --prefix desktop run build`**
  Expected: PASS, zero TS errors referencing `gemini.ts`.
- [ ] **Step 5: Commit**
  ```bash
  git add desktop/package.json desktop/package-lock.json desktop/src/services/api.ts desktop/src/services/highlights.ts desktop/src/services/__tests__/v251.test.ts
  git rm desktop/src/services/gemini.ts
  git commit -m "feat(desktop): switch to Cloudflare-only Daily Picks, remote 36ch sync, and strict EPG"
  ```

---

### Task 4: Personal Cross-Device Sync (`Phone ↔ PC` via `/v1/sync`)

**Files:**
- Create: `desktop/src/services/sync.ts`
- Test: `desktop/src/services/__tests__/v251.test.ts` (extend)

**Interfaces:**
- Produces in `desktop/src/services/sync.ts`:
  - `generateSyncCode(): string` (6 chars from `"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"`, via `crypto.getRandomValues`)
  - `normalizeSyncCode(raw: string): string` (`^[A-Z0-9]{6}$` else `""`)
  - `buildSyncPayload(settings: AppSettings): PersonalSyncPayload` (exact 10-key schema from `cloudflare-worker/src/sync.js`)
  - `applySyncPayload(prev: AppSettings, payload: PersonalSyncPayload): AppSettings` (sanitizes enums/ranges, preserves desktop-only fields like `dvrDir`, `volume`, `aiCaptionsEnabled`, `captionModel`, `startWithWindows`, `autoRecordShows`)
  - `pushPersonalSync(settings: AppSettings, rawCode: string): Promise<{ ok: boolean; code?: string; updatedAt?: number; message: string }>`
  - `pullPersonalSync(settings: AppSettings, rawCode: string): Promise<{ ok: boolean; updated?: AppSettings; themeChanged?: boolean; message: string }>`

- [ ] **Step 1: Write failing tests in `v251.test.ts`**
  - `generateSyncCode avoids ambiguous 0/O/1/I and returns 6 uppercase chars`
  - `buildSyncPayload matches Cloudflare sync.js 10-key schema`
  - `applySyncPayload updates shared prefs while preserving desktop-only fields` (verifies `dvrDir`, `captionModel`, `aiCaptionsEnabled`, `autoRecordShows` untouched; invalid `themeMode` falls back safely).
- [ ] **Step 2: Run `npm --prefix desktop test -- --run`**
  Expected: FAIL.
- [ ] **Step 3: Implement `desktop/src/services/sync.ts`**
  Use `fetch()` with 8s `AbortController` timeout matching `CloudSyncManager.kt`. Handle HTTP `400`, `404` (`"No saved profile for <CODE> yet"`), and offline errors cleanly.
- [ ] **Step 4: Run `npm --prefix desktop test -- --run`**
  Expected: PASS.
- [ ] **Step 5: Commit**
  ```bash
  git add desktop/src/services/sync.ts desktop/src/services/__tests__/v251.test.ts
  git commit -m "feat(desktop): add Cloudflare KV personal cross-device sync client"
  ```

---

### Task 5: Warm Light, OLED Dark & True AMOLED Design System

**Files:**
- Modify: `desktop/src/styles/theme.css`
- Modify: `desktop/src/components/ChannelLogo.tsx`
- Modify: `desktop/src/components/TitleBar.tsx`
- Modify: `desktop/src/components/GlassBanner.tsx`
- Modify: `desktop/src/components/LiveView.tsx`
- Modify: `desktop/src/components/TodayView.tsx`
- Modify: `desktop/src/components/LibraryView.tsx`

**Interfaces:**
- Produces CSS attribute contract on `document.documentElement`:
  - `data-theme="light" | "dark" | "amoled"`
  - Exact color tokens copied from `app/src/mobile/res/values/colors.xml` (Warm Paper `#ECE6DC`, cards `#F5F1E9`, espresso CTA `#1F1C18`, live `#C21E42`, amber `#8F5200`, green `#186A32`, logo tile `#191715`) and `values-night/colors.xml` (OLED `#08080A`, cards `#141418`, live `#FF375F`, amber `#F5B73B`, green `#30D158`, logo tile `#101014`), plus AMOLED (`#000000` canvas, `#0C0C0E` raised cards).
- Keeps Player HUD dark-translucent in all themes for video contrast (matching Mobile v2.5.1).

- [ ] **Step 1: Define semantic CSS tokens in `desktop/src/styles/theme.css`**
  Add `:root[data-theme="light"]`, `:root[data-theme="dark"]`, `:root[data-theme="amoled"]` blocks covering `--bg-root`, `--bg-canvas`, `--surface-raised`, `--surface-card-top/bottom`, `--surface-elevated`, `--input-bg`, `--border-hairline`, `--text-primary/secondary/tertiary`, `--btn-primary-bg/text`, `--accent-live`, `--accent-amber`, `--accent-green`, `--logo-tile-bg`, `--focus-ring`. Update `.glass-panel`, `.glass-card`, `.glass-pill`, `kbd.vibe-kbd`, and scrollbar thumbs to read those variables.
- [ ] **Step 2: Update `ChannelLogo.tsx`, `TitleBar.tsx`, and `GlassBanner.tsx`**
  Ensure `ChannelLogo` always wraps images in `background: var(--logo-tile-bg)` (`#191715` light / `#101014` dark). Swap hardcoded `text-white` / `bg-white/10` utilities in `TitleBar` and `GlassBanner` to theme variables.
- [ ] **Step 3: Update `LiveView.tsx`, `TodayView.tsx`, and `LibraryView.tsx`**
  - Replace hardcoded dark utilities with theme-variable classes so Warm Light mode passes WCAG AA readability with zero white-on-cream bugs.
  - `LiveView.tsx`: add `Resume Last` pill (when `lastChannelId` is valid), ensure all 36 channels & category/language chips (`All / Hindi / English / Subtitled`) filter cleanly, add smooth spin feedback on Refresh.
  - `TodayView.tsx`: show Cloudflare sync status + badge (`Curated` / `Pick`), wire `Dismiss` button (`dismissedShows`), `Follow`, `Remind`, and `Tune`.
  - `LibraryView.tsx`: accept `bookmarkCounts: Record<string, number>` and render a small Moments badge on DVR recording cards that have saved bookmarks.
- [ ] **Step 4: Build check**
  Run: `npm --prefix desktop run build`
  Expected: PASS (zero TypeScript or CSS errors).
- [ ] **Step 5: Commit**
  ```bash
  git add desktop/src/styles/theme.css desktop/src/components/ChannelLogo.tsx desktop/src/components/TitleBar.tsx desktop/src/components/GlassBanner.tsx desktop/src/components/LiveView.tsx desktop/src/components/TodayView.tsx desktop/src/components/LibraryView.tsx
  git commit -m "feat(desktop): add Warm Light, OLED Dark, and True AMOLED themes plus v2.5.1 view polish"
  ```

---

### Task 6: Player Upgrades — Web Audio DSP, Sleep Timer, Audio-Only, DVR Moments, Quality Cap & Auto-CC on Mute

**Files:**
- Create: `desktop/src/services/audioDsp.ts`
- Modify: `desktop/src/components/PlayerView.tsx`
- Test: `desktop/src/services/__tests__/v251.test.ts` (extend)

**Interfaces:**
- Produces in `desktop/src/services/audioDsp.ts`:
  - `DSP_PROFILES: Record<AudioDspMode, DspProfile>` matching `AudioDspMaster.kt` exact bands:
    - `off`: bypassed
    - `dialogue`: 4-band EQ (`80Hz -2.5dB`, `300Hz 0dB`, `2500Hz +3.5dB`, `7000Hz +1.5dB`) + limiter (`threshold -2dB`, `attack 0.001s`, `release 0.06s`, `ratio 12`)
    - `night`: 4-band EQ (`90Hz -4.5dB`, `320Hz +0.5dB`, `2400Hz +4.5dB`, `6800Hz +0.5dB`) + compressor (`threshold -26dB`, `ratio 4`, `knee 8`, `attack 0.005s`, `release 0.12s`) + makeup gain (`+4dB`) + limiter (`threshold -8dB`)
  - `applyDspMode(ctx: AudioContext, input: AudioNode, output: AudioNode, mode: AudioDspMode): DspChainHandle` (idempotent disconnect/reconnect; zero duplicate `createMediaElementSource` calls)

- [ ] **Step 1: Write failing DSP profile test in `v251.test.ts`**
  Assert `DSP_PROFILES.dialogue` and `DSP_PROFILES.night` match `AudioDspMaster.kt` exact frequencies, gains, and limiter thresholds, and `off` enables bypass.
- [ ] **Step 2: Run `npm --prefix desktop test -- --run`**
  Expected: FAIL.
- [ ] **Step 3: Implement `desktop/src/services/audioDsp.ts`**
  Cleanly chain `input → [4× BiquadFilterNode] → [CompressorNode (night)] → [MakeupGainNode (night)] → [LimiterCompressorNode] → output` with safe bypass routing for `off`.
- [ ] **Step 4: Wire all 6 player features into `PlayerView.tsx`**
  1. **Shared `AudioContext` + DSP**: Reuse the existing `audioCtxRef` and single `MediaElementAudioSourceNode` ref so both Web Audio DSP output and the RTX `caption_worker.py` PCM tap run cleanly together. Add DSP cycle button (`Off / Enhance Dialogue / Night Level`) + keyboard shortcut `D`.
  2. **Sleep Timer**: Presets `Off / 15m / 30m / 45m / 60m / 90m / End of Show`, live remaining-time pill, auto-pause & exit to Home with banner when timer expires. Shortcut `Z` cycles presets.
  3. **Audio-Only Mode**: Toggle hiding `<video>` behind a calm ambient audio card (channel logo, show title, DSP pill, `Restore Picture` button), capping `hls.autoLevelCapping = 0` when supported to minimize bandwidth while audio stays live. Shortcut `A`.
  4. **DVR Bookmarks ("Moments")**: Shown only when playing a `DvrRecording`. 1-tap Bookmark button (`B` shortcut), renders tiny amber marker dots along the scrubber track, and a popover list to jump to or delete saved moments.
  5. **Quality Cap (`dataSaverHeight`)**: Map `0 → -1` (auto max HD), `480/720/1080 →` highest `hls.levels` index with `height <= cap` via `hls.autoLevelCapping`.
  6. **Auto-CC on Mute**: When `settings.autoCcOnMute` is true and video transitions to muted (`M` key or volume `0`), auto-enable embedded CC or live AI captions (if available) and remember `autoCcFromMuteRef` so unmuting restores the previous caption state.
- [ ] **Step 5: Run `npm --prefix desktop test -- --run` and `npm --prefix desktop run build`**
  Expected: PASS.
- [ ] **Step 6: Commit**
  ```bash
  git add desktop/src/services/audioDsp.ts desktop/src/components/PlayerView.tsx desktop/src/services/__tests__/v251.test.ts
  git commit -m "feat(desktop): add Web Audio DSP, Sleep Timer, Audio-Only, DVR Moments, Quality Cap, and Auto-CC"
  ```

---

### Task 7: Settings Modal, Shortcuts Modal & `App.tsx` Integration + Version Bump `2.5.1`

**Files:**
- Modify: `desktop/src/components/Modals.tsx`
- Modify: `desktop/src/App.tsx`
- Modify: `desktop/package.json`
- Modify: `desktop/src-tauri/Cargo.toml`
- Modify: `desktop/src-tauri/tauri.conf.json`

**Interfaces:**
- Consumes: `loadChannels` (Task 3), `fetchCloudflareHighlights` (Task 3), `sync.ts` (Task 4), `theme.css` + `setWindowTheme` (Tasks 2 & 5), `PlayerView` new props (Task 6).

- [ ] **Step 1: Update `SettingsModal` and `ShortcutsModal` in `desktop/src/components/Modals.tsx`**
  - Remove client-side Gemini API key, model dropdown, and local AI toggle.
  - Add **Appearance**: 4-way segmented selector (`System` / `Warm Light` / `Dark` / `AMOLED`).
  - Add **Personal Sync (Phone ↔ PC)**: 6-char code input (auto-uppercased), `Generate`, `Push`, `Pull`, `Unlink`, and formatted `lastSyncAt` status.
  - Add **Playback & Audio**: Audio DSP selector (`Off` / `Enhance Dialogue` / `Night Level`), Quality Cap (`Auto HD` / `1080p` / `720p` / `480p`), and `Auto-CC on Mute` toggle.
  - Add **Daily Picks (Cloudflare Edge)**: Read-only sync status (`lastAiSyncStatus`) + `Refresh Picks` button.
  - Document new shortcuts in `ShortcutsModal`: `D` (Audio DSP), `A` (Audio-Only), `Z` (Sleep Timer), `B` (Bookmark DVR Moment).
- [ ] **Step 2: Wire everything cleanly in `desktop/src/App.tsx`**
  - Resolve `themeMode === "system"` via `window.matchMedia("(prefers-color-scheme: dark)")` listener, set `document.documentElement.dataset.theme`, and invoke `setWindowTheme(resolvedTheme)`.
  - On startup: call `loadChannels(workerBaseUrl)`, `fetchNowNextEpg(...)`, `fetchCloudflareHighlights(workerBaseUrl)` (replacing `runDailyGeminiCuration`).
  - Track `bookmarkCounts` for Library cards and refresh when DVR moments are added/removed.
  - Keep `onPullSync` applying updated `settings`, refreshing theme immediately, and showing confirmation banner.
- [ ] **Step 3: Bump versions to `2.5.1`**
  Update version field to `"2.5.1"` in `desktop/package.json`, `desktop/src-tauri/Cargo.toml`, and `desktop/src-tauri/tauri.conf.json`.
- [ ] **Step 4: Full Verification Gate**
  Run:
  ```bash
  npm --prefix desktop test -- --run
  npm --prefix desktop run build
  cargo test --manifest-path desktop/src-tauri/Cargo.toml
  npm --prefix desktop run tauri build
  ```
  Expected: All unit tests PASS, TypeScript & Vite build PASS, NSIS installer (`VibeTV_2.5.1_x64-setup.exe`) builds cleanly.
- [ ] **Step 5: Manual Hardware Smoke Checklist (before merging/releasing)**
  - Upgrade test over existing `v2.4.1` `settings.json` (favorites & follows intact, Gemini key dropped).
  - Switch between `Warm Light`, `OLED Dark`, `True AMOLED`, and `System`; verify channel logos stay sharp on dark tiles and DWM acrylic matches light/dark.
  - Test streaming new Samsung IN channels (`#4610` Wild Flix, `#4623` Brave Wilderness, `#4624` INWONDER) + `#506` Travelxp HD audio & EPG.
  - Test `Phone ↔ PC` `/v1/sync` Push from Phone → Pull on PC (and back), confirming favorites, theme, DSP, and dismissed shows sync without wiping desktop-only fields.
  - Test `Audio DSP` + `RTX CUDA Live AI Captions` running simultaneously (no `InvalidStateError`, crisp captions).
  - Test `Sleep Timer`, `Audio-Only`, `Quality Cap`, `Auto-CC on Mute`, and `DVR Moments` bookmark add/jump/delete.
- [ ] **Step 6: Commit**
  ```bash
  git add desktop/src/components/Modals.tsx desktop/src/App.tsx desktop/package.json desktop/src-tauri/Cargo.toml desktop/src-tauri/tauri.conf.json
  git commit -m "feat(desktop): VibeTV PC v2.5.1 full parity with Android Mobile v2.5.1"
  ```

---

## Optional Future Follow-Up (Out of Scope for v2.5.1)
- Bundle PNG logos for the 15 new Samsung IN channels (`#4610`–`#4624`) inside `desktop/public/logos/` for instant offline rendering (currently remote URLs from `channels.json` work online with monogram fallback offline).
- Automatic background `/v1/sync` debounce (push on change) once manual Push/Pull is verified stable on both devices.
