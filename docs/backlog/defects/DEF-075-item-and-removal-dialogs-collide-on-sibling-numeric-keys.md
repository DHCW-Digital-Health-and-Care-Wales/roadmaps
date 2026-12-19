# DEF-075: Item and removal dialogs collide on sibling numeric React keys

- **Status**: Needs triage — found during CHO-128 delivery (`vitest related`)
- **Severity**: Low — emits React duplicate-key errors whenever a Product Lead uses both the item dialog and the removal dialog on the same roadmap page, and risks React mis-reconciling closed/opening sibling dialogs
- **Area**: Features/UI
- **Epic**: EPC-011-adding-roadmaps-and-items
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Haiku — prefix two sibling React `key` props in `RoadmapItems` and assert zero duplicate-key console errors in a component test
- **Delivered**: _(PR link in merge history)_

## Summary

On a roadmap's page, the item dialog (add/edit) and the item removal confirmation dialog both stay mounted after closing so focus can return cleanly, and each uses an independent opening counter (`1`, `2`, …) as its React `key`. Because the item list renders both dialogs as direct siblings inside the same React fragment, opening both dialogs the same number of times gives two sibling elements the exact same key (`1`, `2`, …). React logs `Encountered two children with the same key` errors in development and test runs (seen across five page test suites) and warns that duplicate sibling keys can cause components to be duplicated or omitted.

## Reproduce

At commit `9c22d0f8ed3e7de4e70ea9451a6aae9d5bd81874` (and still present at `591103be3a39b41eb44b9ea77b8db5e50e13dca2`) on `main`:

1. Run `cd apps/editor && ./node_modules/.bin/vitest run src/features/roadmaps/pages/roadmap-detail-page-adding.test.tsx -t "is dropped by Remove once asked"` (opens both dialogs twice, colliding on key `'2'`), or run `-t "shows the six headings once it has an item"` (colliding on key `'1'`).
2. Or on a roadmap page in development mode: open **Add an item** (or **Edit** on an item), close it, then open **Remove** on an item (both counters now equal `1`).

**Expected**: Both sibling dialogs carry distinct React keys, with zero React duplicate-key warnings in stderr or the browser console.

**Actual**: Step 1 logs `Encountered two children with the same key, '2'` on stderr (`An empty roadmap (STY-046 S8)` logs key `'1'`), and the same React duplicate-key error appears on stderr across `roadmap-detail-page-adding.test.tsx`, `roadmap-detail-page-removing.test.tsx`, `roadmap-detail-page-compact.test.tsx`, `roadmap-detail-page-draft-save.test.tsx` and `roadmap-detail-page-one-language.test.tsx`.

## Cause

Verified in `apps/editor/src/features/roadmaps/components/roadmap-items.tsx` (`lines 286–294`):

- `useItemDialog` (`apps/editor/src/features/roadmaps/editing/use-item-dialog.ts`) and `useRemovalDialog` (`apps/editor/src/features/roadmaps/editing/use-removal-dialog.ts`) each expose `drawn.key` as a 1-based numeric `count` and keep `drawn` non-null after closing so focus returns cleanly.
- `RoadmapItems` renders `<ItemDialog key={itemDialog.drawn.key} ... />` and `<RemovalDialog key={removalDialog.drawn.key} ... />` as siblings inside the same `<>…</>` fragment without namespace prefixes (e.g. `` `item-${String(itemDialog.drawn.key)}` `` and `` `removal-${String(removalDialog.drawn.key)}` ``).

Search for every `drawn.key` and keyed `*Dialog` site across `apps/editor/src`:

- `rg -n 'drawn\.key' apps/editor/src` — `2` sites, both in `apps/editor/src/features/roadmaps/components/roadmap-items.tsx:287,291` (**affected**).
- `rg -n 'key=\{[^}]*\.key\b' apps/editor/src` — `11` sites across `6` files; the other `9` sites are distinct list-item keys (`pageItem.key`, `group.key`, `each.key`) with no sibling numeric collision.

## Acceptance criteria

### S1: Sibling item and removal dialogs keep distinct React keys across repeated openings

**Given** a Product Lead on a roadmap's page with editing access
**When** they open and close the item dialog (add or edit) and then open the removal dialog (once or repeatedly so both opening counters match)
**Then** `ItemDialog` and `RemovalDialog` carry distinct namespaced React keys in `RoadmapItems` and emit zero React duplicate-key console errors
**And** `roadmap-detail-page-adding.test.tsx` and `roadmap-detail-page-removing.test.tsx` pass without `Encountered two children with the same key` stderr output.

## Decisions

_(Pending owner triage.)_
