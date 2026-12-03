import { defineConfig, devices } from "@playwright/test"

const ci = Boolean(process.env.CI)

/**
 * The production image's browser check (STY-118 S1, D9, D11): the API-mode editor as the
 * image serves it, under production's settings, against a container already running
 * (CI's container-verify job starts it), so it starts no web server. `CONTAINER_URL`
 * names it, by default `http://localhost:8080/`: `pnpm editor:test:e2e:container`.
 */
export default defineConfig({
  testDir: "tests/e2e/container",
  // Its own output beside the other suites', which CI uploads too.
  outputDir: "test-results-container",
  fullyParallel: true,
  forbidOnly: ci,
  retries: 0,
  reporter: ci
    ? [
        ["github"],
        ["list"],
        [
          "html",
          { open: "never", outputFolder: "playwright-report-container" },
        ],
      ]
    : [
        ["list"],
        [
          "html",
          { open: "never", outputFolder: "playwright-report-container" },
        ],
      ],
  use: {
    baseURL: process.env.CONTAINER_URL ?? "http://localhost:8080/",
    locale: "en-GB",
    timezoneId: "Europe/London",
    colorScheme: "light",
    serviceWorkers: "block",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
})
