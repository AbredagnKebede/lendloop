import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "#f3efe6",
        ink: "#1c1915",
        card: "#fffdf8",
        line: "#e4dccb",
        moss: "#1f6b4a",
        mossdark: "#164e36",
        clay: "#8f3d32",
        amberink: "#6d4710",
        mist: "#6e675c",
      },
      fontFamily: {
        serif: ["var(--font-serif)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "Segoe UI", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 0 rgba(28, 25, 21, 0.04), 0 16px 40px rgba(28, 25, 21, 0.06)",
      },
    },
  },
  plugins: [],
};

export default config;
