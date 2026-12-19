# CHO-121: Wire shared ESLint cognitive-complexity and nesting rules with native bulk suppressions and exception guard

- **Status**: Done — wired `complexityRules` across all four ESLint configs with `EPC-028` Sheets ignores, committed root and editor `eslint-suppressions.json` baselines, guarded inline disables in `apps/editor`, and updated `CHO-052`
- **Type**: Chore
- **Area**: CI/CD
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-006, ADR-016
- **Suggested model**: Sonnet — bounded ESLint configuration, bulk-suppression baseline, exception-guard test and `CHO-052` documentation update
- **Delivered**: _(PR link in merge history)_

## Summary

`CHO-119` rolls out `sonarjs/cognitive-complexity` (≤ `15`) and `max-depth` (≤ `4`) across all non-Sheets TypeScript and JS files in the workspace. Without an immediate ratchet, feature work adds new complexity violations (`+9` editor hits landed in PRs `#697`–`#704` alone). Done wires `complexityRules` from `eslint.base.ts` across all four ESLint entry points, excludes retiring Google Sheets-only files with an `EPC-028` comment, commits ESLint 10 native `eslint-suppressions.json` baselines only in root and `apps/editor/` (`apps/public-site/` and `packages/api-types/` pass with zero suppressions), guards inline disables in `apps/editor/build/lint-exceptions.test.ts`, and updates `CHO-052`.

## Measurement

At commit `3ac112410`:

| Area                      | Measurement                                                                                                                                                                                | Verdict                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Root (`eslint.config.ts`) | `10` hits (`cog > 15`) + `3` `depth > 4` across `7` files (`packages/design-tokens/` 2, `.agents/skills/` 5)                                                                               | Commit temporary root `eslint-suppressions.json` (cleared by `CHO-096`)                  |
| `apps/editor/`            | `38` non-Sheets hits across `35` files (`4` editor Sheets-era violating files excluded under `EPC-028`)                                                                                    | Commit temporary `apps/editor/eslint-suppressions.json` (cleared by `CHO-122`–`CHO-133`) |
| `apps/public-site/`       | `0` non-Sheets hits (`scripts/csv.ts` excluded as Sheets-only under `EPC-028`)                                                                                                             | Enforced immediately with no `eslint-suppressions.json`                                  |
| `packages/api-types/`     | `0` hits                                                                                                                                                                                   | Enforced immediately with no `eslint-suppressions.json`                                  |
| Dependency footprint      | `eslint-plugin-sonarjs@4.2.3`: `8` new lockfile packages, `0` audit advisories, all past 7-day `minimumReleaseAge`, `+121 ms` across `1,169` files, regular dep `typescript: ">=5 <6.1.0"` | Install in root `package.json`; add duplicate-TS-install note to `CHO-052`               |

## Acceptance criteria

### S1: Shared `complexityRules` are wired across all four ESLint configs with `EPC-028` Sheets exclusions

**Given** `eslint.base.ts`, `eslint.config.ts`, `apps/editor/eslint.config.ts`, `apps/public-site/eslint.config.ts` and `packages/api-types/eslint.config.ts`
**When** `eslint-plugin-sonarjs` (`^4.2.3`) is installed as a root `devDependency` (`ADR-016`) and `complexityRules` is exported from `eslint.base.ts` (included by `reactAppConfig` and spread in root and `packages/api-types` configs)
**Then** only `sonarjs/cognitive-complexity` (`["error", 15]`) and `max-depth` (`["error", 4]`) are enabled (not `sonarjs.configs.recommended`) across `.ts`, `.tsx`, `.js` and `.mjs` files linted by each config
**And** retiring Google Sheets-only and Sheets-publish paths carry an explicit `EPC-028` ignore on `complexityRules` (not in `eslint-suppressions.json`, with removal tracked in [EPC-028](../../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md) step 4): `apps/public-site/scripts/{csv,parse-roadmap,sheet-lists,sheet-roadmaps}*.ts`, `apps/editor/src/infrastructure/google-sheets/**`, `apps/editor/src/infrastructure/google-identity/**`, `apps/editor/src/domain/roadmap/publish-plan.ts`, `apps/editor/src/domain/roadmap/published-state.ts`, `apps/editor/src/features/roadmaps/editing/use-published-state.ts`, `apps/editor/tests/fixtures/sheets/**`, `apps/editor/tests/e2e/*.spec.ts`, `apps/editor/tests/e2e/fixtures/fake-gis.ts` and `apps/editor/tests/e2e/fixtures/fake-sheets.ts` (`in-memory-roadmap-repository.ts` stays linted)
**And** a focused Vitest unit test (`build/complexity-rules.test.ts`, matching `build/no-fixed-pause.test.ts`) proves `complexityRules` rejects `cog > 15` and `depth > 4` and passes compliant functions.

### S2: Native ESLint 10 bulk suppressions establish an immediate per-file, per-rule ratchet

**Given** ESLint 10's built-in `--suppress-rule` / `--prune-suppressions` support
**When** `eslint-suppressions.json` is generated (and Prettier-formatted) only at the repository root (`7` files) and `apps/editor/` (`35` non-Sheets files)
**Then** `pnpm lint` (`--max-warnings=0`), `pnpm format:check`, `pnpm knip`, `pnpm typecheck` and `pnpm test:docs` pass with zero errors and zero warnings
**And** no `eslint-suppressions.json` is created in `apps/public-site/` or `packages/api-types/`
**And** `lefthook.yml` partial `{staged_files}` ESLint runs pass on clean files and reject any violation in a clean file or any increase in per-file, per-rule violation count in an already-baselined file (recording the count-based suppression behaviour, including count-increase rejection, in Delivery's observed run).

### S3: Inline complexity disables are mechanically guarded in `apps/editor` and `CHO-052` is updated

**Given** `apps/editor/build/lint-exceptions.test.ts` and live [CHO-052](../../chores/CHO-052-upgrade-typescript-to-7-and-remove-dependabot-ignore.md)
**When** `sonarjs/cognitive-complexity` and `max-depth` are added to `GUARDED_RULES` (with matching cases in the directive-recognition test and zero new entries in `ALLOWED`) and `CHO-052` is updated
**Then** `apps/editor/build/lint-exceptions.test.ts` passes with zero allowed complexity/nesting exceptions
**And** `CHO-052` notes that `eslint-plugin-sonarjs` declares `typescript: ">=5 <6.1.0"` as a regular dependency (causing a duplicate TypeScript install under TS 7 rather than a hard peer block, since cognitive complexity is AST-only).

## Decisions

- Inherits [CHO-119](../../chores/CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D1, D4, D5 and D7 (owner, 2026-12-19, grilling).

## Out of scope

- Refactoring any violating function (handled by `CHO-096` and `CHO-122`–`CHO-133`).
- Enabling any `eslint-plugin-sonarjs` rule other than `sonarjs/cognitive-complexity`.
- Adding complexity checks to root `ruff.toml` (`CHO-119` D9).

## Delivery

### Departures

None. `complexityRules` is exported as a single `Linter.Config` object (matching `noFixedPausesInTests` in `eslint.base.ts`), passed directly into root `eslint.config.ts`, `packages/api-types/eslint.config.ts`, and `reactAppConfig` (which accepts the temporary `EPC-028`-only `retiringSheetsComplexityIgnores` option for app-relative Google Sheets exclusions).

### Contract for dependents

- `eslint.base.ts` exports `complexityRules: Linter.Config` enabling only `sonarjs/cognitive-complexity: ["error", 15]` and `max-depth: ["error", 4]` across `**/*.{ts,tsx,js,mjs}`, and `reactAppConfig` accepts `retiringSheetsComplexityIgnores?: string[]` (temporary `EPC-028` Sheets paths only; non-Sheets exceptions follow `CHO-119` D7).
- Temporary native ESLint 10 bulk suppression files sit at `eslint-suppressions.json` (`7` files: `10` `sonarjs/cognitive-complexity`, `3` `max-depth`) and `apps/editor/eslint-suppressions.json` (`35` non-Sheets files: `38` `sonarjs/cognitive-complexity`, `0` `max-depth`). Neither `apps/public-site/` nor `packages/api-types/` has a suppressions file.
- `CHO-096` clears and deletes root `eslint-suppressions.json`; `CHO-122`–`CHO-132` prune each resolved file from `apps/editor/eslint-suppressions.json` (`--prune-suppressions`, Prettier-formatted); `CHO-133` deletes `apps/editor/eslint-suppressions.json`.
- `EPC-028` step 4 removes `retiringSheetsComplexityIgnores` from `eslint.base.ts`, `apps/editor/eslint.config.ts` and `apps/public-site/eslint.config.ts` (and deletes or reworks `publish-plan.ts` and `published-state.ts`).
- `apps/editor/build/lint-exceptions.test.ts` guards `sonarjs/cognitive-complexity` and `max-depth` across `src/`, `tests/`, `build/`, `public/` and editor-root modules with zero entries in `ALLOWED`; any deliberate exception per `CHO-119` D7 must be added to `ALLOWED` with an inline `-- reason`.
- Interface-change candidates logged: none.

### Scenario evidence

- [x] S1 — Shared `complexityRules` wired across all four ESLint configs with `EPC-028` Sheets exclusions and unit test.
- [x] S2 — Native ESLint 10 bulk suppressions committed only in root and `apps/editor/`, with `lefthook.yml` partial-run ratchet observed.
- [x] S3 — Inline complexity/nesting disables guarded in `apps/editor/build/lint-exceptions.test.ts` and `CHO-052` updated.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `build/complexity-rules.test.ts` (`8` tests: rejects `cog > 15` and `depth > 4`, allows `cog = 15` and `depth = 4`, and covers `.ts`/`.tsx`/`.js`/`.mjs` so extension coverage holds after `CHO-096`/`CHO-133` delete the temporary bulk suppressions). Real `pnpm lint` across all four configs proves only the two rules run (no `sonarjs.configs.recommended` rules) and observed initial un-suppressed hits: root `13` (`7` files), editor `38` (`35` non-Sheets files, keeping `in-memory-roadmap-repository.ts` linted), public-site `0` (`scripts/csv.ts` ignored under `EPC-028`), api-types `0`.                                                                                                                                                                                                                                                                                               |
| S2       | Committed Prettier-formatted `eslint-suppressions.json` (`7` files) and `apps/editor/eslint-suppressions.json` (`35` files); none in `apps/public-site/` or `packages/api-types/`. Observed `lefthook.yml` partial `{staged_files}` runs (`node_modules/.bin/eslint --max-warnings=0 --no-warn-ignored …`): (1) clean, unchanged baselined, and `EPC-028`-ignored files exited `0` across all four configs; (2) planting a `cog = 16` function in clean files (`scripts/worktree/dev-ports.ts`, `src/domain/roadmap/calendar-date.ts`) exited `1` with `1` error; (3) adding a second `cog = 16` function to already-baselined files (`packages/design-tokens/themes.ts`, `src/domain/roadmap/unsynced-changes.ts`, baseline `count: 1` → `2`) exited `1` with ESLint 10 unsuppressing both occurrences (`2` errors), confirming count-based per-file, per-rule suppression rejects any count increase. |
| S3       | `apps/editor/build/lint-exceptions.test.ts` (`4` tests, including `recognises every way to switch a rule off` covering `sonarjs/cognitive-complexity` and `max-depth`, with `ALLOWED` unchanged); `docs/backlog/chores/CHO-052-upgrade-typescript-to-7-and-remove-dependabot-ignore.md` updated with `eslint-plugin-sonarjs@4.2.3`'s regular `typescript: ">=5 <6.1.0"` dependency note.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
