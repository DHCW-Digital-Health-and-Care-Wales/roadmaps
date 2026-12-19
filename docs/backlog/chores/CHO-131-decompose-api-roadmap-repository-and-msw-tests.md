# CHO-131: Decompose `ApiRoadmapRepository` behind its facade, split its MSW test suite, and tidy `publish-snapshot.ts`

- **Status**: Proposed — sub-chore of `CHO-119`: PR #705-style facade decomposition of high-churn `api-roadmap-repository.ts` + `2,251`-line MSW test split, plus `publish-snapshot.ts`
- **Type**: Refactor
- **Area**: Infrastructure
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: CHO-121
- **Binding ADRs**: ADR-002, ADR-006, ADR-015, ADR-017, ADR-019
- **Suggested model**: Opus — high-churn multi-resource API adapter (`23/23` recent commits) and `2,251`-line MSW test decomposition with strict `ADR-006` stateless-boundary discipline
- **Delivered**: _(PR link in merge history)_

## Summary

`apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts` (`624` LOC, `maxCog 12`, `23/23` recent commits) is one of the highest-churn modules in `apps/editor/`, holding roadmap reads/creation, item reads, family CRUD, list reads and publication wiring inside one `440`-line class backed by a monolithic `2,251`-line `api-roadmap-repository.test.ts`. Its sibling `publish-snapshot.ts` (`168` LOC) exceeds the cap at `cog 17`. Done decomposes `ApiRoadmapRepository` behind its unchanged class facade into domain-grouped internal handlers (e.g. roadmaps, items, lists/families), splits `api-roadmap-repository.test.ts` along those exact seams with verified 1:1 case parity, cleans `publish-snapshot.ts`, and prunes `publish-snapshot.ts` from `apps/editor/eslint-suppressions.json`.

## Measurement

At commit `3ac112410`:

| Area                                                                         | Measurement                                                                                                        | Verdict                                                                                                                                                     |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts`      | `624` LOC, `maxCog 12`, `23/23` commits since `2026-11-18` (intelligently selected sub-15 target per `CHO-119` D6) | Decompose behind unchanged `ApiRoadmapRepository` facade into domain-grouped internal adapters (roadmaps, items, lists/families)                            |
| `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.test.ts` | `2,251` LOC in one file                                                                                            | Split into focused stateless MSW suites matching the decomposed resource seams with shared typed response builders and verified 1:1 case parity (`ADR-006`) |
| `apps/editor/src/infrastructure/roadmaps-api/publish-snapshot.ts`            | `sendPinnedPublish` (`cog 17`, `168` LOC)                                                                          | Clean local extraction of refusal/outcome mapping                                                                                                           |

## Acceptance criteria

### S1: `ApiRoadmapRepository` and `publish-snapshot.ts` are cleanly decomposed behind unchanged seams

**Given** `api-roadmap-repository.ts` and `publish-snapshot.ts`
**When** `ApiRoadmapRepository` is decomposed into focused domain-grouped internal modules behind its unchanged `ApiRoadmapRepository` facade (`RoadmapRepository` port) and `publish-snapshot.ts` is tidied locally (leaving any genuinely clearer function `> 15` only via a reasoned `ALLOWED` entry in `apps/editor/build/lint-exceptions.test.ts` per `CHO-119` D7)
**Then** `publish-snapshot.ts` is pruned from `apps/editor/eslint-suppressions.json`, the internal import graph is acyclic, and `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs` pass with zero warnings
**And** every HTTP request path encoding, `@roadmaps/api-types` Zod parse, lost-answer replay and `ADR-002` layer boundary stays unchanged; any worthwhile interface-change candidate is logged in `CHO-119` (`## Interface-change candidates`) and Delivery without changing public interfaces here (`CHO-119` D10).

### S2: `api-roadmap-repository.test.ts` is split along the resource seams with full case parity

**Given** the `2,251`-line `api-roadmap-repository.test.ts`
**When** it is split into focused stateless MSW suites mirroring the decomposed seams (`ADR-006`: no stateful write fake, shared typed fixtures)
**Then** every existing test block and expanded case is preserved (count verified against baseline in Delivery), and all split suites plus `api-roadmap-repository-publish.test.ts` and `vitest related` for touched files pass with zero regressions.

## Decisions

- Inherits [CHO-119](CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Touching `google-sheets-roadmap-repository.ts` (retiring in `EPC-028`, excluded per `CHO-119` D4).
- Changing `RoadmapRepository` port methods or API wire schemas.
