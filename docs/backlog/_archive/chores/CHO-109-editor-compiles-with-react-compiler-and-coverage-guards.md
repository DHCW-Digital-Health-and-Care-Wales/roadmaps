# CHO-109: The editor compiles every component and hook with React Compiler

- **Status**: Done — `babel-plugin-react-compiler` (1.0.0) wired into `apps/editor/vite.config.ts` via `@rolldown/plugin-babel` and `reactCompilerPreset()` on Babel 7, guarded by `react-compiler-coverage.test.ts`, `react-compiler/no-manual-memo`, `react-compiler/no-hookless-use-function`, and `lint-exceptions.test.ts`, with all 39 manual `useMemo`/`useCallback` calls removed
- **Type**: Chore + Refactor
- **Area**: Infrastructure + Features/UI + CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-016
- **Suggested model**: Opus — integrates Babel React Compiler into Vite 8 / Rolldown, adds custom ESLint rules and a full-coverage Vitest guard, and removes manual memoization across 28 modules
- **Delivered**: _(PR link in merge history)_

## Summary

The editor already obeys React Compiler's ESLint rules (`eslint-plugin-react-hooks` v7 with zero suppressions), yet still does not run the compiler transform and maintains 39 manual `useMemo`/`useCallback` calls by hand with no `React.memo` render bailouts. Done enables the official stable `babel-plugin-react-compiler` in `apps/editor` (builds and Vitest), adds a standing Vitest coverage test proving zero files silently bail out, adds guarded ESLint rules banning manual memoization/directives and hookless `use*` functions, and deletes the redundant manual `useMemo`/`useCallback` wrappers.

## Measurement

At commit `e60d4d69` (`origin/main`), scanning `apps/editor/src` (excluding `*.test.*`, `src/test/`, and `src/routeTree.gen.ts`):

| Area                                     | Measurement                                                                                      | Verdict                                         |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| Non-test editor source files             | 472 `.ts`/`.tsx` modules                                                                         | Cover all in `react-compiler-coverage.test.ts`  |
| Manual memoization in `apps/editor/src`  | 39 calls across 28 files (22 `useMemo`, 17 `useCallback`, 0 `React.memo`/`memo()`)               | Remove all and enforce via `no-manual-memo`     |
| `react-hooks/*` ESLint suppressions      | 0 across `apps/editor/src`                                                                       | Already clean against React Compiler lint rules |
| Known lint-missed bailouts in components | 0 `try ... finally` in components/hooks (5 in `src/infrastructure/` only); 0 hookless `use*` fns | Clean starting point; guard against regressions |
| `apps/public-site/src`                   | ~5k lines, 1 `useMemo` (`language-provider.tsx`), hard 100 KB Lighthouse script budget           | Leave uncompiled (out of scope)                 |

Why the coverage test and lint rules earn their keep: once manual `useMemo`/`useCallback` wrappers are removed (including on `useSyncExternalStore` subscriptions and effect dependencies), a silent compiler bailout or a hookless `use*` helper silently degrades runtime behaviour without a build error.

## Acceptance criteria

### S1: The editor builds and tests with the stable React Compiler transform

**Given** `apps/editor/vite.config.ts` running on Vite 8 / `@vitejs/plugin-react` 6
**When** `pnpm editor:build` and `pnpm editor:test` run
**Then** components and hooks under `apps/editor/src/` are compiled by the official stable `babel-plugin-react-compiler` (via `@rolldown/plugin-babel` and `reactCompilerPreset()` from `@vitejs/plugin-react`, not the experimental `oxc-transform-react`)
**And** `pnpm editor:build` emits compiled `react/compiler-runtime` (`c(...)`) memoization in the built app bundle with no new build warnings
**And** `pnpm install --frozen-lockfile` succeeds cleanly under `pnpm-workspace.yaml`'s release-age cooldown.

### S2: Every editor source file compiles with zero silent bailouts

**Given** a standing test in `apps/editor/build/react-compiler-coverage.test.ts`
**When** `pnpm editor:test` runs
**Then** the test compiles every non-test `apps/editor/src/**/*.{ts,tsx}` file (excluding `src/routeTree.gen.ts` and `src/test/**`) through `babel-plugin-react-compiler` with a diagnostic logger
**And** fails if any file produces a `CompileError`, `CompileSkip`, or other compiler bailout
**And** the test is verified red against a planted bailout (e.g. a component with `try { ... } finally { ... }` or ref read during render) before passing cleanly on the real source tree.

### S3: Manual memoization, memo directives and hookless `use*` helpers are rejected by lint

**Given** custom ESLint rules wired into `apps/editor/eslint.config.ts` (with standing unit tests in `apps/editor/build/`)
**When** non-test code under `apps/editor/src/` calls `useMemo`, `useCallback`, or `React.memo`/`memo`, writes `"use memo"`, `"use no memo"`, or `"use no forget"`, or declares a `use*` function that calls no React hook (including `use()`)
**Then** `pnpm editor:lint` reports an error
**And** `apps/editor/build/lint-exceptions.test.ts` guards these rules (and `react-hooks/*` compiler rules) against inline disable directives.

### S4: Redundant manual memoization is removed and the full editor gate passes

**Given** all 39 manual `useMemo`/`useCallback` calls removed across `apps/editor/src/`
**When** the full verification gate (`pnpm editor:typecheck`, `pnpm editor:lint`, `pnpm editor:test`, `pnpm editor:build`, `pnpm editor:test:e2e`, `pnpm editor:test:e2e:api`, `pnpm knip`, `pnpm format:check`, `pnpm test:docs`) runs
**Then** every check passes with zero manual memoization calls, zero compiler bailouts and zero new suppressions.

## Decisions

- **D1** (owner, 2026-12-15, chat): Draft and deliver this chore; prioritise clean, stable tooling with no hacks, workarounds or experimental shortcuts.
- **D2** (agent, 2026-12-15): Use the official stable `babel-plugin-react-compiler` (`1.0.0`) with `@rolldown/plugin-babel` and `reactCompilerPreset()` rather than `oxc-transform-react`, because `@vitejs/plugin-react` flags `oxc-transform-react` as experimental (`0.x`); switching later is a two-line config swap once native support stabilises.
- **D3** (agent, 2026-12-15): Do not add `useStableCallback` proactively — `apps/editor`'s largest components are ~500–630 lines with discrete CRUD renders (no streaming chat render loops) and already use React 19's `useEffectEvent` for effect callbacks.
- **D4** (agent, 2026-12-15): Use Babel 7 (`@babel/core@^7.29.17` with `@types/babel__core@^7.20.5`) rather than Babel 8 (`8.1.5`), because Babel 8 alters `AssignmentPattern` LVal handling and causes `babel-plugin-react-compiler@1.0.0` (built on `@babel/types@7`) to bail out silently on ~40 components with destructured default props.
- **D5** (agent, 2026-12-15): Replace `useMembersKeys(tenantSlug)` with direct `membersKeysFor(tenantSlug)` calls at all 6 callers and correct its name in `apps/editor/AGENTS.md` rather than retaining a hookless `use*` wrapper, because removing `useMemo` left it calling no hook. In the three hooks that call a method on `keys` during render (`useMemberDirectory`, `useMemberRoles`, `useInvitations`), `keys` is declared immediately before that call so its mutable range does not span intervening hooks (verified by `use-member-directory.test.tsx` and `use-management-lists.test.tsx`, since the coverage test proves compilation rather than effect-dependency stability); the remaining callers read `keys` only in handlers or effects and are already cached per `tenantSlug`.
- **D6** (agent, 2026-12-15): Extract `useRoadmapScope()` (`use(RoadmapScopeContext)`) and call it from `useRoadmapKeys`, `useFamilyWriteKey`, `useSetPublishedKey`, and `write-hold-context.ts` (and split internal `useMembersRepositoryFor()` / `useAssignmentsRepositoryFor()` accessors so `useMembersRepository` and `useAssignmentsRepository` also compile, matching `useRoadmapRepositoryFor`), because `babel-plugin-react-compiler@1.0.0` infers hooks by `/^use[A-Z0-9]/` and skips bare React 19 `use()`-only hooks. The remaining 15 pure bare-`use()` context accessors allocate nothing and stay uncompiled, while `react-compiler-coverage.test.ts` rejects any uncompiled `use*` hook that contains allocating expressions or non-`use` calls (`UncompiledHook`).

## Out of scope

- `apps/public-site/`: stays uncompiled to preserve its 100 KB Lighthouse script budget and minimal-dependency policy.
- `oxc-transform-react` native Rust compiler (revisit once `@vitejs/plugin-react` removes its experimental warning).
- `useStableCallback` closure-retention escape hatch (revisit only if profiling ever shows retained render scopes in a long-lived view).

## Delivery

### Departures

- **Pre-existing compiler bailouts fixed (S2, agent)**: Running `react-compiler-coverage.test.ts` on the real tree uncovered 6 pre-existing compiler bailouts that `eslint-plugin-react-hooks` does not report (`catch (error)` captured in a closure in `use-lead-write.ts` and `use-member-write.ts`, value blocks inside `try/catch` in `use-publish.ts` and `use-published-state.ts`, an inline `get current()` object literal in `roadmaps-page.tsx`, and `for (;;)` inside `try` in `write-hold-provider.tsx`). Each was refactored cleanly without changing behaviour (`FormDialogProps["opener"]` also accepts a Base UI `finalFocus` callback) so all 472 non-test files compile with zero bailouts.
- **Hookless wrapper removed and fourth directive banned (S3/S4, agent)**: Deleting `useMemo` from `useMembersKeys(tenantSlug)` left it calling no hook, so its 6 callers were migrated to `membersKeysFor(tenantSlug)` and `apps/editor/AGENTS.md` was corrected to name `membersKeysFor()` (no rule changed). `react-compiler/no-manual-memo` also bans `"use forget"` alongside `"use memo"`, `"use no memo"`, and `"use no forget"`, matching all four directives in `babel-plugin-react-compiler`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | observed run: `pnpm editor:build` and `vite build --configLoader native` succeeded with 0 warnings and emitted `useMemoCache` (`react/compiler-runtime`) in the `react` chunk plus `react.memo_cache_sentinel` across app chunks; `pnpm editor:test` ran under compiled client transform; `pnpm install --frozen-lockfile` passed release-age policy                                                                                                                                                                             |
| S2       | `apps/editor/build/react-compiler-coverage.test.ts` (`compiles every non-test editor source file with zero bailouts`, `reports a compiler bailout through the diagnostic logger`, `rejects … as UncompiledHook`, `allows pure bare-use() context accessors that allocate nothing`); observed red on the 6 pre-existing bailouts and on a planted `try ... finally` in `src/components/layout/inset-text.tsx` (`CompileError: Todo`), plus discriminating fixtures for `UncompiledHook`, then green across all 472 non-test files |
| S3       | `apps/editor/build/react-compiler-lint.test.ts` (15 tests covering each custom rule branch and ESLint config wiring) and `apps/editor/build/lint-exceptions.test.ts` (4 tests guarding `react-compiler/*` and `react-hooks/*`); observed red on all 39 manual memoization calls before removal                                                                                                                                                                                                                                   |
| S4       | observed run: full `pnpm verify:gate` green with 0 manual memoization calls, 0 compiler bailouts, and 0 new suppressions; `apps/editor/src/features/members/use-member-directory.test.tsx` (`keeps the members cache purge to once per answer across re-renders`, red before moving `membersKeysFor` below preceding hooks) and `apps/editor/src/features/members/use-management-lists.test.tsx` (`checks the session once across re-renders when a management list is refused`)                                                 |
