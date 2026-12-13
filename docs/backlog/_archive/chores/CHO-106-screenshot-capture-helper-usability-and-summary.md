# CHO-106: Screenshot capture helper documents idioms, accepts non-backlog IDs and summarises captures

- **Status**: Done — `scripts/agent/screenshot-capture.sh` documents editor concurrency,
  `--record` / `SHOTS` and spec idioms in `--help`, accepts `XXX-NNN` for non-backlog
  work, and prints a per-run capture summary with a zero-capture warning
- **Type**: Chore + Docs
- **Area**: E2E + Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-005
- **Suggested model**: Sonnet — small shell script, focused tests and helper usage text
- **Delivered**: _(PR link in merge history)_

## Summary

A clean subagent trial of `scripts/agent/screenshot-capture.sh` across all three targets
(`editor-sheets`, `editor-api`, `public-site`) and both phases succeeded on the first try,
but exposed four usability gaps: the agent had to read the full 347-line script and 8 E2E
fixture/spec files to find recurring spec idioms, `SHOTS` fallback rules and the editor
route-generator concurrency hazard, and had to run a separate directory listing after each
passing capture to confirm what was written. Done is a helper whose `--help` states the
concurrency rule and spec idioms, whose `--record` accepts `XXX-NNN` for non-backlog work
(e.g. `XXX-001`), and whose exit-0 output summarises Playwright and the `*-<phase>.png`
files created or updated in that run (warning on zero).

## Measurement

At commit `800bba80` (immediately after PR #606 / `CHO-103` merged). Measured from one
clean subagent delivery renaming the phase banner badge across `apps/editor/` and
`apps/public-site/`, capturing 26 before/after screenshots across `editor-sheets`,
`editor-api` and `public-site`:

| Area                               | Measurement                                                                                                                                                            | Verdict                                     |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Editor concurrency                 | `keep_generated` / `put_back_generated` snapshot and restore `apps/editor/src/routes/` and `routeTree.gen.ts` in place; neither `--help` nor `screenshots.md` said so  | Document in `--help`                        |
| Non-backlog `--record` / `SHOTS`   | `--record` accepted only `^(STY\|DEF\|CHO\|EPC)-[0-9]{3}$`; agent read `screenshot-capture.sh` to confirm `SHOTS` under `.artifacts/` was allowed                      | Allow `XXX-[0-9]{3}` and document both      |
| Spec idioms                        | Agent read 8 E2E files + 2 `rg` searches to confirm `useLanguage`, `connect(page)`, `api.signIn()` / hash routes, and `public-site` relative paths without leading `/` | Add compact idioms block to `--help`        |
| Success output & silent empty runs | Exit 0 printed only `==> Captures in <shots> (log: <log>)`, with no Playwright pass count, written filenames, or zero-capture warning                                  | Summarise per-run captures and warn on zero |

The tests added in `scripts/agent/screenshot-capture.test.ts` hold two boundaries under
`docs/operations/testing-standards.md`: `--record` validation protects the path-safety
refusal (`CHO-103 S3`), and a broken per-run diff or zero-capture warning is a custom
detector that would silently report stale or missing captures as success.

## Acceptance criteria

### S1: Non-backlog work passes `--record` without inventing a backlog ID

**Given** `scripts/agent/screenshot-capture.sh`
**When** run with `--record <id>` where `<id>` matches `^(STY|DEF|CHO|EPC|XXX)-[0-9]{3}$`
(for example `CHO-106` or `XXX-001`)
**Then** it saves captures under `<checkout>/.artifacts/screenshots/<id>`
**And** any other `--record` value (such as `../../../outside` or an unknown prefix) is
refused with exit 2 before building or creating any directory
**And** `scripts/agent/screenshot-capture.test.ts` fails red if either the `XXX-NNN`
acceptance or the refusal guard is broken

### S2: `--help` states the editor concurrency rule, `--record` / `SHOTS` and spec idioms

**Given** `scripts/agent/screenshot-capture.sh --help`
**When** an agent reads it
**Then** it states:

- run `editor-api` and `editor-sheets` one at a time against the same checkout so their
  route-generator snapshots and restores do not race (`public-site` can run alongside
  either);
- `--record <id>` accepts backlog IDs (`STY|DEF|CHO|EPC-NNN`) or `XXX-NNN` for
  non-backlog work (e.g. `XXX-001`), and `SHOTS` (e.g.
  `SHOTS=.artifacts/screenshots/<name>`) is the alternative without `--record`;
- the four recurring spec idioms: `useTheme(page, "dark")` and `useLanguage(page, "cy")`
  from `./e2e/fixtures/look` before navigating; `connect(page)` at `./` for
  `editor-sheets`; `api.signIn()` and hash routes (`./#/dhcw/`, `./#/sign-in`) for
  `editor-api`; and relative paths without a leading `/` (`"en/"`, `"cy/"`,
  `"en/producta/"`) for `public-site` because `baseURL` already ends in
  `/product-roadmaps/`.

**And** `.agents/skills/implement-story/references/screenshots.md` points to `--help`
for those details without duplicating them

### S3: Successful runs summarise per-run captures and warn when zero were written

**Given** a run of `scripts/agent/screenshot-capture.sh` where Playwright exits 0
**When** one or more `*-<phase>.png` files are created or updated in `SHOTS` during that
run
**Then** stdout prints the count and sorted names of the `*-<phase>.png` files created or
updated during that run (ignoring untouched files already in `SHOTS`), Playwright's
summary line when present in the log, and the log path
**When** zero `*-<phase>.png` files are created or updated in `SHOTS` during that run
**Then** stdout reports `0 *-<phase>.png written`, stderr prints a warning naming the
phase and `SHOTS`, and the helper still exits 0 (so a `before` run whose spec skips
new-only states still succeeds)
**And** `scripts/agent/screenshot-capture.test.ts` fails red if the zero-capture warning
or the per-run diff (ignoring pre-existing untouched `*-<phase>.png` files) is broken

## Decisions

- **D1** (owner, 2026-12-13, chat): document the `editor-api` / `editor-sheets`
  concurrency constraint in `--help` rather than adding a lockfile.
- **D2** (owner, 2026-12-13, chat): extend `--record`'s regex to allow non-backlog work
  (such as `XXX-001`) so agents do not invent fake backlog IDs, and document `--record`
  and `SHOTS` in `--help`.
- **D3** (owner, 2026-12-13, chat): add the four recurring spec idioms to `--help` and
  print a per-run capture summary on success, warning when zero `*-<phase>.png` files
  were written or updated.

## Out of scope

- Serialising concurrent editor captures with `flock` (owner chose documentation in
  `--help`, D1).
- Changing `scripts/agent/screenshot-baseline.sh` or CI path classification
  (`scripts/ci/classify-changes.sh`, tracked separately in `CHO-104`).

## Delivery

### Departures

- **S2, `screenshots.md` left untouched (agent):** during review, editing
  `.agents/skills/implement-story/references/screenshots.md` was flagged as an incidental
  guide change (`docs/operations/authoring-agent-instructions.md`, _Where it goes_), since
  `screenshots.md` already points to `--help` and the owner's decisions named `--help` and
  the script. `screenshots.md` is left as on `origin/main`; `--help` still includes
  `useTheme(page, "dark")` beside `useLanguage(page, "cy")` as an intentional convenience
  overlap while `screenshots.md` keeps the ADR-005 rationale, handed to the retrospective
  to deduplicate if desired.
- **S2, concurrent runs sharing `SHOTS` (agent):** `--help` notes that concurrent runs
  (such as `public-site` alongside an editor target) need separate `SHOTS` directories so
  neither run's summary counts the other's captures or hides a zero-capture warning.
- **S3, snapshot comparison (agent):** `shots_node` holds both modes in one quoted
  `<<'JS'` heredoc sharing a single `signature(file)` built from
  `fs.lstatSync(..., { bigint: true })` `mtimeNs`, `ctimeNs` and `size`.
  `shots_node snapshot` records each regular file in `$scratch_dir/shots-before.json`
  before Playwright runs, and `shots_node report` compares against it afterwards, rather
  than `find -newer` against a marker file, so sub-millisecond creations never collide on
  coarse filesystem ticks and untouched `*-<phase>.png` files from earlier targets in the
  same `SHOTS` directory are excluded. `report` collects every Playwright list-reporter
  summary line after the run marker (joining multi-line summaries such as `1 skipped` and
  `2 passed (1.4s)` with `, `).

### Contract for dependents

- `scripts/agent/screenshot-capture.sh --record <id>` accepts
  `^(STY|DEF|CHO|EPC|XXX)-[0-9]{3}$`, writing to `.artifacts/screenshots/<id>`.
- On exit 0, stdout prints
  `==> Captures in <dir>: <n> *-<phase>.png written (<summary>; log: <log>)` (omitting
  `<summary>; ` when Playwright emitted no summary line) followed by each written
  filename indented by two spaces; when `<n>` is 0, stderr prints a warning naming the
  phase and directory and the exit status remains 0.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                        |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `scripts/agent/screenshot-capture.test.ts` (20 tests): `--record XXX-001` and `CHO-103` pass while `../../../outside` and `BAD-001` exit 2; removing `\|XXX` turned `XXX-001` red (1 failed) and removing the regex guard turned both refusal tests red (2 failed)                                                                                             |
| S2       | `scripts/agent/screenshot-capture.sh --help` (editor concurrency and separate-`SHOTS` rule for concurrent runs, `--record` / `SHOTS`, and all four spec idioms including Welsh `connect(page, "Cysylltu â Google")`); `screenshots.md` left untouched per _Departures_ (`pnpm test:docs` 399 passed)                                                           |
| S3       | `scripts/agent/screenshot-capture.test.ts` (`capture summary`, 2 tests): ignoring the before-snapshot turned both tests red (2 failed), and disabling the zero-capture warning turned the warning test red (1 failed)                                                                                                                                          |
| S1, S3   | observed runs: `editor-api after --record XXX-001` printed `1 *-after.png written (1 passed (1.3s))` and `obs-api-after.png`; `public-site after --record XXX-001` in the same dir printed only `obs-site-after.png`; a skipped `public-site before` printed `0 *-before.png written (1 skipped)` with the stderr warning and exited 0; `git status` unchanged |
