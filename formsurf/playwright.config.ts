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
  // `github` alone prints one dot per test; `list` names each test in the job
  // log, next to the `axe-incomplete` lines the tests print themselves.
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  timeout: 60_000,

  use: {
    baseURL: baseUrl,
    // retain-on-failure, not on-first-retry: retries are 0 locally, so
    // on-first-retry never captures anything on a dev machine — a local
    // failure would leave an empty artifact dir and nothing to debug.
    trace: "retain-on-failure",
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
        // Cold Turbopack start on a CI runner is well past the 60s default.
        timeout: 180_000,
      },
});
