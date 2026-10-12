# VibeTv (LiteIPTV) Global Channel Catalog Specification

> **Version**: 2.0  
> **Total Master Channels**: 2,862  
> **Source Ledgers**: `iptv-org` API (31.5k channels), `Free-TV/IPTV` (2k FTA), `deep2772` Hindi/Punjabi, `ktpm489` Indian Live TV, and Local Curated Baseline.  
> **Dataset Files**: `dist/master_catalog.json`, `dist/master_catalog.m3u8`, `dist/channels_metadata.json`

---

## 1. Executive Summary & Catalog Topology

The VibeTv IPTV Catalog is an indexed, deduplicated, and enriched streaming manifest tailored for high-speed Leanback Android TV and Mobile playback. It aggregates legal, free-to-air (FTA), FAST (Free Ad-supported Streaming TV), and public broadcast feeds across two primary linguistic pillars:

1. **Hindi & Regional Indian Streams**: 625+ channels (782 total India-origin channels) covering national Doordarshan (DD) networks, major commercial entertainment, news, movies, and music.
2. **Global English & International Subtitled Streams**: 2,237 channels across 114 countries, with 1,093 international channels carrying secondary English audio or embedded English subtitles.

---

## 2. Multi-Dimensional Taxonomy

### A. Genre Breakdown

| Category | Channel Count | % Share | Primary Invariants & Channel Roster |
| :--- | :---: | :---: | :--- |
| **Entertainment** | **1,437** | 50.2% | Major broadcast & FAST networks: Colors Rishtey, Star Utsav, Zee Anmol, Sony Pal, Dangal, Dangal 2, Shemaroo Umang, Manoranjan Grand, Arirang, FilmBox, Shout! Factory TV, Dust (Sci-Fi), Alter (Horror). |
| **News** | **430** | 15.0% | Live 24/7 news: Aaj Tak, NDTV India, Zee News, ABP News, India TV, News18, TV9 Bharatvarsh, BBC News, Sky News, France 24, DW English, CNA, ABC News Live, Scripps News. |
| **Movies** | **285** | 10.0% | 24/7 Cinema: B4U Movies, B4U Kadak, Goldmines, Goldmines Bollywood, Colors Cineplex, &xplor HD, Manoranjan Movies, Box Cinema, FilmRise Free Movies, Grjngo Westerns, Cindie TV. |
| **Music** | **211** | 7.4% | Music videos & audio feeds: 9XM, 9X Jalwa, Mastiii, B4U Music, Sony Mix FTA, MTV Beats, Stingray Music, Deluxe Lounge, Qello Concerts. |
| **Kids** | **153** | 5.3% | Family & animation: Hungama, Sonic, Nickelodeon FTA feeds, Pogo FTA loops, Toon Goggles, Moonbug Kids, Duck TV, Kartoon Channel. |
| **Sports** | **148** | 5.2% | Live sports, racing & combat: DD Sports HD/SD, Sports18 Khel, Red Bull TV, World Poker Tour, SportsGrid, Stadium, beIN Sports Xtra, PAC-12 Insider, Fite TV. |
| **Lifestyle** | **112** | 3.9% | Cooking, travel, auto: Food Food, Travel XP, Outside TV, Tastemade, Care World, MotorTrend/Racing loops. |
| **Wildlife & Docu** | **86** | 3.0% | Science & nature: Discovery Science Hindi feeds, History TV18 loops, Nat Geo feeds, NASA TV, TED, DocuBay, CGTN Documentary, Nature Relaxation. |

---

### B. Linguistic Architecture

```text
TOTAL CHANNELS: 2,862
├── Hindi Pillar (625 channels direct + 157 regional Hindi dialects)
│   ├── National DD & FTA Broadcasts (DD National, DD News, DD Sports, DD Retro)
│   ├── Commercial Major Networks (Zee, Sony, Viacom18, Dangal, Shemaroo, Goldmines)
│   └── Regional Dialects (Bhojpuri, Rajasthani, Haryanvi, Hindi-Punjabi)
└── Global English Pillar (2,237 channels)
    ├── Native English Broadcasts (US, UK, CA, AU, NZ, ZA, IE)
    ├── International Global News (France 24, DW, NHK World, WION, CNA, RT, TRT World)
    └── Subtitled / Dual-Audio Feeds (1,093 channels)
        ├── East Asian (NHK World-Japan, Arirang, KBS World with English Subs)
        ├── European (Euronews Multi-audio, TV5Monde with English Subs, Arte)
        └── Middle Eastern (Al Jazeera English, Press TV / iFilm English dubs)
```

---

### C. Geopolitical Distribution (Top 15 Countries)

1. **United States (US)**: 995 channels (Major FAST hubs, national news, regional affiliates)
2. **India (IN)**: 782 channels (Hindi, Tamil, Telugu, Kannada, Malayalam, Bengali, Punjabi)
3. **Sweden (SE)**: 159 channels (Viaplay & Pluto TV Nordic English FAST streams)
4. **United Kingdom (UK/GB)**: 163 channels (Sky, BBC, GB News, Rakuten UK)
5. **Canada (CA)**: 97 channels (CBC, CTV, Global, Stingray)
6. **Germany (DE)**: 59 channels (Deutsche Welle, Motorvision, Deluxe Music)
7. **Australia (AU)**: 46 channels (ABC Australia, Sky News Australia, CTB Perth)
8. **Nigeria (NG)**: 34 channels (Channels TV, TVC, Nollywood English)
9. **France (FR)**: 26 channels (France 24, Euronews, Luxe TV)
10. **Poland (PL)**: 25 channels (TVP World, FilmBox)
11. **Pakistan (PK)**: 24 channels (Dawn News English, Express English)
12. **Netherlands (NL)**: 22 channels (Film1, Insight TV)
13. **Ireland (IE)**: 21 channels (RTE News, Irish TV)
14. **Singapore (SG)**: 18 channels (CNA, AXN Asia)
15. **Spain (ES)**: 18 channels (RTVE, AXN Spain English audio)

---

## 3. Stream Health & Playback Strategy Classification

Every channel in `dist/channels_metadata.json` is classified into one of three execution profiles:

1. **`DIRECT` (2,241 channels / 78.3%)**:
   - Hosted on major Tier-1 global CDNs (CloudFront, Akamai, TangoTV, Stingray, Telvue).
   - Standard HTTP 200/206 streaming; no ISP blocking or complex header validation.
   - Recommended player mode: Direct ExoPlayer playback for instantaneous zapping (< 600ms).

2. **`DIRECT_WITH_BROWSER_UA` (196 channels / 6.8%)**:
   - FAST playout platforms (Amagi, Wurl, Pluto TV, Samsung TV Plus).
   - Strict `User-Agent` check; returns HTTP 403 Forbidden to default mobile player strings.
   - Requires Desktop Chrome or VLC User-Agent spoofing in HTTP DataSource headers.

3. **`PROXY_RECOMMENDED` (425 channels / 14.9%)**:
   - Direct IP addresses (`http://103.xxx.xxx.xxx:8000/play/...`) or non-standard port hosts.
   - High probability of DNS poisoning or connection resets on Indian ISPs (Jio Fiber, Airtel Xstream, ACT Fibernet).
   - Recommended player mode: Automatic transparent failover to Cloudflare Worker Edge Proxy (`/v1/proxy?url=...`).

---

## 4. Partitioned Datasets Directory Structure

```text
dist/
├── master_catalog.json             # Complete 2,862 channels JSON
├── master_catalog.m3u8             # Complete 2,862 channels M3U8
├── channels_metadata.json          # Enriched metadata with playback strategy & risk tags
├── catalog_index_meta.json         # Telemetry & statistical breakdown
├── channels_hindi.json & .m3u8     # 757 Hindi channels
├── channels_english.json & .m3u8   # 2,105 English channels
├── channels_subtitled.json         # 1,093 Subtitled/Dual channels
├── categories/                     # Category-specific playlists
│   ├── entertainment.json & .m3u8
│   ├── news.json & .m3u8
│   ├── movies.json & .m3u8
│   ├── music.json & .m3u8
│   ├── kids.json & .m3u8
│   ├── sports.json & .m3u8
│   ├── lifestyle.json & .m3u8
│   └── wildlife.json & .m3u8
└── countries/                      # Country-specific playlists
    ├── in.json & .m3u8             # India (782 channels)
    ├── us.json & .m3u8             # USA (995 channels)
    ├── uk.json & .m3u8             # UK (123 channels)
    ├── ca.json & .m3u8             # Canada (97 channels)
    ├── de.json & .m3u8             # Germany (59 channels)
    ├── au.json & .m3u8             # Australia (46 channels)
    └── se.json & .m3u8             # Sweden (159 channels)
```
