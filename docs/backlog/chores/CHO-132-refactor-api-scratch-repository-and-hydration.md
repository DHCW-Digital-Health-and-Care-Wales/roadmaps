# CHO-132: Refactor `ApiRoadmapScratchRepository` and scratch hydration behind unchanged repository seams

- **Status**: Proposed — sub-chore of `CHO-119`: refactor `api-roadmap-scratch-repository.ts` and `roadmap-scratch-hydration.ts` within complexity limits
- **Type**: Refactor
- **Area**: Infrastructure
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: CHO-121
- **Binding ADRs**: ADR-002, ADR-006, ADR-015, ADR-017, ADR-019
- **Suggested model**: Opus — scratch write/save replay idempotency, refusal decoding and multi-branch scratch hydration parsing
- **Delivered**: _(PR link in merge history)_

## Summary

`apps/editor/src/infrastructure/roadmaps-api/api-roadmap-scratch-repository.ts` (`438` LOC, `#postSave` at `cog 27`, backed by `1,730`-line `api-roadmap-scratch-repository.test.ts`) and `roadmap-scratch-hydration.ts` (`420` LOC, three violating functions at `cog 26`, `19` and `17`, `depth 4`) handle API-mode private scratch hydration, writes, tag resolution and save/publish refusal mapping. Done refactors both modules into clean, cohesive helpers (splitting the repository and its `1,730`-line MSW test suite along cohesive seams if warranted, keeping already-clean `roadmap-scratch.ts` intact), preserves all replay/refusal/hydration invariants and public interfaces, and prunes both files from `apps/editor/eslint-suppressions.json`.

## Measurement

At commit `3ac112410`:

| Area                                                                            | Measurement                                                                                            | Verdict                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-scratch-repository.ts` | `#postSave` (`cog 27`, `438` LOC, `7/7` commits; `api-roadmap-scratch-repository.test.ts` `1,730` LOC) | Extract cohesive save/refusal/publication request helpers (or internal submodules behind unchanged `ApiRoadmapScratchRepository` facade, splitting its MSW test suite along matching seams only if the module decomposes) |
| `apps/editor/src/infrastructure/roadmaps-api/roadmap-scratch-hydration.ts`      | `hydrateScratch` (`cog 26`), tag resolver (`19`, `depth 4`), `hydrateItemChange` (`17`), `420` LOC     | Extract focused field/tag/item hydration helpers behind unchanged `hydrateScratch` export                                                                                                                                 |

## Acceptance criteria

### S1: `ApiRoadmapScratchRepository` and `roadmap-scratch-hydration.ts` pass complexity checks without behaviour or interface changes

**Given** `api-roadmap-scratch-repository.ts` and `roadmap-scratch-hydration.ts`
**When** both modules are refactored cleanly behind unchanged `ApiRoadmapScratchRepository` (`RoadmapScratchRepository` port) and `hydrateScratch` interfaces (leaving any genuinely clearer function `> 15` only via a reasoned `ALLOWED` entry in `apps/editor/build/lint-exceptions.test.ts` per `CHO-119` D7)
**Then** both files are pruned from `apps/editor/eslint-suppressions.json`, the internal import graph is acyclic, and `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs` pass with zero warnings
**And** every `@roadmaps/api-types` Zod boundary parse, idempotency replay, `409`/refusal mapping and orphan/unreadable hydration invariant remains unchanged, and focused suites (`api-roadmap-scratch-repository*.test.ts`, `roadmap-scratch-hydration.test.ts` and `vitest related` for touched files; full case parity verified in Delivery if the test suite splits) pass with zero regressions
**And** any worthwhile interface-change candidate is logged in `CHO-119` (`## Interface-change candidates`) and Delivery without changing public interfaces here (`CHO-119` D10).

## Decisions

- Inherits [CHO-119](CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Reworking `roadmap-scratch.ts` (`528` LOC, `maxCog 7`; 17 small cohesive mappers, deliberately left untouched per `CHO-119` Measurement).
- Changing `RoadmapScratchRepository` port methods or API wire schemas.
