import { defineConfig, devices } from "@playwright/test";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./tests",
  use: { baseURL: BASE_URL },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Against a deployed URL (prod smoke) we don't start a local server.
  webServer: process.env.BASE_URL
    ? undefined
    : { command: "npm run build && npm run start", url: BASE_URL, reuseExistingServer: true, timeout: 180_000 },
});
