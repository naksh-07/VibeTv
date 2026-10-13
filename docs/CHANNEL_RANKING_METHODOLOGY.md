# Algorithmic Channel Ranking & Top-Tier Curation Methodology

> **Project**: LiteIPTV (VibeTv) — `proj-liteiptv`  
> **Target**: Curated Balanced Tier (~436 Channels, 82.1% Bloat Elimination)

---

## 1. Executive Summary

Initial mining yielded **2,435 channels** across 30+ countries and FAST platforms. However, over 80% of those streams were repetitive filler: obscure 24/7 single-show rerun loops (*Beverly Hillbillies*, *70s Cinema*), vintage public domain movie loops, and localized micro-repeats.

To provide a premium television experience akin to high-end set-top boxes (Tata Play / Airtel Xstream / Sling TV), we developed an **automated multi-factor scoring engine** (`tools/rank_and_prune_catalog.py`). Every channel was mathematically evaluated across 4 core dimensions:

$$\text{Final Score} = S_{\text{prestige}} (45) + S_{\text{content}} (25) + S_{\text{quality}} (20) + S_{\text{accessibility}} (10)$$

The catalog was curated from **2,435 channels** down to **436 elite channels**, preserving 100% of national flagship networks, live sports, premium movies, anime, and user-whitelisted channels.

---

## 2. Multi-Factor Scoring Formula

### A. Hard Whitelist Safety Lock (Score = 100 / Tier 1 Elite)
The following channels are permanently protected by safety override and cannot be pruned under any circumstances:
- **User Protected SD/HD Targets**: `&TV`, `Sony Yay!`, `Disney Channel`, `National Geographic`, `Sony Sports Ten 5`, `Sony Sports Ten 3 Hindi`, `Star Sports 3`, `Star Sports 2 Hindi`, `Star Sports 1 Hindi`, `&flix`.
- **Japanese Tokyo Big 6 & NHK**: `TV Tokyo`, `Fuji TV`, `Tokyo MX`, `Nippon TV`, `TV Asahi`, `TBS (TBSテレビ)`, `NHK General`, `NHK Educational`, `NHK BS`, `NHK BSP4K`, `BS Nippon TV`, `Weathernews LiVE`, `MBS News`, `FNN Prime`.
- **Premier Anime FAST**: `Crunchyroll`, `RetroCrush`, `Anime x HIDIVE`, `One Piece 24/7`, `Naruto 24/7`, `Animax Asia India`.

### B. Network Prestige & Domestic Popularity ($S_{\text{prestige}}$: 0 to 45 pts)
Based on national viewership ratings (BARC/TRP in India, Nielsen in US, BARB in UK, Video Research in Japan):
1. **India (IN)**:
   - *Core Networks (45 pts)*: Star/Disney, Sony Pictures Networks, Zee Entertainment, Colors / Viacom18, Sports18.
   - *National News Flagships (40 pts)*: Aaj Tak, ABP News, NDTV India, India Today, Times Now, Republic, News18, DD News, Doordarshan.
   - *Regional Leaders (38 pts)*: Sun TV, KTV, Star Maa, Star Jalsha, Zee Telugu, Zee Bangla, ETV, Asianet, PTC.
   - *Movie Houses (36 pts)*: B4U, Goldmines, Colors Cineplex, Sony MAX, Star Gold, Zee Cinema.
   - *Music & Lifestyle (35 pts)*: 9XM, MTV, Zoom, Travelxp, Zee Zest, Food Food.
2. **United States (US)**:
   - *Major Broadcast & Cable (45 pts)*: NBC, CBS, ABC, Fox, PBS, CNN, Bloomberg, CNBC, AMC, Paramount, Warner Bros, ESPN, Adult Swim, Discovery, Nat Geo, History.
   - *Major Cable & Entertainment (38 pts)*: Hallmark, Lifetime, Comedy Central, MTV, VH1, FX, USA Network, TNT, TBS, Syfy, HGTV, Food Network, TLC, Tastemade.
   - *Premier Pop-Culture Binge (36 pts)*: Top Gear, Doctor Who, Wipeout, Baywatch, Forensic Files, Star Trek, Hell's Kitchen.
   - *Pluto TV Curated Flagships (28 pts)*: Pluto TV Spotlight, Pluto TV Action, etc.
3. **United Kingdom (UK / GB)**:
   - *Public & Major Commercial (45 pts)*: BBC One/Two/News, ITV 1-4, Channel 4, Channel 5, Sky News/Sports, Eurosport.
4. **Japan (JP)**:
   - *National Terrestrial & Satellite (45 pts)*: Tokyo Big 6 commercial stations, NHK group.
5. **Global Flagships (42 pts)**:
   - CBC (Canada), ABC News (Australia), France 24, TV5Monde, DW (Germany), ZDF, ARD, SVT (Sweden).

### C. Content Quality & Exclusivity ($S_{\text{content}}$: 0 to 25 pts)
- **Live Sports**: 25 pts (Cricket, Football, Grand Slams, Olympics, F1)
- **Blockbuster Movies**: 24 pts (Premier movie broadcast channels)
- **Kids & Anime**: 24 pts (Cartoons, shonen anime, family content)
- **Wildlife & Science**: 23 pts (Nat Geo, Discovery, Love Nature, BBC Earth)
- **Flagship Entertainment & Drama**: 22 pts (Prime time serials, variety)
- **Tier-1 Breaking News**: 22 pts
- **Music & Lifestyle**: 21 pts

### D. Technical Quality & CDN Health ($S_{\text{quality}}$: 0 to 20 pts)
- **1080p FHD / 1080p60**: 18 pts
- **720p HD / Adaptive Bitrate**: 15 pts
- **Whitelisted SD**: 15 pts
- **CDN Bonus**: +2 pts for high-bandwidth CDNs (Akamai, Amagi, Wurl, YouTube, Cloudfront).

### E. Language & Regional Relevance ($S_{\text{accessibility}}$: 0 to 10 pts)
- **Hindi & Indian Regional Flagships**: 10 pts (Primary domestic audience)
- **Japanese Cultural & Anime Flagships**: 10 pts
- **Global English Broadcasts**: 8 pts
- **Other Languages**: 4 pts

### F. Obscure Trash Penalties (-35 pts)
Channels containing patterns like `00s replay`, `30a tv`, `50 cent action`, `70s cinema`, `beverly hillbillies`, `bonanza`, `grjngo`, `qvc`, `hsn`, `shopping`, `infomercial` receive an automatic score penalty dropping them to 10 points, guaranteeing their elimination.

---

## 3. Country Quotas & Curation Results

| Country | Quota / Cap | Curated Channels | Key Flagships Retained |
| :--- | :---: | :---: | :--- |
| **India (`IN`)** | 150 | **150** | Star, Sony, Zee, Colors, Aaj Tak, ABP, NDTV, B4U, Goldmines, Travelxp, 9XM |
| **United States (`US`)** | 110 | **110** | NBC, CBS, ABC, Fox, AMC, Paramount, Discovery, Nat Geo, ESPN, Bloomberg, Crunchyroll |
| **United Kingdom (`UK` / `GB`)** | 45 | **45** | BBC One, BBC Two, BBC News, ITV 1-4, Channel 4, Sky News, Sky Sports |
| **Japan (`JP`)** | 20 | **16** | 100% of verified Tokyo Big 6 (TV Tokyo, Fuji TV, Tokyo MX), NHK, Weathernews |
| **Canada (`CA`)** | 12 | **12** | CBC News, CBC Television, CTV, Global, CHCH |
| **Australia (`AU`)** | 12 | **12** | ABC News, Channel 7, Channel 9, Channel 10 |
| **France (`FR`)** | 8 | **8** | France 24, TV5Monde, Eurosport |
| **Germany (`DE`)** | 8 | **8** | Deutsche Welle (DW), ZDF, Eurosport |
| **Sweden (`SE`)** | 5 | **5** | Pluto TV Action, Star Trek, premier channels only |
| **Rest of World** | 1-2 per country | **70** | Curated international public broadcasters & sports |
| **TOTAL** | — | **436** | **82.1% Reduction (1,999 filler channels removed)** |

---

## 4. Category Distribution After Curation

| Category | Channel Count | Top Preserved Channels |
| :--- | :---: | :--- |
| **Entertainment** | **176** | Star Plus, Sony SET, Colors, Zee TV, &TV, BBC One, NBC, TV Tokyo, Fuji TV |
| **News** | **97** | Aaj Tak, NDTV, ABP News, India Today, BBC News, CNN, Bloomberg, NHK General |
| **Movies** | **44** | Sony MAX, Star Gold, Zee Cinema, Colors Cineplex, AMC, Paramount, &flix |
| **Sports** | **42** | Star Sports 1/2/3, Sony Sports Ten 3/5, Sports18, ESPN, NBC Sports, Eurosport |
| **Kids & Anime** | **28** | Sony Yay!, Disney Channel, Crunchyroll, Tokyo MX, RetroCrush, One Piece, Naruto |
| **Wildlife** | **21** | National Geographic HD, Nat Geo Wild, Discovery Channel, Love Nature |
| **Lifestyle** | **14** | Travelxp 4K, Zee Zest HD, Food Food, HGTV, Tastemade |
| **Music** | **14** | 9X Jalwa, MTV Beats, Zoom, B4U Music, Mastiii, VH1 |
| **TOTAL** | **436** | **Balanced across all 8 lifestyle & entertainment genres** |

---

## 5. Tooling & Reproducibility

To re-run or adjust quotas in the future:
```bash
# Run algorithmic ranking and curation
python tools/rank_and_prune_catalog.py
```
This automatically updates `dist/master_catalog.json`, `dist/master_catalog.m3u8`, `dist/categories/`, `dist/countries/`, and `dist/channels_metadata.json` with `rank_score` and `popularity_tier` tags.
