<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Status: Stream Doctor & 4-Tier Self-Healing Player Deployed
- Stream Doctor Prober: Audited 4,439 candidate stream URLs across catalog with 50 concurrent worker threads (strict HLS `#EXTM3U` & fake 200 rejection).
- Auto-Healing & Redundancy: Healed 128 dead primary streams, attached up to 3 verified backup URLs in `backupUrls` across 701 channels (29.0%), and flagged unroutable non-standard ports.
- Cloudflare Edge Proxy: Deployed fast-timeout (3.5s), residential IP spoofing (`X-Forwarded-For`, `CF-Connecting-IP`), origin synthesis, and unroutable port guards (`vibetv-backend.riyasaksena502.workers.dev`).
- Android 4-Tier Player Healing: Automatic failover cascade (Direct Primary -> Direct Backups -> Edge Proxy Primary -> Edge Proxy Backups -> Graceful Unrecoverable UI).
- Healing HUD & Recovery UX: Real-time glass HUD pill displaying failover status (`🔄 Routing via Cloudflare Edge Shield...`), centered glass unrecoverable overlay with high-contrast `[NEXT CHANNEL]` single-tap zap.
- Verified on Emulator: End-to-end verified on `Rooted_Pixel7_API34` emulator with live 1080p stream failover.

## Completed Milestones
- [x] Full-Scale Global IPTV Mining: Harvested 31,560 channels & 17,931 streams, indexed 2,862 channels into `dist/` and bundled into `app/src/main/assets/channels.json`.
- [x] Cloudflare Worker Edge Backend: Deployed at `vibetv-backend.riyasaksena502.workers.dev`, 9/9 automated tests passing.
- [x] Linguistic Pillar Selector: `[ 🇮🇳 Hindi ]`, `[ 🌍 English ]`, `[ 💬 Subtitled ]`, `[ 🌟 All ]` with dynamic category chip updating.
- [x] Mobile UI High-Fidelity Cards: Coil image loading, origin badge (`IN`, `US`, `UK`), CC subtitle badge, and EPG tickers.
- [x] Mobile Player Engine Optimization: 350ms playback start, Desktop Chrome UA header check bypass, auto subtitle track selection.
- [x] Automated Testing & APK Packaging: Unit test suite 100% green; Release APK (4.11 MB) & Debug APK (13.1 MB) generated.
- [x] Full-Scale Emulator Debugging & Audit: Verified on `Rooted_Pixel7_API34` (Android 14, API 34). All 6 test vectors passed.
- [x] IPTV Stream Doctor & Self-Healing Engine: Automated multi-mirror harvesting, edge geo-spoofing proxy, and 4-tier client fallback engine.

## Next Actions
- Push all changes to `origin/vibetv-mobile` branch.

## Non-Negotiable Invariants
- **Default Startup Pillar**: Hindi (`🇮🇳 Hindi`) is the default active pillar on app launch so domestic viewers get instant access.
- **Universal UA**: `NetworkConfig.USER_AGENT` must remain Desktop Chrome to bypass Wurl/Amagi/Pluto FAST token blocks.
- **Buffer Tuning**: Mobile buffer: `minBufferMs = 1500`, `maxBufferMs = 3500`, `bufferForPlaybackMs = 350`.
