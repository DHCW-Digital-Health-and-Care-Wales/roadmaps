# CHO-133: Decompose `FakeApi`, clean remaining test helpers, delete editor bulk suppressions and close `CHO-119`

- **Status**: Proposed — final closing sub-chore of `CHO-119`: decompose `fake-api.ts`, tidy remaining test/build helpers, delete `apps/editor/eslint-suppressions.json`, close `CHO-119` Done and consolidate logged interface-change candidates
- **Type**: Refactor + Chore
- **Area**: E2E + Features/UI + CI/CD + Docs
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: CHO-121, CHO-096, CHO-122, CHO-123, CHO-124, CHO-125, CHO-126, CHO-127, CHO-128, CHO-129, CHO-130, CHO-131, CHO-132
- **Binding ADRs**: ADR-002, ADR-006, ADR-016
- **Suggested model**: Opus — PR #705-style facade decomposition of `1,339`-line `FakeApi` (`ADR-006` read-only stub boundaries), final workspace complexity verification and umbrella closeout
- **Delivered**: _(PR link in merge history)_

## Summary

Four editor test/build helpers remain in `apps/editor/eslint-suppressions.json` after `CHO-122`–`CHO-132`: `apps/editor/tests/e2e/api/fixtures/fake-api.ts` (`1,339` LOC, `cog 20` & `19`, high-churn permanent API-mode E2E fixture), `apps/editor/build/react-compiler-coverage.test.ts` (`cog 21`, `depth 4`), `apps/editor/src/test/catalogue-syntax.ts` (`cog 21`) and `apps/editor/src/features/roadmaps/testing/in-memory-roadmap-repository.ts` (`cog 21`, surviving jsdom page-test double). Done decomposes `FakeApi` behind its unchanged class facade into focused route/state submodules (keeping `ADR-006`'s read-only stub rule intact), tidies the other three helpers, deletes `apps/editor/eslint-suppressions.json` so zero bulk suppressions remain anywhere in the workspace, closes umbrella `CHO-119` as Done (`docs/backlog/_archive/chores/`), and consolidates all entries logged in `CHO-119`'s `## Interface-change candidates` into one single `Needs grilling` follow-up refactor chore (skipping creation if none were logged).

## Measurement

At commit `3ac112410`:

| Area                                                                        | Measurement                                                                   | Verdict                                                                                                                                                                                                 |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/tests/e2e/api/fixtures/fake-api.ts`                            | `1,339` LOC, `snapshotRowsFor` (`cog 20`), `answer` (`cog 19`), `25+` commits | Decompose behind unchanged `FakeApi` facade into focused route/fixture submodules (session/auth, roadmaps/items, snapshots, lists, members/invitations) without adding any write simulation (`ADR-006`) |
| `apps/editor/build/react-compiler-coverage.test.ts`                         | `topLevelHooks` (`cog 21`, `depth 4`, `375` LOC)                              | Clean local AST-walker helper extraction                                                                                                                                                                |
| `apps/editor/src/test/catalogue-syntax.ts`                                  | `parityMismatches` (`cog 21`, `293` LOC)                                      | Clean local helper extraction                                                                                                                                                                           |
| `apps/editor/src/features/roadmaps/testing/in-memory-roadmap-repository.ts` | `setRoadmapPublished` (`cog 21`, `664` LOC)                                   | Small local tidy keeping the surviving jsdom test double under the standing complexity gate (`CHO-119` D4)                                                                                              |

## Acceptance criteria

### S1: `FakeApi` and the remaining editor test/build helpers pass complexity checks with zero suppressions remaining

**Given** the 4 files listed in Measurement and `apps/editor/eslint-suppressions.json`
**When** `FakeApi` is decomposed behind its unchanged `FakeApi` class facade into cohesive route/fixture submodules (honouring `ADR-006`: read-only GETs + public invitation lookup only, zero write simulation) and the other 3 helpers receive clean local refactors (leaving any genuinely clearer function `> 15` only via a reasoned `ALLOWED` entry in `apps/editor/build/lint-exceptions.test.ts` per `CHO-119` D7)
**Then** `apps/editor/eslint-suppressions.json` is empty and deleted — zero `eslint-suppressions.json` files remain anywhere in the repository
**And** `pnpm lint` (`--max-warnings=0`), `pnpm typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs` pass across the entire workspace with zero errors and zero warnings
**And** focused Vitest suites (`build/react-compiler-coverage.test.ts`, `build/lint-exceptions.test.ts`, `catalogue-syntax`, `in-memory-roadmap-repository.test.ts` and `vitest related` for touched files; CI runs the full `editor:test:e2e:api` Playwright suite) pass with zero regressions, and the `FakeApi` submodule import graph is acyclic.

### S2: Umbrella `CHO-119` closes Done and logged interface-change candidates are consolidated into one `Needs grilling` follow-up chore

**Given** all prerequisite sub-chores (`CHO-121`, `CHO-096`, `CHO-122`–`CHO-132`) are Done and `CHO-119`'s `## Interface-change candidates` section holds every candidate logged during the run (including any spotted in `CHO-133` itself)
**When** `CHO-133` completes S1
**Then** `CHO-119` is updated with its Delivery summary, marked `Done`, moved to `docs/backlog/_archive/chores/`, and its row in `docs/backlog/README.md` moves to `docs/backlog/_archive/README.md` (`docs/backlog/_templates/status-lifecycle.md`)
**And** if `CHO-119`'s `## Interface-change candidates` contains one or more entries, all candidates are consolidated into **one single new backlog chore** (`docs/backlog/chores/CHO-<next>-….md`, indexed in `docs/backlog/README.md`) with Status `Needs grilling` and each candidate listed as a structured option/question for owner review (`CHO-119` D10); if zero candidates were logged, no empty follow-up chore is created and Delivery states that none were logged
**And** the `docs/AGENTS.md` record sweep and `pnpm test:docs` pass cleanly.

## Decisions

- Inherits [CHO-119](CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D4, D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Adding write simulation to `FakeApi` (`ADR-006`).
- Removing `EPC-028` Sheets ignores on `complexityRules` (tracked in [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md) step 4 alongside Sheets removal and reworking/deleting `publish-plan.ts` and `published-state.ts`).
- Implementing any logged interface-change candidates in this PR (consolidated into the single `Needs grilling` follow-up chore for owner review).
