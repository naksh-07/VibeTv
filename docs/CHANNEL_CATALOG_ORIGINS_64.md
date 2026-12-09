# VibeTV Mobile — 64-Channel Catalog Origins & Maintenance Reference

**Source of Truth**: `app/src/main/assets/channels.json` (64 Channels, Catalog v27 / `fast_elite_curated_v16`)  
**Related Audit**: [FIVE_TIER_STREAM_ORIGIN_AND_PLAYBACK_AUDIT.md](./FIVE_TIER_STREAM_ORIGIN_AND_PLAYBACK_AUDIT.md)

## Summary Matrix

| Origin Category | Type | Count | Encryption / Transport | Player Preset |
| :--- | :--- | :---: | :--- | :--- |
| **Amagi FAST** | Official Free | 4 | Plaintext HLS | `elite_fast` |
| **Pluto TV FAST** | Official Free | 3 | HLS (AES-128 / Stitcher) | `elite_fast` / `relay_managed` |
| **Samsung TV Plus (`jmp2.uk/stvp-`)** | Official Free (Relay) | 15 | 302/307 -> Akamai HLS | `relay_managed` |
| **Other Broadcaster / FAST CDNs** | Official Free | 8 | Plaintext HLS (Fastly/Akamai/CloudFront/Klowd/PiShow/Frequency) | `elite_fast` |
| **Warner / Turner GPCDN (`drk6xq0vhn.gpcdn.net`)** | Jugaad (DTH/OTT) | 13 | Nimble Session + HLS AES-128-CBC | `elite_fast` / `dth_satellite` |
| **Balaji Broadband (`live.balajibroadband.com:3500`)** | Jugaad (Cable) | 13 | Broadpeak BkS350 + HLS AES-128-CBC (Multi-Audio) | `cable_jugaad` / `dth_satellite` |
| **Raw IP / SunDirect DTH VPS** | Jugaad (VPS) | 8 | Plaintext MPEG-TS / HLS (`23.237.104.106`, `38.96.178.205`, `103.135.253.32`) | `dth_satellite` |
| **Total** | **30 Free + 34 Jugaad** | **64** | **62 channels 720p+ / 2 channels 576p** | — |

> **Resolution Note**: 62 out of 64 channels are `720p`, `1080p`, or `2160p` (4K). Only 2 channels are `576p`: `#158 Food Food` (Official CDN) and `#8008 Zee Action` (Balaji Broadpeak).

## 1.1 Amagi FAST (Official Free Direct) (4 Channels)

| ID | Channel Name | Category | Lang | Quality | Preset | Backups | Primary Stream URL |
| :---: | :--- | :--- | :---: | :---: | :--- | :---: | :--- |
| `#2282` | **Curiosity NOW** | Knowledge & Discoveries | `eng` | 1080p | `elite_fast` | 0 | `https://amg00170-curiositystream-amg00170c3-rakuten-us-2289.playouts.now.amagi.tv/playlist/amg00170-curiositystreamllcfast-curiositynowrow-rakutenus/playlist.m3u8` |
| `#121` | **History TV18 HD** | History & Society | `hin` | 1080p | `elite_fast` | 0 | `https://amg01448-amg01448c16-samsung-in-3495.playouts.now.amagi.tv/playlist/amg01448-samsungindia-historychannelhindi-samsungin/playlist.m3u8` |
| `#2372` | **beIN SPORTS XTRA** | Sports | `eng` | 1080p | `elite_fast` | 0 | `https://amg01334-beinsportsllc-beinxtra-localnow-kcy6r.amagi.tv/playlist.m3u8` |
| `#2400` | **Fuel TV** | Sports | `eng` | 1080p | `elite_fast` | 0 | `https://amg01074-fueltv-fueltvau-samsungau-g09kq.amagi.tv/playlist/amg01074-fueltv-fueltvau-samsungau/playlist.m3u8` |

## 1.2 Pluto TV FAST (Direct / jmp2.uk Relay) (3 Channels)

| ID | Channel Name | Category | Lang | Quality | Preset | Backups | Primary Stream URL |
| :---: | :--- | :--- | :---: | :---: | :--- | :---: | :--- |
| `#2515` | **Top Gear** | Entertainment | `eng` | 720p | `elite_fast` | 0 | `https://service-stitcher.clusters.pluto.tv/v1/stitch/embed/hls/channel/60d356a534f63f000850cdd7/master.m3u8?advertisingId=&appName=web&appVersion=5.19.0&deviceDNT=0&deviceId=60d356a534f63f000850cdd7&deviceMake=Chrome&deviceModel=web&deviceType=web&deviceVersion=120.0.0.0&includeExtendedEvents=false&serverSideAds=true&sid=f6390141-f761-4545-9a4f-6d2ad319c8f0` |
| `#1250` | **Paramount Movie Channel** | Movies | `eng` | 720p | `relay_managed` | 0 | `https://jmp2.uk/plu-5cb0cae7a461406ffe3f5213.m3u8` |
| `#1050` | **WB TV Movies (Warner Bros)** | Movies | `eng` | 720p | `relay_managed` | 0 | `https://jmp2.uk/plu-654932fa4d6d8f00084c4723.m3u8` |

## 1.3 Samsung TV Plus FAST (jmp2.uk/stvp- -> Akamai CDN) (15 Channels)

| ID | Channel Name | Category | Lang | Quality | Preset | Backups | Primary Stream URL |
| :---: | :--- | :--- | :---: | :---: | :--- | :---: | :--- |
| `#2000` | **Epic TV** | History & Culture | `hin` | 1080p | `relay_managed` | 0 | `https://jmp2.uk/stvp-IN17000109O` |
| `#1009` | **9XM** | Music | `hin` | 1080p | `relay_managed` | 0 | `https://jmp2.uk/stvp-IN38000050P` |
| `#2040` | **DocuBay** | Knowledge & Discoveries | `eng` | 1080p | `relay_managed` | 0 | `https://jmp2.uk/stvp-IN8000186A` |
| `#1474` | **Bloomberg TV+ HD** | News | `eng` | 1080p | `relay_managed` | 0 | `https://jmp2.uk/stvp-INBA5100021WP` |
| `#1276` | **Animax FAST** | Entertainment | `jpn` | 1080p | `relay_managed` | 0 | `https://jmp2.uk/stvp-INBD13000043W` |
| `#1230` | **AutoCar India** | Entertainment | `eng` | 1080p | `relay_managed` | 0 | `https://jmp2.uk/stvp-IN3600007DC` |
| `#4609` | **Red Bull TV** | Sports | `eng` | 1080p | `relay_managed` | 0 | `https://jmp2.uk/stvp-ATBD1500003ES` |
| `#4574` | **Reuters Now** | News | `eng` | 1080p | `relay_managed` | 0 | `https://jmp2.uk/stvp-GBBD4900001RG` |
| `#4502` | **WaterBear Network** | Wildlife & Nature | `eng` | 1080p | `relay_managed` | 0 | `https://jmp2.uk/stvp-GBBC300003UQ` |
| `#3533` | **WildEarth Live** | Wildlife & Nature | `eng` | 1080p | `relay_managed` | 0 | `https://jmp2.uk/stvp-US3800007CR` |
| `#3532` | **Love Nature 4K** | Wildlife & Nature | `eng` | 2160p | `relay_managed` | 0 | `https://jmp2.uk/stvp-USBA3400003IP` |
| `#3565` | **NOVA / PBS America** | Science & Exploration | `eng` | 1080p | `relay_managed` | 0 | `https://jmp2.uk/stvp-USBB800001O7` |
| `#2106` | **Foodxp** | Lifestyle & Food | `eng` | 1080p | `relay_managed` | 0 | `https://jmp2.uk/stvp-IN3000003QJ` |
| `#1001` | **The Movie Club** | Movies | `eng` | 1080p | `relay_managed` | 0 | `https://jmp2.uk/stvp-IN38000072R` |
| `#1123` | **Hollywood Desi** | Movies | `eng` | 1080p | `relay_managed` | 0 | `https://jmp2.uk/stvp-IN3800010SH` |

## 1.4 Other Official Free / Broadcaster CDNs (8 Channels)

| ID | Channel Name | Category | Lang | Quality | Preset | Backups | Primary Stream URL |
| :---: | :--- | :--- | :---: | :---: | :--- | :---: | :--- |
| `#1506` | **Bloomberg Originals** | AI & Technology | `eng` | 1080p | `elite_fast` | 0 | `https://www.bloomberg.com/media-manifest/streams/originals-global.m3u8` |
| `#478` | **RT Documentary** | History & Society | `eng` | 1080p | `elite_fast` | 0 | `https://rt-rtd.rttv.com/dvr/rtdoc/playlist.m3u8` |
| `#158` | **Food Food** | Lifestyle & Food | `hin` | 576p | `elite_fast` | 0 | `https://cdn.pishow.tv/ott/live/267/master.m3u8` |
| `#505` | **GOOD TiMES** | Lifestyle & Food | `eng` | 1080p FHD | `elite_fast` | 0 | `https://ndtvgoodtimeselemarchana.akamaized.net/hls/live/2093902-b/ndtvgoodtimes/ndtvgt/playlist.m3u8` |
| `#3207` | **RetroCrush** | Entertainment | `jpn` | 1080p | `elite_fast` | 0 | `https://linear-899.frequency.stream/dist/cineverse/899/hls/master/playlist.m3u8` |
| `#3050` | **DUST** | Movies | `eng` | 1080p | `elite_fast` | 0 | `https://dqi7ayt2o24fn.cloudfront.net/playlist.m3u8` |
| `#2450` | **Nautical Channel** | Sports | `eng` | 720p | `elite_fast` | 0 | `https://a-cdn.klowdtv.com/live2/nautical_720p/playlist.m3u8` |
| `#1080` | **Sony Cine / Sony Canal** | Movies | `spa` | 720p | `elite_fast` | 0 | `https://a-cdn.klowdtv.com/live1/cine_720p/playlist.m3u8` |

## 2.1 Warner / Turner GPCDN (Nimble AES-128 Jugaad) (13 Channels)

| ID | Channel Name | Category | Lang | Quality | Preset | Backups | Primary Stream URL |
| :---: | :--- | :--- | :---: | :---: | :--- | :---: | :--- |
| `#1503` | **Animal Planet HD** | Wildlife & Nature | `eng` | 720p HD | `elite_fast` | 0 | `https://drk6xq0vhn.gpcdn.net/live/animal_planet_hd_abr/index.m3u8` |
| `#844` | **Discovery HD** | Science & Exploration | `eng` | 1080p | `elite_fast` | 1 | `https://drk6xq0vhn.gpcdn.net/live/discovery_hd_abr/index.m3u8` |
| `#279` | **Discovery Science** | Science & Exploration | `eng` | 720p | `elite_fast` | 0 | `https://drk6xq0vhn.gpcdn.net/live/discovery_science_abr/index.m3u8` |
| `#8010` | **Cartoon Network (Hindi)** | Kids & Animation | `hin` | 720p | `dth_satellite` | 0 | `https://drk6xq0vhn.gpcdn.net/live/cn_sd_abr/index.m3u8` |
| `#8011` | **Pogo** | Kids & Animation | `hin` | 720p | `dth_satellite` | 0 | `https://drk6xq0vhn.gpcdn.net/live/pogo_sd_abr/index.m3u8` |
| `#8015` | **Discovery Kids** | Kids & Animation | `hin` | 720p | `dth_satellite` | 0 | `https://drk6xq0vhn.gpcdn.net/live/discovery_kids_abr/index.m3u8` |
| `#8016` | **Discovery Turbo** | Science & Exploration | `eng` | 720p | `dth_satellite` | 0 | `https://drk6xq0vhn.gpcdn.net/live/discovery_turbo_abr/index.m3u8` |
| `#8017` | **TLC HD** | Lifestyle & Food | `eng` | 720p | `dth_satellite` | 0 | `https://drk6xq0vhn.gpcdn.net/live/tlc_hd_abr/index.m3u8` |
| `#845` | **Discovery Channel (Hindi)** | Science & Exploration | `hin` | 720p | `dth_satellite` | 0 | `https://drk6xq0vhn.gpcdn.net/live/discovery_sd_abr/index.m3u8` |
| `#1504` | **Animal Planet (Hindi)** | Wildlife & Nature | `hin` | 720p | `dth_satellite` | 0 | `https://drk6xq0vhn.gpcdn.net/live/animal_planet_sd_abr/index.m3u8` |
| `#8018` | **TLC (Hindi)** | Lifestyle & Food | `hin` | 720p | `dth_satellite` | 0 | `https://drk6xq0vhn.gpcdn.net/live/tlc_sd_abr/index.m3u8` |
| `#8019` | **Investigation Discovery (ID)** | Science & Exploration | `eng` | 720p HD | `dth_satellite` | 0 | `https://drk6xq0vhn.gpcdn.net/live/id_hd_abr/index.m3u8` |
| `#8021` | **Cartoon Network HD** | Kids & Animation | `eng` | 1080p HD | `dth_satellite` | 1 | `https://drk6xq0vhn.gpcdn.net/live/cn_hd_abr/index.m3u8` |

## 2.2 Balaji Broadband Broadpeak :3500 (Cable AES-128 Jugaad) (13 Channels)

| ID | Channel Name | Category | Lang | Quality | Preset | Backups | Primary Stream URL |
| :---: | :--- | :--- | :---: | :---: | :--- | :---: | :--- |
| `#480` | **Sony BBC Earth HD** | Nature & Science | `hin` | 1080p | `cable_jugaad` | 0 | `http://live.balajibroadband.com:3500/live/821.m3u8` |
| `#506` | **Travelxp HD** | Travel & Culture | `hin` | 1080p | `cable_jugaad` | 0 | `http://live.balajibroadband.com:3500/live/562.m3u8` |
| `#8001` | **Sony SAB HD** | Entertainment | `hin` | 1080p | `dth_satellite` | 0 | `http://live.balajibroadband.com:3500/live/471.m3u8` |
| `#8002` | **Star Movies Select HD** | Movies | `eng` | 1080p | `dth_satellite` | 0 | `http://live.balajibroadband.com:3500/live/550.m3u8` |
| `#8003` | **Sony MAX HD** | Movies | `hin` | 1080p | `dth_satellite` | 1 | `http://live.balajibroadband.com:3500/live/476.m3u8` |
| `#8004` | **Colors HD** | Entertainment | `hin` | 1080p | `dth_satellite` | 0 | `http://live.balajibroadband.com:3500/live/144.m3u8` |
| `#8005` | **Star Gold HD** | Movies | `hin` | 1080p | `dth_satellite` | 1 | `http://live.balajibroadband.com:3500/live/705.m3u8` |
| `#8006` | **Sony Sports TEN 3** | Sports | `hin` | 1080p | `dth_satellite` | 0 | `http://live.balajibroadband.com:3500/live/542.m3u8` |
| `#8007` | **Star Sports Select 1 HD** | Sports | `eng` | 1080p | `dth_satellite` | 0 | `http://live.balajibroadband.com:3500/live/561.m3u8` |
| `#8008` | **Zee Action** | Movies | `hin` | 576p | `dth_satellite` | 0 | `http://live.balajibroadband.com:3500/live/512.m3u8` |
| `#8012` | **Nickelodeon** | Kids & Animation | `hin` | 1080p | `dth_satellite` | 0 | `http://live.balajibroadband.com:3500/live/545.m3u8` |
| `#8013` | **Disney Channel** | Kids & Animation | `hin` | 1080p | `dth_satellite` | 0 | `http://live.balajibroadband.com:3500/live/196.m3u8` |
| `#8014` | **Disney Junior** | Kids & Animation | `hin` | 1080p | `dth_satellite` | 0 | `http://live.balajibroadband.com:3500/live/592.m3u8` |

## 2.3 Raw IP / SunDirect DTH VPS Transcoders (Jugaad) (8 Channels)

| ID | Channel Name | Category | Lang | Quality | Preset | Backups | Primary Stream URL |
| :---: | :--- | :--- | :---: | :---: | :--- | :---: | :--- |
| `#127` | **National Geographic Wild HD** | Wildlife & Nature | `eng` | 720p 60fps | `dth_satellite` | 1 | `http://23.237.104.106:8080/USA_NAT_GEO_WILD/index.m3u8` |
| `#125` | **National Geographic HD** | Science & Exploration | `eng` | 1080p | `dth_satellite` | 0 | `http://23.237.104.106:8080/USA_NAT_GEO/index.m3u8` |
| `#8009` | **Sony SET HD** | Entertainment | `hin` | 1080p | `dth_satellite` | 0 | `http://38.96.178.205/SONYHD/index.m3u8` |
| `#8022` | **National Geographic (India HD)** | Science & Exploration | `hin` | 1080p Full HD | `dth_satellite` | 0 | `http://103.135.253.32:8080/NATGEO-HD/index.m3u8` |
| `#8023` | **Hungama TV** | Kids & Animation | `hin` | 1080p | `dth_satellite` | 0 | `http://103.135.253.32:8080/HUNGAMA/index.m3u8` |
| `#8024` | **Sony YAY!** | Kids & Animation | `hin` | 1080p | `dth_satellite` | 0 | `http://103.135.253.32:8080/SONY-YAY/index.m3u8` |
| `#8025` | **Star Sports 1 HD** | Sports | `hin` | 1080p Full HD | `dth_satellite` | 0 | `http://103.135.253.32:8080/STAR-SPORTS-1-HD/index.m3u8` |
| `#8026` | **B4U Movies** | Movies | `hin` | 1080p | `dth_satellite` | 0 | `http://103.135.253.32:8080/B4U-MOVIES/index.m3u8` |
