<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Status: Pivot to VibeTV Mobile (Mobile-First / Mobile-Only)
- **Platform Strategic Pivot**: TV branch/flavor deprioritized & frozen. 100% active focus shifted to refining **VibeTV Mobile** for Android smartphones (Android 8.0 to Android 15).
- **Core Mobile Stack**: `HomeActivity` (Discovery hub with 4 Linguistic Pillars, dynamic categories, live search, resume cards) + `MobilePlayerActivity` (Touch gestures, PiP, timeshifting/DVR, sub-400ms start).
- **Curated Catalog**: 114 Universal Elite Channels active across both asset bundle and Cloudflare edge worker.
- **Active Sprint**: Implementing 114-Channel Micro-EPG (`/v1/epg/now-next`) and Native Subtitles / Live Caption trigger for foreign channels on Mobile.

## Completed Milestones
- [x] Full-Scale Global IPTV Mining: Harvested 31,560 channels & 17,931 streams, indexed 2,862 channels into `dist/` and bundled into `app/src/main/assets/channels.json`.
- [x] Cloudflare Worker Edge Backend: Deployed at `vibetv-backend.riyasaksena502.workers.dev`, 9/9 automated tests passing.
- [x] Linguistic Pillar Selector: `[ 🇮🇳 Hindi ]`, `[ 🌍 English ]`, `[ 💬 Subtitled ]`, `[ 🌟 All ]` with dynamic category chip updating.
- [x] Mobile UI High-Fidelity Cards: Coil image loading, origin badge (`IN`, `US`, `UK`), CC subtitle badge, and EPG tickers.
- [x] Mobile Player Engine Optimization: 350ms playback start, Desktop Chrome UA header check bypass, auto subtitle track selection.
- [x] Automated Testing & APK Packaging: Unit test suite 100% green; Release APK (4.11 MB) & Debug APK (13.1 MB) generated.
- [x] Full-Scale Emulator Debugging & Audit: Verified on `Rooted_Pixel7_API34` (Android 14, API 34). All 6 test vectors passed.
- [x] IPTV Stream Doctor & Self-Healing Engine: Automated multi-mirror harvesting, edge geo-spoofing proxy, and 4-tier client fallback engine.
- [x] Encrypted Timeshift & 2-Hour Auto-Purge DVR Engine: AES-128/CTR zero-plaintext disk cache, 20-min sliding window eviction, 2-hour TTL auto-purge, and full touch HUD integration.
- [x] Algorithmic Channel Ranking & Top-Tier Curation (Option B): Scored 2,435 channels down to 436 elite channels (82.1% bloat reduction) based on domestic popularity, content value, and stream quality with 100% whitelist protection.
- [x] Stream Health Diagnostics & Dead Channel Purge: Probed 436 channels, purged 33 verified dead/offline streams down to 403 active/jugaad-ready channels (0 dead).
- [x] Cloudflare Worker Edge Auto-Sync: `cloudflare-worker/src/fallback_channels.json` synchronized with 403 channels; 9/9 unit tests green.
- [x] Mobile Elite Final Curation & Universal Deployment: Locked 114 channels across 8 categories, deployed to Cloudflare Edge Worker, and rebuilt release APKs (`release/VibeTv-Mobile-v1.0.apk`: 4.01MB, `release/VibeTv-TV-v1.0.apk`: 6.48MB) with 100% green unit tests.
- [x] Production Architecture Master Standard: Authored `docs/ARCHITECTURE_EPG_AND_SUBTITLES.md` specifying the 114-channel multi-source edge aggregator, KV SWR cache, Room database, 1s mathematical progress interpolator, Media3 subtitle demuxing, and on-device neural translation engine (TeeAudioProcessor PCM tap + VAD + Google ML Kit).
- [x] Google Stitch UI & Light Theme Architecture: Generated high-fidelity mobile design system (`docs/DESIGN_SYSTEM_LIGHT.md`) and screens via Google Stitch (`d4d6243f1556485fbb2e3fa789f3d6c7`, `e7eeef980e6743f9a2361a6fb6f3a651`).
- [x] Full Light Theme Overhaul & Subtitle Controls: Converted `HomeActivity` and `MobilePlayerActivity` to Snow Gray (`#F8F9FB`) / Pure White (`#FFFFFF`) with Charcoal typography (`#111827`) and Crimson Live accents (`#E11D48`). Implemented in-stream CC toggle and 1-tap Live Caption shortcut.
- [x] Multi-Agent Execution & 114-Channel Micro-EPG: Cloudflare Worker `/v1/epg/now-next` multi-upstream aggregator deployed with 13/13 passing tests. Indian (JioTV), US FAST (Pluto), Japanese, Italian, and global feeds normalized with SWR cache and rolling grid fallbacks.
- [x] Android SQLite EPG Engine & Live Progress UI: Native `EpgDatabaseHelper` with compiled statements, O(1) lookups, batch upserts, and mathematical progress interpolation. Wired live show titles and dynamic progress bars into `HomeChannelAdapter` cards and `MobilePlayerActivity` HUD for all 114 channels.
- [x] On-Device Neural Translation & Custom Overlay HUD: `LiveSubtitleEngine` integrated with Google ML Kit offline translation (JP/IT/DE/FR to EN), custom translucent `#99000000` pill overlay HUD, in-stream CC tracks, and Release APK packaged (`release/VibeTv-Mobile-v1.0.apk`).
- [x] Adversarial Multi-Expert Audit & Full Remediation: Executed deep 4-expert audit (Concurrency, Android 15 UX, Media3 Streaming, Cloudflare Edge) identifying 41 defects in `docs/AUDIT_FINDINGS_LEDGER.md`. Remediated 100% of P0 & P1 flaws across 4 tracks: MediaCodec exhaustion resolved via `player.stop()` on zap; native SQLite statements closed in `.use {}` with write locks; Android 15 `shortEdges` cutout, 40dp back-gesture guard, 48dp touch targets, and window insets applied; Cloudflare subrequests clamped to $\le 16$, fast-path instant schedule implemented, midnight IST rollover added, and SSRF domain allowlist enforced. Unit test suites 100% green (14/14 Node tests, full Gradle test suite) and fresh optimized Release APK assembled (`release/VibeTv-Mobile-v1.0.apk`: 64.1 MB).
- [x] Ponytail Stream & EPG Root-Cause Remediation: Probed all 114 channels concurrently (healed dead streams #597 SYFY & #1517 History with verified high-fidelity streams); resolved root cause of EPG channel mismatch by preserving canonical channel IDs in Cloudflare Worker `handleChannels` and adding Android cache corruption guard; resolved subtitle system failure by connecting Media3 `DefaultTrackSelector` and `SubtitleView` to native Android `CaptioningManager` and adding an intuitive Volume Key shortcut guide. Re-tested all 36 tests (14 Node, 22 Android) 100% green and assembled fresh Release APK (`release/VibeTv-Mobile-v1.0.apk`: 67.2 MB).
- [x] Ponytail Play/Pause & DVR Audit and Remediation: Audited play/pause and DVR record under Ponytail standards. Replaced incorrect speaker icon on play/pause button with dynamic Material `ic_pause`/`ic_play_arrow` toggle and instant visual feedback; eliminated crash/stall caused by re-capturing and deleting timeshift cache on subsequent pauses; moved `dvrStatusPill` outside auto-hiding HUD into a persistent floating pill; dynamically updated elapsed seconds and TTL counters via `dvrManager.onRecordingProgress`; built native DVR Vault viewer, playback engine (`playRecording`), delete action, and "Return to Live" workflow. Added unit test `testDvrRecordingPlaylistFinalizationAndMetadata`, verified all 37 tests (14 Node, 23 Android) 100% green, and packaged updated Release APK (`release/VibeTv-Mobile-v1.0.apk`: 67.2 MB).

## Next Actions
- Verify field deployment on Android 15 test devices.
- Deploy updated Cloudflare Edge Worker (`npx wrangler deploy`).

## Non-Negotiable Invariants
- **Default Startup Pillar**: Hindi (`🇮🇳 Hindi`) is the default active pillar on app launch so domestic viewers get instant access.
- **Universal UA**: `NetworkConfig.USER_AGENT` must remain Desktop Chrome to bypass Wurl/Amagi/Pluto FAST token blocks.
- **Buffer Tuning**: Mobile buffer: `minBufferMs = 1500`, `maxBufferMs = 3500`, `bufferForPlaybackMs = 350`.
- **Zero Plaintext Video**: Stored timeshift chunks and DVR recordings MUST be AES-128 encrypted `.enc` files on disk.
- **Strict Storage Bounds**: Max 20 minutes rolling timeshift cache and 2-hour hard TTL auto-purge on DVR recordings.
