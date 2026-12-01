import { defineConfig, devices } from "@playwright/test"

import {
  API_PORT,
  EDITOR_FULL_STACK_PORT,
  resolveServicePort,
} from "../../scripts/worktree/dev-ports.ts"

// 4176 and 8000, or a parallel worktree's own, from the repository root's .env.worktree
// (scripts/worktree/worktree.sh). The API takes `pnpm api:dev`'s port, which the build's
// `/api` proxy names, so the suite cannot run beside it.
const PORT = resolveServicePort(EDITOR_FULL_STACK_PORT)
const API = `http://127.0.0.1:${String(resolveServicePort(API_PORT))}`
// At the origin's root, whatever CI's base path: the API sends the browser back to
// `<editor origin>/#/…` (CHO-061 D4).
const baseURL = `http://localhost:${String(PORT)}/`
const ci = Boolean(process.env.CI)

/**
 * The full-stack E2E suite (CHO-061): the production build with `VITE_DATA_SOURCE=api`
 * and the local mock provider, served by `vite preview`, whose `/api` proxy reaches the
 * real API, over a database of its own seeded afresh each run (`apps/api/scripts/api.sh
 * e2e`). Nothing is faked: each API-backed journey adds its round trip here.
 */
export default defineConfig({
  testDir: "tests/e2e/full-stack",
  // Its own output beside the other suites', which CI uploads too.
  outputDir: "test-results-full-stack",
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 2 : 0,
  reporter: ci
    ? [
        ["github"],
        ["list"],
        [
          "html",
          { open: "never", outputFolder: "playwright-report-full-stack" },
        ],
      ]
    : [
        ["list"],
        [
          "html",
          { open: "never", outputFolder: "playwright-report-full-stack" },
        ],
      ],
  use: {
    baseURL,
    locale: "en-GB",
    timezoneId: "Europe/London",
    colorScheme: "light",
    // Service workers bypass request routing, and so the hermetic guard.
    serviceWorkers: "block",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      // Never one already running: `pnpm api:dev` names another editor origin and
      // serves the developer's database.
      command: "../api/scripts/api.sh e2e",
      url: `${API}/ready`,
      reuseExistingServer: false,
      // A cold run builds the database image and syncs Python first.
      timeout: 300_000,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      command: `pnpm build --outDir dist-full-stack && pnpm preview --outDir dist-full-stack --port ${String(PORT)} --strictPort`,
      // For the build and `vite preview` alike, which reads the base path again.
      env: {
        VITE_BASE_PATH: "/",
        VITE_DATA_SOURCE: "api",
        VITE_AUTH_PROVIDER: "local_mock",
      },
      url: baseURL,
      reuseExistingServer: !ci,
      timeout: 180_000,
      stdout: "ignore",
      stderr: "pipe",
    },
  ],
})
