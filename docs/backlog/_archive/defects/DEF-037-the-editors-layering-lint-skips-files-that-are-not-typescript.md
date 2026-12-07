# DEF-037: The editor's layering lint skips files under `src/` that are not `.ts` or `.tsx`

- **Status**: Done
- **Severity**: Low — a JavaScript or `.mts` file could cross a layer unreported; the
  editor holds none today
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-002
- **Suggested model**: Sonnet — a lint rule with tests
- **Delivered**: [#486](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/486)

## Summary

The editor's lint names only `.ts` and `.tsx` files in its layering rules. A `.js` file
under the editor's source is linted without them, and a `.jsx`, `.mts` or `.cts` file is
not linted at all, so any of these could import a layer it must not. Nothing changes for
users.

## Reproduce

At commit `d38185bd` on the default branch:

1. Add `apps/editor/src/features/probe.js` and `probe.mts`, each importing
   `../infrastructure/google-sheets` and exporting what it imports.
2. Run ESLint on both from `apps/editor`.

**Expected**: both fail, since features never import infrastructure, or lint refuses
the files
**Actual**: ESLint exits 0, reporting nothing for the `.js` file and only that the
`.mts` file has no configuration

## Cause

Verified: every block of `apps/editor/eslint.config.ts` that sets
`no-restricted-imports`, and `reactAppConfig` in `eslint.base.ts`, names
`**/*.{ts,tsx}`. The rules for the Google Identity global, the design tokens and
`@roadmaps/api-types` (`apps/editor/build/api-types-lint.ts`) name the same two
extensions.

- `rg -n 'ts,tsx' apps/editor/eslint.config.ts apps/editor/build eslint.base.ts` — the
  globs.
- `git ls-files apps/editor/src | grep -E '\.(js|jsx|mjs|cjs|mts|cts)$'` — no file
  today.

## Acceptance criteria

### S1: A file of another extension cannot cross a layer unreported

**Given** a JavaScript, `.jsx`, `.mts` or `.cts` file under `apps/editor/src/`
**When** `pnpm editor:lint` runs
**Then** it fails, for the layering it breaks or for the file's extension

## Decisions

- **D1** (owner, 2026-12-07, the agent-readiness mechanical-guardrails brief): fix — the
  owner asked for it, with DEF-035, in one PR of lint guardrails.

## Delivery

### Departures

- The layers hold rather than the extension failing: every import block and the
  confined globals name `src/**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}` (`sources()` in
  `apps/editor/build/layering-lint.ts`), and those other extensions are parsed as
  TypeScript; the copy rule also names `.jsx`.
- The design-token rules (`apps/editor/build/design-token-lint.ts`) still name `.ts`
  and `.tsx` alone, outside this record's layering scope.

### Contract for dependents

- A new block for `src/` takes its globs from `sources()`, so it covers every extension.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/build/layering-lint.test.ts` (_holds the layers in a .js/.jsx/.mjs/.mts/.cts/.cjs file_; a `fetch` in a `.js` file). Test-first: all six failed red, `.jsx`, `.mts` and `.cts` as files no config matched |
