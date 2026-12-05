import { defineConfig, devices } from "@playwright/test";

// The freeze-gate check runs against the live site; E2E_URL points it elsewhere (e.g. a preview or localhost).
// Uses the installed Chrome (E2E_CHANNEL=msedge for Edge), so no Playwright browser download is needed.
export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  retries: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_URL ?? "https://hao-wen-and-friends.vercel.app",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: process.env.E2E_CHANNEL ?? "chrome" } },
    { name: "mobile", use: { ...devices["Pixel 7"], channel: process.env.E2E_CHANNEL ?? "chrome" } },
  ],
});
