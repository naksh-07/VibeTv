<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Status: Encrypted Live TV Timeshifting & Auto-Purge DVR Deployed
- **Anti-Piracy Cryptographic Engine**: AES-128/CTR (`AES/CTR/NoPadding`) streaming encryption on disk with O(1) random-access byte-offset seeking. Zero plaintext video bytes ever stored.
- **Sliding-Window Timeshift Engine**: Background HLS poller captures incoming segments on Pause (`cacheDir/timeshift/seg_<seq>.enc`), builds local rolling `.m3u8` playlist, and enforces rolling 20-min disk buffer eviction.
- **Seamless Behind-Live Playback**: Media3 `EncryptedMediaDataSource` on-the-fly decryption; instant resume from paused position with real-time lag tracking (`⏸ -00:xx Behind Live`) and `[ 🔴 GO LIVE ]` chip.
- **Auto-Purge DVR Vault (2-Hour TTL)**: Background 1-2 hour TTL recording janitor (`filesDir/dvr_vault/`) with storage eviction guards and live `● REC 00:xx (Purges in 2h)` HUD pill.
- **Verified on Hardware / Emulator**: 100% verified on `Rooted_Pixel7_API34` emulator during live B4U Kadak movie playback with 23MB encrypted recording session and instant timeshift resume.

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
- [x] Mobile Elite Final Curation Complete: Locked 114 handpicked channels across all 8 categories (Entertainment: 29, Kids & Anime: 16, Wildlife: 14, Sports: 14, Movies: 13, Music: 11, News: 9, Lifestyle: 8) in `dist/channels_mobile.json` and `dist/channels_mobile.m3u8`.

## Next Actions
- Monitor long-duration timeshift buffer stability under low Wi-Fi bandwidth.

## Non-Negotiable Invariants
- **Default Startup Pillar**: Hindi (`🇮🇳 Hindi`) is the default active pillar on app launch so domestic viewers get instant access.
- **Universal UA**: `NetworkConfig.USER_AGENT` must remain Desktop Chrome to bypass Wurl/Amagi/Pluto FAST token blocks.
- **Buffer Tuning**: Mobile buffer: `minBufferMs = 1500`, `maxBufferMs = 3500`, `bufferForPlaybackMs = 350`.
- **Zero Plaintext Video**: Stored timeshift chunks and DVR recordings MUST be AES-128 encrypted `.enc` files on disk.
- **Strict Storage Bounds**: Max 20 minutes rolling timeshift cache and 2-hour hard TTL auto-purge on DVR recordings.
