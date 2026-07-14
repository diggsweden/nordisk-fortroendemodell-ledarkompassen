import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

const chromiumPath = existsSync("/usr/bin/chromium")
  ? "/usr/bin/chromium"
  : undefined;

const chromium = {
  ...devices["Desktop Chrome"],
  channel: "chromium",
  launchOptions: chromiumPath ? { executablePath: chromiumPath } : undefined,
};

const baseUrl = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

// When PLAYWRIGHT_BASE_URL is set the tests run against an already-running
// server (e.g. the docker-compose.test.yml stack on :3100), so Playwright must
// not spawn its own `pnpm dev`.
const externalServer = !!process.env.PLAYWRIGHT_BASE_URL;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? "github" : "list",
  timeout: 60_000,

  use: {
    baseURL: baseUrl,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },

  projects: [
    {
      name: "chromium",
      use: chromium,
    },
  ],
  webServer: externalServer
    ? undefined
    : {
        command: "pnpm dev",
        url: baseUrl,
      },
});
