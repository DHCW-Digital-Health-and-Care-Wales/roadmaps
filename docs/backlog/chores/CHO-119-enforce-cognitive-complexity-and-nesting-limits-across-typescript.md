# CHO-119: Enforce cognitive complexity and nesting limits across TypeScript and run a hotspot maintainability pass

- **Status**: Proposed — add `sonarjs/cognitive-complexity` and `max-depth` across the workspace's ESLint configs, bring all code into compliance, and run a one-off hotspot improvement pass
- **Type**: Chore + Refactor
- **Area**: Domain + Infrastructure + Features/UI + CI/CD
- **Epic**: standalone
- **Depends on**: none (coordinates with [CHO-116](CHO-116-decompose-scratch-sync-controller-and-tests.md), which already owns `scratch-sync-controller.ts` — 4 of the 30 editor production violations and the editor's only 2 `max-depth > 4` blocks)
- **Binding ADRs**: ADR-002, ADR-006, ADR-016
- **Suggested model**: Opus — multi-area behaviour-preserving refactors and architectural hotspot judgement (may be split into an umbrella with per-area sub-chores or parallelised by area when scheduled)
- **Delivered**: _(PR link in merge history)_

## Summary

`apps/api/` already enforces McCabe cyclomatic complexity (`C901 ≤ 10`) and Pylint structural limits (`PLR0911`–`PLR0917`) through Ruff (`select = ["ALL"]`), with zero `C901` suppressions in `src/roadmaps_api/`. Across the TypeScript, React and JS tooling side of the workspace (`1,037` non-generated tracked files), ESLint enforces layering, design tokens, accessibility and React Compiler coverage, but has no function-complexity or nesting-depth guardrail — allowing high-churn editing, API-client and skill-script functions to accumulate deep nesting and cognitive load (up to cognitive complexity `64` and nesting depth `6`). Done adds `eslint-plugin-sonarjs` (`sonarjs/cognitive-complexity` at `15`) and ESLint's built-in `max-depth` (`4`) via a shared block in `eslint.base.ts` covering all workspace ESLint configs, refactors every violating function so `pnpm lint` (`--max-warnings=0`) passes cleanly without changing behaviour, and completes a focused one-off churn × complexity hotspot review and improvement pass so high-velocity modules stay deep, readable and maintainable.

## Measurement

At commit `3f0544c7d` (scanned all `1,037` git-tracked non-generated `.ts`/`.tsx`/`.mjs`/`.js` files — excluding `packages/api-types/src/{,public/}generated/**`, `routeTree.gen.ts` and `apps/editor/build/fixtures/**` — with `eslint-plugin-sonarjs@4.2.3` and ESLint `10.16.0`; git commit counts cover full repository history since `2026-10-07` and the last 30 days):

### Workspace overview

| Area                                                                        | Files | `cog > 15` (files) | `cog > 20` | `depth > 4` (`> 3`) | Verdict                                                                                                                                                   |
| --------------------------------------------------------------------------- | ----- | ------------------ | ---------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/src/` (production, excl. `components/ui/`)                     | 431   | 30 (24)            | 19         | 2 (13)              | Main work: 4 functions (and both `depth > 4`) sit in `scratch-sync-controller.ts` (`CHO-116`); 26 across 23 others                                        |
| `apps/editor/src/components/ui/` (shadcn primitives)                        | 19    | 0 (0)              | 0          | 0 (0)               | Already clean                                                                                                                                             |
| `apps/editor/src/` (unit/component tests & test helpers)                    | 290   | 2 (2)              | 2          | 0 (0)               | Clean in `it()` bodies; only 2 test-support helpers exceed 15                                                                                             |
| `apps/editor/` (`build/`, `tests/` E2E & Sheets fixtures)                   | 125   | 5 (4)              | 2          | 0 (2)               | Only 4 test/fixture files exceed 15 (3 are Sheets/API test fixtures, 1 build lint test)                                                                   |
| `apps/public-site/src/` (production & tests)                                | 85    | 0 (0)              | 0          | 0 (0)               | Already clean (both prod and tests)                                                                                                                       |
| `apps/public-site/` (`scripts/`, `e2e/`, configs)                           | 35    | 1 (1)              | 0          | 0 (0)               | Single hit: `apps/public-site/scripts/csv.ts` (`parseCsv`, `17`)                                                                                          |
| `packages/design-tokens/`                                                   | 5     | 2 (2)              | 2          | 0 (1)               | 2 hits: `generate.ts` (`39`) and `themes.ts` (`26`)                                                                                                       |
| `packages/api-types/` (hand-written files)                                  | 9     | 0 (0)              | 0          | 0 (0)               | Already clean                                                                                                                                             |
| Root tooling (`build/`, `scripts/`, `eslint*.ts`)                           | 26    | 0 (0)              | 0          | 0 (0)               | Already clean                                                                                                                                             |
| `.agents/skills/` scripts (`*.mjs`, `review-chrome.js`)                     | 12    | 8 (5)              | 4          | 3 (9)               | Highest single hit in repo: `session-timeline.mjs:collectCalls` (`64`, depth `6`)                                                                         |
| **Total (JS/TS/TSX)**                                                       | 1,037 | **48 (38)**        | **29**     | **5 (25)**          | **3.7% of files**; only **7 `.tsx`** prod functions exceed 15, so one uniform cap (`15`) fits `.ts` and `.tsx`                                            |
| _(Context)_ `infra/` & `scripts/container/` Python (`ruff.toml`, no `C901`) | —     | —                  | —          | —                   | Out of scope for ESLint, noted for hotspot check: 2 functions over `C901 > 10` (`deploy_dev.py:_rounds` at `16`, `provenance.py:check_statement` at `11`) |

### Production functions exceeding cognitive complexity `15` (41 functions across 32 files)

| Cluster                                                      | Files (functions) | Highest hits (`cog`, file LOC, commits total / 30d)                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------ | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/src/features/roadmaps/editing/` (`CHO-116`)     | 1 (4)             | `scratch-sync-controller.ts` (`55`, `54`, `29`, `24`; `depth 5`; `2,070` LOC; `4/4` commits)                                                                                                                                                                                                                                                                                          |
| `apps/editor/src/features/roadmaps/editing/` (other modules) | 9 (10)            | `use-controller-save.ts` (`39`, `354` LOC, `2/2`), `use-published-state.ts` (`34` & `16`, `447` LOC, `10/10`), `pending-changes.ts` (`32`, `depth 4`, `963` LOC, `6/6`), `details-field.tsx` (`29`, `628` LOC, `5/5`), `use-roadmap-scratch-sync.ts` (`27`), `use-item-dialog.ts` (`21`), `editable-item.tsx` (`17`), `use-publish.ts` (`17`, `7/7`), `roadmap-publishing.tsx` (`16`) |
| `apps/editor/src/infrastructure/roadmaps-api/`               | 5 (7)             | `api-roadmap-scratch-repository.ts` (`27`, `4/4`), `roadmap-scratch-hydration.ts` (`26`, `19`, `17`; `depth 4`), `api-http-client.ts` (`23`, `6/6`), `api-auth-client.ts` (`22`, `588` LOC, `5/5`), `publish-snapshot.ts` (`16`)                                                                                                                                                      |
| `apps/editor/src/features/{members,assignments}/`            | 6 (6)             | `manage-member-panel.tsx` (`28`, `423` LOC, `3/3`), `use-member-write.ts` (`26`, `673` LOC, `4/4`), `role-change-warnings.tsx` (`22`), `use-invitation-controls.tsx` (`20`), `use-lead-write.ts` (`17`, `5/5`), `assigned-roadmaps.ts` (`16`)                                                                                                                                         |
| `apps/editor/src/domain/roadmap/` & `roadmaps/components/`   | 3 (3)             | `domain/roadmap/publish-plan.ts` (`38`, `611` LOC), `features/roadmaps/components/roadmap-header.tsx` (`21`, `6/6`), `domain/roadmap/unsynced-changes.ts` (`17`)                                                                                                                                                                                                                      |
| `packages/design-tokens/`                                    | 2 (2)             | `generate.ts` (`39`, `depth 4`, `103` LOC), `themes.ts` (`26`, `100` LOC, `4/4`)                                                                                                                                                                                                                                                                                                      |
| `apps/public-site/scripts/`                                  | 1 (1)             | `csv.ts` (`parseCsv`, `17`, `32` LOC)                                                                                                                                                                                                                                                                                                                                                 |
| `.agents/skills/` scripts                                    | 5 (8)             | `retro/scripts/session-timeline.mjs` (`64` & `20`, `depth 6`, `636` LOC, `6/5`), `ux-prototypes/scripts/check-page.mjs` (`34` & `20`, `7/3`), `css-selectors.mjs` (`31`, `depth 4`), `compact-page.mjs` (`30` & `17`, `depth 4`), `assets/review-chrome.js` (`16`)                                                                                                                    |

### Test and fixture functions exceeding cognitive complexity `15` (7 functions across 6 files)

- `apps/editor/tests/fixtures/sheets/apply-batch-update.ts` (`25`, `17`) and `parse-csv.ts` (`17`) — Sheets E2E fixtures.
- `apps/editor/tests/e2e/api/fixtures/fake-api.ts` (`17`, `25` commits — high-churn E2E fixture).
- `apps/editor/build/react-compiler-coverage.test.ts` (`21`, `depth 4`).
- `apps/editor/src/features/roadmaps/testing/in-memory-roadmap-repository.ts` (`21`, `7` commits) and `apps/editor/src/test/catalogue-syntax.ts` (`21`).

### Top churn × complexity hotspots (production files)

Ranked by `maxCog × commits` (plus noting high-churn wide modules whose single-function complexity stays `≤ 15`):

1. `.agents/skills/retro/scripts/session-timeline.mjs` — `maxCog 64`, `depth 6`, `636` LOC, `6` commits (`5` in 30d).
2. `apps/editor/src/features/roadmaps/editing/use-published-state.ts` — `maxCog 34` (2 functions `> 15`), `447` LOC, `10` commits (`10` in 30d).
3. `.agents/skills/ux-prototypes/scripts/check-page.mjs` — `maxCog 34` (2 functions `> 15`), `352` LOC, `7` commits (`3` in 30d).
4. `apps/editor/src/features/roadmaps/editing/scratch-sync-controller.ts` — `maxCog 55` (4 functions `> 15`), `depth 5`, `2,070` LOC, `4` commits (`4` in 30d; owned by `CHO-116`).
5. `apps/editor/src/features/roadmaps/editing/pending-changes.ts` — `maxCog 32`, `depth 4`, `963` LOC, `6` commits (`6` in 30d).
6. `apps/editor/src/features/roadmaps/editing/details-field.tsx` — `maxCog 29`, `628` LOC, `5` commits (`5` in 30d).
7. `apps/editor/src/infrastructure/roadmaps-api/api-http-client.ts` — `maxCog 23`, `203` LOC, `6` commits (`6` in 30d).
8. `apps/editor/src/features/roadmaps/components/roadmap-header.tsx` — `maxCog 21`, `355` LOC, `6` commits (`6` in 30d).
9. `apps/editor/src/features/roadmaps/editing/use-publish.ts` — `maxCog 17`, `212` LOC, `7` commits (`7` in 30d).
10. `apps/editor/src/infrastructure/roadmaps-api/api-auth-client.ts` (`maxCog 22`, `588` LOC, `5/5`) and `api-roadmap-scratch-repository.ts` (`maxCog 27`, `384` LOC, `4/4`).
11. **High-churn wide files below the `15` ceiling** (candidates for the hotspot architecture review even though they already pass `cog ≤ 15`): `api-roadmap-repository.ts` (`20` commits, `640` LOC, `maxCog 12`), `roadmap-detail-page.tsx` (`13` commits, `509` LOC, `maxCog 11`), `google-sheets-roadmap-repository.ts` (`1,255` LOC, retires in `EPC-028`), `conflict-review-dialog.tsx` (`630` LOC), `conflicts.ts` (`594` LOC).

### Dependency and recurrence check

- `eslint-plugin-sonarjs@4.2.3` (published `2026-11-25`, past the 7-day `minimumReleaseAge` cooldown) declares `peerDependencies: { eslint: "^8.0.0 || ^9.0.0 || ^10.0.0" }` and `dependencies.typescript: ">=5 <6.1.0"`, matching the workspace's ESLint `10.16.0` and TypeScript `~6.0.3`. Its licence is `LGPL-3.0-only` (devDependency only, never bundled). Note for `CHO-052` (TypeScript 7 upgrade): verify `eslint-plugin-sonarjs`'s `typescript` range when upgrading to TS 7.
- Why a standing lint rule earns its keep: without a local gate, high-churn editing and API-client modules repeatedly accumulate nested branches across stories (19 of the 24 violating editor source files were touched in the last 30 days alone), and agents self-correct immediately when ESLint runs in pre-commit and `pnpm lint`.

## Acceptance criteria

### S1: Shared ESLint cognitive-complexity and nesting-depth checks are wired across the workspace

**Given** the workspace's shared ESLint configuration (`eslint.base.ts`), the root config (`eslint.config.ts`), both React app configs (`apps/editor/eslint.config.ts`, `apps/public-site/eslint.config.ts`) and `packages/api-types/eslint.config.ts`
**When** `eslint-plugin-sonarjs` is added as a root `devDependency` (matching `@eslint-react/eslint-plugin` and `eslint-plugin-jsx-a11y-x` per `ADR-016`) and a shared `complexityRules` block is exported from `eslint.base.ts` and applied to all four ESLint entry points
**Then** only `sonarjs/cognitive-complexity` (capped at `15`) and ESLint's built-in `max-depth` (capped at `4`) are enabled as `"error"` (not `sonarjs.configs.recommended` wholesale, avoiding overlap with `typescript-eslint`, `react-hooks` and `@eslint-react`)
**And** generated files (`packages/api-types/src/{,public/}generated/**`, `apps/editor/src/routeTree.gen.ts`) and intentional lint fixtures (`apps/editor/build/fixtures/**`) remain ignored as today
**And** `lefthook.yml` pre-commit hooks and CI's `pnpm lint` (`--max-warnings=0`) enforce both rules automatically without new scripts or duplicate configs.

### S2: All existing TypeScript, React and JS workspace code passes both checks without behaviour change

**Given** every tracked non-generated file linted by `pnpm lint` (production code, tests, fixtures, `packages/design-tokens/`, `apps/public-site/scripts/` and `.agents/skills/` scripts)
**When** the violating functions are refactored into clear, cohesive units (preferring guard clauses, early returns, lookup tables and meaningful domain helpers over shallow single-line fragmentation)
**Then** `pnpm lint` passes with zero errors and zero warnings across the whole workspace
**And** no blanket rule disables are added — any genuinely irreducible parser or state-machine exception (kept to a minimum, e.g. an inline RFC-4180 CSV character loop if retained) carries an explicit inline `eslint-disable-next-line` reason
**And** runtime behaviour, `ADR-002` layer boundaries, React Compiler coverage, `pnpm knip`, `pnpm typecheck`, `pnpm build`, `pnpm format:check`, `pnpm test:docs` and all affected unit/component/E2E tests pass with zero regressions.

### S3: A one-off churn × complexity hotspot review and improvement pass improves structural maintainability

**Given** a fresh measurement at execution time combining function complexity, nesting depth, module size and git commit churn across the workspace (covering both functions that triggered S2 and high-churn wide modules below the `15` ceiling, such as `use-published-state.ts`, `pending-changes.ts`, `api-roadmap-repository.ts`, `roadmap-detail-page.tsx`, `details-field.tsx`, `api-auth-client.ts` and `session-timeline.mjs`)
**When** the top hotspots are evaluated through a deep-modules lens (`.agents/skills/improve-codebase-architecture/SKILL.md`: locality, interface depth, cohesion and avoiding shallow micro-function splits that only game the linter)
**Then** targeted structural improvements are delivered for the highest-ROI hotspots within the agreed execution scope (without duplicating `CHO-116`'s decomposition of `scratch-sync-controller.ts` or over-investing in Sheets-only code scheduled for removal in `EPC-028`)
**And** any broader architectural deepening that exceeds the execution scope is recorded as concrete follow-up backlog chores (or sub-chores if this chore is run as an umbrella) rather than left as an unrecorded PR note.

## Decisions

- **D1** (owner, 2026-12-18, backlog request): choose `eslint-plugin-sonarjs` (`sonarjs/cognitive-complexity` at `15`) + `max-depth` (`4`) over classic McCabe cyclomatic complexity, and pair the lint rollout with a one-off churn × complexity hotspot review and improvement pass.
- **D2** (owner, 2026-12-18, backlog request): leave execution strategy (single delivery, subagents per area, or converting this chore into an umbrella with focused sub-chores per `docs/backlog/_templates/chore.md`) to the owner when scheduling the work.

## Out of scope

- Replacing ESLint with Biome or Oxlint (ESLint hosts our type-checked, layering, design-token, primitive-restyle and React Compiler rules).
- Enabling `sonarjs.configs.recommended` rules beyond `sonarjs/cognitive-complexity`.
- Adding external SaaS quality platforms (SonarCloud, CodeScene, CodeClimate) to CI.
- Re-implementing `CHO-116`'s full decomposition of `scratch-sync-controller.ts` and its 2,409-line test file (coordinate sequencing with `CHO-116` instead of refactoring the same state machine twice).
- Adding `complexipy` or changing `apps/api/pyproject.toml`'s Ruff `C901 ≤ 10` setup, or adding `C901` to root `ruff.toml` (`infra/` and `scripts/container/`), unless the owner folds Python scripts into a follow-up chore during S3's hotspot pass.
- User-facing behaviour, copy, UI or API contract changes.
