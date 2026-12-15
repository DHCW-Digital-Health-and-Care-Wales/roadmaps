# CHO-109: Pure layers forbid importing `.svelte` and `.svelte.*` modules

- **Status**: Proposed — deferred from PR #632 post-PR review (finding #8)
- **Type**: Chore
- **Area**: Domain + Infrastructure + CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-022
- **Suggested model**: Haiku — one pattern restriction in the editor ESLint config plus
  positive and negative cases in `layering-lint.test.ts`
- **Delivered**: _(PR link in merge history)_

## Summary

Under ADR-002 and ADR-022, the editor's pure layers (`src/domain/` and
`src/infrastructure/`) must stay framework-free. Today `layering/no-svelte-in-pure-layer`
forbids `.svelte` and `.svelte.*` source files inside those directories and
`eslint.config.ts` forbids `svelte` package imports, but nothing stops a pure-layer
module from importing a rune-bearing module from `@/lib/` (such as
`from-external-store.svelte.ts` or `use-measure.svelte.ts`). Nothing imports one today,
matching the pre-ADR-022 shape with React hooks in `src/lib/`. Done looks like: static
and dynamic imports of `.svelte` and `.svelte.*` specifiers fail lint in `domain/` and
`infrastructure/`, backed by `layering-lint.test.ts`.

## Measurement

At commit `abb2df89` (PR #632):

| Area                                      | Measurement                                                                                                                                                                                        | Verdict                                                                                                                                                                                            |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/eslint.config.ts`            | `frameworks` (lines 47–69) blocks `^svelte(?:/\|$)` and lines 143–147 run `layering/no-svelte-in-pure-layer` on file paths, but no restriction blocks `\.svelte(\.[cm]?[jt]s)?$` import specifiers | Add a `PatternRestriction` (fed through `forbidImports` so both `no-restricted-imports` and `layering/no-restricted-import-expressions` enforce it) in `domain/` and `infrastructure/`             |
| `apps/editor/src/lib/`                    | 3 rune modules (`from-external-store.svelte.ts`, `use-measure.svelte.ts`, `use-menu-choice.svelte.ts`); 0 current `.svelte` imports in `src/domain/` or `src/infrastructure/`                      | Guard closes the shared-`@/lib/` escape hatch before a future change pulls runes into a pure layer                                                                                                 |
| `apps/editor/build/layering-lint.test.ts` | Covers package bans (`svelte`, `svelte/reactivity`, etc.) and file-path bans (`layering/no-svelte-in-pure-layer`), not `.svelte.*` import specifiers                                               | Add positive cases (domain and infrastructure rejecting static, `import()`, `import type`, query/fragment specifiers) and negative cases (plain `@/lib/` in pure layers; `.svelte.ts` in features) |

`src/lib/` intentionally holds both pure utilities and reactive `.svelte.ts` helpers, so
pure layers are allowed to import from `@/lib/`. Without a specifier check, any new
domain or infrastructure module can pull in Svelte runes through `@/lib/*.svelte.ts`
while passing `layering/no-svelte-in-pure-layer`. Because `forbidImports` wires the
repository's own boundary rule (`layering/no-restricted-import-expressions`) to hold
ADR-002, it keeps a standing test in `apps/editor/build/layering-lint.test.ts`.

## Acceptance criteria

### S1: Pure layers reject static and dynamic `.svelte` and `.svelte.*` import specifiers

**Given** a module under `apps/editor/src/domain/` or `apps/editor/src/infrastructure/`
**When** it references a `.svelte` or `.svelte.{ts,js,mts,cts,mjs,cjs}` specifier (such
as `@/lib/from-external-store.svelte.ts`, `@/lib/use-measure.svelte.ts`, a relative
`../lib/….svelte.ts`, or one carrying a Vite `?query` or `#fragment`) through static
`import`, `export * from`, `import()`, `import("…")` type, `require()` or
`import.meta.glob`
**Then** ESLint rejects it via `no-restricted-imports` (static) and
`layering/no-restricted-import-expressions` (expressions) with an ADR-002 message.

### S2: Pure `@/lib/` imports and non-pure `.svelte.*` imports remain allowed

**Given** `src/domain/` or `src/infrastructure/` importing a plain TypeScript utility
from `@/lib/` (such as `@/lib/errors` or `@/lib/external-store`), and `src/features/` or
`src/components/` importing `@/lib/from-external-store.svelte.ts`
**When** ESLint runs
**Then** neither triggers the new restriction
**And** `apps/editor/build/layering-lint.test.ts` holds both the rejection cases (S1)
and the allowed cases (S2).

## Decisions

## Out of scope

- Splitting `apps/editor/src/lib/` into separate pure and reactive directories.
- Adding an equivalent rule to `apps/public-site/` (which does not carry ADR-002's
  `domain/` and `infrastructure/` layering split).
