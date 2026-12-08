# CHO-088: Build and editor lint tests assert invariants without config copies or duplicate ESLint boots

- **Status**: Done — 2026-12-08; `build/` tests assert invariants in place of
  `lefthook.yml` job names and verbatim `ci.yml` strings, `api-types-lint.test.ts` merged
  into `layering-lint.test.ts`, and the lint fixtures and tables trimmed to distinct rules
  and branches
- **Type**: Chore + Refactor
- **Area**: CI/CD + Infrastructure (tests only)
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-006, ADR-010, ADR-017
- **Suggested model**: Sonnet — trims `build/` config copies and merges `apps/editor/build/api-types-lint.test.ts` into `layering-lint.test.ts`
- **Delivered**: _(PR link in merge history)_

## Summary

Root `build/` and `apps/editor/build/` tests carry ~570–680 lines of static config copies, trivial test-helper self-tests, third-party lint over-probing, and a redundant second full `ESLint` instance boot (`apps/editor/build/api-types-lint.test.ts` for a 19-line regex wired into the exact rules `layering-lint.test.ts` already tests). Done looks like: `build/` asserts invariants rather than `lefthook.yml` job names or verbatim YAML strings, `api-types-lint.test.ts` is merged into `layering-lint.test.ts`, and `design-token-lint/feature.tsx` holds one probe per distinct rule and custom spelling.

## Measurement

At commit `89fa8d21`:

| Area                                                                                                                         | Measurement                                                                                                                                                                                                                                                                                                        | Verdict                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `build/{git-hooks,ci-workflow,agent-guides,markdown-links}.test.ts`                                                          | 1,154 lines; `lefthook.yml` exact job-name copy (`git-hooks.test.ts:89–151`), exact `step.run` & verbatim Trivy `if:` copy (`ci-workflow.test.ts:117–124,188–199`), 17-row `selectGuides` & inline helper self-tests (`agent-guides.test.ts:228–402`), duplicate slugger rows (`markdown-links.test.ts:238–261`)   | Slim ~250–300L while keeping all live repo/security/ruleset invariants                                                                                                                         |
| `apps/editor/build/{api-types-lint,layering-lint,aria-snapshot-literals}.test.ts` + `fixtures/design-token-lint/feature.tsx` | 740 lines; `api-types-lint.test.ts` (145L) boots a 2nd full ESLint instance for a 19L regex; `feature.tsx` (199L) over-probes third-party `better-tailwindcss` and single regexes; `layering-lint.test.ts` (238L) over-probes ESLint built-ins; `aria-snapshot-literals.test.ts:74–114` repeats identical branches | Delete `api-types-lint.test.ts` and merge ~25L into `layering-lint.test.ts`; slim `layering-lint.test.ts` (~60L), `feature.tsx` (~100–120L) and `aria-snapshot-literals.test.ts:74–114` (~30L) |

## Acceptance criteria

### S1: Root `build/` tests assert invariants without config copies

**Given** `build/{git-hooks,ci-workflow,agent-guides,markdown-links}.test.ts`
**When** the chore is delivered
**Then** `build/git-hooks.test.ts` drops the `lefthook.yml` job-name assertion while keeping `postinstall` hook installation; `build/ci-workflow.test.ts` drops exact `step.run` strings and asserts Trivy `if:` invariants rather than verbatim equality; and `build/agent-guides.test.ts` and `build/markdown-links.test.ts` keep all live repo scans with trimmed helper tables.

### S2: Editor build lint tests share one ESLint boot and probe distinct rules

**Given** `apps/editor/build/`
**When** the chore is delivered
**Then** `apps/editor/build/api-types-lint.test.ts` is deleted with its distinct `restrictedImports` block and custom regex probes merged into `layering-lint.test.ts`; `layering-lint.test.ts` trims built-in ESLint over-probing; `fixtures/design-token-lint/feature.tsx` is slimmed to distinct rules and custom spellings; and `aria-snapshot-literals.test.ts:74–114` is trimmed to distinct parser branches.

### S3: No live security, deploy or contract invariant is lost

**Given** `pnpm repo:test`, `pnpm editor:test`, `pnpm knip`, and `pnpm test:docs`
**When** the chore is delivered
**Then** every check passes and `build/{api-compose,public-identifiers,infra-step-images,locksteps,no-fixed-pause,backlog-status}.test.ts`, `apps/editor/build/{lint-exceptions,e2e-lint,resolve-base-path,resolve-build-version}.test.ts`, and `packages/api-types/scripts/contract.test.ts` remain intact.

## Decisions

- **D1** (owner, 2026-12-08, `$refine-sizing`): split from `CHO-081` so build/lint tests deliver independently of root skill and shell scripts.

## Out of scope

- Skill-script and local-script tests (`CHO-081`) or `apps/api/tests/test_api_script.py` (`CHO-083`).
- Changing ESLint rules, `lefthook.yml`, `.github/workflows/ci.yml`, or `packages/api-types/scripts/contract.test.ts`.

## Delivery

### Departures

- **Measurement's line targets** (agent): S1's four files go from 1,154 to 1,074 lines
  (−80, against ~250–300) and S2's from 740 to 597 (−143). Each row or probe left is a
  distinct branch of the helper or rule it tests, a spelling of a pattern the repository
  wrote itself, or a live scan S1 keeps. The `agent-guides.test.ts` helper self-tests
  keep one case per branch (missing, modified and orphan shim; each invocation-policy
  mismatch), since without them a guard that silently returns nothing would pass its
  live scan. Review restored the probes whose removal left part of a rule of ours
  unguarded: `XMLHttpRequest`, the `google` global in `src/test/`, a `.spec` file under
  `src/routes/`, and in the design-token fixture `tracking-*`, `bg-radial` and
  `bg-conic` gradients, `…Variants({ class })`, a side's border colour and the
  `--app-dark-*` primitive.
- **Trivy `if:` held as a closed set of terms** (agent, from review): rather than
  verbatim, `ci-workflow.test.ts` requires exactly `!cancelled()`, the push exclusion,
  the `image-deps` term and one `steps.<id>.outcome == 'success'` per `docker build`
  step before the scan, so any further term (`success()`, an event or actor) fails as
  well as a dropped one. It also holds that each output of the changes job forwards the
  classifier's answer of the same name, in place of the old copy of the `image-deps`
  line, and that each build before the scan runs unconditionally, so its success term
  never skips the scan by the build skipping. The scan step's own command is still held
  only by naming the script, as at the base: `DEF-061` records that gap. The file grows by 24 lines; the ruleset check moves under the gate it names.
- **`selectGuides` table** (agent): its 17 rows are replaced by the live assertion over
  the repository's guides, which names one guide of each inclusion branch (`AGENTS.md`
  and `CLAUDE.md` names, a standalone file, each guide directory) and holds that
  `docs/AGENTS.md` and no binary file is among them.
- **`api-types-lint.test.ts` merge** (agent): `layering-lint.test.ts` keeps its
  every-folder coverage guard and a static import and `import()` per folder outside
  infrastructure, the pattern's own spellings (a subpath, a path into the folder, a `?`
  query, a `#` fragment, a template built onto the name), a type import and an
  `import("…")` type, and one infrastructure file allowed. `export { }` and the further
  relative-path spellings of the same specifier exercised only the built-in rule.
  `apps/editor/build/api-types-lint.ts` stays: `eslint.config.ts` reads the pattern
  from it.
- **`aria-snapshot-literals.test.ts`** (agent): the property row now reads `/url: /help/`,
  a value that would read as a pattern without the property branch, where `/url: /#main`
  passed either way.

### Scenario evidence

Each changed assertion was shown red by breaking what it holds, restored from a saved copy
after.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | `build/ci-workflow.test.ts`: red when the Trivy step's `if:` drops `!cancelled()`, the push exclusion, the `image-deps` term or a build's success term, gains an `\|\|`, `&& success()` or an actor term, or swaps both build terms for `success()`, and when the changes job's `image-deps` output forwards the `infra` answer; `build/agent-guides.test.ts`: red when `selectGuides` stops excluding `docs/AGENTS.md` or binary files, or stops reading the standalone guide files; `build/git-hooks.test.ts` keeps the postinstall install and CI cases unchanged                                                                                         |
| S2       | `apps/editor/build/layering-lint.test.ts`: red when the features block forbids imports without `apiTypesImport`, when the pattern stops reading a `?` query or `#` fragment, when it allows type imports, when `XMLHttpRequest` or `src/test/`'s `google` block goes, and when the route-test glob drops `spec`; `aria-snapshot-literals.test.ts`: red without the property branch; `fixtures/design-token-lint/feature.tsx` is self-checking (each marked line must report its message, every other line lint clean), and red when `tracking`, `radial`/`conic`, `app-dark`, the `class` key of `…Variants` or the `top` side leaves `design-token-lint.ts` |
| S3       | `pnpm repo:test`, `pnpm editor:test`, `pnpm knip`, `pnpm test:docs`, `pnpm lint`, `pnpm typecheck` and `pnpm format:check` pass on the head (PR body); the files S3 lists are unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
