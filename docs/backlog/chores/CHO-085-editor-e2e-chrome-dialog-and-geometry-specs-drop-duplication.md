# CHO-085: Editor E2E chrome, dialog/panel and geometry specs hold only browser-only behaviour

- **Status**: Proposed — `CHO-014` D15 follow-up selected from the 2026-12-08 workspace test audit (refined by `$refine-sizing`)
- **Type**: Refactor
- **Area**: E2E (tests only)
- **Epic**: standalone
- **Parent**: CHO-014
- **Depends on**: none
- **Binding ADRs**: ADR-006, ADR-010
- **Suggested model**: Sonnet — deduplicates overlapping sticky-chrome, dialog/side-panel and sub-pixel geometry specs while keeping every reflow, focus and timing guard
- **Delivered**: _(PR link in merge history)_

## Summary

Ten E2E specs under `apps/editor/tests/e2e/` (3,852 lines combined) have accumulated heavy overlap and cosmetic sub-pixel geometry checks violating `apps/editor/tests/e2e/AGENTS.md`: five specs repeatedly testing the same sticky header, jump controls, pinned foot bar and `focusClearOfBars` (`roadmap-header`, `control-row`, `roadmap-controls`, `placement-navigation`, `roadmap-items-compact` — 2,488L), three overlapping dialog/side-panel specs (`closing-a-dialog`, `pinned-dialog`, `side-panel` — 941L, where `pinned-dialog.spec.ts` only calls `useDialog()` once and otherwise duplicates `side-panel.spec.ts`), and two sub-pixel badge/icon geometry specs (`item-tags.spec.ts`, `field-icons.spec.ts` — 423L). Done looks like: ~2,000–2,200 lines and ~73–79 redundant Playwright runs are removed or merged into lean, non-overlapping browser-only specs.

## Measurement

At commit `89fa8d21` (estimates to re-verify case by case at delivery, `CHO-014` D12):

| Area                                                                                                                                                 | Measurement                                                                                                                                                                                                                                                                                                                                 | Verdict                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5 overlapping chrome/sticky-bar/compact specs (`roadmap-header`, `control-row`, `roadmap-controls`, `placement-navigation`, `roadmap-items-compact`) | 2,488 lines combined: repeated `[lang, width]` overflow loops, cosmetic heights/alignment (`height === 40`, `toBeCloseTo(first, 1)`), overlapping pinned foot-bar and `focusClearOfBars` loops, 4 copies of "jumps to Later", 4 axe tests in `roadmap-items-compact.spec.ts:630–648` duplicating `accessibility.spec.ts:205–229`            | Merge `control-row.spec.ts` unique checks into `roadmap-controls.spec.ts` and slim all 5 (~1,175–1,215L, ~42–45 runtime tests saved)                                              |
| 3 overlapping dialog/panel specs (`closing-a-dialog`, `pinned-dialog`, `side-panel`)                                                                 | 941 lines combined: `closing-a-dialog.spec.ts` (204L, 10 tests) duplicates `pinned-dialog`, `form-dialog.test.tsx`, `focus-indicator` and `structure`; `pinned-dialog.spec.ts` (439L) only calls `useDialog()` once at L395 and duplicates `side-panel.spec.ts` (298L); `side-panel.spec.ts:151–172` tests its own `animationsDone` fixture | Delete `closing-a-dialog.spec.ts` (keep 1 `clickOutside` check) and merge `pinned-dialog` + `side-panel` into one ~320L form-surface spec (~470–550L, ~20–22 runtime tests saved) |
| Cosmetic sub-pixel geometry specs (`item-tags.spec.ts`, `field-icons.spec.ts`)                                                                       | 423 lines (`item-tags.spec.ts` 370L, 11 tests; `field-icons.spec.ts` 53L, 1 test): sub-pixel badge/icon alignment (`< 1px`, `< 0.5px`), DOM-mutated `style.width = "180px"`, Vitest duplicates                                                                                                                                              | Delete both (~375–423L, 11–12 runtime tests saved)                                                                                                                                |

## Acceptance criteria

### S1: Overlapping roadmap-chrome, sticky-bar and compact-view specs hold each check once

**Given** `roadmap-header.spec.ts`, `control-row.spec.ts`, `roadmap-controls.spec.ts`, `placement-navigation.spec.ts`, and `roadmap-items-compact.spec.ts`
**When** the chore is delivered
**Then** unique checks from `control-row.spec.ts` are merged into `roadmap-controls.spec.ts`, duplicate `[lang, width]` loops, cosmetic height/alignment assertions, redundant `focusClearOfBars` tours, extra "jumps to Later" copies, and `roadmap-items-compact.spec.ts:630–648` duplicate axe tests (moving row-expand coverage into `accessibility.spec.ts` if not already there) are removed
**And** every reflow, stuck-strip, 400%-zoom, `DEF-021`, `DEF-038` and scroll-spy guard still runs.

### S2: Dialog/side-panel and sub-pixel geometry specs are merged or deleted

**Given** `closing-a-dialog.spec.ts`, `pinned-dialog.spec.ts`, `side-panel.spec.ts`, `item-tags.spec.ts`, and `field-icons.spec.ts`
**When** the chore is delivered
**Then** `item-tags.spec.ts`, `field-icons.spec.ts`, and `closing-a-dialog.spec.ts` are deleted (keeping one `FormDialog` `clickOutside` check), and `pinned-dialog.spec.ts` and `side-panel.spec.ts` are merged into one lean form-surface spec without the `animationsDone` fixture self-test or duplicate Edit/Add/side-panel runs.

### S3: E2E checks pass and `CHO-014` guarantees hold

**Given** `pnpm editor:test:e2e`, `pnpm editor:lint`, `pnpm editor:typecheck`, and `pnpm knip`
**When** the chore is delivered
**Then** every check passes and `CHO-014` S4, S5 and S9 hold for every cut.

## Decisions

- **D1** (owner, 2026-12-08, workspace test audit): approved Chore D as recommended (`CHO-014` D15 follow-up).
- **D2** (owner, 2026-12-08, `$refine-sizing`): split the 38-file E2E chore into three independent `CHO-014` sub-chores — `CHO-085` (10 chrome/dialog/geometry specs, `e2e` only), `CHO-090` (19 files: Vitest-duplicate editing/nav/list specs, `sheets-writes`, `FakeApi`/fixtures and `full-stack/` trims), and `CHO-091` (9 files: look, `accessibility`, `focus-indicator` and repeat loops).

## Out of scope

- Editing/navigation/list Vitest duplicates, `FakeApi` and `full-stack/` trims (`CHO-090`), and look/accessibility/focus-indicator loops (`CHO-091`).
- Sheets-only E2E fakes and specs retired in `EPC-028`.
- Any change to editor production code.
