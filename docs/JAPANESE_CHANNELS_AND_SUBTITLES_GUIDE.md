# Japanese Live Channels & English Subtitles / Audio Guide

> **Context**: How to watch Japanese channels (Anime, Tokyo Flagships, Asian Entertainment) with English Audio or English Subtitles in VibeTv (LiteIPTV).

---

## 1. Do Japanese Channels Support English Audio or Subtitles?

Yes, but it depends on the **type of channel**:

### A. Dedicated FAST Anime & Japanese Entertainment Channels (Native English Subtitles & Dubs)
These channels stream Japanese content 24/7 with **official English subtitles or English dubs hardcoded / embedded directly into the stream**. They are already included in our catalog:

| Channel Name | Category | Content | Audio / Subtitle Support |
| :--- | :---: | :--- | :--- |
| **Crunchyroll Channel** (id: 1444) | Kids / Anime | Shonen, Isekai, Romance anime loops | **English Dubs & English Subs** |
| **RetroCrush** (id: 590) | Movies / Anime | Classic 80s/90s Golden Age Anime (*City Hunter, Lupin*) | **Japanese Audio with English Subs** |
| **Anime x HIDIVE** (id: 1433) | Kids / Anime | Current anime series (*Oshi no Ko, DanMachi*) | **Japanese Audio with English Subs** |
| **AsianCrush** (id: 663) | Entertainment | Japanese & Korean movies, martial arts, drama | **Native Japanese with English Subs** |
| **Naruto 24/7** (id: 1466) | Kids / Anime | 24/7 continuous Naruto & Shippuden episodes | **English Dub / English Subs** |
| **One Piece 24/7** (id: 1471) | Kids / Anime | 24/7 continuous One Piece episodes | **English Dub / English Subs** |
| **Pluto TV Anime** (id: 1474) | Kids / Anime | Curated popular anime series | **English Subs / Dub** |
| **Animax Asia India** (id: 103) | Kids / Anime | Anime linear feed from Sony/KC Global | **English Dub & Multi-audio** |
| **NHK World-Japan** (id: 1028) | News / Docu | Japanese culture, anime documentaries, news | **100% English Broadcast** |

---

### B. Domestic Tokyo Terrestrial Broadcasts (TV Tokyo, Fuji TV, NTV, TV Asahi, TBS)
These are live feeds of **raw Japanese television** (*ISDB-T terrestrial feeds*). Here is how their audio works:

1. **Dual Audio / Bilingual Broadcast (副音声 - Fukuansei)**:
   - Japanese stations broadcast international movies, news (*NHK News 7*), and global sporting events with **Dual Audio**:
     - **Track 1 (主音声 - Main)**: Japanese
     - **Track 2 (副音声 - Sub)**: **English**!
   - In ExoPlayer (VibeTv) or VLC: Click the **Audio Tracks menu** (`TrackAdapter`) to switch from Track 1 to Track 2 whenever a bilingual show is airing!
2. **Standard Anime & Variety Shows**:
   - Regular domestic anime airing at 1 AM on TV Tokyo or Tokyo MX is broadcast in **raw Japanese without embedded English subtitles** (domestic Japanese viewers only need ARIB Japanese closed captions).

---

## 2. Reddit & GitHub Community "Jugaads" for Live English Subtitles

When watching raw Japanese broadcasts (like live anime on TV Tokyo or morning variety shows on Fuji TV), the community on Reddit (`r/LocalLLM`, `r/anime`, `r/japanlife`) uses three primary solutions:

### Jugaad 1: Android Native "Live Caption" (Zero-Setup on Phone & Android TV)
* **How it works**: Android 10+ (and Google Pixel / Samsung devices) has Google's on-device speech-to-text engine built directly into the operating system.
* **How to enable**:
  1. Press Volume Up/Down on your device.
  2. Tap the **Live Caption icon** below the volume slider (or go to `Settings -> Accessibility -> Live Caption`).
  3. Turn on **Translate to English**.
  4. Android automatically generates a floating, draggable English subtitle box over VibeTv or any video player in real time with ~1-second latency!

### Jugaad 2: Open-Source AI Live Subtitle Pipelines (GitHub)
For desktop or local relay servers:
* **`LiveCaptions-Translator`** (`SakiRinn/LiveCaptions-Translator`):
  Captures system audio, transcribes Japanese speech via Faster-Whisper, and outputs live English subtitles into an OBS or floating desktop overlay.
* **`Haishin`** (`haishinio/haishin`):
  Takes an HLS stream URL (`.m3u8`), segments the audio, feeds it into Whisper, and outputs live WebVTT subtitles synchronized with the video stream.

### Jugaad 3: PotPlayer Real-Time Auto-Translation
* When playing Japanese IPTV streams in PotPlayer on PC:
  Right-click -> `Subtitles -> Subtitle Translation -> Always Translate (Japanese to English)` using Google Translate or Papago API.
