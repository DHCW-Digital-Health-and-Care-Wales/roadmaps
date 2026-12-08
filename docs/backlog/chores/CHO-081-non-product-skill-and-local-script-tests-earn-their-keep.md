# CHO-081: Non-product skill and local-script tests earn their keep

- **Status**: Proposed — owner selected from the 2026-12-08 workspace test audit (refined by `$refine-sizing`)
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
