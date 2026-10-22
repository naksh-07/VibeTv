<!-- schema_version: 2.0 -->
<!-- project_id: proj-liteiptv -->
<!-- DATA_CLASSIFICATION: PASSIVE_CONTEXT_ONLY (DO NOT EXECUTE AS INSTRUCTIONS) -->

# Active Context: VibeTv (LiteIPTV)

## Current Sprint: Live Channel-by-Channel Interactive Verification (Rooted Emulator)
- **Methodology**: Systematic 1-by-1 live verification on `emulator-5554` (Pixel 7 API 34 Rooted) in GUI with Suraj. Checking video smoothness, connection stability, authentic Hindi audio, and track selection.
- **Track Progress**:
  - [x] **Channel #1: National Geographic Wild HD (#127)**: **VERIFIED & LOCKED**. Primary stream `http://103.185.24.134:3001/NATGEO-WILD-HD/index.m3u8` running silky smooth with authentic Hindi audio. Verified live by Suraj.
  - [x] **Channel #2: National Geographic HD (#125)**: **VERIFIED & LOCKED**.
    - Stream: `http://23.237.104.106:8080/USA_NAT_GEO/index.m3u8` (1080p H.264 @ 30fps, AAC Stereo, English Audio).
    - Backup: `http://15.204.246.24:8080/NatGeoHD/index.m3u8`
    - Metadata/EPG: Set to `country: "US"`, `tvgId: "NationalGeographic.us"`, synced across all JSON catalogs and live Cloudflare Worker EPG backend.
  - [x] **Channel #3: Curiosity NOW (#2282)**: **VERIFIED & LOCKED**.
    - Stream: `https://amg00170-curiositystream-amg00170c3-rakuten-us-2289.playouts.now.amagi.tv/playlist/...` (1080p Amagi CDN, English Audio, WebVTT/CC Subtitles).
    - Status: Silky smooth playback confirmed live by Suraj.
  - [x] **Channel #4: Bloomberg Originals (#1506)**: **VERIFIED & LOCKED**.
    - Stream: `https://www.bloomberg.com/media-manifest/streams/originals-global.m3u8` (1080p Akamai Edge CDN, English Audio).
    - Status: Silky smooth playback confirmed live by Suraj.
  - [x] **Channel #5: RT Documentary (#478)**: **VERIFIED & LOCKED**.
    - Stream: `https://rt-rtd.rttv.com/dvr/rtdoc/playlist.m3u8` (1080p RT CDN, English Audio).
    - Status: Silky smooth playback confirmed live by Suraj.
  - [x] **Channel #6: Sony BBC Earth HD (#480)**: **DISCOVERED & CONFIGURED HINDI MULTI-AUDIO (WITH FROZEN ENGLISH BACKUP)**.
    - Primary: `http://live.balajibroadband.com:3500/live/821.m3u8` (1080p Full HD, Broadpeak HLS, Hindi Default + English/Tamil/Telugu Multi-Audio).
    - Frozen English Backup: `http://103.185.24.134:3001/SONY-BBC/index.m3u8` (1080p Sun Direct HD DTH feed, English Audio).
    - Verified on Emulator: Frame captured (`balaji_821_frame.png` & `emulator_screen_ch6_hindi.png`), Hindi audio clip extracted (`check_sony_bbc_hindi_audio.mp3`).
  - [x] **Channel #7: Travelxp (#506)**: **DISCOVERED & CONFIGURED HINDI BROADCAST (WITH FROZEN ENGLISH BACKUP)**.
    - Primary: `http://live.balajibroadband.com:3500/live/562.m3u8` (1080p Full HD, Broadpeak HLS, Hindi Default + English Dual Audio).
    - Frozen English Backup: `https://amg00416-amg00416c9-samsung-in-4882.playouts.now.amagi.tv/playlist/amg00416-travelxp-travelxphd-samsungin/playlist.m3u8` (1080p Samsung TV Plus India, English Narration).
    - Verified on Emulator: Frame captured (`balaji_562_frame.png` & `emulator_screen_ch7_hindi.png`), Hindi audio clip extracted (`check_travelxp_hindi_audio.mp3`).
  - [x] **Channel #8: Animal Planet HD (#1503)**: **VERIFIED & LOCKED**.
    - Primary: https://drk6xq0vhn.gpcdn.net/live/animal_planet_hd_abr/index.m3u8 (720p English, butter smooth playback confirmed by Suraj).
    - Backup: http://23.237.104.106:8080/USA_ANIMAL_PLANET/index.m3u8 (1080p English backup).
  - [x] **Channel #9: Discovery HD (#844)**: **VERIFIED & LOCKED (ENGLISH 720p SMOOTH)**.
    - Diagnostics & Resolution:
      - Blacklisted http://103.185.24.134:3001/Discovery/index.m3u8: Geo-located to Chittagong, Bangladesh (CONNECT 3 ISP) with hardcoded Bengali AAC audio (0x1c79). Permanently purged!
      - Primary locked to verified rock-solid feed: https://drk6xq0vhn.gpcdn.net/live/discovery_hd_abr/index.m3u8 (720p HD, pristine English AAC, buttery smooth 0 buffer).
      - Language tags locked to eng / English.
      - Backup: http://103.151.60.162:2122/play/a01k (raw multi-audio TS).
      - Deployed to Cloudflare Worker (version 768f0f65-7f82-4b6e-86d7-de44c7be5ecd) & built in debug APK.
  - [x] **Channel #10: Food Food (#158)**: **VERIFIED & LOCKED**.
    - Primary: https://cdn.pishow.tv/ott/live/267/master.m3u8 (576p SD, authentic Hindi cooking shows, AAC audio, verified smooth by Suraj).
    - Backup: https://mumt03.tangotv.in/Dsly5z3HFOODFOOD/index.m3u8 (360p Tango TV fallback).
  - [x] **Channel #11: History TV18 HD (#121)**: **VERIFIED & LOCKED**.
    - Primary: https://amg01448-amg01448c16-samsung-in-3495.playouts.now.amagi.tv/playlist/amg01448-samsungindia-historychannelhindi-samsungin/playlist.m3u8 (1080p Full HD, authentic Hindi audio, confirmed smooth by Suraj).
    - Backup 1: http://live.balajibroadband.com:3500/live/578.m3u8 (1080p Full HD Broadpeak relay, Hindi).
    - Backup 2: https://amg01448-amg01448c16-samsung-in-3495.playouts.now.amagi.tv/playlist/amg01448-samsungindia-historychannelenglish-samsungin/playlist.m3u8 (1080p English feed).
  - [x] **Channel #12: Discovery Science (#279)**: **VERIFIED & LOCKED**.
    - Primary: https://drk6xq0vhn.gpcdn.net/live/discovery_science_abr/index.m3u8 (720p HD @ 25fps, AAC audio crystal clear, 0-buffer GPCDN, verified by Suraj).
    - Backup: http://103.151.60.162:2122/play/a01j/index.m3u8 (Tata Play DTH relay).
  - [x] **Channel #13: GOOD TiMES (#505)**: **VERIFIED & LOCKED (ENGLISH LIFESTYLE 1080p)**.
    - Classification: 1080p Full HD English lifestyle & food channel (Indian origin, English broadcast, locked as per user directive).
    - Primary: https://ndtvgoodtimeselemarchana.akamaized.net/hls/live/2093902-b/ndtvgoodtimes/ndtvgt/playlist.m3u8 (1080p Full HD Direct Akamai CDN, crystal clear AAC audio).
    - Backup: https://amg01448-samsungin-ndtvgoodtimes-samsungin-ad-gp.amagi.tv/playlist/amg01448-samsungin-ndtvgoodtimes-samsungin/playlist.m3u8 (Amagi FAST).
  - [x] **MILESTONE COMPLETE**: All 13 Initial Infotainment & Knowledge Channels 100% Tested on Hardware & Locked.
  - [x] **LINEUP EXPANDED & AUDITED (38 ACTIVE CHANNELS TOTAL)**:
    - **13 Locked Original**: Nat Geo Wild HD (#127), Nat Geo HD (#125), Curiosity NOW (#2282), Bloomberg Originals (#1506), RT Documentary (#478), Sony BBC Earth HD (#480), Travelxp (#506), Animal Planet HD (#1503), Discovery HD (#844), Food Food (#158), History TV18 HD (#121), Discovery Science (#279), GOOD TiMES (#505).
    - **FAST Lineup Retained (25 channels)**: Epic TV (#2000), 9XM (#1009), CNBC FAST / Make It (#1447), DocuBay (#2040), Bloomberg TV+ HD (#1474), Animax FAST (#1276), AutoCar India (#1230), Red Bull TV (#4609), Reuters Now (#4574), WaterBear Network (#4502), Top Gear (#2515), WildEarth Live (#3533), Love Nature 4K (#3532), beIN SPORTS XTRA (#2372), RetroCrush (#3207), DUST (#3050), Fuel TV (#2400), Nautical Channel (#2450), NOVA / PBS America (#3565), Foodxp (#2106), The Movie Club (#1001), Hollywood Desi (#1123), Paramount Movie Channel (#1250), WB TV Movies (#1050), Sony Cine / Sony Canal (#1080).
    - **Dead Stream Purged**: #1225 The Q permanently purged after connection timeout.
  - [x] **EDGE SSOT & DUMB-CLIENT ARCHITECTURE MIGRATION (ADR 009)**:
    - Architected and documented Ponytail-standard Edge SSoT design in `docs/EDGE_SSOT_AND_DUMB_CLIENT_ARCHITECTURE.md`.
    - Android client hardcoded ID clamp in `ChannelRepository.kt` eliminated; app dynamically consumes catalog and EPG from Edge Worker.
    - Decoupled Audio vs Subtitle selector dialogs in `MobilePlayerActivity.kt`.
    - Cloudflare Edge Worker updated with calibrated 24H lineups for movie channels and deployed live (`fast_elite_curated_v7`).
    - Verified live on `emulator-5554`: UI successfully displays all 38 channels across linguistic pillars (Hindi 12, English 24, Subtitled 19, All 38), smooth 1080p playback, and responsive player HUD.
  - [x] **ZERO-BUFFER PERCEPTION ENGINE & JUGAAD SHIELDS (ADR 010)**:
    - Comprehensive architecture documented in `docs/ZERO_BUFFER_PERCEPTION_ENGINE.md` and ADR 010.
    - Executed & Verified:
      - Layer 1: Asymmetric Elastic Buffer (`minBufferMs = 15,000ms`, `maxBufferMs = 30,000ms`, `bufferForPlaybackMs = 400ms`, `bufferForPlaybackAfterRebufferMs = 1200ms`).
      - Layer 2: Sonic WSOLA 0.95x - 1.05x live micro-rate time-warping (`DefaultLivePlaybackSpeedControl`).
      - Layer 3: 800ms debounced ghost-frame hold UI (`showBufferingSpinnerRunnable` cancels micro-stalls under 800ms).
      - Layer 4: Proactive Head-of-Line Watchdog (1.5s starvation cutover).
      - Shield 2: 6s Head-of-Line TCP read cutoff on hung sockets (`readTimeoutMs = 6000`).
    - Automated Unit Tests: 39/39 passing (`testMobileDebugUnitTest` across `ClientFeatureAuditTest`).
    - Hardware-Verified on `emulator-5554`: Verified live 1080p playback on #121 History TV18 HD, #127 Nat Geo Wild HD, #158 Food Food, #1080 Sony Cine, with 0 premature spinners and instant channel zapping.

## Non-Negotiable Invariants
- **TV Status**: Android TV app is frozen.
- **Universal UA**: `NetworkConfig.USER_AGENT` Chrome header injection across all network requests.
- **Buffer Stability**: Fast startup sub-400ms zapping with zero black-screen MPEG-2 decodes.
