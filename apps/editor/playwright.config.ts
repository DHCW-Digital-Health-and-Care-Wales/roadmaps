import { defineConfig, devices } from "@playwright/test"

import { resolveBasePath } from "./build/resolve-base-path.ts"
import {
  EDITOR_PORTS,
  resolveDevPorts,
} from "../../scripts/worktree/dev-ports.ts"

// 4173, or a parallel worktree's own preview port, from the repository root's
// .env.worktree (scripts/worktree/worktree.sh).
const PORT = resolveDevPorts(EDITOR_PORTS).preview
// `vite preview` serves the build under its base path (in CI, /<repo>/), so the specs
// navigate relative to it.
const baseURL = `http://localhost:${String(PORT)}${resolveBasePath(process.env)}`
const ci = Boolean(process.env.CI)

/**
 * E2E tests run against the production build served by `vite preview`, with Google
 * faked in the browser (ADR-006, `tests/e2e/fixtures`).
 */
export default defineConfig({
  testDir: "tests/e2e",
  // API mode's suites run against their own builds (playwright.api.config.ts,
  // playwright.full-stack.config.ts), the image's check against the image
  // (playwright.container.config.ts).
  testIgnore: ["api/**", "full-stack/**", "container/**"],
  fullyParallel: true,
  forbidOnly: ci,
  expect: {
    // Aria snapshots (tests/e2e/structure.spec.ts) must match exactly: by default an
    // element added to a screen would still match the committed snapshot.
    toMatchAriaSnapshot: { children: "deep-equal" },
  },
  // None locally, in any of the editor's suites: a run whose retry passes exits 0, so
  // whoever reads only the result would miss the race. For a whole suite on a busy host
  // pass `--retries=1`, and read the tests it lists as flaky.
  retries: ci ? 2 : 0,
  reporter: ci
    ? [["github"], ["list"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    locale: "en-GB",
    timezoneId: "Europe/London",
    colorScheme: "light",
    // Service workers bypass request routing, and so the fakes (tests/e2e/fixtures).
    serviceWorkers: "block",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // `--bypass-lock`: Vite's command lock keys by project root, not port or outDir, so
    // the editor's separate E2E suites would collide when run back-to-back or together.
    command: `pnpm build --bypass-lock && pnpm preview --bypass-lock --port ${String(PORT)} --strictPort`,
    url: baseURL,
    reuseExistingServer: !ci,
    timeout: 180_000,
    stdout: "ignore",
    stderr: "pipe",
  },
})
