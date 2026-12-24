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
          live: "#FF375F",
          amber: "#FFD60A",
          warm: "#F59E0B",
          green: "#30D158",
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
