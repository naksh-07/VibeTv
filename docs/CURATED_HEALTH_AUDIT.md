# IPTV Curated Channels Health & Playback Diagnostics Audit

> **Total Channels (Post-Purge)**: 403 Active Channels (100% playable or jugaad-ready)  
> **Purged Dead Channels**: 33 channels permanently removed

## 1. Executive Health Scorecard (Post-Purge)

| Category | Channel Count | Percentage | Description |
| :--- | :---: | :---: | :--- |
| **1. Working Direct** | **234** | **58.1%** | 100% playable out-of-the-box with standard HTTP 200/206 HLS/TS |
| **2. Needs Jugaad** | **169** | **41.9%** | Playable via Desktop Chrome UA, Edge Proxy, or Port Tunneling |
| **3. Dead / Offline** | **0** | **0.0%** | All 33 dead/unreachable streams permanently purged from catalog |

## 2. Jugaad Engineering Breakdown

| Jugaad Type | Channels | Problem & Solution |
| :--- | :---: | :--- |
| **UA_HEADER_INTERCEPT** | 50 | Wurl/Amagi/Pluto FAST token servers block ExoPlayer default UA. Solved by VibeTv client's Desktop Chrome UA header interceptor. |
| **ISP_PORT_PROXY** | 63 | Non-standard ports (e.g. :2122) blocked by Jio/Airtel ISP firewalls. Solved by routing via Cloudflare Worker `/v1/proxy`. |
| **GEO_OR_REFERER_PROXY** | 55 | HTTP 403 or Referer-restricted broadcasts. Solved by Cloudflare Worker edge proxy with Referer injection. |
| **EDGE_PROXY_TOKEN** | 1 | CDN session token verification. Solved by dynamic manifest proxying. |

## 3. Sample Channels by Category

### A. Top Working Direct Channels (Sample)
- **Colors Cineplex** (IN | Movies) — `252.8ms` (Stream Verified Healthy)
- **Colors Cineplex HD (1080p)** (IN | Movies) — `556.5ms` (Stream Verified Healthy)
- **Sony Max 2** (IN | Movies) — `758.3ms` (Stream Verified Healthy)
- **Star Cinema** (IN | Movies) — `631.3ms` (Stream Verified Healthy)
- **Zee Action** (IN | Movies) — `852.9ms` (Stream Verified Healthy)
- **Zee Cinema** (IN | Movies) — `349.4ms` (Stream Verified Healthy)
- **Zee Cinema APAC** (IN | Movies) — `217.7ms` (Stream Verified Healthy)
- **Zee Cinema HD (1080p)** (IN | Movies) — `222.4ms` (Stream Verified Healthy)
- **Colors Kannada HD (1080i)** (IN | Entertainment) — `365.7ms` (Stream Verified Healthy)
- **Colors Marathi HD (720p)** (IN | Entertainment) — `415.1ms` (Stream Verified Healthy)
- **Colors MENA HD** (IN | Entertainment) — `428.2ms` (Stream Verified Healthy)
- **Colors Rishtey Americas** (IN | Entertainment) — `634.3ms` (Stream Verified Healthy)
- **Colors Super** (IN | Entertainment) — `473.1ms` (Stream Verified Healthy)
- **Colors Tamil HD (720p)** (IN | Entertainment) — `329.7ms` (Stream Verified Healthy)
- **Sony Entertainment Television HD (1080p)** (IN | Entertainment) — `559.4ms` (Stream Verified Healthy)

### B. Top Needs Jugaad Channels (Sample)
- **&TV HD (1080p)** (IN | Movies) — Jugaad: `EDGE_PROXY_TOKEN` (CDN Token / Auth Check)
- **&TV International** (IN | Movies) — Jugaad: `UA_HEADER_INTERCEPT` (Requires Browser Desktop UA Header)
- **Sony Max HD** (IN | Movies) — Jugaad: `ISP_PORT_PROXY` (Non-Standard ISP Blocked Port)
- **Sony Pix** (IN | Movies) — Jugaad: `ISP_PORT_PROXY` (Non-Standard ISP Blocked Port)
- **Star Gold** (IN | Movies) — Jugaad: `ISP_PORT_PROXY` (Non-Standard ISP Blocked Port)
- **Star Gold 2 HD** (IN | Movies) — Jugaad: `ISP_PORT_PROXY` (Non-Standard ISP Blocked Port)
- **Star Gold HD** (IN | Movies) — Jugaad: `ISP_PORT_PROXY` (Non-Standard ISP Blocked Port)
- **Star Gold Select HD (1080p)** (IN | Movies) — Jugaad: `ISP_PORT_PROXY` (Non-Standard ISP Blocked Port)
- **Star Movies** (IN | Movies) — Jugaad: `ISP_PORT_PROXY` (Non-Standard ISP Blocked Port)
- **Star Movies HD** (IN | Movies) — Jugaad: `ISP_PORT_PROXY` (Non-Standard ISP Blocked Port)
- **Star Movies Select HD** (IN | Movies) — Jugaad: `ISP_PORT_PROXY` (Non-Standard ISP Blocked Port)
- **Colors Bangla HD (1080p)** (IN | Entertainment) — Jugaad: `ISP_PORT_PROXY` (Non-Standard ISP Blocked Port)
- **Colors HD (1080p)** (IN | Entertainment) — Jugaad: `ISP_PORT_PROXY` (Non-Standard ISP Blocked Port)
- **Colors Infinity HD** (IN | Entertainment) — Jugaad: `ISP_PORT_PROXY` (Non-Standard ISP Blocked Port)
- **Colors Rishtey Asia (1080p) [Not 24/7]** (IN | Entertainment) — Jugaad: `ISP_PORT_PROXY` (Non-Standard ISP Blocked Port)

### C. Dead / Offline Channels (Sample)
- **&flix (480p)** (IN | Movies) — Reason: `Connection Timeout (>4.0s)`
- **&xplor HD** (IN | Movies) — Reason: `HTTP 456`
- **Asianet Movies HD (720p)** (IN | Movies) — Reason: `HTTP 404 Not Found`
- **Aaj Tak Ⓨ** (IN | Entertainment) — Reason: `Fake 200 (HTML Captive/Error Page)`
- **DD National Ⓨ** (IN | Entertainment) — Reason: `Fake 200 (HTML Captive/Error Page)`
- **DD News Ⓨ** (IN | Entertainment) — Reason: `Fake 200 (HTML Captive/Error Page)`
- **India Today Ⓨ** (IN | Entertainment) — Reason: `Fake 200 (HTML Captive/Error Page)`
- **News18 Telugu Ⓨ** (IN | Entertainment) — Reason: `Fake 200 (HTML Captive/Error Page)`
- **News18 UP Uttarakhand Ⓨ** (IN | Entertainment) — Reason: `Fake 200 (HTML Captive/Error Page)`
- **Republic Bharat Ⓨ** (IN | Entertainment) — Reason: `Fake 200 (HTML Captive/Error Page)`
- **Sony Kal (1080p)** (IN | Entertainment) — Reason: `Connection Error: [Errno 11001] getaddrinfo failed`
- **WION Ⓨ** (IN | Entertainment) — Reason: `Fake 200 (HTML Captive/Error Page)`
- **Zee Magic** (IN | Entertainment) — Reason: `HTTP 404 Not Found`
- **ABP Sanjha (720p)** (IN | News) — Reason: `Connection Error: [Errno 11001] getaddrinfo failed`
- **Gubbare (1080p)** (IN | Kids) — Reason: `HTTP 404 Not Found`
