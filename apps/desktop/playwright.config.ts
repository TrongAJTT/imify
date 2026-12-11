import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "dot" : "list",
  use: {
    baseURL: "http://127.0.0.1:9246",
    viewport: { width: 1280, height: 820 },
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "pnpm sync:assets && pnpm dev:frontend",
    env: {
      WAILS_VITE_PORT: "9246",
    },
    url: "http://127.0.0.1:9246",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
