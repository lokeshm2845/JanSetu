/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#14122b", soft: "#4a4766", mute: "#8a87a3" },
        cream: "#fbf8f3",
        saffron: { 50: "#fff4ea", 100: "#ffe4cc", 400: "#ff9a4d", 500: "#ff7a1a", 600: "#e8620a" },
        indigox: { 50: "#efedff", 100: "#dedaff", 500: "#4b3df0", 600: "#3a2cd6", 700: "#2d22a8", 900: "#17124f" },
        leaf: { 50: "#e9f8f0", 500: "#16a06a", 600: "#0f8656" },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Noto Sans"', '"Noto Sans Devanagari"', '"Noto Sans Bengali"',
          '"Noto Sans Tamil"', '"Noto Sans Telugu"', '"Noto Sans Gujarati"', '"Noto Sans Kannada"',
          '"Noto Sans Malayalam"', '"Noto Sans Gurmukhi"', '"Noto Sans Oriya"', '"Noto Nastaliq Urdu"',
          "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(20,18,43,.04), 0 8px 24px -12px rgba(20,18,43,.12)",
        lift: "0 2px 4px rgba(20,18,43,.05), 0 18px 40px -16px rgba(45,34,168,.28)",
      },
      keyframes: {
        rise: { "0%": { opacity: 0, transform: "translateY(8px)" }, "100%": { opacity: 1, transform: "none" } },
        pulseDot: { "0%,100%": { opacity: 1 }, "50%": { opacity: .35 } },
        shimmer: { "0%": { backgroundPosition: "-400px 0" }, "100%": { backgroundPosition: "400px 0" } },
        slideIn: { "0%": { transform: "translateX(100%)" }, "100%": { transform: "none" } },
        flash: { "0%": { backgroundColor: "#fff4ea" }, "100%": { backgroundColor: "transparent" } },
      },
      animation: {
        rise: "rise .45s cubic-bezier(.2,.7,.2,1) both",
        pulseDot: "pulseDot 1.6s ease-in-out infinite",
        shimmer: "shimmer 1.4s linear infinite",
        slideIn: "slideIn .3s cubic-bezier(.2,.7,.2,1)",
        flash: "flash 2.5s ease-out",
      },
    },
  },
  plugins: [],
};
