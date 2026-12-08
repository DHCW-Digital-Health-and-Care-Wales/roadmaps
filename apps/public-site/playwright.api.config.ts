import { defineConfig, devices } from "@playwright/test"
import {
  PUBLIC_SITE_PORTS,
  resolveDevPorts,
} from "../../scripts/worktree/dev-ports.ts"

const BASE_URL = `http://localhost:${String(resolveDevPorts(PUBLIC_SITE_PORTS).preview)}/product-roadmaps/`

/**
 * The API-built site's suite (e2e/api/, STY-158 S4): checks that hold for any data,
 * against `vite preview` of the last build. It builds nothing: CI syncs from a local
 * seeded public-mode API (`ROADMAPS_SOURCE=api pnpm site:sync`) and builds first, and
 * locally `pnpm site:build` of a synced snapshot does. Its own report and results
 * directories, so the example data's suite (playwright.config.ts) keeps its own.
 */
export default defineConfig({
  testDir: "e2e/api",
  outputDir: "test-results-api",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [
        ["github"],
        ["html", { open: "never", outputFolder: "playwright-report-api" }],
      ]
    : [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },
  webServer: {
    // As playwright.config.ts serves it, less the build.
    command: "pnpm preview --bypass-lock",
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
