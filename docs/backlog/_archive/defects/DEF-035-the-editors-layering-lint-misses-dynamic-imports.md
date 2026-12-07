# DEF-035: The editor's layering lint misses `import()` and `import("…")` types

- **Status**: Done
- **Severity**: Low — a layer can reach one it must not without lint saying so; no such
  import exists today
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-002
- **Suggested model**: Sonnet — a lint rule with tests
- **Delivered**: [#486](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/486)

## Summary

The editor's lint holds ADR-002's layering for ordinary imports only. A feature, domain
or component file can load another layer with `import()`, or name its types with an
`import("…")` type, and lint passes. Developers would not be told; nothing changes for
users.

## Reproduce

At commit `d38185bd` on the default branch:

1. Add `apps/editor/src/features/probe.ts` holding
   `export const a = () => import("../infrastructure/google-sheets")` and
   `export type B = import("../infrastructure/google-sheets").GoogleSheetsRoadmapRepository`,
   then `export * from "../infrastructure/google-sheets"`.
2. Run ESLint on it from `apps/editor`.

**Expected**: all three lines fail, since features never import infrastructure
**Actual**: only the third fails

## Cause

Verified: `layers()` in `apps/editor/eslint.config.ts` feeds `no-restricted-imports`,
which reads static imports, re-exports and `import x = require()`, not an `import()`
expression or an `import("…")` type. Every layer block that calls it is affected
(domain, infrastructure, features, components and i18n, lib). STY-092's own boundary
for `@roadmaps/api-types` holds both forms by a rule of its own
(`apps/editor/build/api-types-lint.ts`), which a fix could generalise.

- `rg -n "layers\(" apps/editor/eslint.config.ts` — the definition and its five uses.
- `rg -n "await import\(|= import\(|typeof import\(" apps/editor/src` — one site, a
  test loading a module in its own folder.

## Acceptance criteria

### S1: A deferred import across layers fails lint

**Given** a file in a layer that must not import another
**When** it uses `import()` or an `import("…")` type naming that layer
**Then** `pnpm editor:lint` fails, naming the layering rule

## Decisions

- **D1** (owner, 2026-12-07, the agent-readiness mechanical-guardrails brief): fix — the
  owner asked for it, with DEF-037, in one PR of lint guardrails.

## Delivery

### Departures

- The fix generalises STY-092's `@roadmaps/api-types` rule rather than adding one beside
  it: `layering/no-restricted-import-expressions` (`apps/editor/build/layering-lint.ts`)
  takes `no-restricted-imports`' own options, and every import block of
  `apps/editor/eslint.config.ts` sets both rules from one list (`forbidImports`), so the
  package boundary, the bare `cn` and the layers all hold `import()` and
  `import("…")` types. `apps/editor/build/api-types-lint.ts` keeps only its pattern.
- Beyond the record, the rule also reads `require()` and Vite's `import.meta.glob`
  (the forms a `.cjs` file or a glob would cross a layer by), and the framework
  restrictions are regex patterns so the same list serves both rules.

### Contract for dependents

- A new import restriction goes in a block's `forbidImports(...)` list, never in
  `no-restricted-imports` alone; a later block for the same files replaces both rules,
  so each block lists all it forbids.
- An inline directive naming `no-restricted-imports` or a `layering/` rule fails
  `apps/editor/build/lint-exceptions.test.ts`.
- A specifier built at run time from a variable alone is beyond the rule.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | `apps/editor/build/layering-lint.test.ts` (each layer block's static import, `import()` and `typeof import()`; the matcher's spellings) and `apps/editor/build/api-types-lint.test.ts` (each folder's deferred probe). Test-first: the 13 deferred probes failed red before the rule |
