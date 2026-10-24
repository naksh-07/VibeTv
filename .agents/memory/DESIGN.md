# VibeTV Mobile — Apple TV Cozy Glassmorphic Design System (DESIGN.md)

## 1. Visual Atmosphere & Philosophy
- **Design Inspiration**: Apple TV+ / tvOS 18 and iOS dark glassmorphism.
- **Mood**: Cozy, cinematic, premium, dark acrylic glass with ambient light diffusion.
- **Rules**:
  - No pure `#000000` pitch black; use Charcoal Obsidian `#0B0D11`.
  - No generic AI neon purple gradients.
  - Every card has a 1px specular inner stroke (`rgba(255, 255, 255, 0.08)` to `0.15`).
  - Tactile spring feedback on every touchable surface (`0.96x` scale down on press, bounce back on release).

---

## 2. Color Palette & Functional Roles
| Token Name | Hex / Alpha Value | Functional Role |
| :--- | :--- | :--- |
| `canvas_obsidian` | `#0B0D11` | Deep base canvas background across all activities. |
| `card_acrylic_dark` | `#141720` | Base background for 2-column channel tiles. |
| `card_acrylic_elevated` | `#1C202C` | Elevated card & bottom sheet background. |
| `glass_border_specular` | `#1AFFFFFF` | 10% white inner specular border giving acrylic glass edge illusion. |
| `glass_border_active` | `#336366F1` | Subtle Indigo glow border on active/selected items. |
| `accent_apple_amber` | `#F59E0B` | Warm golden amber for Favorites and Star ratings. |
| `accent_indigo` | `#6366F1` | Electric indigo for selected linguistic chips and action buttons. |
| `accent_live_crimson` | `#EF4444` | Crisp broadcast live beacon with glowing dot. |
| `text_primary_cozy` | `#F8FAFC` | High-contrast off-white headline and channel names. |
| `text_secondary_cozy` | `#94A3B8` | Subdued slate grey for category and programme titles. |
| `text_tertiary_cozy` | `#64748B` | Subtle channel numbers and timestamps. |

---

## 3. Component Architecture & Geometry
1. **Spotlight Hero Section**:
   - Sweeping 16:9 or 21:9 curved banner at the top of the Discovery Hub.
   - Dark gradient mesh overlay (`#CC0B0D11` vignette) ensuring typography readability.
   - Dynamic show title, progress bar, channel logo badge, and 1-tap "▶ Watch Live" acrylic capsule.
2. **Capsule Filter Pills**:
   - `40dp` height with pill radius (`20dp`).
   - Selected: `accent_indigo` / `accent_apple_amber` translucent glass with bright specular border.
   - Unselected: Dark acrylic `#1AFFFFFF` border with muted text.
3. **Channel Grid Cards**:
   - Rounded corners (`16dp`).
   - Circular dark acrylic container (`44dp`) for channel logos with subtle glow.
   - Live show timeline progress bar (`3dp` height) with crimson progress fill.
   - Quick 1-tap favorite star button in the top corner.
4. **Player Cinema HUD**:
   - Semi-transparent glass capsules (`44dp` x `44dp`, `22dp` radius) floating above 1080p video.
   - Never obstructs subtitle rendering or center screen video content.
