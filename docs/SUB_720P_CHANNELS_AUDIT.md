# Sub-720p Channel Audit & Quality Filter Report

> **Dataset Analyzed**: `dist/master_catalog.json` (2,862 channels)  
> **Total Sub-720p Channels Found**: **445 channels** (15.5% of total catalog)  
> **Generated Audit Files**:
> - [`dist/channels_sub720p.json`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/dist/channels_sub720p.json) (All 445 sub-720p channels)
> - [`dist/channels_sub720p.m3u8`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/dist/channels_sub720p.m3u8) (M3U8 playlist for testing in VLC)
> - [`dist/audit/channels_sub480p_potato.json`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/dist/audit/channels_sub480p_potato.json) (73 potato channels < 480p)
> - [`dist/audit/channels_premium_sd.json`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/dist/audit/channels_premium_sd.json) (24 high-value Indian sports/movies/kids SD feeds)
> - [`dist/audit/channels_obscure_sd.json`](file:///c:/Users/Suraj/Documents/antigravity/valiant-bell/dist/audit/channels_obscure_sd.json) (348 regular SD channels)

---

## 1. Resolution Distribution Breakdown

| Resolution Tier | Channel Count | Verdict & Recommendation |
| :--- | :---: | :--- |
| **576p (PAL Standard Definition)** | **283** | Standard Indian cable/DTH broadcast resolution. Contains premium sports and movies feeds. |
| **480p (NTSC Standard Definition)** | **59** | Standard US/global SD broadcast. Acceptable on mobile, soft on TV. |
| **540p / 504p** | **27** | Web encode rungs. |
| **396p / 400p** | **31** | Low web encode. Blurry on 720p/1080p screens. |
| **360p** | **36** | **Pixelated / Blurry**. Strong purge candidate. |
| **240p** | **7** | **Unwatchable / Potato Quality**. Immediate purge candidate. |
| **Other irregular (< 480p)** | **2** | Low resolution artifacts. |
| **Total Sub-720p** | **445** | |

---

## 2. Category 1: 🏏 Premium Indian SD Channels (24 Channels) — [HIGH VALUE: RECOMMEND KEEPING]

> [!IMPORTANT]
> These channels are in **576p PAL** because Indian DTH/cable MSO capture cards record standard definition broadcast feeds. Free-to-Air (FTA) HD streams do not exist publicly for these channels. **Deleting them removes live cricket, premium sports, and premier movie networks.**

| Channel Name | Category | Resolution | Source / Notes |
| :--- | :---: | :---: | :--- |
| **Star Sports 1 Hindi** | Sports | 576p | Live cricket, IPL, ICC tournaments in Hindi |
| **Star Sports 2 Hindi** | Sports | 576p | Cricket & domestic leagues |
| **Star Sports 3** | Sports | 576p | Multi-sports & kabaddi |
| **Star Sports 1 (English)** | Sports | 576p | English commentary sports |
| **Star Sports 2 Telugu HD** | Sports | 576p | Telugu sports commentary |
| **Sony Sports Ten 1** | Sports | 576p | WWE, European football |
| **Sony Sports Ten 2** | Sports | 576p | UEFA, tennis, athletics |
| **Sony Sports Ten 3 Hindi** | Sports | 576p | WWE & cricket in Hindi |
| **Sony Sports Ten 4 Kannada** | Sports | 576p | Regional sports feed |
| **Sony Sports Ten 5** | Sports | 576p | Mixed martial arts & live sports |
| **Sony Max** | Movies | 576p | Classic Bollywood & IPL archives |
| **Star Gold 2** | Movies | 576p | Bollywood cinema |
| **Star Gold Romance** | Movies | 576p | Bollywood romantic cinema |
| **Star Gold Thrills** | Movies | 576p | Action & thriller cinema |
| **Zee Bollywood** | Movies | 576p | 24/7 Hindi cinema |
| **Colors Cineplex Bollywood**| Movies | 576p | Hindi film playout |
| **Colors Cineplex Superhits**| Movies | 576p | South Hindi-dubbed cinema |
| **Sony Entertainment Television (SET)** | Entertainment | 576p | Flagship Hindi GEC |
| **Disney Channel** | Kids | 576p | Premium cartoons & Disney animation |
| **Sony Yay!** | Kids | 576p | Kids animation in Hindi |
| **&flix** | Movies | 480p | Hollywood movies in English/Hindi |
| **&TV** | Movies | 576p | Hindi GEC & drama |
| **National Geographic** | Wildlife | 576p | Science & nature docu feed |
| **Zee TV Canada** | Entertainment | 480p | Diaspora North American feed |

---

## 3. Category 2: 🗑️ Potato Quality Channels (< 480p) — [73 CHANNELS: IMMEDIATE PURGE]

> [!WARNING]
> These channels have resolutions between **240p and 400p**. On a 720p or 1080p display, these streams appear heavily pixelated, compressed, and unwatchable. **Recommended for complete removal.**

### Sample Potato Channels (Full list in `dist/audit/channels_sub480p_potato.json`):
* **240p**: `Raftaar Media (240p)`
* **360p**: `Punjabi Zindabad (360p)`, `DY 365 (360p)`, `First India News (360p)`, `3Stones TV (240p)`
* **396p**: `Colors Gujarati (396p)`, `ETV Cinema (396p)`, `ETV Plus (396p)`, `Disha TV (396p)`, `Jaihind TV (396p)`, `Kalaignar TV (396p)`, `Kalaignar Murasu (396p)`, `News 11 (396p)`, `ANB News (396p)`, `Argus News (396p)`, `INH 24x7 (396p)`, `Khabrain Abhi Tak (396p)`, `News 1 India (396p)`
* **400p**: `One Paschima (400p)`, `Ekamra Bharat Odia (400p)`

---

## 4. Category 3: 📺 Regular & Obscure SD Channels (480p - 576p) — [348 CHANNELS]

Channels that broadcast at standard definition (480p/576p) but are not premium tier:
1. **Redundant SD Channels**: Channels where an HD version is already preferred in the catalog (e.g. `9XM 576p`, `All Time Movies 576p`, `Abzy Dhakad 480p`, `Dhamaka Movies B4U 576p`).
2. **Local Public Access & Obscure Western Loops (US/UK)**: e.g. `BATV (480p)`, `Camera Smile TV (480p)`, `CVC Public (480p)`, `Latest TV (UK 480p)`, `PCTV 28 (US 480p)`.
3. **Regional Indian FTA SD Feeds**: Local Bengali, Bhojpuri, Odia, and Punjabi news loops.

---

## 5. Decision Matrix & Action Plan

```text
                                 445 SUB-720P CHANNELS
                                           │
         ┌─────────────────────────────────┼─────────────────────────────────┐
         ▼                                 ▼                                 ▼
   [GROUP 1: 73]                     [GROUP 2: 24]                     [GROUP 3: 348]
  POTATO (< 480p)                   PREMIUM INDIAN SD                REGULAR / OBSCURE SD
  (240p, 360p, 396p)               (Star Sports, Sony Sports,         (Redundant duplicates &
                                    Sony Max, Star Gold, Disney)       local community loops)
         │                                 │                                 │
         ▼                                 ▼                                 ▼
   PURGE IMMEDIATELY                 KEEP IN CATALOG                  REVIEW / SELECTIVE PURGE
  (Zero viewing value)              (High viewing value)             (Low quality filler)
```
