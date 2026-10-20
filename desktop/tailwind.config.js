/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        vibe: {
          // Nordic Apple Light Palette (1:1 with app/src/mobile/res/values/colors.xml)
          canvas: '#F8F9FB',            // Soft Snow Gray Canvas
          raised: '#FFFFFF',            // Pure White Raised Surfaces
          muted: '#F1F3F7',             // Muted Frost Slate for pills & tracks
          hairline: '#E6E9EE',          // 1dp Crisp Hairline Border

          // Editorial Typography (WCAG AAA)
          textPrimary: '#111827',       // Charcoal Black
          textSecondary: '#4B5563',     // Slate Gray
          textTertiary: '#64748B',      // Subtle Muted Gray

          // Brand Accents
          indigo: '#4F46E5',            // Royal Indigo (Active Pillars & CTAs)
          indigoLight: '#EEF2FF',       // Soft Indigo Tint (SUB badge, Live card bg)
          live: '#E11D48',              // Electric Crimson (Live Badges & Progress)

          // Player HUD Glassmorphism (Overlays on black video surface)
          glassHud: '#CC0B0D13',        // 80% Dark Obsidian for Top Controls
          glassBottom: 'rgba(0, 0, 0, 0.75)' // 75% Dark Glass for Bottom Controls
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      }
    },
  },
  plugins: [],
}
