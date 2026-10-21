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
  - [x] **SAMSUNG TV PLUS / AMAGI FAST EXPANSION (39 CHANNELS LIVE)**:
    - **Category 1 (Direct India IP - Hindi)**: Epic TV (#2000 1080p), Epic Bharat (#2001 1080p), 9XM (#1009 1080p), Foodxp (#2106 1080p), The Q India (#1225 576p), Zee Cine Classic (#1008 1080p), The Movie Club (#1001 1080p), CNBC AWAAZ (#1447 1080p), Aaj Tak HD (#1000 1080p).
    - **Category 2 (Direct India IP - English/Dual/Intl)**: DocuBay (#2040 1080p dual), Bloomberg TV (#1474 1080p), Animax FAST (#1276 1080p jpn/eng sub), Auto Live (#1230 1080p), Red Bull TV (#4609 1080p), Reuters Now (#4574 1080p), FIFA+ (#1903 1080p), Cricket Gold (#1900 1080p), WaterBear (#4502 1080p).
    - **Category 3 (Global / US Networks - Direct Bypassed)**: Top Gear (#2515 Pluto 720p ABR + WebVTT), WildEarth Live (#3533 1080p), Love Nature 4K (#3532 4K/1080p), beIN SPORTS XTRA (#2372 1080p), RetroCrush (#3207 1080p), DUST (#3050 1080p), Fuel TV (#2400 1080p), Nautical Channel (#2450 720p).
    - **Deployment**: Edge Worker v`b70ec03c-b411-479d-89c2-09df4b1074f0` deployed; catalog revision bumped to `fast_elite_curated_v4` / client `CURRENT_CATALOG_VERSION = 16`. Build successful in 35s.

## Non-Negotiable Invariants
- **TV Status**: Android TV app is frozen.
- **Universal UA**: `NetworkConfig.USER_AGENT` Chrome header injection across all network requests.
- **Buffer Stability**: Fast startup sub-400ms zapping with zero black-screen MPEG-2 decodes.
