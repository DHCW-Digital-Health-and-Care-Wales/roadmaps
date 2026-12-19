# CHO-096: Skill scripts drop the interfaces only their deleted tests used

- **Status**: Done — dropped unused skill-script interfaces, refactored all `7` root-linted `packages/design-tokens/` and `.agents/skills/` files under `cog ≤ 15` and `depth ≤ 4`, and deleted root `eslint-suppressions.json`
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

- **D1** (owner, 2026-12-19, `CHO-119` grilling): adopt `CHO-096` as a child of umbrella [CHO-119](../../chores/CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) (`Parent: CHO-119`, `CHO-119` D8) and combine the root `packages/design-tokens/` and `.agents/skills/` complexity/nesting cleanup here so `session-timeline.mjs` and `check-page.mjs` are refactored once and `CHO-096`'s observed CLI runs double as the refactor's behaviour proof.

## Out of scope

- Adding tests for the skill scripts (root `AGENTS.md`: test local or skill scripts only
  when a silent bug crosses a security or deploy boundary).

## Delivery

### Departures

None. Dropping `export` from `checkPage` in `.agents/skills/ux-prototypes/scripts/check-page.mjs` alongside removing `{ browser }`, its `!sharedBrowser` close branch and the in-process reuse header line directly satisfies S1 ("neither script exports a function no file imports").

### Contract for dependents

- Root `eslint-suppressions.json` is deleted (`git rm`); `pnpm repo:lint` passes with zero bulk suppressions and zero inline `eslint-disable` comments across `packages/design-tokens/` and `.agents/skills/`.
- `packages/design-tokens/generate.ts` (`generate`) and `packages/design-tokens/themes.ts` (`contrast`, `isLocalPrimitive`, `colourLiteralsOutsidePrimitives`, `resolvedRoles`) preserve all public exports unchanged (`CHO-119` D10).
- `.agents/skills/ux-prototypes/scripts/css-selectors.mjs` (`selectorsOf`, `selectorVariants`) and `.agents/skills/ux-prototypes/scripts/compact-page.mjs` (`compactDocument`) preserve their cross-script exports unchanged.
- `.agents/skills/ux-prototypes/scripts/check-page.mjs` and `.agents/skills/retro/scripts/session-timeline.mjs` are CLI-only entry points with zero module exports.
- Interface-change candidates logged: none.

### Scenario evidence

- [x] S1 — `check-page.mjs` takes no shared browser, offers no in-process reuse in its header and exports no function; `session-timeline.mjs` drops all `10` unused `export` keywords; both behave as before under observed CLI runs.
- [x] S2 — All `7` root-linted files refactored under `cog ≤ 15` and `depth ≤ 4` with zero inline disables; root `eslint-suppressions.json` deleted; byte-identical output diffs and observed CLI runs pass alongside `pnpm repo:lint`, `pnpm lint`, `pnpm repo:typecheck`, `pnpm typecheck`, `pnpm design-tokens:check`, `pnpm format:check`, `pnpm knip`, `pnpm test:docs` and `pnpm repo:test`.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | Dynamic module import check (`Object.keys(await import(...))`) confirmed `[]` exports on both `.agents/skills/ux-prototypes/scripts/check-page.mjs` and `.agents/skills/retro/scripts/session-timeline.mjs`; `rg --hidden` confirmed zero repository importers. Observed CLI runs: `node .agents/skills/retro/scripts/session-timeline.mjs <fixture.jsonl> --top 10 --gap 60` and `--help` produced byte-identical stdout (`sha256` `6ddf1fd0929c3b64cf59ec1009a300e77561a95cbf2b7c35c236012d3e1a76dc` and `c52b79d2acf412b727f850429cad3fe864b32bf56a25cdf8fd27e7d3800b32fc`); `node .agents/skills/ux-prototypes/scripts/check-page.mjs docs/analysis/draft-and-scratch-navigation-cues-ux-analysis/draft-and-scratch-navigation-cues-ux-prototypes.html <out>` exited `0` (`6 designs captured ... 33 artboards; phone scroll width 375px`) with byte-identical `page-text.txt` (`sha256` `2b35f488a836239452b892a3d581577d180c50506b4a9377961532719330c784`), and a broken-page fixture exited `1` reporting all `7` injected failures (unlinked design, empty nav, duplicate id, inert `.rad`, missing `.fid` badge, duplicate `data-frame-id`, broken `<use>`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| S2       | Root `eslint-suppressions.json` deleted (`apps/editor/eslint-suppressions.json` untouched). Byte-identical pre- vs post-refactor diffs on fixed inputs: `pnpm design-tokens:generate` -> `packages/design-tokens/tokens.css` (`sha256` `a8753c1d62ae17ce99eb781c8bea09a9e824be65eb4d799b702bd279c7750de9`, `diff -u` empty); `session-timeline.mjs` (`sha256` `6ddf1fd0929c3b64cf59ec1009a300e77561a95cbf2b7c35c236012d3e1a76dc`, `diff -u` empty); `css-selectors.mjs` `selectorsOf` + `selectorVariants` across quoted/escaped/nested/`:not()`/`:hover` cases (`sha256` `0c2f57900229404bd90ebb7c2d6856a5178f6f61763aabdec2701d1bf32ae1c7`, `diff -u` empty); `compact-page.mjs` across sprite extraction, id collision, forbidden attrs, CSS-blocked SVGs, `<use>` rollback, `:has()` partial swap/rollback, data images and whitespace-protected blocks (`sha256` `07070e7cb98f88688c8729fe895ad17eb8f9163152c67498c5491dca5c948729`, `diff -u` empty). Observed `review-chrome.js` runs: `assemble.mjs` (2-design frames page) and `component-page.mjs` (working-component starter) both passed `check-page.mjs` in inline mode (`review-inline`) and passed headless Playwright `?float` interactive verification (zero `pageerror`s, `review-floating`, `.review-bar` journey/design links, `aria-current="location"` pinning on click, `scroll-margin-top` `<style>`, Options panel toggle, `<select>` and `button[aria-pressed]` summary updates, `Escape` focus return, outside `pointerdown` close). Workspace checks passed with zero errors/warnings (`pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm knip`, `pnpm test:docs`, `pnpm design-tokens:check` `30/30`, `pnpm repo:test` `690/690`). |
