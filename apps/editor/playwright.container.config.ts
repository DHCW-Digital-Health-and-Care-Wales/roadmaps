import { defineConfig, devices } from "@playwright/test"

import {
  EDITOR_FULL_STACK_PORT,
  resolveServicePort,
} from "../../scripts/worktree/dev-ports.ts"

const ci = Boolean(process.env.CI)

/**
 * The production image's browser check (STY-118 S1, D9, D11): the API-mode editor as the
 * image serves it, under production's settings, against a container already running
 * (`apps/api/scripts/api.sh image-smoke`, which CI's container-verify job and
 * `pnpm image:verify` run), so it starts no web server. `CONTAINER_URL` names it, by
 * default `http://localhost:<the worktree's EDITOR_FULL_STACK_PORT>/`, where image-smoke
 * serves it: `pnpm editor:test:e2e:container`.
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
    baseURL:
      process.env.CONTAINER_URL ??
      `http://localhost:${String(resolveServicePort(EDITOR_FULL_STACK_PORT))}/`,
    locale: "en-GB",
    timezoneId: "Europe/London",
    colorScheme: "light",
    serviceWorkers: "block",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
})
