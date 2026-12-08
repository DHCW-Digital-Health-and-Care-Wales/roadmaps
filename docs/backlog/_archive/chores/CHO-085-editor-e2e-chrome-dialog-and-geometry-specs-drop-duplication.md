# CHO-085: Editor E2E chrome, dialog/panel and geometry specs hold only browser-only behaviour

- **Status**: Done — 2026-12-08; `control-row.spec.ts` merges into
  `roadmap-controls.spec.ts`, `pinned-dialog.spec.ts` and `side-panel.spec.ts` into
  `form-surface.spec.ts`, `closing-a-dialog`, `item-tags` and `field-icons` go, and the
  chrome specs drop repeat runs and cosmetic geometry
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
- **D2** (owner, 2026-12-08, `$refine-sizing`): split the 41-file E2E chore into three independent `CHO-014` sub-chores — `CHO-085` (10 chrome/dialog/geometry specs, `e2e` only), `CHO-090` (22 files: Vitest-duplicate editing/nav/list specs, `sheets-writes`, `FakeApi`/fixtures and `full-stack/` trims), and `CHO-091` (9 files: look, `accessibility`, `focus-indicator` and repeat loops).
- **D3** (agent, 2026-12-08, delivery): the positions `item-tags.spec.ts` and
  `field-icons.spec.ts` held go unheld, under S2 and D1: STY-075 S1–S4's tags side by
  side at a card's foot, wrapped under each other in a narrow card and still as a compact
  row opens, and STY-079 S1 and S10's icons level with their labels, as tall as the text
  and in its colour; STY-075 S1's order, the moved label before the pending tag; and
  the building icon's place before Organisations. Which tags and icons show stays held
  by `roadmap-detail-page-moved-mark.test.tsx` and
  `roadmap-detail-page-field-icons.test.tsx`, which also holds the tag icon before Tags.
  The archived STY-075 and STY-079 stay as they were (CHO-038's precedent).

## Out of scope

- Editing/navigation/list Vitest duplicates, `FakeApi` and `full-stack/` trims (`CHO-090`), and look/accessibility/focus-indicator loops (`CHO-091`).
- Sheets-only E2E fakes and specs retired in `EPC-028`.
- Any change to editor production code.

## Delivery

### Departures

- **Counts** (agent, re-read case by case at `289df4b4`, CHO-014 D12): the ten specs go
  from 3,852 lines and 144 runs to five specs, 2,786 lines and 82 runs (1,066 lines
  and 62 runs fewer), against the estimate's ~2,000–2,200 lines and ~73–79 runs.
  `accessibility.spec.ts` gains 14 lines and no run. By file (lines, runs):
  `roadmap-header` 541, 24 → 521, 22; `control-row` 482, 19 → merged; `roadmap-controls`
  465, 14 → 784, 21; `placement-navigation` 352, 13 → 307, 9; `roadmap-items-compact`
  648, 25 → 602, 12; `closing-a-dialog` 204, 10, `pinned-dialog` 439, 15 and `side-panel`
  298, 10 → `form-surface` 572, 18; `item-tags` 370, 13 and `field-icons` 53, 1 → deleted.
  The five chrome specs give 274 lines and 31 runs, not ~1,200 lines and ~43 runs: once
  each reflow, stuck-strip, focus, 400%-zoom, scroll-spy, `DEF-021` and `DEF-038` test was
  traced, most of their lines hold one of those guards, and they stay.
- **`control-row.spec.ts` into `roadmap-controls.spec.ts`** (agent): eight runs move
  across: the long-address and 360px Welsh phone tops, the phone's two-row stuck strip,
  the tablet strip at 820px, the Welsh stuck Jump to cut on one line, the foot bar at
  640px, Save on a phone, and the phone's tour clear of both bars. The foot bar's Welsh
  phone run folds into `roadmap-controls`' Welsh pinned-controls test (now two changes
  pending, the count, Publish and Discard on one row, Publish with no icon). Cut, each
  still held:
  - "one jump control at N px" (5 runs): the jump control at the top is held by
    `roadmap-header.spec.ts` (375 and 820px in English, 375 and 768px in Welsh). The
    stuck row's controls in view are held by `placement-navigation.spec.ts`'s stuck-row
    runs (640 and 768px in Welsh) and `roadmap-items-compact.spec.ts`'s long-title runs.
    The 768px Welsh run now checks the six stuck links, each in view. The current placement
    is held by `placement-navigation.spec.ts` "marks the placement the page is in".
  - The tablet strip's 1280px run: the strip at 820px holds the same branch with less
    room.
  - The foot bar in English at 375px: the Welsh run at the same width holds its longer
    count and the hidden icon.
  - The tour clear of the bars on an iPad and a desktop: the desktop tour is
    `roadmap-controls`' "keeps every control focused by Tab", and the jump on each width
    is `placement-navigation.spec.ts`'s.
  - "Pins nothing below 500px of height" at 812×375: pinning is `(min-height: 500px)`
    alone (`apps/editor/src/components/layout/pinning.ts`), held by the 400% zoom run at
    320×200.
- **Cosmetic geometry cut** (agent, `apps/editor/tests/e2e/AGENTS.md`, _What earns an E2E
  test_): 40px and 32px heights and widths, each right edge within 1px of the
  content's, `x` equal to the title's, the facts 16px under the title, the title on one
  line beside its buttons, Add an item under two thirds of the row, the notice's button
  within 13px of its edge, the strip's links at the menu button's edge, the title's
  middle within 1px of Add an item's, and the Jump to menu's names, counts and dots lined
  up to a tenth of a pixel. Kept: the order and row of every control, and whether a
  control is its icon: More (two `svg`s, or under 70px wide), Add an item stuck on a
  phone (under 70px) and a phone row's Move and Edit (under 40px). Clear of the shadow becomes
  clear of More's box, and level with Add an item becomes Add an item above the title's
  foot. The menu's marks, one per row, are held by
  `roadmap-detail-page-placement-navigation.test.tsx` "lines up its marks (STY-084)".
- **One axis at a time** (agent):
  - `roadmap-header.spec.ts` "opens on the title" runs in English alone (4 → 2); Welsh
    at those layouts is held by its "fits N px in Cymraeg" runs, whose 375px runs now
    check Add an item, Jump to and Compact view on one row.
  - `roadmap-controls.spec.ts` "keeps … in view" keeps its phone run. The desktop run's
    count and Publish are held by its desktop publish, failure and expired-session runs,
    and its stuck title by the 820px strip and `roadmap-header.spec.ts`'s stuck-row
    focus tests.
  - `placement-navigation.spec.ts` "jumps to Later" keeps the iPad and the phone. A
    desktop link's jump is held by the reduced-motion run and "jumps from the links at
    the top", and "4 copies" becomes three: those two runs and the phone tour's.
  - The stuck row at 640px runs in Welsh alone.
  - `roadmap-items-compact.spec.ts`: the desktop row and the flagged Welsh row run at
    768px alone, since 1024px has 768px's room beside the 256px navigation
    (`DEFAULT_NAVIGATION_WIDTH`). "Puts an unplaced item's flag in the line" goes: its
    one-line height is the row loop's, which includes the flagged row. "Opens a row in
    place" runs at 1280px alone, since the three-line cut takes no breakpoint and a
    phone's title is never cut ("a phone's row"); its 375px run's reflow moves into "a
    phone's row", which now opens the long description, details and title, each shown
    whole, and checks no sideways scroll. "Leaves a row as it is" merges into
    "opens and closes a row by a press" at each width (4 → 2 runs). The long-title
    switch runs at 375px in English and at 640 and 768px in Welsh (5 → 3).
- **Axe** (agent): the four compact-view scans in `roadmap-items-compact.spec.ts` go.
  The closed compact view was already scanned by `accessibility.spec.ts`'s STY-071 test
  at 1280 and 375px in both themes; an opened row was not, so that test now opens "Example
  card with every column", its long details' Show more shown, and scans again: every
  scan still runs in both themes (CHO-014 S4). The cut scans also took in an unplaced
  item's flag in a compact row; that flag (`HorizonFlag`, shared with the card) is
  scanned in both themes in the card view by `accessibility.spec.ts`'s STY-031 test.
- **`closing-a-dialog.spec.ts`** (agent), deleted; each check is still held:
  - The close button in view as a form opens, the title's text clear of it (S1, S9):
    `form-surface.spec.ts`'s phone test, where the room is least; its place at the right
    edge, level with the title, goes as cosmetic. Its scrolling away on a phone, and
    staying pinned on a laptop, are that file's phone and laptop tests.
  - The close button closes as Cancel: `form-dialog.test.tsx` (S2, through the caller)
    and `roadmap-detail-page-editing.test.tsx` (Cancel).
  - A click outside each of four forms: one run, of the item's form, in
    `form-surface.spec.ts`, since every form is `FormDialog`. It keeps focus back on
    Edit after the close button. `removing-an-item.spec.ts` holds the question's.
  - Its name and hidden icon: `dialog.test.tsx` and `form-dialog.test.tsx` (S4).
  - Tab from the footer's last control wrapping to the close button: the item dialog
    tour of `focus-indicator.spec.ts`, whose last stop is the close button and whose Tab
    wraps to the first field, and `dialog.test.tsx` S6 (DOM order). Shift+Tab's wrap back
    is Base UI's focus guard, left to the library.
  - An alert dialog's missing close button: `dialog.test.tsx` STY-068 S8.
- **`pinned-dialog.spec.ts` and `side-panel.spec.ts` into `form-surface.spec.ts`**
  (agent):
  - The laptop's pinned item form (both files) is one test, keeping the hairlines, the
    unsqueezed header and footer, and the dimmed page.
  - The phone's form rising from the foot and scrolling as one piece is one test.
  - The short, wide screen's "scrolls as one piece" is one test (it ran in both files),
    keeping `pinned-dialog`'s title in view as it opens and title and close button
    gone once Cancel is scrolled to.
  - The question's centred box and its content's height are one test; its header's
    0px border goes as cosmetic, and its header being no stop while it fits is
    `dialog.test.tsx` "is no stop and no region while its content fits".
  - "Buttons at the panel's foot" runs once, for Add a roadmap. The edit-item,
    add-item and roadmap forms' panels are held by the laptop tests.
  - Cut: `side-panel.spec.ts:151–172`, a test of `boxesOf` waiting out a running slide
    (DEF-025's fixture, which every geometry read here uses); and the add-item dialog's
    24px padding under its buttons on a phone and held landscape (2 runs), cosmetic,
    its scrolling as one piece held by the item form's phone and landscape runs.
  - The reduced-motion block keeps the side panel's runs as they were; the pinned
    tests keep the default motion they had. `DEF-026` keeps both surfaces.
- **`item-tags.spec.ts` and `field-icons.spec.ts`** (agent): deleted, under D3.
- **Pointers** (agent): `editing-an-item.spec.ts` and `editing-a-roadmap.spec.ts` name
  `form-surface.spec.ts` for the click outside, and EPC-018's `delivery-notes.md` keeps
  its one-`page.evaluate` rule without `item-tags.spec.ts`'s `placesIn` as its example.
  `fixtures/layout.ts` no longer exports `centre`, used only by `levelWithOrUnder` now.
- Archived records that cite a cut or merged test stay as they were.

### Contract for dependents

- `roadmap-controls.spec.ts` owns the stuck strip's shape per width and the foot bar's
  one row (STY-052, STY-060); `roadmap-header.spec.ts` the top of the page;
  `placement-navigation.spec.ts` the jump and the current placement.
- `form-surface.spec.ts` owns where a form opens (side panel, dialog, phone) and what of
  it stays in view (STY-076, STY-077, STY-083, CHO-026), and the one check that a click
  outside a form does nothing. A new form surface or pinned part extends it.
- `accessibility.spec.ts`'s STY-071 test scans the compact view closed and with a row
  opened.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | The four chrome specs left, `form-surface.spec.ts` and `accessibility.spec.ts` pass locally: 166 of 167 on the first run; the one failure was a check this delivery added to the long-title switch (the view's buttons in the viewport, below the fold at 768×900), removed. Before review they passed 165 of 165. The opened-row scan goes red (`image-alt`) in all four runs at `accessibility.spec.ts:242`, its closed scans green, when an `<img>` without `alt` is planted in `compact-item-row.tsx`'s opened content, restored from a saved copy. A 500px `minWidth` planted on that opened content turns "a phone's row" red at its opened-row `scrollsSideways` (line 248), its closed-row check green. After round 1's fixes the five changed specs pass 82 of 82. Every reflow (`scrollsSideways`), stuck-strip, 400%-zoom, `DEF-021`, `DEF-038` and scroll-spy test is listed in Departures as kept or held. |
| S2       | `form-surface.spec.ts` passes (18 runs); the five specs are deleted, and Departures names where each of their checks is held.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| S3       | `pnpm editor:lint`, `editor:typecheck`, `knip`, `test:docs` and `format:check` pass; the full Playwright suite runs on the PR's CI under the owner's targeted-local-tests override.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
