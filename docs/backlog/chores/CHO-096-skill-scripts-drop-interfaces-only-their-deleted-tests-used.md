# CHO-096: Skill scripts drop the interfaces only their deleted tests used

- **Status**: Proposed — root tooling, design-tokens and `.agents/skills/` cleanup (`Parent: CHO-119`): drop unused skill-script interfaces, resolve root complexity/depth hits and delete root `eslint-suppressions.json`
- **Type**: Refactor
- **Area**: Docs + CI/CD
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: CHO-121
- **Binding ADRs**: ADR-016, ADR-022
- **Suggested model**: Sonnet — drop unused skill-script interfaces and refactor 7 root-linted design-token/skill scripts under `cog ≤ 15` and `depth ≤ 4` with observed CLI/output proofs
- **Delivered**: _(PR link in merge history)_

## Summary

CHO-081 deleted the skill scripts' test suites, which were the only callers of part of
their code. `ux-prototypes`' `checkPage` still takes a shared `browser` and its header
still offers it "for in-process reuse", and `session-timeline.mjs` still exports ten
functions nothing imports. knip reports neither, since both files are entry points. A
later editor keeps that code alive, believing something uses it. Adopted under umbrella
`CHO-119` (D8), this chore also brings all `7` root-linted files in
`packages/design-tokens/` and `.agents/skills/` within the workspace's cognitive
complexity (`≤ 15`) and nesting (`≤ 4`) limits without changing `packages/design-tokens/`
public exports, and deletes the temporary root `eslint-suppressions.json`. Done looks
like: each skill script exposes only what its command line uses and root lint passes with
zero bulk suppressions.

## Measurement

At commit `a8ef959c`:

| Area                                                  | Measurement                                                                                                                                 | Verdict                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `.agents/skills/ux-prototypes/scripts/check-page.mjs` | `checkPage(source, out, { browser })` (line 65), its `!sharedBrowser` close (line 213) and the header line 8; no importer in the repository | Drop the option, its branch and the header line                       |
| `.agents/skills/retro/scripts/session-timeline.mjs`   | 10 exported functions (lines 142–602); no importer in the repository                                                                        | Drop each `export` keyword; keep the functions the command line calls |

At commit `3ac112410` (root ESLint complexity/nesting baseline under `CHO-119` D8):

| Area                                                     | Measurement                                                                      | Verdict                                                                        |
| -------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `packages/design-tokens/generate.ts`                     | `generate` (`cog 39`, `depth 4`, `102` LOC)                                      | Refactor into cohesive helpers; verify byte-identical generated CSS + tests    |
| `packages/design-tokens/themes.ts`                       | `walkDecls` callback (`cog 26`, `99` LOC)                                        | Refactor into cohesive helpers; verify `pnpm design-tokens:check`              |
| `.agents/skills/retro/scripts/session-timeline.mjs`      | `collectCalls` (`cog 64`, `depth 6`, only `depth > 4` in repo), `kindsOf` (`20`) | Refactor cleanly alongside S1 export removal; verify byte-identical CLI output |
| `.agents/skills/ux-prototypes/scripts/check-page.mjs`    | `checkPage` (`cog 34`), `evaluate` callback (`20`)                               | Refactor cleanly alongside S1 unused-param removal; verify observed CLI run    |
| `.agents/skills/ux-prototypes/scripts/css-selectors.mjs` | `walkSelector` (`cog 31`, `depth 4`, `142` LOC)                                  | Refactor into focused character/state helpers; verify byte-identical output    |
| `.agents/skills/ux-prototypes/scripts/compact-page.mjs`  | `deduplicateInlineSvgs` (`cog 30`, `depth 4`), `copyChildren` (`17`)             | Refactor into focused DOM/SVG helpers; verify byte-identical output            |
| `.agents/skills/ux-prototypes/assets/review-chrome.js`   | Top-level IIFE (`cog 16`, `223` LOC)                                             | Extract focused init helpers under `cog ≤ 15`; verify prototype review chrome  |

## Acceptance criteria

### S1: The skill scripts expose only what their command lines use

**Given** `check-page.mjs` and `session-timeline.mjs`
**When** the chore is delivered
**Then** `checkPage` takes no shared browser and its header offers no in-process reuse
**And** neither script exports a function no file imports
**And** each script, run as its `SKILL.md` runs it, behaves as before (an observed run
recorded in Delivery).

### S2: Root-linted design-tokens and `.agents/skills/` scripts pass complexity and nesting checks and drop root suppressions

**Given** the root ESLint baseline (`eslint-suppressions.json` from `CHO-121`) covering `packages/design-tokens/` and `.agents/skills/`
**When** the `7` files listed in Measurement are refactored into cohesive units without changing CLI or generated-output behaviour (leaving any genuinely clearer function `> 15` only with an explicit inline `-- reason` documented in Delivery per `CHO-119` D7, and preserving public exports of `packages/design-tokens/`)
**Then** root `eslint-suppressions.json` is empty and deleted, and `pnpm repo:lint`, `pnpm repo:typecheck`, `pnpm design-tokens:check`, `pnpm format:check` and `pnpm test:docs` pass with zero errors and zero warnings
**And** byte-identical output diffs on fixed inputs (for `design-tokens:generate`, `session-timeline.mjs`, `css-selectors.mjs`, `compact-page.mjs`) and observed CLI runs (for `check-page.mjs` and `review-chrome.js`) are recorded in Delivery
**And** any worthwhile interface-change candidate found during refactoring is logged in `CHO-119` (`## Interface-change candidates`) and in Delivery without altering the interface in this PR (`CHO-119` D10).

## Decisions

- **D1** (owner, 2026-12-19, `CHO-119` grilling): adopt `CHO-096` as a child of umbrella [CHO-119](CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) (`Parent: CHO-119`, `CHO-119` D8) and combine the root `packages/design-tokens/` and `.agents/skills/` complexity/nesting cleanup here so `session-timeline.mjs` and `check-page.mjs` are refactored once and `CHO-096`'s observed CLI runs double as the refactor's behaviour proof.

## Out of scope

- Adding tests for the skill scripts (root `AGENTS.md`: test local or skill scripts only
  when a silent bug crosses a security or deploy boundary).
