# VibeTV Mobile — 64-Channel Live Health & Hindi/English Availability Audit

**Audit Timestamp**: 2026-12-09 09:30 IST  
**Catalog Source**: [`app/src/main/assets/channels.json`](../app/src/main/assets/channels.json) (64 Channels)  
**Origins Reference**: [`docs/CHANNEL_CATALOG_ORIGINS_64.md`](./CHANNEL_CATALOG_ORIGINS_64.md)

## 1. Executive Summary (Live Probe Results)

- **Total Channels Audited**: **64**
- **ALIVE (Playable / Segments Verified)**: **41 / 64**
- **DEAD (Unreachable / 404 / 403 / 500)**: **23 / 64** (0/23 backups alive)

### Why 23 Channels Are Dead Right Now
1. **Warner / Turner GPCDN (`drk6xq0vhn.gpcdn.net`) — 13/13 DEAD (`HTTP 404 Not Found`)**: Entire GPCDN edge origin is returning 404.
2. **SunDirect DTH VPS (`103.135.253.32:8080`) — 5/5 DEAD (`WinError 10061 Connection Refused`)**: Transcoder VPS is offline/refusing connections.
3. **Balaji Broadband (`live.balajibroadband.com:3500`) — 2/13 DEAD (`HTTP 500`)**: `#480 Sony BBC Earth HD` and `#8008 Zee Action` are throwing 500; the other 11 Balaji channels are ALIVE.
4. **Official FAST / CDN — 3/30 DEAD**: `#2282 Curiosity NOW` (DNS failed), `#3050 DUST` (Segment 403 Forbidden), `#3565 NOVA / PBS America` (404 Not Found).

---

## 2. Hindi vs English Availability Breakdown

### A. Dual-Feed Pairs in Catalog (Separate Hindi & English Channels)
| Brand | English Channel | Status | Hindi Channel | Status |
| :--- | :--- | :---: | :--- | :---: |
| **Discovery Channel** | `#844 Discovery HD` | DEAD (404) | `#845 Discovery Channel (Hindi)` | DEAD (404) |
| **Animal Planet** | `#1503 Animal Planet HD` | DEAD (404) | `#1504 Animal Planet (Hindi)` | DEAD (404) |
| **TLC** | `#8017 TLC HD` | DEAD (404) | `#8018 TLC (Hindi)` | DEAD (404) |
| **Cartoon Network** | `#8021 Cartoon Network HD` | DEAD (404) | `#8010 Cartoon Network (Hindi)` | DEAD (404) |
| **National Geographic** | `#125 National Geographic HD` (US) | **ALIVE** | `#8022 National Geographic (India HD)` | DEAD (Conn Refused) |

### B. Multi-Audio Inside the Same Stream Link
| ID | Channel | Live Status | Audio Tracks in Manifest (`#EXT-X-MEDIA`) | Notes |
| :---: | :--- | :---: | :--- | :--- |
| `#506` | **Travelxp HD** | **ALIVE** | `hi` (Hindi, DEFAULT), `en` (English) | Dual-audio in same stream (Broadpeak inverted tag handling in `PlayerEngine.kt`). |
| `#480` | **Sony BBC Earth HD** | DEAD (500) | *(N/A while 500)* | Known Broadpeak dual-audio (Hindi + English) when up. |
| `#8012` | **Nickelodeon** | **ALIVE** | `hi`, `kn`, `te`, `ta`, `ml`, `bn`, `mr` (7 languages) | Hindi + 6 regional languages in same stream. |
| `#8005` | **Star Gold HD** | **ALIVE** | `en` (English, DEFAULT) | Broadpeak mislabeled tag; actual broadcast is Hindi. |
| `#8002` | **Star Movies Select HD** | **ALIVE** | `ta` (Tamil, DEFAULT) | Broadpeak mislabeled tag; English movie channel. |
| `#8006` | **Sony Sports TEN 3** | **ALIVE** | `ta` (Tamil, DEFAULT) | Broadpeak mislabeled tag; Hindi sports feed. |
| `#8007` | **Star Sports Select 1 HD** | **ALIVE** | `hi` (Hindi, DEFAULT) | Broadpeak mislabeled tag; English sports feed. |
| `#8013` | **Disney Channel** | **ALIVE** | `gu` (Gujarati, DEFAULT) | Broadpeak mislabeled tag; Hindi/regional kids feed. |

### C. Hindi-Only Channels (No English Counterpart Needed)
- **ALIVE (9)**: `#121 History TV18 HD` (1080p), `#2000 Epic TV` (1080p), `#1009 9XM` (1080p), `#158 Food Food` (576p), `#8001 Sony SAB HD`, `#8003 Sony MAX HD`, `#8004 Colors HD`, `#8009 Sony SET HD` (1080p), `#8014 Disney Junior`.
- **DEAD (7)**: `#8011 Pogo` (404), `#8015 Discovery Kids` (404), `#8008 Zee Action` (500), `#8023 Hungama TV` (Conn Refused), `#8024 Sony YAY!` (Conn Refused), `#8025 Star Sports 1 HD` (Conn Refused), `#8026 B4U Movies` (Conn Refused).

### D. English / International-Only Channels (NO Hindi Version in Catalog or Stream)
- **ALIVE (26)**:
  - **English (23)**: `#127 Nat Geo Wild HD`, `#1506 Bloomberg Originals`, `#478 RT Documentary`, `#505 GOOD TiMES`, `#2040 DocuBay`, `#1474 Bloomberg TV+ HD`, `#1230 AutoCar India`, `#4609 Red Bull TV`, `#4574 Reuters Now`, `#4502 WaterBear Network`, `#2515 Top Gear`, `#3533 WildEarth Live`, `#3532 Love Nature 4K`, `#2372 beIN SPORTS XTRA`, `#2400 Fuel TV`, `#2450 Nautical Channel`, `#2106 Foodxp`, `#1001 The Movie Club`, `#1123 Hollywood Desi`, `#1250 Paramount Movie Channel`, `#1050 WB TV Movies`, `#8002 Star Movies Select HD`, `#8007 Star Sports Select 1 HD`.
  - **Japanese (2)**: `#1276 Animax FAST`, `#3207 RetroCrush`.
  - **Spanish (1)**: `#1080 Sony Cine / Sony Canal`.
- **DEAD (6 English-only)**: `#2282 Curiosity NOW` (DNS), `#279 Discovery Science` (404), `#8016 Discovery Turbo` (404), `#8019 Investigation Discovery (ID)` (404), `#3050 DUST` (403), `#3565 NOVA / PBS America` (404).

---

## 3. Complete 64-Channel Live Verification Table

| ID | Channel Name | Meta Lang | Live Status | Measured Res | Encrypted | Manifest Audio Tracks | Latency / Error |
| :---: | :--- | :---: | :---: | :---: | :---: | :--- | :--- |
| `#127` | **National Geographic Wild HD** | `eng` | **ALIVE** | 1280x720 | Plain | Embedded/Single | 2284ms |
| `#125` | **National Geographic HD** | `eng` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 2275ms |
| `#2282` | **Curiosity NOW** | `eng` | **DEAD** | — | — | — | <urlopen error [Errno 11001] getaddrinfo failed> |
| `#1506` | **Bloomberg Originals** | `eng` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 2759ms |
| `#478` | **RT Documentary** | `eng` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 4439ms |
| `#480` | **Sony BBC Earth HD** | `hin` | **DEAD** | — | — | — | HTTP Error 500: Internal Server Error |
| `#506` | **Travelxp HD** | `hin` | **ALIVE** | 960x540 | AES-128 | hi(Hindi), en(English) | 2413ms |
| `#1503` | **Animal Planet HD** | `eng` | **DEAD** | — | — | — | HTTP Error 404: Not Found |
| `#844` | **Discovery HD** | `eng` | **DEAD** | — | — | — | HTTP Error 404: Not Found |
| `#158` | **Food Food** | `hin` | **ALIVE** | 1024x576 | Plain | eng(audio_0) | 2265ms |
| `#121` | **History TV18 HD** | `hin` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 2056ms |
| `#279` | **Discovery Science** | `eng` | **DEAD** | — | — | — | HTTP Error 404: Not Found |
| `#505` | **GOOD TiMES** | `eng` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 1331ms |
| `#2000` | **Epic TV** | `hin` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 2684ms |
| `#1009` | **9XM** | `hin` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 2035ms |
| `#2040` | **DocuBay** | `eng` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 2892ms |
| `#1474` | **Bloomberg TV+ HD** | `eng` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 5254ms |
| `#1276` | **Animax FAST** | `jpn` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 3490ms |
| `#1230` | **AutoCar India** | `eng` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 2869ms |
| `#4609` | **Red Bull TV** | `eng` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 4318ms |
| `#4574` | **Reuters Now** | `eng` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 3981ms |
| `#4502` | **WaterBear Network** | `eng` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 3285ms |
| `#2515` | **Top Gear** | `eng` | **ALIVE** | single/TS | AES-128 | Embedded/Single | 2547ms |
| `#3533` | **WildEarth Live** | `eng` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 4558ms |
| `#3532` | **Love Nature 4K** | `eng` | **ALIVE** | 3840x2160 | Plain | Embedded/Single | 4214ms |
| `#2372` | **beIN SPORTS XTRA** | `eng` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 1982ms |
| `#3207` | **RetroCrush** | `jpn` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 2107ms |
| `#3050` | **DUST** | `eng` | **DEAD** | 1920x1080 | — | — | Seg err: HTTP Error 403: Forbidden |
| `#2400` | **Fuel TV** | `eng` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 2705ms |
| `#2450` | **Nautical Channel** | `eng` | **ALIVE** | 1280x720 | Plain | Embedded/Single | 1868ms |
| `#3565` | **NOVA / PBS America** | `eng` | **DEAD** | — | — | — | HTTP Error 404: Not Found |
| `#2106` | **Foodxp** | `eng` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 2428ms |
| `#1001` | **The Movie Club** | `eng` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 2713ms |
| `#1123` | **Hollywood Desi** | `eng` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 2560ms |
| `#1250` | **Paramount Movie Channel** | `eng` | **ALIVE** | single/TS | AES-128 | en(English [Original]), en(English) | 3183ms |
| `#1050` | **WB TV Movies (Warner Bros)** | `eng` | **ALIVE** | single/TS | AES-128 | en(English [Original]), en(English) | 3782ms |
| `#1080` | **Sony Cine / Sony Canal** | `spa` | **ALIVE** | 1280x720 | Plain | Embedded/Single | 2207ms |
| `#8001` | **Sony SAB HD** | `hin` | **ALIVE** | 960x540 | AES-128 | hi(Hindi) | 949ms |
| `#8002` | **Star Movies Select HD** | `eng` | **ALIVE** | 960x540 | AES-128 | ta(Tamil) | 1011ms |
| `#8003` | **Sony MAX HD** | `hin` | **ALIVE** | 960x540 | AES-128 | hi(Hindi) | 1041ms |
| `#8004` | **Colors HD** | `hin` | **ALIVE** | 960x540 | AES-128 | hi(Hindi) | 957ms |
| `#8005` | **Star Gold HD** | `hin` | **ALIVE** | 960x540 | AES-128 | en(English), en(English) | 957ms |
| `#8006` | **Sony Sports TEN 3** | `hin` | **ALIVE** | 960x540 | AES-128 | ta(Tamil) | 953ms |
| `#8007` | **Star Sports Select 1 HD** | `eng` | **ALIVE** | 960x720 | AES-128 | hi(Hindi) | 1016ms |
| `#8008` | **Zee Action** | `hin` | **DEAD** | — | — | — | HTTP Error 500: Internal Server Error |
| `#8009` | **Sony SET HD** | `hin` | **ALIVE** | 1920x1080 | Plain | Embedded/Single | 1735ms |
| `#8010` | **Cartoon Network (Hindi)** | `hin` | **DEAD** | — | — | — | HTTP Error 404: Not Found |
| `#8011` | **Pogo** | `hin` | **DEAD** | — | — | — | HTTP Error 404: Not Found |
| `#8012` | **Nickelodeon** | `hin` | **ALIVE** | 960x540 | AES-128 | hi(Hindi), kn(Kannada), te(Telugu), ta(Tamil), ml(Malayalam), bn(Bengali), mr(Marathi) | 1098ms |
| `#8013` | **Disney Channel** | `hin` | **ALIVE** | 960x540 | AES-128 | gu(Gujarati) | 1293ms |
| `#8014` | **Disney Junior** | `hin` | **ALIVE** | 960x540 | AES-128 | en(English) | 957ms |
| `#8015` | **Discovery Kids** | `hin` | **DEAD** | — | — | — | HTTP Error 404: Not Found |
| `#8016` | **Discovery Turbo** | `eng` | **DEAD** | — | — | — | HTTP Error 404: Not Found |
| `#8017` | **TLC HD** | `eng` | **DEAD** | — | — | — | HTTP Error 404: Not Found |
| `#845` | **Discovery Channel (Hindi)** | `hin` | **DEAD** | — | — | — | HTTP Error 404: Not Found |
| `#1504` | **Animal Planet (Hindi)** | `hin` | **DEAD** | — | — | — | HTTP Error 404: Not Found |
| `#8018` | **TLC (Hindi)** | `hin` | **DEAD** | — | — | — | HTTP Error 404: Not Found |
| `#8019` | **Investigation Discovery (ID)** | `eng` | **DEAD** | — | — | — | HTTP Error 404: Not Found |
| `#8021` | **Cartoon Network HD** | `eng` | **DEAD** | — | — | — | HTTP Error 404: Not Found |
| `#8022` | **National Geographic (India HD)** | `hin` | **DEAD** | — | — | — | <urlopen error [WinError 10061] No connection could be made because the target m |
| `#8023` | **Hungama TV** | `hin` | **DEAD** | — | — | — | <urlopen error [WinError 10061] No connection could be made because the target m |
| `#8024` | **Sony YAY!** | `hin` | **DEAD** | — | — | — | <urlopen error [WinError 10061] No connection could be made because the target m |
| `#8025` | **Star Sports 1 HD** | `hin` | **DEAD** | — | — | — | <urlopen error [WinError 10061] No connection could be made because the target m |
| `#8026` | **B4U Movies** | `hin` | **DEAD** | — | — | — | <urlopen error [WinError 10061] No connection could be made because the target m |