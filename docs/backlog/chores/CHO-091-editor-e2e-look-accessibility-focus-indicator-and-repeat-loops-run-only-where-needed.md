# CHO-091: Editor E2E look, accessibility, focus-indicator and repeat loops run each state only where it can fail alone

- **Status**: Proposed — `CHO-014` D15 follow-up split from `CHO-085` by `$refine-sizing` (2026-12-08)
- **Type**: Refactor
- **Area**: E2E (tests only)
- **Epic**: standalone
- **Parent**: CHO-014
- **Depends on**: none
- **Binding ADRs**: ADR-006, ADR-010
- **Suggested model**: Sonnet — consolidates redundant axe scans, applies `CHO-014` D16 on dark focus tours, and trims theme/language/width repeat loops
- **Delivered**: _(PR link in merge history)_

## Summary

Nine look, accessibility and layout-loop specs under `apps/editor/tests/e2e/` (~3,800 lines) account for a large share of Playwright wall-clock runtime through repeats that cannot fail independently: `accessibility.spec.ts` runs 6×2 separate browser boots opening `openEditItemDialog` on `ProductA`, 4×2 drawer boots, and 4× `theme × lang/width` cross-products; `focus-indicator.spec.ts` repeats all 10 exhaustive Tab tours in dark theme despite zero `dark:` utility overrides in editor UI code (revisited by owner in `CHO-014` D16); `quick-add.spec.ts` duplicates `accessibility.spec.ts` axe scans; and `shell`, `moved-mark`, `moved-travel`, `roadmap-items-cut`, `unpublished-changes` and `typography` repeat runs across strictly shorter English copy, identical width branches, or separate browser boots. Done looks like: ~750–900 lines and ~60+ Playwright runs are removed while keeping full WCAG 2.2 AA contrast coverage, representative light+dark focus-token verification, and every browser-only guard.

## Measurement

At commit `89fa8d21` (estimates to re-verify case by case at delivery, `CHO-014` D12):

| Area                                                                                                                                       | Measurement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Verdict                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/e2e/accessibility.spec.ts`                                                                                                          | 1,192 lines (~61 runtime tests): 6×2 `openEditItemDialog` boots (`L734–909`), 4×2 drawer boots (`L283–385`), 4× `theme × lang/width` loops (`L205–255`, `L387–419`), duplicate empty `ProductC` phone scans (`L535–556`, `L604–637`), full post-axe keyboard walkthrough repeated in dark (`L1077–1117`)                                                                                                                                                                                                                                                                                                                                | Consolidate redundant boots & cross-products (~300–400L / 22–28 runs saved) while scanning every distinct component/colour state in both themes                 |
| `tests/e2e/focus-indicator.spec.ts`                                                                                                        | 610 lines, 22 runtime tests (10 exhaustive Tab tours + `"each kind of control"` × 2 themes): runs all 10 exhaustive Tab tours in dark despite zero `dark:` overrides in `apps/editor/src/{components,features}/`                                                                                                                                                                                                                                                                                                                                                                                                                        | Run the 10 exhaustive Tab tours in light only and keep both light and dark on `"each kind of control"` (`L486–608`, `CHO-014` D16; ~50L / 10 heavy tours saved) |
| Remaining repeat-loop specs (`quick-add`, `roadmap-items-cut`, `moved-mark`, `moved-travel`, `shell`, `unpublished-changes`, `typography`) | `quick-add.spec.ts:295–311` (2 duplicate axe scans + pixel geometry in L207–273, ~80–110L / 3 runs); `roadmap-items-cut.spec.ts:197–316` (4× axe on non-breakpoint card, Welsh 2-word button, 2 resize tests, ~70L / 4 runs); `moved-mark.spec.ts:145–250` (3 EN container-width repeats + Vitest dupe, ~70L / 4–5 runs); `moved-travel.spec.ts:442–523` (4 separate Move/Undo boots → 2, ~55L / 2 runs); `shell.spec.ts:35–38,85–130` (4 EN runs strictly shorter than CY + `styles` dupe, ~15L / 4 runs); `unpublished-changes.spec.ts:39–97` (3 identical boots → 1, ~30L / 2 runs); `typography.spec.ts:40–65` (2 boots → 1 resize) | Slim and merge (~320–360L / ~20–21 runs saved)                                                                                                                  |

## Acceptance criteria

### S1: `accessibility.spec.ts` and `quick-add.spec.ts` eliminate redundant boots and duplicate axe scans

**Given** `accessibility.spec.ts` and `quick-add.spec.ts`
**When** the chore is delivered
**Then** redundant per-state `openEditItemDialog` and mobile-drawer boots and `theme × lang/width` cross-products in `accessibility.spec.ts` are consolidated while every distinct component/colour state still gets WCAG 2.2 AA scans in both themes
**And** the duplicate axe scans at `quick-add.spec.ts:295–311` are removed and pixel-exact geometry in `L207–273` is slimmed to reflow/reachability.

### S2: `focus-indicator.spec.ts` applies `CHO-014` D16

**Given** `apps/editor/tests/e2e/focus-indicator.spec.ts`
**When** the chore is delivered
**Then** the 10 exhaustive page/dialog Tab tours run in light theme only and `"each kind of control"` (`L486–608`) runs in both light and dark themes.

### S3: Remaining repeat loops run only where a repeat can fail alone

**Given** `roadmap-items-cut.spec.ts`, `moved-mark.spec.ts`, `moved-travel.spec.ts`, `shell.spec.ts`, `unpublished-changes.spec.ts`, and `typography.spec.ts`
**When** the chore is delivered
**Then** English runs strictly shorter than Welsh (`shell.spec.ts`, `moved-mark.spec.ts`), non-breakpoint axe repeats (`roadmap-items-cut.spec.ts`), Vitest duplicates (`moved-mark.spec.ts:233–250`), and split identical boots (`moved-travel.spec.ts`, `unpublished-changes.spec.ts`, `typography.spec.ts`) are merged or removed.

### S4: E2E checks pass and `CHO-014` guarantees hold

**Given** `pnpm editor:test:e2e`, `pnpm editor:lint`, `pnpm editor:typecheck`, and `pnpm knip`
**When** the chore is delivered
**Then** every check passes and `CHO-014` S4 (as amended by `CHO-014` D16), S5 and S9 hold for every cut.

## Decisions

- **D1** (owner, 2026-12-08, workspace test audit, amending `CHO-014` D7 via `CHO-014` D16): drop the dark-theme repeat on the 10 exhaustive Tab tours in `focus-indicator.spec.ts` while keeping both light and dark themes on `"each kind of control"`.
- **D2** (owner, 2026-12-08, `$refine-sizing`): split from `CHO-085` as a `CHO-014` sub-chore isolating look, accessibility, focus-indicator and repeat loops (`e2e` only).

## Out of scope

- Chrome/dialog/geometry specs (`CHO-085`) and editing/nav/list/`FakeApi`/`full-stack/` specs (`CHO-090`).
- `structure.spec.ts` aria snapshots, `styles.spec.ts`, `preferences.spec.ts`, and Sheets-only auth scans retired in `EPC-028`.
- Any change to editor production code.
