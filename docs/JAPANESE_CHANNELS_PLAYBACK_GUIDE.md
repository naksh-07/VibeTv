# Japanese Live Channels & Mobile Playback Guide (LiteIPTV / VibeTv)

> **Overview**: LiteIPTV me Japanese TV channels (Tokyo Big 6 Terrestrial, Anime flagships, NHK) ka complete setup, unki availability, aur Mobile/Smart TV pe live subtitles aur translation handle karne ke practical methods.

---

## 1. Newly Added Japanese Channels Lineup (16+ Channels in Catalog)

Master catalog (`dist/master_catalog.json`) aur Country partition (`dist/countries/jp.json`, `dist/countries/jp.m3u8`) me ye high-profile Japanese live channels integrate ho chuke hain:

### A. Tokyo Big 6 Terrestrial Networks (Anime & Entertainment Giants)
| Channel Name | Channel ID | Category | Main Highlights / Famous Shows | Audio / Feed |
| :--- | :---: | :---: | :--- | :--- |
| **TV Tokyo (テレビ東京)** | 2429 | Entertainment | *Naruto, Boruto, Bleach, Pokemon, Yu-Gi-Oh!* | Raw Japanese / Live Tokyo Feed |
| **Fuji TV (フジテレビ)** | 2427 | Entertainment | *One Piece, Dragon Ball, Demon Slayer, Chibi Maruko-chan* | Raw Japanese / Live Tokyo Feed |
| **Tokyo MX (TOKYO MX)** | 2434 | Entertainment | Top late-night anime block (*Oshi no Ko, Fate series, Re:Zero*) | 1080p FAST Stream (Amagi CDN) |
| **Nippon TV (NTV / 日テレ)** | 2421 | Entertainment | *Detective Conan, Hunter x Hunter, Death Note*, Drama | Raw Japanese / Live Tokyo Feed |
| **TV Asahi (テレビ朝日)** | 2426 | Entertainment | *Doraemon, Crayon Shin-chan, Kamen Rider, Super Sentai* | Raw Japanese / Live Tokyo Feed |
| **TBS Television (TBSテレビ)** | 2428 | Entertainment | *SASUKE (Ninja Warrior), TBS Animeism block*, Variety | Raw Japanese / Live Tokyo Feed |

### B. Public Broadcasters & Satellite (NHK & BS Channels)
| Channel Name | Channel ID | Category | Description |
| :--- | :---: | :---: | :--- |
| **NHK General Tokyo (NHK 総合)** | 2433 | News/Ent | Japan ka primary national public broadcaster (*Taiga drama, Asadora*) |
| **NHK Educational (NHK Eテレ)** | 2422 | Kids | Educational anime (*Major, Bakuman, Log Horizon*), kids programming |
| **NHK BS** | 2424 | Entertainment | NHK Satellite feed: Premium culture, sports, high-definition docuseries |
| **NHK BSP4K** | 2423 | Entertainment | 4K satellite downscale feed: Scenery, arts, special documentaries |
| **BS Nippon TV (BS日テレ)** | 2425 | Entertainment | Satellite anime broadcasts, live baseball (Yomiuri Giants) |
| **NHK World Premium** | 1930 | Entertainment | NHK Japanese diaspora channel with bilingual news & drama |

### C. 24/7 Live News & Weather
| Channel Name | Channel ID | Category | Description |
| :--- | :---: | :---: | :--- |
| **Weathernews LiVE** | 2430 | News | Pristine 1080p60 YouTube/HLS broadcast, famous live weather hosts |
| **FNN Prime Online** | 2431 | News | Fuji News Network 24/7 breaking news feed |
| **MBS News** | 2432 | News | Mainichi Broadcasting System Kansai/National news stream |

---

## 2. Mobile Pe Live Subtitles & Audio Kaise Handle Karein?

User ka natural question: *"Mobile me kya karenge bhai? Termux me LLM run karke dekhenge kya anime?"*

### Reality Check: Mobile Phone Me Local LLM / Whisper Run Kyun Nahi Karna Chahiye?
1. **Severe Thermal Throttling**: Phones me cooling fan nahi hota. Whisper model (even `whisper.cpp` tiny/base) continuously chalane pe phone 5 minute me 48°C+ garam ho jayega aur CPU clock speeds 80% throttle ho jayengi.
2. **Instant Battery Drain**: CPU + NPU 100% full load pe phone ki battery 30 se 45 minute me 100% se 0% drain ho jayegi.
3. **High Latency Desync**: Mobile CPU pe speech-to-text conversion me 4 se 8 seconds ka lag aata hai. Live TV ka video aage nikal jayega aur dialog 8 second baad display hoga.

---

## 3. Best Working Solutions for Mobile (Zero Battery Drain)

### Method 1: Android Native "Live Caption" with Live Translation (Recommended!)
Google ne Android 10+ me on-device Speech-to-Text engine OS-level accessibility me build kiya hua hai (Pixel, Samsung OneUI, OnePlus/Oppo/Realme ColorOS, Xiaomi HyperOS). Ye hardware NPU use karta hai, isliye battery overheat nahi hoti.

* **Kaise Setup Karein**:
  1. Phone pe koi bhi volume button (Up ya Down) dabayein.
  2. Volume slider ke niche ek **Live Caption icon** (chhota rectangular speech bubble) dikhega, uspe tap karein.
  3. *(Pehli baar)*: Settings me jaake `Live Caption -> Languages` me **Japanese** download karein aur **"Translate to English"** toggle ON karein.
  4. Ab VibeTv ya VLC me Tokyo MX / TV Tokyo play karein: Screen ke bottom pe ek floating box aayega jo Japanese audio ko real-time English text me translate karke dikhayega!
  5. Latency: Sirf ~1 to 1.5 seconds!

---

### Method 2: Dual Audio (副音声 - Fukuansei) Switching
Japanese terrestrial TV (TV Tokyo, NHK, Fuji TV) international content (Hollywood movies, foreign news like NHK News 7, Olympic/FIFA sports) me **Dual Audio** transmit karta hai:
* **Audio Track 1 (主音声 - Main)**: Japanese
* **Audio Track 2 (副音声 - Sub)**: **Pure English**!

* **Kaise Switch Karein**:
  * VibeTv / ExoPlayer me: Top right/controller me **Audio Track** menu open karein aur `Track 2 (English)` select karein.
  * VLC / MX Player me: Audio icon -> Audio Track -> Track 2.

---

### Method 3: Official 24/7 Subbed & Dubbed Anime FAST Feeds (Catalog me Already Added)
Agar raw Japanese live TV ki jagah specific anime series uninterrupted English subtitles/dubs ke sath dekhni hain, toh master catalog me already dedicated channels configured hain:

| Channel Name | Channel ID | Audio / Subtitle Status |
| :--- | :---: | :--- |
| **Crunchyroll Channel** | 1444 | Official English Dubs & Subs, 1080p pristine stream |
| **RetroCrush** | 590 | Japanese audio with official English hardsubs (Classic anime) |
| **Anime x HIDIVE** | 1433 | Japanese audio with official English subtitles |
| **One Piece 24/7** | 1471 | Continuous One Piece episodes with English dub / subs |
| **Naruto 24/7** | 1466 | Continuous Naruto & Shippuden episodes with English subs |
| **AsianCrush** | 663 | Japanese/Korean live action & anime movies with English subs |
| **Animax Asia India** | 103 | Multi-audio linear anime feed |
| **NHK World-Japan** | 1028 | 100% English broadcast (Japanese culture, anime specials) |

---

## 4. Advanced PC / Home Server Setup (For Anime Enthusiasts)

Agar TV Tokyo ya Tokyo MX par aane wale **exclusive late-night raw domestic anime** (jisme official English subtitles nahi hote) ko mobile pe translation ke sath dekhna ho bina phone ko overheat kiye:

### PC-to-Mobile Relay Architecture:
```
[ Japanese HLS Stream ] 
        │
        ▼
[ Home PC with RTX GPU ] ──> Runs Faster-Whisper (CUDA) < 200ms latency
        │
        ▼
[ Local HTTP Relay / SRT ] ──> Sends synced Subtitle track (.vtt / .srt) over Wi-Fi
        │
        ▼
[ Mobile Phone (VibeTv) ] ──> Plays smooth 720p video with zero CPU load & battery drain!
```

1. **PC Tool**: GitHub open-source project `SakiRinn/LiveCaptions-Translator` ya `haishinio/haishin`.
2. **Processing**: PC ka Nvidia GPU (RTX 3060/4060) live audio ko 150ms me transcribe aur MarianMT / DeepL engine se translate karta hai.
3. **Mobile Delivery**: Phone sirf local video + WebVTT stream render karta hai (phone CPU usage < 3%).

---

## 5. Summary & Recommendation

1. **Daily Anime Watching**: Use **Crunchyroll (id:1444)**, **RetroCrush (id:590)**, **One Piece (id:1471)**, **Naruto (id:1466)** for instant English subs/dubs.
2. **Live Japanese TV (TV Tokyo, Fuji TV, Tokyo MX)**: Use **Android Native Live Caption** for zero-setup, zero-battery-drain on-screen English translation.
3. **Foreign Movies & NHK News**: Switch to **Audio Track 2 (副音声)** for native English audio.
