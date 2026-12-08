# CHO-091: Editor E2E look, accessibility, focus-indicator and repeat loops run each state only where it can fail alone

- **Status**: Done — 2026-12-08; the nine look, accessibility, focus-indicator and
  repeat-loop specs go from 174 runs to 124, every distinct scan state still in both
  themes, the page and dialog focus tours in the light theme alone (D1), and the
  moved mark's "Placed" guard moved into Vitest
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

## Delivery

### Departures

- **Counts** (agent, re-read case by case at `8ce40df7`, CHO-014 D12): the nine specs go
  from 3,676 lines to 3,492 (184 fewer) and from 174 runs to 124 (50 fewer), against
  the estimate's ~750–900 lines and ~60 runs. By spec (lines, runs):
  `accessibility` 1,204, 83 → 1,169, 63; `focus-indicator` 610, 22 → 619, 12;
  `quick-add` 312, 10 → 269, 7; `roadmap-items-cut` 316, 11 → 277, 7; `moved-mark`
  251, 12 → 227, 8; `moved-travel` 567, 15 → 542, 13; `shell` 189, 14 → 182, 10;
  `unpublished-changes` 123, 4 → 103, 2; `typography` 104, 3 → 104, 2. Fewer lines than
  estimated: the estimate counted whole repeated tests, but most repeats here are
  separate boots of states that are distinct, so their merges keep each step and scan
  and drop only the boot. `roadmap-detail-page-moved-mark.test.tsx` gains one test
  (below). The Measurement's line numbers were at `89fa8d21`; at `8ce40df7` the six item
  dialog tests sit at `accessibility.spec.ts:746–921`, the drawer tests at `L295–397`, the
  width loop at `L203–267`, the language loop at `L399–431`, the empty Product C tests at
  `L547–568` and `L616–649`, and the keyboard walk after the review's scan at
  `L1111–1128`; the other specs' line numbers held.
- **`accessibility.spec.ts`** (agent), each change in both themes; every scan the merges
  keep still runs in both:
  - The six item dialog tests, each a boot that opens `openEditItemDialog` on Product A,
    become two: organisations, tags and details shut, open and changed, in one boot; and
    no tags, no details, no organisations and the Welsh tags that can't be changed, in
    another. Every one of their 20 scans runs, after the same assertions.
  - The width loop's two tests run once each, resizing in place of a second boot. The
    moved mark scans the card, the compact row and the opened row at 1280px, then the
    compact view at 375px with its pressed one-button switch, the label cut to "Moved"
    and the row still open, which keeps `CHO-085`'s opened compact-row scan at both
    widths. Its 375px cards view goes: the card and its label have no breakpoint, the
    1280px card is scanned, and the phone's cards view around it is scanned at 375px by
    the placement navigation, removal and order tests. The top of a roadmap not published
    scans its notice, Product details open and More at 375px, then Product details and
    More at 1280px, where its placement links show, then the banner dismissed. Its
    1280px scan before Product details opens (the closed disclosure, scanned at 375px)
    and its 375px scan after the banner goes (the 1280px one is kept) go.
  - The drawer's own test (STY-054 S5) and the drawer ends of the search (STY-061) and
    families (STY-062) tests go, and search and families share one boot. The drawer is
    `SheetContent` in `bg-sidebar text-sidebar-foreground`, the sidebar's tokens, so its
    narrowed, no-match and closed-family states are the sidebar's, scanned at 1280px;
    the current page's link is scanned in the sidebar by the shell navigation test; and
    the drawer itself, with its menu button's dot and the pressed count still pressed,
    is scanned by the count test (STY-063), now titled for STY-054 S5 too.
  - The phone page's English run (STY-021 S11) goes. Welsh is the longer copy, so its
    run holds the 375px reflow, and the heading levels are the same structure in either
    language; English `main` at 375px is in every English full-page scan at 375px. Its
    reflow and heading checks, which no theme changes, run in the light theme alone.
  - The English empty Product C test merges into the Welsh one: the duplicate empty
    `main` scan at 375px goes, and the adding form from the panel and "Publish roadmap"
    listing the new item are scanned in Welsh. The English publish dialog listing a new
    item stays scanned by "adding an item", at 1280px.
  - A co-lead's review in Welsh: the keyboard walk after its scan and its reflow check,
    which no theme changes, run in the light theme alone; the scan runs in both.
  - Kept as they were: `CHO-090`'s `fieldOf` in the family test, the hold test's
    light-only keyboard check, and the light-only runs at the end (DEF-002 S1, CHO-026 S1).
- **`quick-add.spec.ts`** (agent):
  - The two scans of the dialog "Add more details" opens (`L295–311`) go. It is the item
    dialog adding (STY-046), whose empty, refused and "Add and start another" states
    `accessibility.spec.ts` scans in both themes; a title already typed changes only its
    text.
  - The field's layout at 375px and 768px (`L207–273`) becomes one boot, in Welsh: the
    cards and compact views at 375px, where Add and Cancel sit under the field, then the
    compact view at 768px, the narrowest width with them beside it. Each asserts Add,
    Cancel and "Add more details" in view and within the list's edges, and nothing
    scrolling sideways, which is new. The 40px heights, the centring within 1px, the
    order under or beside, and "Add more details" inside the field's end go as cosmetic,
    as does the cards view at 768px, laid out as at 375px but wider. The field opening
    focused with no placeholder is `roadmap-detail-page-quick-add.test.tsx`'s "opens in
    its place, focused, … and no placeholder"; focus is still the run's precondition.
- **`focus-indicator.spec.ts`** (agent, D1): the ten page and dialog tours run in the
  light theme alone, and "each kind of control" in both. No control under
  `apps/editor/src/{components,features}/` has a `dark:` style (four comments name it,
  as a rule kept).
- **`roadmap-items-cut.spec.ts`** (agent):
  - The axe scans at 1280px, both themes, go: the card has no breakpoint (the spec's own
    S1 note), so its cut and opened fields are scanned at 375px in both themes, and the
    page around a card at 1280px is `accessibility.spec.ts`'s.
  - "In Welsh at 375px" goes. Its Welsh names are `roadmap-item-card.test.tsx`'s "says
    Show more and Show less in Welsh, naming the field". The 375px reflow with a field
    opened, which only it checked, is now asserted in the English 375px test after
    opening; the Welsh control shows two short words, "Dangos llai".
  - Its two resize tests share one boot: a field opened at 375px stays open at 1280px and
    back at 375px, and focus stays on "Show less" when widening lets another field fit.
- **`moved-mark.spec.ts`** (agent):
  - The compact row's label runs in Welsh alone, at its three widths: the Welsh label is
    the longer, and whether it is cut is judged by the list's `@container` width
    (`@4xl`), which no language changes. The English cut form "Moved", hidden from
    screen readers, is now asserted by the new Vitest test.
  - "A compact row's “Placed” shows whole…" (`L233–250`, D19) moves into Vitest, not
    out. The cited holder, "labels an unplaced item given a placement by its menu
    “Placed”", runs in the cards view, where no label is cut, so it held the label but
    not the guard. `roadmap-detail-page-moved-mark.test.tsx` gains "cuts a compact row's
    label to its “Moved” for a list too narrow for it, but never a “Placed” (S3, D19)",
    which checks the cut form is there for "Moved up" and absent for "Placed".
- **`moved-travel.spec.ts`** (agent): the four no-travel boots (`L442–523`) become two,
  reduced motion and a browser without view transitions. Each puts an order back with
  "Undo order" (STY-073 S2) and then moves an item (S4), with every assertion of both.
- **`shell.spec.ts`** (agent): the header's navy (`L35–38`) goes, held in both themes by
  `styles.spec.ts`' "the start page uses the header, button, page and font tokens", and
  the test is renamed to what it asserts. The service name runs in Welsh alone at its
  four widths: each Welsh name is longer than its English ("Golygydd Mapiau Trywydd
  hafan", "Mapiau Trywydd hafan"), and which name shows comes from the same
  `sm:hidden` and `max-sm:hidden` spans in either language (`app-header.tsx`), which the
  Welsh runs hold at each width. The English strings are `app-shell.test.tsx`'s DEF-002
  test's.
- **`unpublished-changes.spec.ts`** (agent): the three boots of `twoChangedThenFamilies`
  become one, which checks the dot on the navigation, then on the focused entry, then on
  the phone's menu button after a resize.
- **`typography.spec.ts`** (agent): the type scale is read at 1280px and then at 375px
  after a resize, in one boot.
- **Guides** (agent): no line in an `AGENTS.md` goes stale.
  `apps/editor/tests/e2e/AGENTS.md`'s _Look checks_ already sets the one-theme tours.

### Contract for dependents

- A new page or dialog tour in `focus-indicator.spec.ts` goes in its light-theme
  describe, unless a control adds a `dark:` focus override.
- `accessibility.spec.ts` scans a state once per theme: a new state joins the boot that
  reaches it rather than a boot of its own, and a width or a language repeats a scan
  only where the components shown differ.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                     |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `accessibility.spec.ts` passes 63 of 63 and `quick-add.spec.ts` 7 of 7 locally; Departures names where each cut scan and assertion is held.                                                                                                                                                                                                                 |
| S2       | `focus-indicator.spec.ts` passes 12 of 12: ten light tours and "each kind of control" in each theme; `grep -rn "dark:" apps/editor/src/{components,features}` finds comments alone.                                                                                                                                                                         |
| S3       | The six repeat-loop specs pass 42 of 42 locally. The new Vitest test passes, and fails with `moved-label.tsx`'s guard removed (`const short = shortens`), restored from a saved copy; its file passes 40 of 40.                                                                                                                                             |
| S4       | `pnpm editor:lint`, `editor:typecheck`, `knip`, `test:docs` and `format:check` pass; the nine specs pass 124 of 124 locally, and the whole Sheets suite runs on the PR's CI under the owner's targeted-local-tests override. Every scan kept runs in both themes, every tour still runs (D1), and Departures lists each cut with where it is held (S5, S9). |
