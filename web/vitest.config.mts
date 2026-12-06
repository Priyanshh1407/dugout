import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./vitest.setup.ts"],
    // the repo-root .env (if present) so the opt-in LLM eval can see GEMINI_API_KEY / GROQ_API_KEY
    env: loadEnv(mode, fileURLToPath(new URL("..", import.meta.url)), ["GEMINI_", "GROQ_"]),
  },
}));
