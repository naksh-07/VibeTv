# VibeTV Mobile — Premium Light Theme Design System

> **Platform**: Android 15 (Targeting Poco F5 / 120Hz Flagship Performance)  
> **Aesthetic Philosophy**: "Editorial Clarity & Fluid Glass" — Zero Glare, High Contrast, Tactile Depth  
> **Status**: Production Design System for VibeTV Mobile  

---

## 1. Visual Atmosphere & Philosophy
- **Density**: 6/10 (Daily App Balanced — plenty of breathing room, yet information-rich with live EPG tickers).
- **Variance**: 5/10 (Offset Asymmetric — hero resume card with asymmetrical live progress badge, followed by balanced channel grid/list).
- **Motion**: 8/10 (Cinematic 120Hz Fluidity — spring-based tap feedback, smooth progress bar interpolation, staggered card reveal).
- **Core Mood**: Crisp, refreshing, modern European/Nordic editorial feel (inspired by Apple TV+, Arte, and Letterboxd light modes). Pure anti-slop: zero gloomy 2012 IPTV gradients, zero neon purple glows.

---

## 2. Color Calibration & Contrast Matrix

| Role | Color Name | Hex Code | Purpose & Function |
| :--- | :--- | :--- | :--- |
| **Canvas Background** | Snow Gray | `#F8F9FB` | Soft, glare-free primary background for the entire app. |
| **Surface Raised** | Pure White | `#FFFFFF` | Channel cards, bottom sheet containers, search bar. |
| **Surface Muted** | Frost Slate | `#F1F3F7` | Unselected category pills, progress bar background tracks. |
| **Border / Stroke** | Hairline Border | `#E6E9EE` | 1dp crisp boundary on cards to prevent media bleed. |
| **Primary Text** | Deep Charcoal | `#111827` | High-contrast (14.2:1 WCAG AAA) primary titles and channel names. |
| **Secondary Text** | Slate Gray | `#4B5563` | Live show descriptions, timestamps, episode numbers. |
| **Accent / Live Pulse** | Electric Crimson | `#E11D48` | `● LIVE` badge, live progress fill, active tab indicator. |
| **Secondary Accent** | Royal Indigo | `#4F46E5` | Verified HD badges, category selection chips, active toggles. |
| **Shadow Tone** | Soft Ambience | `rgba(15, 23, 42, 0.05)` | Diffused ambient drop shadow for raised cards. |

---

## 3. Typographic Architecture

- **Display & Channel Titles**: `sans-serif-medium` / `Cabinet Grotesk` or `Outfit`  
  - Track-tight (`-0.02em`), confident weight, no shouting.
  - Scale: `20sp` for App Title, `16sp` for Channel Names.
- **Live EPG Show Names**: `sans-serif-medium`  
  - Scale: `13sp`, color `#111827`, truncated with elegant ellipsis.
- **Metadata & Progress Indicators**: `sans-serif` (Monospace for numbers)  
  - Scale: `11sp`, color `#4B5563`.
  - Format: `35% • Ends in 18m`.

---

## 4. Component Behaviors & Micro-Interactions

### A. Linguistic Pillar Carousel (Top Sticky)
- Pill-shaped chips with subtle frosted glass effect.
- Selected state: Pure White background (`#FFFFFF`) with 1.5dp Indigo border (`#4F46E5`) and soft 2dp elevation shadow. Text is Deep Charcoal (`#111827`) bold.
- Unselected state: Slate background (`#F1F3F7`), `#4B5563` text, zero border.
- Tap feedback: Scale down to 96% on press, spring back on release (120Hz smooth).

### B. "Resume Watching" Hero Card (Top of Home)
- Wide 16:9 or 21:9 card showcasing the last tuned channel.
- Large channel logo + Live snapshot / show poster thumbnail.
- Gradient scrim at bottom with live show title: *"Taarak Mehta Ka Ooltah Chashmah"*.
- Smooth red progress bar (`#E11D48`) at the very bottom edge of the card.
- Floating `[ ▶ RESUME LIVE ]` pill button with soft shadow.

### C. Live Channel Card (`HomeChannelAdapter`)
- Elevation: 1dp, background `#FFFFFF`, corner radius `14dp`, border `1dp #E6E9EE`.
- Layout:
  ```
  ┌────────────────────────────────────────────────────────┐
  │ [LOGO]  Sony SAB HD                     [1080p] [IN]   │
  │         ● LIVE: Taarak Mehta Ka Ooltah Chashmah        │
  │         ▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░ 35% • Ends in 18m  │
  │         ⏭ Next: Wagle Ki Duniya (09:00 PM)             │
  └────────────────────────────────────────────────────────┘
  ```
- Tap feedback: Instant ripple effect, launches `MobilePlayerActivity` with shared-element transition.

### D. Search Bar (Frictionless Live Filter)
- Floating pill-shaped input (`#FFFFFF`), corner radius `24dp`, elevation `2dp`, border `1dp #E6E9EE`.
- Left icon: Search glass (`#9CA3AF`).
- Instant debounced filtering (< 16ms): filters 114 channels in-memory across channel names, genres, and currently playing show titles.
- Right icon: Clear 'X' button appears dynamically when text is present.

### E. Touch-First Mobile Player Overlay (`MobilePlayerActivity`)
- In portrait: Video plays at top (16:9), bottom 50% displays a clean Light Theme Show Dossier & Channel Switcher drawer.
- In landscape: Edge-to-edge video with floating translucent white pills (`rgba(255, 255, 255, 0.88)` with background blur):
  - Top-Left: Channel Name + Live Show Name + `[● LIVE]`
  - Top-Right: `[CC]` Subtitles toggle, `[Audio]` Track switcher, `[⚙]` Aspect ratio
  - Bottom Bar: Timeshift Seekbar with `[ 🔴 GO LIVE ]` chip and 1-Tap DVR Record button.

---

## 5. Performance Guardrails (Poco F5 / Android 15 Target)
- **120 FPS Jitter-Free Scrolling**: Zero heavy layout nesting; flat ConstraintLayout / FrameLayout.
- **Image Pipeline**: Coil caching with downsampling to exact thumbnail dimensions (120x120 for logos, 320x180 for posters).
- **RAM Overhead**: App memory strictly clamped under **35MB PSS** during list scrolling and playback.
- **Hardware Acceleration**: All vector drawables pre-compiled; SurfaceView hardware overlay plane for video decoding.
