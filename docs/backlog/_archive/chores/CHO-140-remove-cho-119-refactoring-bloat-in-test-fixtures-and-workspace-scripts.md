# CHO-140: Remove `CHO-119` refactoring bloat in test fixtures, helpers and workspace scripts

- **Status**: Done — removed ~460 LOC of `CHO-119` refactoring bloat and 4 single-caller fixture modules across `FakeApi`, editor test helpers, design-token generation and skill scripts behind unchanged public seams, and passed the workspace verification gates
- **Type**: Refactor
- **Area**: E2E + Features/UI + CI/CD + Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-006, ADR-016, ADR-022
- **Delivered**: _(PR link in merge history)_

## Summary

A post-delivery audit of the `CHO-119` complexity pass found roughly 430–500 lines of avoidable bloat across the API E2E fake, shared editor test helpers, design-token generator and skill scripts. Mechanical extraction split a single test fake into seven submodules connected by per-request callback bags and one-line mutators, introduced parameter-bag interfaces with duplicated predicates in catalogue syntax checks, duplicated fault-injection settlement in the in-memory repository, and added an extra browser IPC round-trip in prototype checks. Done consolidates those wrappers and bags while keeping every complexity limit, test suite and script output intact.

## Measurement

At commit `0bda9019a`:

| Area                                                                                                                                                                                                                     | Measurement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Verdict                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E2E API fake (`CHO-133`): `apps/editor/tests/e2e/api/fixtures/fake-api.ts` & `fake-api/{http,lists,members,people,roadmaps,session,snapshots}.ts`                                                                        | `1,760` LOC across 8 files (`441 + 49 + 85 + 84 + 185 + 418 + 185 + 313`, `+421` net LOC when only `answer` and `snapshotRowsFor` exceeded `cog 15`): stateless `session.ts` with `SignInStartOptions`/`ProviderCallbackOptions` callback bags (`FakeApi.provider` `18 → 56` LOC); 5 trivial `.map()` mutators + 1-line `readRoadmapsList` in `roadmaps.ts`; 1-line Zod wrappers in `lists.ts`/`members.ts`; `8×` repeated `this.read(...)` in `answerTenantCollection`; `116` net extra import/re-export lines                                  | Fold `fake-api/session.ts` (or move session state into a stateful collaborator), the 6 pass-through helpers in `roadmaps.ts`, and `members.ts` reads back onto `FakeApi`; consolidate static seed fixtures into one fixture module beside `fake-api/snapshots.ts`; replace `read*List` wrappers with a `Map` and deduplicate `this.read(...)` dispatch (~`250–300` LOC recoverable) |
| Editor test helpers (`CHO-133`): `apps/editor/src/test/catalogue-syntax.ts`, `apps/editor/src/features/roadmaps/testing/in-memory-roadmap-repository.ts`                                                                 | `344` LOC (`+51` net) in `catalogue-syntax.ts`: 3 single-use param-bag interfaces (`PluralParts`, `SourceCatalogue`, `CountPlaceholders`), 8-line `resolveSourceKey`, and verbatim duplicate `isWordedCategory` across `allowedCountPlaceholders`/`pushCountMismatch`. `695` LOC (`+31` net) in `in-memory-roadmap-repository.ts`: 3 single-caller helpers + 5-field param bag (`applyPublishedState`, `overwritePublishedState`, `settlePublishedStateWrite`, `settleHeldWrite`) duplicating `publishRoadmapChanges`'s fault-injection protocol | Delete the 3 interfaces, `resolveSourceKey` and `pushCountMismatch` in `catalogue-syntax.ts` (compute `isWordedCategory` once; `parityMismatches` `cog 10`, `allowedCountPlaceholders` `cog 3`); extract one shared `settleWrite` (`cog 7`) in `in-memory-roadmap-repository.ts` called by both `publishRoadmapChanges` and `setRoadmapPublished` (~`80` LOC recoverable)           |
| Skill scripts & design tokens (`CHO-096`): `.agents/skills/ux-prototypes/scripts/{compact-page,check-page,css-selectors}.mjs`, `.agents/skills/retro/scripts/session-timeline.mjs`, `packages/design-tokens/generate.ts` | `443` / `401` / `157` / `649` / `122` LOC (`+130` net across 5 files): `nextSpriteId` return bag + rollback-array leak from 6-arg `swapGroupSvgs`; `check-page.mjs` split into 2 `desk.evaluate` IPC round-trips + `collectPageFailures` 7-thunk array (`0` cog saved); `consumeQuotedChar` duplicating escape check + `updateParenDepth` in `css-selectors.mjs`; `recordBashMilestones`/`recordRunnerDurations` forwarded from 5-arg `recordToolResult`; `readValidatedToken` leaking `{ ref, type, value: unknown }` bag                       | Own rollback inside `swapGroupSvgs` and delete `nextSpriteId`; fold frame-code checks into one `desk.evaluate` and delete `collectPageFailures`; hoist escape check above `if (state.quote)` and inline `updateParenDepth`; inline both helpers into `recordToolResult`; complete literal/alias validation inside `readValidatedToken` (~`100–120` LOC recoverable)                 |

Re-measure on pickup with:

```sh
wc -l \
  apps/editor/tests/e2e/api/fixtures/fake-api.ts \
  apps/editor/tests/e2e/api/fixtures/fake-api/*.ts \
  apps/editor/src/test/catalogue-syntax.ts \
  apps/editor/src/features/roadmaps/testing/in-memory-roadmap-repository.ts \
  .agents/skills/ux-prototypes/scripts/compact-page.mjs \
  .agents/skills/ux-prototypes/scripts/check-page.mjs \
  .agents/skills/ux-prototypes/scripts/css-selectors.mjs \
  .agents/skills/retro/scripts/session-timeline.mjs \
  packages/design-tokens/generate.ts
```

## Acceptance criteria

### S1: `FakeApi` drops callback option bags, pass-through mutators and unnecessary submodule sprawl

**Given** the API E2E fake refactored by [CHO-133](CHO-133-decompose-fake-api-clean-test-helpers-and-close-cho-119.md)
**When** stateless session routes, trivial `.map()` mutators, `readRoadmapsList`, and trivial member/list Zod wrappers are consolidated back onto `FakeApi` (or, for session, into a stateful collaborator owning its fields), static seed fixtures are consolidated beside `fake-api/snapshots.ts`, and `answerTenantCollection` deduplicates `this.read(...)` dispatch while keeping prototype-safe `Map` lookup
**Then** `FakeApi` preserves its public API and `ADR-006` read-only violation recording with materially fewer files and lower LOC, and `pnpm editor:test:e2e:api` passes in full.

### S2: Editor test helpers drop single-use parameter bags and duplicated write settlement

**Given** `catalogue-syntax.ts` and `in-memory-roadmap-repository.ts` refactored by [CHO-133](CHO-133-decompose-fake-api-clean-test-helpers-and-close-cho-119.md)
**When** `catalogue-syntax.ts` removes `PluralParts`, `SourceCatalogue`, `CountPlaceholders`, `resolveSourceKey` and `pushCountMismatch` (computing `isWordedCategory` once in `parityMismatches`), and `in-memory-roadmap-repository.ts` replaces `applyPublishedState`, `overwritePublishedState`, `settlePublishedStateWrite` and `settleHeldWrite` with one shared `settleWrite` helper used by both `publishRoadmapChanges` and `setRoadmapPublished`
**Then** both helpers preserve exact behaviour and error reporting with lower LOC, and all catalogue-parity and `describeRoadmapRepositoryContract` tests pass.

### S3: Design-token generator and skill scripts drop return bags, duplicate branches and extra IPC round-trips

**Given** the five root-linted files refactored by [CHO-096](CHO-096-skill-scripts-drop-interfaces-only-their-deleted-tests-used.md) listed in Measurement
**When** `compact-page.mjs` owns rollback inside `swapGroupSvgs` and deletes `nextSpriteId`, `check-page.mjs` runs frame-code checks in one `desk.evaluate` and deletes `collectPageFailures`, `css-selectors.mjs` hoists backslash-escape handling and inlines `updateParenDepth`, `session-timeline.mjs` inlines `recordBashMilestones` and `recordRunnerDurations`, and `packages/design-tokens/generate.ts` finishes token alias/literal validation inside `readValidatedToken`
**Then** every file stays within root ESLint limits (`sonarjs/cognitive-complexity <= 15`, `max-depth <= 4`), `packages/design-tokens/generate.ts` produces byte-identical generated tokens, and observed CLI runs of the modified skill scripts succeed cleanly (preserving clean `themes.ts` and `review-chrome.js`).

### S4: Workspace quality, complexity and test gates remain green

**Given** all refactors in S1–S3
**When** root and editor verification gates run
**Then** `pnpm lint` (`--max-warnings=0`, zero new lint suppressions), `pnpm typecheck`, `pnpm knip`, `pnpm repo:duplication`, `pnpm format:check`, `pnpm test:docs`, `pnpm editor:test`, `pnpm editor:build` and `pnpm editor:test:e2e:api` pass with zero regressions.

## Decisions

- **D1** (owner, 2026-12-20, `CHO-119` post-delivery audit): group the 13 audited `CHO-119` PRs into four area-scoped `Proposed` cleanup chores (`CHO-137`–`CHO-140`) that preserve public interfaces and focus on removing single-caller return/parameter bags and shallow wrapper splits.
- **D2** (agent, 2026-12-20): leave `apps/editor/build/react-compiler-coverage.test.ts` (`+14` LOC), `packages/design-tokens/themes.ts` and `.agents/skills/ux-prototypes/assets/review-chrome.js` untouched because the audit found their overhead clean or too small to justify churn.

## Out of scope

- Any user-visible UI, token output or E2E contract change.
- Changes to `.agents/skills/quality-review/SKILL.md` (handled separately by the owner).

## Delivery

### Departures

- S3 renamed `readValidatedToken` to `declareToken` in `packages/design-tokens/generate.ts` (since it now records types, aliases and primitives as well as validating) and `swapGroupSvgs` to `trySpriteGroup` in `compact-page.mjs` (since it now owns pre-checks, rollback and its boolean outcome).

### Contract for dependents

`FakeApi` keeps its exports, shared browser session and read-only routes. Unsupported requests still fail the test through `violations`. Catalogue diagnostics, repository write outcomes and faults, prototype output, session reports and generated CSS stay unchanged.

### Scenario evidence

The measured files fell from 15 files and 4,571 lines (identical at `0bda9019a` and pickup `592973b93`) to 11 files and 4,115 lines.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                         |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | API Playwright suite, including deep-link return and refusal in `sign-in.spec.ts`, `read-only-roadmap.spec.ts` and the violation check in `api/fixtures/test.ts`.                                                                                                                                                               |
| S2       | `catalogue-syntax.test.ts` checks exact diagnostics and `catalogue.test.ts` compares Welsh with English. Both the Sheets and in-memory suites run `describeRoadmapRepositoryContract`.                                                                                                                                          |
| S3       | Observed `compact-page.mjs` roll back SVG swaps under `:has()` and reuse the next free ID. `check-page.mjs` captured the valid artboard and reported both mismatched and duplicate codes on the invalid one. A Node import of `css-selectors.mjs` preserved escaped commas and quotes and neutralised nested dynamic selectors. |
| S3       | Observed `session-timeline.mjs` count a successful commit, omit a failed push from milestones and report both test runners. Generated `tokens.css` matched the original byte for byte, also checked by `generate.test.ts`.                                                                                                      |
| S4       | Workspace lint, type, unused-code, duplication, formatting and documentation checks, editor Vitest, production build and API Playwright suite.                                                                                                                                                                                  |
