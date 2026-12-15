import { defineConfig, devices } from "@playwright/test"

import { resolveBasePath } from "./build/resolve-base-path.ts"
import {
  EDITOR_API_PREVIEW_PORT,
  resolveServicePort,
} from "../../scripts/worktree/dev-ports.ts"

// 4175, or a parallel worktree's own, from the repository root's .env.worktree
// (scripts/worktree/worktree.sh): beside the Sheets build's, so both suites can run.
const PORT = resolveServicePort(EDITOR_API_PREVIEW_PORT)
const baseURL = `http://localhost:${String(PORT)}${resolveBasePath(process.env)}`
const ci = Boolean(process.env.CI)

/**
 * API mode's E2E suite (STY-109 D20): the production build with `VITE_DATA_SOURCE=api`,
 * served by `vite preview` from its own directory, with the API, which enables the local
 * mock provider (STY-123), and the provider faked in the browser
 * (`tests/e2e/api/fixtures`). Thin: what jsdom cannot see of API mode's sign-in, shell
 * and session.
 */
export default defineConfig({
  testDir: "tests/e2e/api",
  // Its own output beside the Sheets suite's, which CI uploads too.
  outputDir: "test-results-api",
  fullyParallel: true,
  forbidOnly: ci,
  expect: {
    // Aria snapshots (tests/e2e/api/roadmap-list.spec.ts) must match exactly, as the
    // Sheets suite's do: by default an element added to a screen would still match.
    toMatchAriaSnapshot: { children: "deep-equal" },
  },
  retries: ci ? 2 : 0,
  reporter: ci
    ? [
        ["github"],
        ["list"],
        ["html", { open: "never", outputFolder: "playwright-report-api" }],
      ]
    : [
        ["list"],
        ["html", { open: "never", outputFolder: "playwright-report-api" }],
      ],
  use: {
    baseURL,
    locale: "en-GB",
    timezoneId: "Europe/London",
    colorScheme: "light",
    // Service workers bypass request routing, and so the fakes.
    serviceWorkers: "block",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // `--bypass-lock`: Vite's command lock keys by project root, not port or outDir, so
    // this suite would collide with the Sheets suite's preview server.
    command: `pnpm build --bypass-lock && pnpm preview --bypass-lock --port ${String(PORT)} --strictPort`,
    env: {
      EDITOR_BUILD_VARIANT: "api",
      VITE_DATA_SOURCE: "api",
    },
    url: baseURL,
    reuseExistingServer: !ci,
    timeout: 180_000,
    stdout: "ignore",
    stderr: "pipe",
  },
})
