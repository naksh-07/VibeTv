<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Status: Curated 7 Elite Knowledge Channels Deployed
- **Platform Focus**: VibeTV Mobile on Android 15.
- **Elite Curated Catalog**: Clamped catalog to exactly 7 high-prestige knowledge/documentary channels:
  1. Nat Geo Wild HD (Priority Channel #1, Wildlife & Nature)
  2. National Geographic HD (Science & Exploration)
  3. Curiosity NOW (Knowledge & Discoveries)
  4. Bloomberg Originals (AI & Technology)
  5. RT Documentary (History & Society)
  6. Sony BBC Earth HD (Nature & Science)
  7. Travelxp (Travel & Culture)
- **Edge Worker Sync**: `cloudflare-worker/src/fallback_channels.json`, cache-busting `catalog_rev = 7_elite_curated_v1`, EPG lineups, and test suite (14/14 green).
- **Client Sync**: `app/src/main/assets/channels.json` and `dist/` synchronized with all 7 channels.

## Completed Milestones
- [x] Cloudflare Worker Edge Backend: Configured for 7 elite channels with instant EPG fast-path and JioTV live feed proxy.
- [x] Stream Health Verification: 100% of the 7 channels verified live (200 OK) with fallback stream mirrors.
- [x] Micro-EPG Aggregation: Deterministic schedule generation and live EPG mapping for all 7 channels.
- [x] Automated Testing: Cloudflare Worker 14/14 tests passing.

## Next Actions
- Push `vibetv-mobile` branch changes to GitHub.
- Trigger/deploy worker update on Cloudflare edge.

## Non-Negotiable Invariants
- **Default Startup Pillar**: Hindi (`🇮🇳 Hindi`) is the default active pillar on app launch so domestic viewers get instant access.
- **Universal UA**: `NetworkConfig.USER_AGENT` must remain Desktop Chrome to bypass Wurl/Amagi/Pluto FAST token blocks.
- **Buffer Tuning**: Mobile buffer: `minBufferMs = 1500`, `maxBufferMs = 3500`, `bufferForPlaybackMs = 350`.
- **Zero Plaintext Video**: Stored timeshift chunks and DVR recordings MUST be AES-128 encrypted `.enc` files on disk.
- **Strict Storage Bounds**: Max 20 minutes rolling timeshift cache and 2-hour hard TTL auto-purge on DVR recordings.
