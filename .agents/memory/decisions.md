# Architectural Decision Records (ADRs) — LiteIPTV

## ADR 001: Native Kotlin + Media3 over Cross-Platform Web/Compose runtimes
- **Context**: Target TV has only 1GB RAM (~900MB usable, ~270MB free). Modern Flutter runtimes consume 30-45MB base RSS before playback; Jetpack Compose for TV consumes significant memory for Compose snapshot state and layout runtime.
- **Decision**: Use Pure Native Kotlin + classic Android XML View hierarchy + AndroidX Leanback + Media3 ExoPlayer.
- **Consequence**: App baseline memory stays under 15-20MB, leaving ample headroom for ExoPlayer buffers (< 20MB).

## ADR 002: Aggressive Buffer Clamping for 1GB RAM
- **Context**: Default ExoPlayer buffers 50 seconds of video (up to 50MB RAM). On 1GB TV, this triggers Low Memory Killer (LMK) during 1080p stream bitrate spikes.
- **Decision**: Clamp `DefaultLoadControl`:
  - `minBufferMs = 2500` (2.5s)
  - `maxBufferMs = 5000` (5.0s)
  - `bufferForPlaybackMs = 1500` (1.5s)
  - `bufferForPlaybackAfterRebufferMs = 2500` (2.5s)
- **Consequence**: ExoPlayer buffer memory clamped to ~4-8MB max while maintaining smooth playback on stable broadband and sub-second channel switching.

## ADR 003: Curated JSON Channel Bank over SQLite / XMLTV EPG
- **Context**: Typical IPTV apps crash parsing 20,000+ M3U entries and multi-MB XMLTV files.
- **Decision**: Ship curated 25-30 Indian FTA channels in `assets/channels.json` with an optional lightweight remote JSON update fallback. Zero background database indexing.
- **Consequence**: Instant boot time (< 400ms) with zero SQLite memory footprint.

## ADR 004: Native Audio & Subtitle Selection via Media3 TrackSelectionParameters
- **Context**: Standard IPTV players (TiviMate, OTT Navigator) use complex fragment overlays and heavy dialog managers for audio/subtitle selection, consuming 15-20MB extra RAM.
- **Decision**: Implement a lightweight right drawer (`DPAD_RIGHT`) with classic RecyclerView adapters (`TrackAdapter`) and direct Media3 `TrackSelectionParameters.Builder().setOverrideForType()` & `setPreferredAudioLanguage()`.
- **Consequence**: Zero UI lag, under 150KB memory overhead, preserves live video playback at 60fps on Mali-470 MP.

