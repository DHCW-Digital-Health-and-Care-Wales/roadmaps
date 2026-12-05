import {
  defineConfig,
  devices,
  type PlaywrightTestConfig,
} from "@playwright/test"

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
// A built production image to run the suite against in place of `vite preview` and the
// API from source (CHO-070 D1), as CI's container-verify job does.
const named = process.env.FULL_STACK_IMAGE ?? ""
const image = named === "" ? undefined : named
if (image !== undefined && !/^[\w./:@-]+$/.test(image)) {
  throw new Error(`FULL_STACK_IMAGE is not an image reference: ${image}`)
}

type WebServers = NonNullable<PlaywrightTestConfig["webServer"]>

// The API from source, then the API-mode build served by `vite preview`, whose `/api`
// proxy reaches it.
const fromSource: WebServers = [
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
    // `--bypass-lock`: Vite's command lock keys by project root, not port or outDir, so
    // this suite would collide with the other editor E2E suites.
    command: `pnpm build --bypass-lock --outDir dist-full-stack && pnpm preview --bypass-lock --outDir dist-full-stack --port ${String(PORT)} --strictPort`,
    // For the build and `vite preview` alike, which reads the base path again.
    env: {
      VITE_BASE_PATH: "/",
      VITE_DATA_SOURCE: "api",
    },
    url: baseURL,
    reuseExistingServer: !ci,
    timeout: 180_000,
    stdout: "ignore",
    stderr: "pipe",
  },
]

// The image, serving the editor's files and the API on the suite's own origin under
// `ROADMAPS_ENV=test`: production's static serving, headers and cookies, with the mock.
const fromImage = (name: string): WebServers => ({
  command: `../api/scripts/api.sh e2e-image ${name}`,
  url: `${baseURL}ready`,
  reuseExistingServer: false,
  timeout: 300_000,
  // The script's trap removes the container, which Playwright's default SIGKILL would
  // leave running.
  gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
  stdout: "ignore",
  stderr: "pipe",
})

/**
 * The full-stack E2E suite (CHO-061): the production build with `VITE_DATA_SOURCE=api`
 * against the real API, enabling the local mock provider, over a database of its own
 * seeded afresh each run. Locally, by default, `vite preview` serves the build and
 * proxies `/api` to the API run from source (`apps/api/scripts/api.sh e2e`); with
 * `FULL_STACK_IMAGE=<image>`, as CI runs it, the production image serves both
 * (`apps/api/scripts/api.sh e2e-image`, CHO-070). Nothing is faked: each API-backed
 * journey adds its round trip here.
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
  webServer: image === undefined ? fromSource : fromImage(image),
})
