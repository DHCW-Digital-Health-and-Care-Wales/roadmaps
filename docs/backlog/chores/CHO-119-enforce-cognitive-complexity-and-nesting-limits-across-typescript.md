# CHO-119: Enforce cognitive complexity and nesting limits across TypeScript and run a hotspot maintainability pass

- **Status**: Proposed — add `sonarjs/cognitive-complexity` and `max-depth` across the workspace's ESLint configs, bring all code into compliance, and run a one-off hotspot improvement pass
- **Type**: Chore + Refactor
- **Area**: Domain + Infrastructure + Features/UI + CI/CD
- **Epic**: standalone
- **Depends on**: none (preferred order is after [CHO-116](CHO-116-decompose-scratch-sync-controller-and-tests.md); if delivered before `CHO-116`, S2's scoped carve-out leaves `scratch-sync-controller.ts` to `CHO-116`)
- **Binding ADRs**: ADR-002, ADR-006, ADR-016
- **Suggested model**: Opus — multi-area behaviour-preserving refactors and architectural hotspot judgement (may be split into an umbrella with per-area sub-chores or parallelised by area when scheduled)
- **Delivered**: _(PR link in merge history)_

## Summary

`apps/api/` enforces McCabe cyclomatic complexity (`C901 ≤ 10`) and active Pylint structural limits (`PLR0911`–`PLR0913`, `PLR0915`, `PLR0917`) via Ruff, with zero `C901` suppressions in `src/roadmaps_api/`. Across the workspace's `1,037` non-generated JS/TS/TSX files, ESLint has no complexity or nesting guardrail, so high-churn editing, API-client and skill-script functions have grown up to cognitive complexity `64` and nesting depth `6`. Done wires `sonarjs/cognitive-complexity` (`15`) and `max-depth` (`4`) via `eslint.base.ts`, brings all linted code into compliance without changing behaviour, and completes a one-off churn × complexity hotspot maintainability pass.

## Measurement

At commit `3f0544c7d` (scanned all `1,037` git-tracked non-generated `.ts`/`.tsx`/`.mjs`/`.js` files — excluding `packages/api-types/src/{,public/}generated/**`, `routeTree.gen.ts` and `apps/editor/build/fixtures/**` — with `eslint-plugin-sonarjs@4.2.3` and ESLint `10.16.0`; file lengths are `wc -l` counts; commit counts use `git log --follow 3f0544c7d -- <path>` from `2026-10-07` and with `--since=2026-11-18T00:00Z`, excluding pure directory-move commits `0f809086b` (`STY-086`) and `f6afeffec` (`STY-088`)):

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

| Cluster                                                      | Files (functions) | Highest hits (`cog`, `wc -l`, `--follow` commits total / since `2026-11-18`)                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------ | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/src/features/roadmaps/editing/` (`CHO-116`)     | 1 (4)             | `scratch-sync-controller.ts` (`55`, `54`, `29`, `24`; `depth 5`; `2,070` LOC; `4/4` commits)                                                                                                                                                                                                                                                                                                                                                                                 |
| `apps/editor/src/features/roadmaps/editing/` (other modules) | 9 (10)            | `use-controller-save.ts` (`39`, `353` LOC, `2/2`), `use-published-state.ts` (`34` & `16`, `446` LOC, `19/9`), `pending-changes.ts` (`32`, `depth 4`, `963` LOC, `24/8`), `details-field.tsx` (`29`, `628` LOC, `6/5`), `use-roadmap-scratch-sync.ts` (`27`, `374` LOC, `1/1`), `use-item-dialog.ts` (`21`, `264` LOC, `10/7`), `editable-item.tsx` (`17`, `384` LOC, `20/8`), `use-publish.ts` (`17`, `211` LOC, `12/6`), `roadmap-publishing.tsx` (`16`, `467` LOC, `13/3`) |
| `apps/editor/src/infrastructure/roadmaps-api/`               | 5 (7)             | `api-roadmap-scratch-repository.ts` (`27`, `383` LOC, `4/4`), `roadmap-scratch-hydration.ts` (`26`, `19`, `17`; `depth 4`; `420` LOC; `1/1`), `api-http-client.ts` (`23`, `202` LOC, `6/6`), `api-auth-client.ts` (`22`, `588` LOC, `5/5`), `publish-snapshot.ts` (`16`, `107` LOC, `1/1`)                                                                                                                                                                                   |
| `apps/editor/src/features/{members,assignments}/`            | 6 (6)             | `manage-member-panel.tsx` (`28`, `422` LOC, `3/3`), `use-member-write.ts` (`26`, `673` LOC, `4/4`), `role-change-warnings.tsx` (`22`, `92` LOC, `2/2`), `use-invitation-controls.tsx` (`20`, `251` LOC, `2/2`), `use-lead-write.ts` (`17`, `341` LOC, `5/5`), `assigned-roadmaps.ts` (`16`, `88` LOC, `2/2`)                                                                                                                                                                 |
| `apps/editor/src/domain/roadmap/` & `roadmaps/components/`   | 3 (3)             | `domain/roadmap/publish-plan.ts` (`38`, `611` LOC, `11/1`), `features/roadmaps/components/roadmap-header.tsx` (`21`, `354` LOC, `9/9`), `domain/roadmap/unsynced-changes.ts` (`17`, `341` LOC, `1/1`)                                                                                                                                                                                                                                                                        |
| `packages/design-tokens/`                                    | 2 (2)             | `generate.ts` (`39`, `depth 4`, `102` LOC, `1/1`), `themes.ts` (`26`, `99` LOC, `4/4`)                                                                                                                                                                                                                                                                                                                                                                                       |
| `apps/public-site/scripts/`                                  | 1 (1)             | `csv.ts` (`parseCsv`, `17`, `31` LOC, `3/2`)                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `.agents/skills/` scripts                                    | 5 (8)             | `retro/scripts/session-timeline.mjs` (`64` & `20`, `depth 6`, `635` LOC, `6/5`), `ux-prototypes/scripts/check-page.mjs` (`34` & `20`, `351` LOC, `7/4`), `css-selectors.mjs` (`31`, `depth 4`, `142` LOC, `1/1`), `compact-page.mjs` (`30` & `17`, `depth 4`, `412` LOC, `1/1`), `assets/review-chrome.js` (`16`, `223` LOC, `1/0`)                                                                                                                                          |

### Test and fixture functions exceeding cognitive complexity `15` (7 functions across 6 files)

- `apps/editor/tests/fixtures/sheets/apply-batch-update.ts` (`25`, `17`) and `parse-csv.ts` (`17`) — Sheets E2E fixtures.
- `apps/editor/tests/e2e/api/fixtures/fake-api.ts` (`17`, `941` LOC, `25` commits — high-churn E2E fixture).
- `apps/editor/build/react-compiler-coverage.test.ts` (`21`, `depth 4`).
- `apps/editor/src/features/roadmaps/testing/in-memory-roadmap-repository.ts` (`21`, `664` LOC, `29` `--follow` commits) and `apps/editor/src/test/catalogue-syntax.ts` (`21`).

### Top churn × complexity hotspots (production files)

Ranked by `maxCog × --follow commits` (excluding pure move commits `0f809086b` and `f6afeffec`), including high-churn files whose per-function complexity sits at or below `15`:

1. `apps/editor/src/features/roadmaps/editing/pending-changes.ts` — score `768` (`maxCog 32`, `depth 4`, `963` LOC, `24` commits, `8` since `2026-11-18`).
2. `apps/editor/src/features/roadmaps/editing/use-published-state.ts` — score `646` (`maxCog 34`, 2 functions `> 15`, `446` LOC, `19` commits, `9` since `2026-11-18`).
3. `apps/editor/src/features/roadmaps/pages/roadmap-detail-page.tsx` — score `484` (`maxCog 11`, below `15`; `509` LOC, `44` commits, `19` since `2026-11-18`).
4. `apps/editor/src/domain/roadmap/publish-plan.ts` — score `418` (`maxCog 38`, `611` LOC, `11` commits, `1` since `2026-11-18`).
5. `.agents/skills/retro/scripts/session-timeline.mjs` — score `384` (`maxCog 64`, 2 functions `> 15`, `depth 6`, `635` LOC, `6` commits, `5` since `2026-11-18`).
6. `apps/editor/src/features/roadmaps/editing/editable-item.tsx` — score `340` (`maxCog 17`, `384` LOC, `20` commits, `8` since `2026-11-18`).
7. `apps/editor/src/infrastructure/google-sheets/google-sheets-roadmap-repository.ts` — score `338` (`maxCog 13`, below `15`; `1,255` LOC, `26` commits, `3` since `2026-11-18`; retires in `EPC-028`).
8. `apps/editor/src/features/roadmaps/editing/edit-form.tsx` — score `285` (`maxCog 15`, on the cap; `489` LOC, `19` commits, `7` since `2026-11-18`).
9. `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts` — score `240` (`maxCog 12`, below `15`; `640` LOC, `20` commits, `20` since `2026-11-18`).
10. `.agents/skills/ux-prototypes/scripts/check-page.mjs` — score `238` (`maxCog 34`, 2 functions `> 15`, `351` LOC, `7` commits, `4` since `2026-11-18`).
11. `apps/editor/src/features/roadmaps/editing/scratch-sync-controller.ts` — score `220` (`maxCog 55`, 4 functions `> 15`, `depth 5`, `2,070` LOC, `4` commits, `4` since `2026-11-18`; owned by `CHO-116`).
12. Next tier (`170`–`210`): `use-item-dialog.ts` (`210`), `roadmap-publishing.tsx` (`208`), `use-publish.ts` (`204`), `roadmap-header.tsx` (`189`), `details-field.tsx` (`174`), plus API infrastructure `api-http-client.ts` (`138`), `api-auth-client.ts` (`110`), `api-roadmap-scratch-repository.ts` (`108`), and wide editing modules `conflict-review-dialog.tsx` (`630` LOC) and `conflicts.ts` (`594` LOC).

### Dependency and recurrence check

- `eslint-plugin-sonarjs@4.2.3` (published `2026-11-25`, past the 7-day `minimumReleaseAge` cooldown) declares `peerDependencies: { eslint: "^8.0.0 || ^9.0.0 || ^10.0.0" }` and a regular dependency `typescript: ">=5 <6.1.0"`, matching the workspace's ESLint `10.16.0` and TypeScript `~6.0.3`. Its licence is `LGPL-3.0-only` (devDependency only, never bundled). Because `CHO-119` has not installed the plugin yet, its delivery PR should check whether `CHO-052` is still live and update `CHO-052` if `eslint-plugin-sonarjs` still constrains TypeScript 7 adoption.
- Why a standing lint rule earns its keep: without a local gate, high-churn editing and API-client modules repeatedly accumulate nested branches across stories (all 24 violating editor source files have substantive commits since `2026-11-18`, 23 since the `2026-11-22` workspace move), and agents self-correct immediately when ESLint runs in pre-commit and `pnpm lint`.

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
**And** no blanket rule disables are added — any genuinely irreducible parser or state-machine exception (kept to a minimum, e.g. an inline RFC-4180 CSV character loop if retained) carries an explicit inline `eslint-disable-next-line` reason; the one sequencing carve-out is that if `CHO-119` delivers before `CHO-116`, the existing violating functions in `apps/editor/src/features/roadmaps/editing/scratch-sync-controller.ts` alone may carry scoped `eslint-disable-next-line` comments citing `CHO-116` so `CHO-116` removes them during its decomposition rather than refactoring that state machine twice
**And** runtime behaviour, `ADR-002` layer boundaries, React Compiler coverage, `pnpm knip`, `pnpm typecheck`, `pnpm build`, `pnpm format:check`, `pnpm test:docs` and all affected unit/component/E2E tests pass with zero regressions.

### S3: A one-off churn × complexity hotspot review and improvement pass improves structural maintainability

**Given** a fresh measurement at execution time using `git log --follow` (excluding pure directory moves such as `0f809086b` and `f6afeffec`) to combine function complexity, nesting depth, module size and git commit churn across the workspace (covering both functions that triggered S2 and high-churn wide modules at or below the `15` ceiling, such as `pending-changes.ts`, `use-published-state.ts`, `roadmap-detail-page.tsx`, `publish-plan.ts`, `editable-item.tsx`, `edit-form.tsx`, `api-roadmap-repository.ts`, `details-field.tsx`, `api-auth-client.ts` and `session-timeline.mjs`)
**When** the top hotspots are evaluated through a deep-modules lens (`.agents/skills/improve-codebase-architecture/SKILL.md`: locality, interface depth, cohesion and avoiding shallow micro-function splits that only game the linter)
**Then** targeted structural improvements are delivered for the highest-ROI hotspots within the agreed execution scope (without duplicating `CHO-116`'s decomposition of `scratch-sync-controller.ts` or over-investing in Sheets-only code scheduled for removal in `EPC-028`)
**And** any broader architectural deepening that exceeds the execution scope is recorded as concrete follow-up backlog chores (or sub-chores if this chore is run as an umbrella) rather than left as an unrecorded PR note.

## Decisions

- **D1** (owner, 2026-12-18, backlog request): choose `eslint-plugin-sonarjs` (`sonarjs/cognitive-complexity` at `15`) + `max-depth` (`4`) over classic McCabe cyclomatic complexity, and pair the lint rollout with a one-off churn × complexity hotspot review and improvement pass.
- **D2** (owner, 2026-12-18, backlog request): leave execution strategy (single delivery, subagents per area, or converting this chore into an umbrella with focused sub-chores per `docs/backlog/_templates/chore.md`) to the owner when scheduling the work.
- **D3** (agent, 2026-12-18, PR review): keep `Depends on: none` so the owner can schedule `CHO-119` in either order relative to `CHO-116`; record the scoped `scratch-sync-controller.ts` `CHO-116` disable carve-out in S2 and mirror the mutual constraint in `CHO-116` (`D2`).

## Out of scope

- Replacing ESLint with Biome or Oxlint (ESLint hosts our type-checked, layering, design-token, primitive-restyle and React Compiler rules).
- Enabling `sonarjs.configs.recommended` rules beyond `sonarjs/cognitive-complexity`.
- Adding external SaaS quality platforms (SonarCloud, CodeScene, CodeClimate) to CI.
- Re-implementing `CHO-116`'s full decomposition of `scratch-sync-controller.ts` and its `3,341`-line test file (coordinate sequencing with `CHO-116` per `D3` instead of refactoring the same state machine twice).
- Adding `complexipy` or changing `apps/api/pyproject.toml`'s Ruff `C901 ≤ 10` setup, or adding `C901` to root `ruff.toml` (`infra/` and `scripts/container/`), unless the owner folds Python scripts into a follow-up chore during S3's hotspot pass.
- User-facing behaviour, copy, UI or API contract changes.
