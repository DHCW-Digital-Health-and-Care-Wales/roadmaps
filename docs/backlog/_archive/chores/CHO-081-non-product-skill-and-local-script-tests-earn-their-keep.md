# CHO-081: Non-product skill and local-script tests earn their keep

- **Status**: Done — 2026-12-08; the skill-script suites and `pnpm skills:test` gone from CI,
  `screenshot-baseline.test.ts` deleted, and the local script tests slimmed to their trust,
  isolation and silent-skip invariants
- **Type**: Chore + Refactor
- **Area**: CI/CD + Infrastructure (tests only)
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-006
- **Suggested model**: Sonnet — deletes throwaway skill/script suites and slims local script fakes to real security and silent-corruption invariants
- **Delivered**: _(PR link in merge history)_

## Summary

Non-product skill-script and local developer/agent script tests carry ~3,200–3,500 lines of low-value bloat that fails the tooling-test bar (`docs/operations/authoring-agent-instructions.md`, _Where it goes_, rung 1) and `.agents/skills/quality-review/SKILL.md` (_Meta code_). Every CI run executes `pnpm skills:test` — launching three headless Chromium instances to check throwaway UX-prototype drafting helpers and running 863 lines of tests on an optional retro log summariser — while local script tests under `scripts/` build fake TCP servers, fake `gh` routers, 160-process bash fork loops, and 9-binary PATH shims. Done looks like: non-product skill tests and `pnpm skills:test` are removed from CI, `screenshot-baseline.test.ts` is deleted, and `scripts/` tests hold only security and silent-corruption invariants.

## Measurement

At commit `89fa8d21`:

| Area                                            | Measurement                                                                                                                                                                                                                                                                       | Verdict                                                                                                                                                                                                 |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.agents/skills/*/scripts/*.test.mjs`           | 4 files, 1,605 lines (`retro/scripts/session-timeline.test.mjs` 863L; `ux-prototypes/scripts/{assemble,check-page,component-page}.test.mjs` 742L), run in CI by `pnpm skills:test` (`.github/workflows/ci.yml:110–113`, `scripts/ci/verify-gate.sh:106`) with 3 Chromium launches | Delete all 4 test files and remove `pnpm skills:test` from CI, `package.json` and `verify-gate.sh`                                                                                                      |
| `scripts/agent/screenshot-baseline.test.ts`     | 408 lines, 10 tests; builds git repos and a fake `pnpm` spawning a Node TCP server driven by env failure flags for a local screenshot helper                                                                                                                                      | Delete in full (and inline/slim `scripts/agent/test-support.ts` 119L)                                                                                                                                   |
| `scripts/agent/{preflight,pr-state}.test.ts`    | 875 lines (`preflight.test.ts` 402L; `pr-state.test.ts` 473L); heavy git-repo / fake-`gh` harnesses asserting stdout banners, `--json` mirrors and CLI typo messages                                                                                                              | Slim to ~200–250L keeping `session-start.sh` untrusted-checkout boundary, PR-comment sanitisation, read-only `gh` guard and `gh pr checks` exit-code table                                              |
| `scripts/worktree/{worktree,dev-ports}.test.ts` | 675 lines (`worktree.test.ts` 490L with a 20×8 = 160 bash fork loop, `.replace()` source mutation and `.lock.break` internals; `dev-ports.test.ts` 185L running identical cases × 3 configs)                                                                                      | Slim `worktree.test.ts` to ~160–180L (slot isolation, `reap`, failed-docker retention, 1 stale-lock, 1 4-worker concurrency test) and `dev-ports.test.ts` to ~100L (1 fault table + 1 spec wiring test) |
| `scripts/ci/verify-gate.test.ts`                | 386 lines; 9-binary PATH symlink shim, live TCP server, dry-run stdout copies, duplicate `classify-changes` routing                                                                                                                                                               | Slim to ~110–130L (or delete), keeping dry-run wiring, `--since`, fail-continues / skip-`image-deps`, and occupied-port refusal                                                                         |

## Acceptance criteria

### S1: Non-product skill-script tests no longer run in CI

**Given** `.agents/skills/retro/scripts/session-timeline.test.mjs`, `.agents/skills/ux-prototypes/scripts/{assemble,check-page,component-page}.test.mjs`, `.github/workflows/ci.yml`, `package.json`, `scripts/ci/verify-gate.sh`, and `README.md`
**When** the chore is delivered
**Then** all four skill-script test files are deleted and `pnpm skills:test` is removed from `package.json`, `.github/workflows/ci.yml`, `scripts/ci/verify-gate.sh`, `README.md:87`, and any workflow/doc test referencing it
**And** `pnpm repo:test` and `actionlint` pass without launching Chromium for skill scripts.

### S2: Local developer and agent script tests guard only security and silent-corruption boundaries

**Given** `scripts/agent/`, `scripts/worktree/`, and `scripts/ci/verify-gate.test.ts`
**When** the chore is delivered
**Then** `scripts/agent/screenshot-baseline.test.ts` is deleted
**And** `preflight.test.ts` keeps the `session-start.sh` untrusted-checkout trust boundary and one happy-path smoke test; `pr-state.test.ts` keeps PR-comment sanitisation, read-only `gh` guard and `gh pr checks` exit-code handling; `worktree.test.ts` keeps slot allocation/isolation, `reap`, failed-docker retention, one stale-lock recovery and one single-round concurrency test (no 20×8 fork loop and no source-mutating `.replace()`); `dev-ports.test.ts` holds its validation table once; and `verify-gate.test.ts` is slimmed to core invariants or removed where it models external tools.

### S3: Repository checks pass with no security or CI gate invariant lost

**Given** `pnpm repo:test`, `scripts/ci/actionlint.sh`, `pnpm knip`, and `pnpm test:docs`
**When** the chore is delivered
**Then** every check passes and `scripts/ci/{pinned-tools,classify-changes}.test.ts` remain intact.

## Decisions

- **D1** (owner, 2026-12-08, workspace test audit): approved Chore A as recommended.
- **D2** (owner, 2026-12-08, `$refine-sizing`): split build and editor lint tests out to `CHO-088` and moved `apps/api/tests/test_api_script.py` to `CHO-083` so this chore runs cleanly against root repo checks alone without invoking Docker pytest or editor Vitest.

## Out of scope

- Deleting the skill scripts themselves (`.agents/skills/retro/scripts/session-timeline.mjs`, `ux-prototypes/scripts/*.mjs`) or local developer scripts (`scripts/agent/*.sh`, `scripts/worktree/*.sh`).
- Build and editor lint tests (`CHO-088`) and `apps/api/tests/test_api_script.py` (`CHO-083`).
- Changing `scripts/ci/{pinned-tools,classify-changes}.test.ts` or any production app code.

## Delivery

### Departures

- **Measurement's line targets** (agent): the slimmed files keep the tests S2 lists, and
  the guards below, but run longer than the Measurement's estimates once Prettier formats
  them: `preflight.test.ts` 175 and `pr-state.test.ts` 228 lines (~200–250 together),
  `worktree.test.ts` 233 (~160–180), `dev-ports.test.ts` 132 (~100) and
  `verify-gate.test.ts` 252 (~110–130). The scaffolding each needs (a scratch clone and
  its worktree, a `gh` router, a slot registry, a scratch repository with stubbed tools)
  is most of what remains. `test-support.ts` stays, slimmed to 103 lines, since the two
  remaining agent suites share it.
- **Guards kept beyond S2's list** (agent, from review): each holds a control that would
  otherwise fail silently or cross a trust boundary (`docs/operations/authoring-agent-instructions.md`,
  _Where it goes_, rung 1), and each but the stdin case is a row or assertion in a kept
  test, not a test of its own. `verify-gate.test.ts`: a command that reads its stage's stdin, and a change
  staged but not committed and a file not yet added, each of which would let the gate
  pass while skipping commands or gates. `pr-state.test.ts`: the changed guide files (a
  guide renamed away included), the notice when GitHub lists fewer files than the PR
  changes, and the not-green line for a head with no workflow runs, which
  `implement-story`'s `references/pr-watch.md` reads before a merge. `worktree.test.ts`:
  teardown with no registry slot removes nothing, whatever `.env.worktree` names.
  `preflight.test.ts`: the hook's worktree case runs as a local session, so it also holds
  that a local session installs nothing.
- **`pr-state.test.ts`'s read-only guard** (agent): held in the sanitisation test, which
  asserts that each of the four `gh api` calls carries no write flag, rather than in a
  test of its own.
- **Doc lines the deletion made false** (agent): README, ADR-007's CHO-062 amendment and
  the GitHub Pages runbook no longer list the skills' script tests among CI's checks. The
  `ux-prototypes` skill's three lines that ask for its deleted script tests (`SKILL.md`,
  _7. Check_; `references/frames.md`; `references/working-component.md`) are left
  as they are: dropping them would remove a step they ask an agent to take, which only a
  retrospective may do, so the delivery's handoff names them for it. CHO-022's S1 still
  ends _the skill's script tests pass_; its D1 hands that line to the owner, since its
  acceptance criteria are not reworded here.

### Scenario evidence

Each kept test was shown red by breaking the condition it holds in a copy of the script,
restored from that copy after.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | observed: `rg skills:test` finds no hit outside backlog records; `pnpm repo:test` runs no `*.test.mjs`, and CI's Repository job has no step that launches Chromium                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| S2       | `scripts/agent/preflight.test.ts`: red when the hook runs the session checkout's own preflight, drops the same-repository check, drops the launch preflight's check, never bootstraps or bootstraps a local session; `scripts/agent/pr-state.test.ts`: red when the text keeps format characters, U+034F, plane 14 or CSI escapes, when a read carries `-X`, when `gh pr checks`' exit 8 is an error, exit 4 is data or an empty failure is read as no checks, and when a renamed-away or `.agents/` guide goes unlisted, an incomplete list is unflagged or a head with no runs is not called not green; `scripts/worktree/worktree.test.ts`: red without the lock (its 4 concurrent setups shared a slot in each of 10 runs), when a dead lock or dead breaker is never broken, teardown trusts `.env.worktree`'s slot or falls back to it with no registry slot, reap or teardown drops a slot Docker could not empty, reap takes a live worktree's slot, setup takes a claimed slot or forgets its own, or teardown stops Docker's database listener; `scripts/worktree/dev-ports.test.ts`: red with no port bound, a linked worktree unnoticed, an ambient `API_PORT` read, wrong defaults or a preview port read from the dev variable; `scripts/ci/verify-gate.test.ts`: red when stdin is left open, an occupied port is ignored, image-deps runs after a failed full-stack, a stage runs on past its failure, `--since`, staged or untracked changes are ignored, a stage passes without running, a dry run runs a command, or the gate passes with a failed stage |
| S3       | `pnpm repo:test`, `pnpm repo:lint`, `pnpm repo:typecheck`, `pnpm knip`, `pnpm test:docs`, `pnpm format:check`, `scripts/ci/actionlint.sh` and zizmor 1.32.0 (auditor) pass on the head (PR body); `scripts/ci/{pinned-tools,classify-changes}.test.ts` unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
