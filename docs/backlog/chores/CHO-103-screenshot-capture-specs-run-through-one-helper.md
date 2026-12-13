# CHO-103: Screenshot capture specs run through one helper

- **Status**: Proposed — owner-requested helper to replace bespoke scratch Playwright capture scaffolds across UI stories
- **Type**: Chore + Docs
- **Area**: E2E + Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-005, ADR-006
- **Suggested model**: Opus — shell process and port lifecycle plus Playwright config wiring
- **Delivered**: _(PR link in merge history)_

## Summary

Every UI story takes before and after screenshots with a throwaway Playwright spec, and
nothing in the repository runs one: at `a1c1d3a1`, 9 of 9 UI deliveries in the Tenant
user management slice wrote their own, with wiring that differed in ways that can hide a
failed run. Done is one helper that runs a throwaway spec against the current checkout or
a URL already served, and a shorter screenshot guide that points to it.

## Measurement

At commit `a1c1d3a1`. The deliveries are `STY-112`, `STY-178`, `STY-179`, `STY-113`,
`STY-180`, `STY-181`, `STY-168`, `STY-182` and `STY-169` (2026-12-12 to 2026-12-13); their
scratch files were read outside the repository, `STY-179`'s only through its retrospective
notes.

| Area                        | Measurement                                                                                                                                                                                                                                 | Verdict                          |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| UI deliveries               | 9 of 9 wrote their own capture spec; the 8 whose files survive also their own scratch wiring (`package.json`, `node_modules` link, Playwright config); `STY-169` looked up `STY-182`'s leftover files to reuse them                         | Repeated on every UI story       |
| Variance between harnesses  | One waited `sleep 3` for its preview, freed the port with `fuser -k` and ignored a failed run (`\|\| true`); two standalone configs lacked `serviceWorkers: "block"`; configs that inherit the app's hardcoded the worktree's absolute path | What one place would hold once   |
| `scripts/agent/`            | `screenshot-baseline.sh` (306 lines) serves a base revision; 0 scripts run a capture spec against the current checkout or a served URL                                                                                                      | The missing half                 |
| `references/screenshots.md` | Most of lines 13–40 and 44–46 of `.agents/skills/implement-story/references/screenshots.md`, about 30 lines, tell each agent how to wire a capture by hand                                                                                  | Prose that a command can replace |

The one test S3 asks for guards a data-loss boundary (a helper that removes a scratch
directory). No run has lost files, so it rests on that boundary
(`docs/operations/testing-standards.md`), not on recurrence.

## Acceptance criteria

### S1: A scratch capture spec runs against the current checkout

**Given** a throwaway `.spec.ts` outside the checkout and a target of `editor-api`,
`editor-sheets` or `public-site`
**When** the helper is run on it with a phase of `before` or `after`
**Then** it prepares a scratch runtime (`package.json` of `{"type":"module"}`, a
`node_modules` link to the app's, and for an editor target an `e2e` link to
`apps/editor/tests/e2e`, so the spec imports `./e2e/...` with no absolute path), builds the
app into a scratch output directory rather than the checkout's `dist/`, and serves it on a
free port, never reusing a server already listening
**And** it runs `node_modules/.bin/playwright test`, never `pnpm exec`, with `baseURL` naming
that server, `actionTimeout: 5000`, `reducedMotion: "reduce"`, `locale: "en-GB"`,
`timezoneId: "Europe/London"` and `serviceWorkers: "block"`, bounded by `timeout -s INT`,
with its output in a log file outside everything cleanup removes
**And** the spec reads `PHASE` and `SHOTS`, which is `<repo>/.artifacts/screenshots/<id>`
under `--record <id>` and otherwise the caller's `SHOTS`
**And** the helper exits non-zero when Playwright does, saying where the log is, and that
log is still there after the helper has exited
**And** on exit or a signal it stops its server by PID and its descendants, never by name,
and removes its scratch directory unless `--keep`

### S2: A spec runs against an already-served URL

**Given** a URL already being served, such as the one
`scripts/agent/screenshot-baseline.sh` prints
**When** the helper is run with `--url <url>`
**Then** the spec runs with that URL as `baseURL`, and nothing is built and no second server
is started
**And** one spec file serves both phases: `before` against `--url`, `after` against the
current checkout

### S3: Unsafe input is refused and the checkout is left as found

**Given** a bad argument, a missing or unknown phase, a missing spec file, neither
`--record` nor `SHOTS`, a `--record` that is not a record ID, a `--dir` inside the checkout
or not empty, or a `--port` already accepting connections
**When** the helper is run
**Then** it exits 2 before building, removing and overwriting nothing
**And** on any run, `git status` is unchanged, nothing is installed into or pruned from the
checkout's `node_modules`, and cleanup removes only what the helper made
**And** a focused test in `scripts/agent/` fails if a refusal or cleanup guard that protects
files is removed; the rest is held by observed runs in Delivery, since
`docs/operations/testing-standards.md` keeps other helper-script behaviour out of CI suites

### S4: The screenshot guide points to the helper

**Given** the helper
**When** an agent reads `.agents/skills/implement-story/references/screenshots.md`
**Then** the helper is the standard capture path, and the hand-wiring steps it replaces are
gone
**And** the rules it cannot enforce remain: fake data only, `useTheme(page, "dark")`,
viewport, theme and Welsh coverage, the risk-based reading and visual check, and checking
that every `--attach` upload became a hosted URL
**And** it, or the helper's `--help`, still says which fakes and which fixture `test` a
spec imports for each target

## Decisions

- **D1** (owner, 2026-12-13, orchestration chat): record this chore and save in it what is
  useful from the scratch capture scripts the slice's deliveries wrote. Per-story specs
  stay throwaway scratch files, as `screenshots.md` already sets.
- **D2** (agent, 2026-12-13): the helper refuses a run with no phase rather than defaulting
  to `before`, because a defaulted phase would overwrite the before captures with the
  current UI.

## Starting point

Audited at `a1c1d3a1`.

- The public site's build writes `dist/` and `dist-ssr/`, and
  `apps/public-site/scripts/prerender.ts` reads `../dist/` by a fixed path, so `--outDir`
  alone does not move it off the checkout's `dist/` (S1). One route needs no change to the
  site's build, tried at `23f89b89`: build both bundles with `--outDir`
  `<scratch>/dist` and `<scratch>/dist-ssr`, then run a copy of `prerender.ts` from
  `<scratch>/scripts/`. A helper that changes the site's build instead also owes the public
  site's build checks (`validation.md`).
- `screenshot-baseline.sh` builds the editor in whatever mode its environment names: an
  API-mode `before` needs `VITE_DATA_SOURCE=api` on its command (S2).
- `screenshot-baseline.sh` already has the conventions to share: `outside_checkout`,
  `pick_port`, the `port_open` readiness loop and `stop_tree`.
- `screenshots.md` may also have gained `STY-179`'s retrospective rule (PR #595: each
  further capture differs from its base in one axis). Keep it through S4.

### Reference patterns from observed runs

Sanitised from the slice's scratch scripts; `<repo>` is the checkout's root.

**1. Inherit the app's config, so Playwright owns readiness and teardown** (`STY-168`,
`STY-181`). Playwright's `webServer` waits for the URL and stops the server, so no `sleep`
or port kill is needed.

```ts
// API mode; playwright.full-stack.config.ts and playwright.config.ts differ as noted below.
import config from "<repo>/apps/editor/playwright.api.config.ts"
const { SCRATCH_DIR, EDITOR_DIR } = process.env
export default {
  ...config,
  testDir: SCRATCH_DIR,
  testMatch: "capture.spec.ts",
  workers: 1,
  retries: 0,
  outputDir: `${SCRATCH_DIR}/out`,
  reporter: "list",
  use: { ...config.use, reducedMotion: "reduce", actionTimeout: 5000 },
  webServer: {
    ...config.webServer,
    cwd: EDITOR_DIR,
    reuseExistingServer: false,
    command: config.webServer.command.replaceAll(
      "dist-api",
      `${SCRATCH_DIR}/dist`,
    ),
  },
}
```

The full-stack config's `webServer` is an array, mapped the same way with
`dist-full-stack`. The Sheets config's command names no output directory, so `--outDir` is
added to its build and preview. The snippet keeps the worktree's own port: a helper on a
free port also overrides `--port`, `url` and `baseURL`.

**2. Standalone config, against a server already running** (`STY-182`; the `baseURL` line
is `STY-112`'s).

```ts
import { defineConfig } from "@playwright/test"
export default defineConfig({
  testDir: ".",
  timeout: 60000,
  use: {
    baseURL: process.env.BASE_URL,
    actionTimeout: 5000,
    reducedMotion: "reduce",
    locale: "en-GB",
    timezoneId: "Europe/London",
    serviceWorkers: "block",
  },
})
```

**3. Scratch wiring and bounded run** (`STY-168`, `STY-181`, `STY-182`).

```sh
printf '{"type":"module"}\n' > "$SCRATCH/package.json"
ln -s "<repo>/apps/editor/node_modules" "$SCRATCH/node_modules"
ln -s "<repo>/apps/editor/tests/e2e" "$SCRATCH/e2e"
cd "$SCRATCH" &&
  timeout -s INT 200 node_modules/.bin/playwright test >"$LOG" 2>&1 # LOG outside $SCRATCH
```

`SIGINT` makes Playwright report the test and locator it was waiting on. Outside
`webServer`, wait on the port as `screenshot-baseline.sh` does, not with `sleep`.

**4. One spec for both phases, captured deterministically** (`STY-168`, `STY-182`).

```ts
import { test, expect } from "./e2e/api/fixtures/test"
import { useTheme, useLanguage } from "./e2e/fixtures/look"

const OUT = process.env.SHOTS!
const PHASE = process.env.PHASE! // set by the helper (D2)

// Shared cases run in both phases; a state new in this change skips in `before`:
// test.skip(PHASE !== "after")
// Before navigating, for stable relative times:
// await page.clock.install({ time: new Date("2026-12-10T10:05:00Z") })
// await useTheme(page, "dark") // a dark capture
// await useLanguage(page, "cy") // a Welsh capture
// Before capturing, for loaded fonts and no hover state:
// await page.evaluate(() => document.fonts.ready)
// await page.mouse.move(0, 790)
// await page.screenshot({ path: `${OUT}/${name}-${PHASE}.png`, fullPage: true, animations: "disabled" })
```

A `page.goto()` to the `#/…` URL already open does not reload (hash history, ADR-004):
use `page.reload()` (`STY-179`).

## Out of scope

- Committing per-story capture specs to the repository: they stay throwaway scratch files.
- Changing how `screenshot-baseline.sh` extracts, installs and builds a base revision;
  sharing shell helpers with it is welcome.
- A full-stack target (real API and database): not one of S1's three. Pattern 1 shows the
  hand wiring `STY-181` used.
