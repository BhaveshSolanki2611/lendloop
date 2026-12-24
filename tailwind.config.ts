import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: "#0f172a",
        pine: "#0f766e",
        sand: "#f8faf8",
      },
    },
  },
  plugins: [],
};

export default config;
