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
/** The image reference `variable` names, or `undefined` when it names none. */
function imageFrom(variable: string): string | undefined {
  const named = process.env[variable] ?? ""
  if (named === "") return undefined
  // Never one that starts as an option would, which `docker run` would read as one.
  if (!/^\w[\w./:@-]*$/.test(named)) {
    throw new Error(`${variable} is not an image reference: ${named}`)
  }
  return named
}

// A built production image to run the suite against in place of `vite preview` and the
// API from source (CHO-070 D1), as CI's container-verify job does, with the `dev` tools
// image whose mock provider shares its network namespace (CHO-097).
const image = imageFrom("FULL_STACK_IMAGE")
const devTools = imageFrom("FULL_STACK_DEV_TOOLS_IMAGE")
if (image !== undefined && devTools === undefined) {
  throw new Error(
    "FULL_STACK_IMAGE needs FULL_STACK_DEV_TOOLS_IMAGE, the dev tools image to take the mock provider from",
  )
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
    command: `pnpm build --bypass-lock && pnpm preview --bypass-lock --port ${String(PORT)} --strictPort`,
    // For the build and `vite preview` alike, which reads the variant and base path again.
    env: {
      EDITOR_BUILD_VARIANT: "full-stack",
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
// `ROADMAPS_ENV=test`: production's static serving, headers and cookies, with the mock
// from the `dev` tools image.
const fromImage = (name: string, tools: string): WebServers => ({
  command: `../api/scripts/api.sh e2e-image ${name} ${tools}`,
  url: `${baseURL}ready`,
  reuseExistingServer: false,
  timeout: 300_000,
  // The script's trap removes the containers, which Playwright's default SIGKILL would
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
 * `FULL_STACK_IMAGE=<image>` and `FULL_STACK_DEV_TOOLS_IMAGE=<dev tools image>`, as CI
 * runs it, the production image serves both, beside the mock from the `dev` tools image
 * (`apps/api/scripts/api.sh e2e-image`, CHO-070, CHO-097). Nothing is faked: each
 * API-backed journey adds its round trip here.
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
  webServer:
    image === undefined || devTools === undefined
      ? fromSource
      : fromImage(image, devTools),
})
