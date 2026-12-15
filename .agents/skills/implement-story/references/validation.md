# Choose useful verification

Read `package.json`, each touched app's manifest and tool configuration
(`apps/editor/package.json`, `vite.config.ts`, `playwright.config.ts`,
`eslint.config.ts`; `apps/public-site/package.json`, `vite.config.ts`,
`playwright.config.ts`, `eslint.config.ts`; `apps/api/package.json`,
`pyproject.toml`) and `.github/workflows/ci.yml`.
The commands below identify families; the scripts remain authoritative. Run
from the repository root.

The full gate before a PR runs what CI runs for the change, except zizmor (the CI
workflows item below), GitHub's dependency review, and the `site-api` job:
`pnpm verify:gate` (`--dry-run` lists its commands and runs none). It runs the root's
checks and the rest of CI's Repository job, then the gate of each output that
`scripts/ci/classify-changes.sh` marks for the paths changed since `origin/main`
(`--base <ref>` for another), uncommitted and new files included. A root file that runs
every CI job runs every local gate. To run one gate by hand, take its commands from here:

| Output       | Its gate                                                                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `editor`     | `pnpm editor:typecheck && pnpm editor:lint && pnpm editor:test && pnpm editor:build && pnpm editor:test:e2e && pnpm editor:test:e2e:api`                            |
| `site`       | `pnpm site:typecheck && pnpm site:lint && pnpm site:test && ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm site:build && pnpm site:test:e2e && pnpm site:lighthouse` |
| `site-api`   | `scripts/ci/deploy-install-check.sh` on a committed head, then _Build from the API_ in `apps/public-site/README.md`                                                 |
| `api`        | `pnpm api:lint && pnpm api:typecheck && pnpm api:openapi:check && pnpm api:test`; `api:test` starts the slot's database in Docker, as `api:dev` does                |
| `full-stack` | CI's container-verify job: `pnpm image:verify`, the `dev` tools image and `scripts/container/verify-dev-stack.sh`, then the full-stack suite against the image      |
| `image-deps` | `scripts/container/trivy-scan.sh` on the production and `dev` tools images the `full-stack` gate built                                                              |
| `infra`      | `pnpm infra:verify`; runs the Terraform, TFLint, Trivy and `infra/tests/` checks with no Google credentials                                                         |

The full-stack suite
(`FULL_STACK_IMAGE=<image> FULL_STACK_DEV_TOOLS_IMAGE=<dev tools image> pnpm editor:test:e2e:full-stack`)
starts the slot's database, API and mock provider on `API_PORT` and `OIDC_PORT`, so stop
`pnpm api:dev` first. `pnpm verify:gate --skip-container` runs it from source instead,
with no image built or scanned; CI still runs the images, so say so in the PR.

Each kind of change additionally needs:

- **Domain or `lib/`**: Unit regression first; for a `RoadmapRepository` change, both implementations pass `describeRoadmapRepositoryContract` (the Sheets adapter and the in-memory double in `apps/editor/src/features/roadmaps/testing/`)
- **Infrastructure (Sheets, GIS, API client)**: MSW-backed unit tests for each HTTP status and malformed body the shared HTTP client maps (Zod at the boundary), tested once on the shared HTTP client rather than repeated per repository method; the E2E fakes in `apps/editor/tests/e2e/fixtures/` updated in step, since they record wrong paths, `fields`, scopes or tokens as violations
- **Auth state or token handling**: State-machine tests for each transition touched; the E2E token guard (`apps/editor/tests/e2e/fixtures/persistence-recorder.ts`) still passes; `connect()` still runs synchronously in the click handler (the GIS fake records a call outside a user gesture)
- **Features, components, routes (editor)**: Component tests through `renderWithProviders` for each changed journey; Playwright as `apps/editor/tests/e2e/AGENTS.md` (_What earns an E2E test_) sets; screenshots per `screenshots.md`
- **Public site (prerender, UI, sync)**: Unit tests for parsers/helpers/components and SvelteKit routes/SSR (`routes.test.ts`, `ssr.node.test.ts`); ARIA snapshots in `apps/public-site/e2e/__snapshots__/` updated and diff-checked when structure or copy changes; screenshots per `screenshots.md` for visible UI
- **API (routes, services, DB, logs)**: Test each rule at the lowest seam `apps/api/AGENTS.md` sets; a changed route, wire model or `ErrorCode` also runs `pnpm api:contract`, commits what it writes and runs the editor's gate
- **Copy**: `copywriter` judgement; both catalogues (`en.ts`, `cy.ts`); `pnpm typecheck` (catalogue parity and key types) and `pnpm lint` (`i18n/no-literal-string`); test Welsh only for custom localisation logic (plurals, `<ContentText>` fallback, Welsh overflow)
- **Visible UI**: Screenshots per `screenshots.md`; Playwright as `apps/editor/tests/e2e/AGENTS.md` (_What earns an E2E test_) or `apps/public-site/AGENTS.md` (_Tests_) sets; add each new state to the owning axe spec (`apps/editor/tests/e2e/accessibility.spec.ts` or `apps/public-site/e2e/site.spec.ts`)
- **Build, chunks, base path, E2E config**: App build with no new warnings (`pnpm editor:build` or `ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm site:build`); under `GITHUB_REPOSITORY=DHCW-Digital-Health-and-Care-Wales/roadmaps` (CI's base path comes from it, and `vite preview` reads it again), run every editor E2E suite for editor base-path work, and a Playwright config's suite when that config or its web server command is new or changed
- **CI workflows, Dependabot**: `scripts/ci/actionlint.sh` and zizmor with `--persona auditor` (`uvx zizmor@<the version ci.yml pins>`), as CI's Repository job runs them; actions stay pinned to commit SHAs with the version in a comment; observe a changed step before review by pushing the branch and running `gh workflow run ci.yml --ref <branch>`, then reading its steps with `gh api repos/<repo>/actions/runs/<id>/jobs`. A manual run skips what tests the event or the ref (what reads a pull request's changed files; deploy and the Pages steps, which run only on `main`): observe a changed condition there (an `if:`, a job's `needs`) in a throwaway workflow that reproduces that part of the job graph with stand-in steps, triggered by a push to a scratch branch, with each event or ref term swapped for one that push meets, so no variant skips on it, then delete the branch; list what only a run on the real event and ref shows, such as a deploy, as outstanding until one
- **Dependencies**: `pnpm install --frozen-lockfile` from a clean `node_modules`; keep `@playwright/test` pinned exactly to the installed browser revision; a bump also changes the image tag and digest of each E2E job in `ci.yml`, whose check steps fail and say so when they lag
- **Rules, skills, agents, hooks**: First check whether a type, an existing lint rule (`eslint.base.ts`, app `eslint.config.ts`, `apps/api/pyproject.toml`) or a test already covers the rule; a new check states its rung, where it runs, and meets the test bar for checks and tooling in `docs/operations/authoring-agent-instructions.md` (_Where it goes_). Then `pnpm format:check && pnpm test:docs`
- **Configuration values**: As `SKILL.md` step 3 sets: record an observed run showing the effect (log line or run URL) in Delivery's Scenario evidence rather than a test restating it; behaviour a value delivers keeps its regression test
- **Documentation only**: Read every deleted line in `git diff` before committing a scripted edit; `pnpm format:check && pnpm test:docs` (part of CI's Repository job). Verify factual claims against source; an owner's answer, a moved obligation or an edited scenario needs the `docs/AGENTS.md` sweep, shown as the greps run

Report executed test counts and failures; zero tests or a skipped check is not
validation. Preserve runner exit status when redirecting output. Capture
verbose logs in a temporary path and summarize the evidence.

A test that times out at its budget in a gate run and passes when its file runs
alone, on the same head, is a flake only if your change has not slowed it: an
open defect records it timing out without your change and its time alone is
close to the time recorded there, or it times out the same way on your base.
Add the run to that defect, or record one (`docs/AGENTS.md`, with
`pnpm format:check && pnpm test:docs`), then run the gate's commands after the
one that failed; with them green, the head has passed the full gate. Classify
any other failure that passes alone as `pr-watch.md` does (_Each event or
observation_).

Stop any stale preview server on each E2E suite's preview port (`fuser -k <port>/tcp`;
see `pnpm worktree:info`, `apps/editor/AGENTS.md` and `apps/public-site/AGENTS.md`)
before running Playwright E2E, since Playwright reuses a server already listening there
locally; `pnpm verify:gate` stops them before each suite.

Run each of a gate's commands in the foreground with a timeout longer than its
run; under host load Vitest alone can outlast a runtime's default timeout (2
minutes in Claude Code, which `.claude/settings.json` raises to 4 minutes). A
`pnpm verify:gate` that runs a long gate (such as the editor or full-stack
gate) can outlast the runtime's foreground call limit, so start it in the
background or run the commands its `--dry-run` lists one call at a time.
Background a suite only to outlast that limit or to do independent work within
the same turn—leave the checkout's files untouched until it ends (edits made
meanwhile corrupt or invalidate the run), read its exit status before relying
on it, and keep the turn open until it finishes, even when waiting on
asynchronous subagents unless the runtime holds background commands across
turns (ending a turn can settle a delegated task and kill its background
commands). Detach only a run that must outlast the session, with output and
exit status in a log
(`setsid nohup sh -c '<cmd>; echo "exit=$?"' > /tmp/<name>.log 2>&1 &`), and
read that log before relying on it.

A fix made between review rounds, before it is pushed, needs the tests of its
changed files and their consumers (`cd apps/<editor|public-site> && ./node_modules/.bin/vitest related --run <files>`, with `<files>` relative to the app; for the API, `pnpm api:test <test files>`, its paths relative to `apps/api/` too; it holds its coverage floor only on a run given no arguments),
with `pnpm lint`, `pnpm typecheck` and `pnpm format:check`, plus the Playwright
specs of any journey it changes; with those green, commit it and start the next
round's reviewers. Round 1 and every head you push wait for the full gate
first (a loaded host excepted, below), on the current base: fetch the base before
that gate and rebase when it has moved (`pull-requests.md`, _Update a branch_), since
a base found moved at the push costs the gate again. After a passing full gate, a
later head needs only each kind of change's evidence (the list above) for what the
branch's own commits changed since then, the root checks, and each gate `classify-changes.sh` marks
in both `<base>..<head>` and `<passed head>..<head>`:
`pnpm verify:gate --since <passed head>` runs the last two. If only Markdown
changed, run only that evidence plus `pnpm format:check` and `pnpm test:docs`.

A loaded host (`uptime`'s 5-minute load average above `nproc` when a gate run would
start) leaves every local gate run, the full gate and a later head's
`verify:gate --since`, to CI. Locally run what a fix between review rounds needs, plus
each kind of change's evidence short of a full suite; review on that, push a non-draft
PR and list in its Verification what was left to CI. _CI result_ passing on a head then
counts as its full gate; until it passes, report that head's full gate as pending CI.

CI is the shared merge gate, and independent review covers requirements and
judgement beyond deterministic checks. Never rely on one as a replacement for
the other, or claim prose instructions technically enforce an agent's
behaviour.
