# CHO-135: Enforce a duplicate-code ratchet across ESLint and CI

- **Status**: Proposed — owner-agreed tooling-only chore: add three intra-file `sonarjs` ESLint rules and a `jscpd` production clone baseline ratchet in CI
- **Type**: Chore
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-016
- **Suggested model**: Sonnet — bounded ESLint, `jscpd` baseline and CI wiring with observed gate checks
- **Delivered**: _(PR link in merge history)_

## Summary

The workspace enforces formatting, complexity, layering and unused-code checks, but has no automated guard against copy-pasted logic across TypeScript, Python, Terraform or Bash. A baseline probe shows production duplication is currently very low, so now is the cheapest time to lock in a preventive ratchet before drift accumulates. Done enables three low-noise intra-file ESLint duplication rules with zero suppressions and wires a polyglot production-only clone baseline gate into CI and the local verification gate. Existing clones are baselined rather than refactored, leaving all runtime behaviour unchanged.

## Measurement

At commit `bb37bbf7f` (same code tree as `7421ec2d6`, after `CHO-128`), probed all `1,209` tracked non-generated JS/TS/TSX files with already-installed `eslint-plugin-sonarjs@4.2.3` and all production code across the `7` formats present (`typescript`, `tsx`, `javascript`, `python`, `bash`, `hcl`, `css`; `jsx` also configured with `0` files) with `jscpd@5.4.4`:

| Area / check                                                                                                                            | Measurement                                                                                                                                                                                                                          | Verdict                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `eslint-plugin-sonarjs` (`no-identical-functions`, `no-duplicated-branches`, `no-all-duplicated-branches`)                              | `0` production hits, `0` non-Sheets test hits, `7` retiring-Sheets test hits (`google-sheets-roadmap-repository.test.ts`: `5`, `tests/e2e/editing.spec.ts`: `1`, `publish-plan.test.ts`: `1`)                                        | Enable all three as `"error"` via `complexityRules`; cover `publish-plan.test.ts` under the existing `EPC-028` ignore block (zero suppressions)         |
| `jscpd@5.4.4` prod `60T / 9L` (`mild`, `--cross-formats js-ts`, excluding tests/generated/locales/migrations/lockfiles/retiring Sheets) | `775` files, `110,717` lines, `548,118` tokens: **`14` clones** (`209` dup lines, **`0.19%`**; `7` TSX, `5` Python, `2` TS, `0` Bash/HCL/CSS/JS), `~120 ms`                                                                          | Recommended standing CI ratchet with committed `version: 2` `.jscpd-baseline.json` (`failOnNewClones: 0`)                                               |
| `jscpd@5.4.4` prod `70T / 10L` (reference)                                                                                              | `754` files: `7` clones (`127` lines, `0.12%`), `~130 ms`                                                                                                                                                                            | Slightly coarser; `60T / 9L` keeps high signal while catching 9–15 line copy-pasted handlers/components                                                 |
| `jscpd@5.4.4` prod `50T / 8L` (reference)                                                                                               | `794` files: `38` clones (`470` lines, `0.42%`), `~130 ms`                                                                                                                                                                           | Starts flagging import headers, Playwright configs and smaller SQLAlchemy declarations                                                                  |
| `jscpd@5.4.4` prod `50T / 8L` + `--similarity=0.85` / `--ignore-identifiers=consistent`                                                 | `+13` AST-similar thin wrappers (`purge/*.py`, React context `use*` guards); `189` Type-2 hits (`2.18%`) on CSS tokens, SQLAlchemy/Pydantic fields and query hooks                                                                   | Leave off — false-positive cost outweighs benefit                                                                                                       |
| `jscpd@5.4.4` prod + tests `70T / 10L` (reference)                                                                                      | `1,266` files (`267,727` lines): `145` clones (`0.82%`), `138` of which are test-to-test                                                                                                                                             | Exclude tests — avoids brittle over-abstracted test helpers (`docs/operations/testing-standards.md`)                                                    |
| `jscpd@5.4.4` dependency & fingerprint check                                                                                            | MIT licence, published `2026-12-17 17:17 UTC` (clears 7-day `minimumReleaseAge` `2026-12-24 17:18 UTC`), `0` regular deps, `0` install scripts, `0` audit advisories, `8` platform `optionalDependencies`; `version: 2` token hashes | Require `^5.4.4` (`5.4.3`'s `version: 1` source-text hashes fail on comment or indentation edits inside an accepted clone; owner approved `D4` exclude) |

### Baselined production clones at `60T / 9L` (`bb37bbf7f`, `14` total)

- **Editor API publication dialog/notice shells (`3`):** `publish-version-dialog.tsx` ↔ `unpublish-roadmap-dialog.tsx` (`96T`), `publish-version-notice.tsx` ↔ `unpublish-roadmap-notice.tsx` (`94T`), `publish-snapshot-notice.tsx` ↔ `unpublish-roadmap-notice.tsx` (`60T`).
- **Retiring Sheets-era publish pairs (`2`):** `publish-snapshot-notice.tsx` ↔ `published-state-notice.tsx` (`99T`), `publish-snapshot-dialog.tsx` ↔ `published-state-dialog.tsx` (`73T`).
- **API DTO mappers & ORM model columns (`5`):** `roadmap_snapshot.py` ↔ `services/roadmaps.py` (`90T`), `routes/roadmap_snapshots.py` ↔ `routes/roadmaps.py` (`79T` and `74T`) — intentionally decoupled (`import-linter` isolates `roadmap_snapshot`) — plus two SQLAlchemy column blocks in `apps/api/src/roadmaps_api/models.py` (`68T`, `61T`).
- **Cross-app language storage (`1`):** `apps/editor/src/i18n/language-preference.ts` ↔ `apps/public-site/src/i18n/language-preference.ts` (`82T`) — two independent apps (`ADR-016`).
- **Other small pairs (`3`):** `details-outline-editor.tsx` ↔ `tags-editor-sections.tsx` (`69T`), `member-outcome-notice.tsx` ↔ `family-outcome-notice.tsx` (`67T`), `eslint.config.ts` ↔ `packages/api-types/eslint.config.ts` (`63T`).

### Why a standing ratchet earns its keep

Without a mechanical check, duplicated JSX shells, error-handling blocks and helper functions accumulate silently across feature PRs and only surface ad hoc in `quality-review`. Wiring the three `sonarjs` rules gives instant pre-commit feedback on intra-file copy-paste and duplicated branches for zero dependency cost, while a token-fingerprint `jscpd` baseline catches cross-file copy-paste across TypeScript, Python, Terraform and Bash in `~120 ms` without penalising existing intentional boundaries.

## Acceptance criteria

### S1: Three intra-file `sonarjs` duplication rules are enforced across all four ESLint configs and guarded

**Given** `eslint.base.ts`, root `eslint.config.ts`, `apps/editor/eslint.config.ts`, `apps/public-site/eslint.config.ts`, `packages/api-types/eslint.config.ts` and `apps/editor/build/lint-exceptions.test.ts`
**When** `sonarjs/no-identical-functions`, `sonarjs/no-duplicated-branches` and `sonarjs/no-all-duplicated-branches` are added as `"error"` to `complexityRules` in `eslint.base.ts` (updating its JSDoc so it stays accurate, keeping `sonarjs/no-duplicate-string` and `sonarjs.configs.recommended` off) and `src/domain/roadmap/publish-plan.test.ts` is added beside `publish-plan.ts` in `apps/editor/eslint.config.ts`'s temporary `EPC-028` `retiringSheetsComplexityIgnores` list
**Then** `pnpm lint` (`--max-warnings=0`) and `lefthook.yml` staged-file runs pass across all four configs with zero new ESLint bulk-suppression entries (without adding to `apps/editor/eslint-suppressions.json` or creating any new `eslint-suppressions.json`)
**And** `apps/editor/build/lint-exceptions.test.ts` guards inline disables of all three rules (including cases in its directive-recognition test) with zero new entries in `ALLOWED`
**And** root Vitest coverage (`build/complexity-rules.test.ts`) proves `complexityRules` rejects identical functions, duplicated `if`/`else` branches and all-duplicated branches while passing compliant code across `.ts`, `.tsx`, `.js` and `.mjs`.

### S2: Workspace-wide `jscpd` production clone ratchet runs in CI's `Repository` job and `pnpm verify:gate`

**Given** root `package.json`, `pnpm-workspace.yaml`, `.github/workflows/ci.yml`, `scripts/ci/verify-gate.sh` and `scripts/ci/classify-changes.sh`
**When** `jscpd` (`^5.4.4`, with the owner-approved `D4` temporary `minimumReleaseAgeExclude` entries in `pnpm-workspace.yaml` if delivered before `2026-12-24 17:18 UTC`, and zero audit advisories or install scripts) is added as a root `devDependency` (`ADR-016`), `.jscpd.json` and Prettier-formatted `version: 2` `.jscpd-baseline.json` are committed per `D3`, and `pnpm repo:duplication` (plus a baseline-refresh script such as `pnpm repo:duplication:update`) is wired into CI's `Repository` job and `scripts/ci/verify-gate.sh`'s `repository` stage
**Then** `pnpm repo:duplication` scans production code across the workspace's languages while excluding build outputs, generated code, shadcn primitives, lint fixtures, Alembic migrations, i18n catalogues, Terraform lockfiles, docs/fixtures, test/E2E paths and retiring `EPC-028` Google Sheets paths, and fails closed if zero files match or any new clone absent from `.jscpd-baseline.json` is introduced
**And** `scripts/ci/classify-changes.sh` (with matching cases in `scripts/ci/classify-changes.test.ts`) treats `.jscpd.json` and `.jscpd-baseline.json` as `Repository`-only paths so pruning baseline fingerprints never triggers unrelated app, image or infrastructure jobs, while `scripts/ci/verify-gate.test.ts` stays green
**And** `lefthook.yml` is unchanged (cross-file scanning stays out of pre-commit)
**And** Delivery's Scenario evidence records observed runs proving: (1) `pnpm repo:duplication` exits `0` on the clean branch with non-zero analysed files across the workspace's formats and a `version: 2` `.jscpd-baseline.json`; (2) planting a new `≥60`-token / `≥9`-line duplicate across two production files exits `1` reporting `1` new clone; and (3) adding a comment or reindenting inside an already-baselined clone still exits `0` (reverted after observation).

### S3: `EPC-028` retirement contract and workspace verification stay consistent

**Given** [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md) step 4 and the workspace's standing checks
**When** `EPC-028` step 4 is updated to also track removing `publish-plan.test.ts` from `retiringSheetsComplexityIgnores`, removing the retiring-Sheets ignore entries from `.jscpd.json`, and pruning obsolete fingerprints from `.jscpd-baseline.json` at Sheets retirement
**Then** `pnpm format:check`, `pnpm knip`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm repo:duplication`, `pnpm test:docs`, `scripts/ci/actionlint.sh` and `zizmor` (`--persona auditor`) pass with zero errors or warnings.

## Decisions

- **D1** (owner, 2026-12-19, duplicate-code probe): adopt both layers — the three intra-file `eslint-plugin-sonarjs` rules (skipping noisy `sonarjs/no-duplicate-string`) and a `jscpd` v5 production clone baseline ratchet in CI `Repository` and `pnpm verify:gate` — over ESLint-only or deferring.
- **D2** (owner, 2026-12-19, duplicate-code probe): keep `CHO-135` strictly tooling-only at `60T / 9L` (`mild` mode) on production code only, baselining the existing clones (including the API publication dialog/notice shells) in `.jscpd-baseline.json` rather than refactoring existing code.
- **D3** (agent, 2026-12-19): configure `.jscpd.json` with `mode: "mild"`, `minTokens: 60`, `minLines: 9`, `format: ["typescript", "tsx", "javascript", "jsx", "python", "bash", "hcl", "css"]`, `crossFormats: ["js-ts"]`, `gitignore: true`, `failOnEmpty: true`, `noTips: true`, `baseline: ".jscpd-baseline.json"` and `failOnNewClones: 0`, ignoring build outputs, `packages/api-types/src/generated/**`, `packages/api-types/src/public/generated/**`, `apps/editor/src/routeTree.gen.ts`, `packages/design-tokens/tokens.css`, `apps/editor/src/components/ui/**`, `apps/editor/build/fixtures/**`, `apps/api/src/roadmaps_api/migrations/versions/**`, `**/src/i18n/locales/**`, `**/.terraform.lock.hcl`, `docs/**`, `fixtures/**`, test/E2E globs (`**/*.test.*`, `**/*.spec.*`, `**/tests/**`, `**/test/**`, `**/testing/**`, `**/e2e/**`, `apps/api/tests/**`, `infra/tests/**`, `infra/**/tests/**`), and the retiring `EPC-028` Sheets paths matching `retiringSheetsComplexityIgnores` across both React apps. Chose a committed `.jscpd-baseline.json` over `--baseline-from-ref origin/main` (keeps CI's shallow checkout, works offline in `pnpm verify:gate` and on pushes to `main`) and over a percentage threshold (which new code dilutes and clean deletions break); left tests, Type-2 `--ignore-identifiers` and AST `--similarity` off due to high false-positive rates in the probe.
- **D4** (owner, 2026-12-19, review triage): require `jscpd@^5.4.4` (whose `version: 2` token-based baseline fingerprints fix `5.4.3`'s source-text fingerprint churn on comments and indentation) and approve a temporary `minimumReleaseAgeExclude` entry in `pnpm-workspace.yaml` for `jscpd@5.4.4` and its 8 platform `optionalDependencies` (`jscpd-{darwin,linux,windows}-*@5.4.4`), with a comment to remove after `2026-12-24 17:18 UTC` (matching `STY-200 D4`).

## Out of scope

- Refactoring any baselined production clone (including API publication dialog/notice shells, API DTO mappers isolated by `import-linter`, cross-app `language-preference.ts`, or modules owned by [CHO-119](CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) sub-chores or retiring `EPC-028` Sheets code).
- Enabling `sonarjs/no-duplicate-string`, `sonarjs.configs.recommended`, `jscpd` test scanning, Type-2 `--ignore-identifiers`, AST `--similarity`, or `jscpd`'s dead-code, semantic or complexity modes.
- Adding `jscpd` to `lefthook.yml` pre-commit hooks.
