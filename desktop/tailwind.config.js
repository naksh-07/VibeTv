/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#000000",
        surface: {
          raised: "#141416",
          grouped: "#1C1C1E",
          elevated: "#2C2C2E",
          muted: "#222226",
        },
        text: {
          primary: "#FFFFFF",
          secondary: "#AEAEB2",
          tertiary: "#8E8E93",
          muted: "#8E8E93",
        },
        accent: {
          live: "var(--accent-live)",
          amber: "var(--accent-amber)",
          warm: "#F59E0B",
          green: "var(--accent-green)",
        },
        vibe: {
          canvas: "var(--bg-canvas)",
          raised: "var(--surface-raised)",
          grouped: "var(--surface-grouped)",
          elevated: "var(--surface-elevated)",
          input: "var(--surface-input)",
          primary: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          tertiary: "var(--text-tertiary)",
          cta: "var(--cta-bg)",
          "cta-fg": "var(--cta-fg)",
          hairline: "var(--border-hairline)",
          live: "var(--accent-live)",
          amber: "var(--accent-amber)",
          green: "var(--accent-green)",
        },
      },
      fontFamily: {
        sans: [
          '"SF Pro Display"',
          '"Segoe UI Variable Display"',
          '"Segoe UI Variable"',
          '"Inter"',
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
      },
      borderRadius: {
        card: "20px",
        sheet: "24px",
        pill: "9999px",
      },
    },
  },
  plugins: [],
};
