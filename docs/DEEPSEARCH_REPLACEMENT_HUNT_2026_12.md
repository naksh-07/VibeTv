# DeepSearch Hunt Report — Dead Channel Replacements & Hindi Feeds

**Date**: 2026-12-09  
**Catalog Updated**: [`app/src/main/assets/channels.json`](../app/src/main/assets/channels.json)  
**Post-Swap Live Verification**: **55 / 64 ALIVE** (up from 41 / 64) | **9 / 64 DEAD**  
**Verification Standard**: Every swapped URL passed live `#EXTM3U` parsing + media segment `HTTP 200` range check.

---

## 1. All 14 Live-Verified Swaps Applied to `channels.json`

| ID | Channel | Old Origin (Dead) | New Live Replacement | Quality / Origin |
| :---: | :--- | :--- | :--- | :--- |
| `#2282` | **Curiosity NOW** | Amagi Rakuten (DNS dead) | `https://eafbca58.wurl.com/master/319dc4325e352117ff2ba16d22f2fb8968990c39/U2VsZWN0VFZfQ3VyaW9zaXR5Tk9XVVNfSExT/playlist.m3u8` | **1080p** Wurl FAST *(Amagi LG US backup)* |
| `#844` | **Discovery HD** | GPCDN (404) | `http://23.237.104.27:8080/USA_DISCOVERY/index.m3u8` | **1080p** US VPS (`dth_satellite`) |
| `#1503` | **Animal Planet HD** | GPCDN (404) | `http://23.237.104.106:8080/USA_ANIMAL_PLANET/index.m3u8` | **1080p** US VPS (`dth_satellite`) |
| `#279` | **Discovery Science** | GPCDN (404) | `https://amg00136-wbd-amg00136c20-vizio-us-1803.playouts.now.amagi.tv/playlist/amg00136-warnerbrothersdiscovery-warnerbrostvscienceisamazing-vizious/playlist.m3u8` | **720p** WBD Amagi FAST *(Pluto Science backup)* |
| `#8016` | **Discovery Turbo** | GPCDN (404) | `https://amg00136-wbd-amg00136c57-vizio-us-8927.playouts.now.amagi.tv/playlist/amg00136-warnerbrothersdiscovery-warnerbrostvmotortrend-vizious/playlist.m3u8` | **720p** WBD MotorTrend FAST |
| `#8017` | **TLC HD** | GPCDN (404) | `https://tvsen6.aynaott.com/tlc_hd/index.m3u8?e=1778976873&u=78be6644-0a65-48ec-81a4-089ac65a2619&token=aadc0bec8c912a6a316a36a94b2749a2` | **Live HLS** (AynaOTT) |
| `#8019` | **Investigation Discovery (ID)** | GPCDN (404) | `http://cfd-v4-service-channel-stitcher-use1-1.prd.pluto.tv/stitch/hls/channel/5f914f4b36d67d0007a91a04/master.m3u8` | Pluto Investigation FAST *(Crime+Investigation 720p backup)* |
| `#8021` | **Cartoon Network** | GPCDN (404) | `https://vodzong.mjunoon.tv:8087/streamtest/cartoon-network-87/playlist.m3u8` | **720p** mjunoon |
| `#8011` | **Pogo** | GPCDN (404) | `https://puttyroot.github.io/attempt/m3u8/POGO.m3u8` | Live Hindi HLS |
| `#8008` | **Zee Action** | Balaji (500) | `http://103.175.73.12:8080/live/270/270_0.m3u8` | Live Hindi HLS |
| `#3565` | **NOVA / PBS America** | `jmp2.uk` (404) | `http://185.19.191.2:8090/PBS/index.m3u8` | **576p** UK VPS |
| `#3050` | **DUST** | CloudFront (403) | `https://dbrb49pjoymg4.cloudfront.net/10001/99991292/hls/playlist.m3u8` | **1080p** Xumo/CloudFront (`Alien Nation by DUST`) |
| `#480` | **Sony BBC Earth HD** | Balaji (500) | `https://d3u3pfhhvuad9k.cloudfront.net/playlist/amg00793-bbcstudios-bbcearta-lgus/playlist.m3u8` | FAST ABR (English; Balaji kept in `backupUrls`) |
| `#8025` | **Star Sports 1 HD** | SunDirect (Refused) | `http://maxotts.maxdigitaltv.com/x-media/C283/master.m3u8` | Live HLS (MaxOTT) |

---

## 2. Remaining 9 Dead Channels (All Hindi Paid-TV Feeds)

Across `iptv-org`, `Free-TV`, `apsattv.com`, `i.mjh.nz`, GitHub repositories, GitHub Gists, GitLab, and Tavily web search, **no unauthenticated live public M3U8s** exist right now for these 9 Hindi paid-TV channels (all discovered JioTV/Toffee/Workers/AynaOTT mirrors are token-expired or returning `403`/`404`/`Connection Refused`):

1. **GPCDN Hindi Feeds (5)**: `#8010 Cartoon Network (Hindi)`, `#8015 Discovery Kids`, `#845 Discovery Channel (Hindi)`, `#1504 Animal Planet (Hindi)`, `#8018 TLC (Hindi)`
2. **SunDirect DTH Feeds (4)**: `#8022 National Geographic (India HD)`, `#8023 Hungama TV`, `#8024 Sony YAY!`, `#8026 B4U Movies`
