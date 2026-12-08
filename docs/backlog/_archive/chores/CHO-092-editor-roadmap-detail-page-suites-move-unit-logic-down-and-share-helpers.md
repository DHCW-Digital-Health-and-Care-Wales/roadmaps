# CHO-092: Editor roadmap-detail page suites move hook/component logic down, remove cross-seam duplicates and share setup helpers

- **Status**: Done — 2026-12-08; `useMovedMark` and `FieldName` are tested at their own
  seams, the 27 detail-page suites go from 633 tests to 569 and 16,413 lines to 15,425,
  and the detail-page suites take `main`, `card`, `titlesUnder` and `publish` from
  `testing/roadmap-page.ts`
- **Type**: Refactor
- **Area**: Features/UI (tests only)
- **Epic**: standalone
- **Parent**: CHO-014
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-006
- **Suggested model**: Sonnet — adds direct hook/component tests for `useMovedMark` (`moved-mark.ts`) and `field-name.tsx`, trims cross-seam repeats in `roadmap-detail-page-*` suites, and exports shared page-test helpers from `testing/roadmap-page.ts`
- **Delivered**: _(PR link in merge history)_

## Summary

Fifteen `roadmap-detail-page-*.test.tsx` suites (~11,000 lines) carry ~1,100–1,250 lines of slow full-page renders that duplicate lower seams or test hook/component logic at the page layer: `moved-mark` boots the full page 22 times for keep/clear transitions in `editing/moved-mark.ts` (a 152-line `useMovedMark` React hook with no direct hook test); `field-icons` boots the full page 11 times for an untested 40-line `components/field-name.tsx`; `choosing-organisations` stacks `STY-034` and `STY-038` without folding; four files repeat `ProductDetails`/`RoadmapFacts` assertions; and `main()`/`card()`/`titlesUnder()`/`publish()` helpers are copy-pasted across detail-page suites instead of exported from `testing/roadmap-page.ts`. Done looks like: `useMovedMark` (`moved-mark.ts`) and `field-name.tsx` have direct hook/component tests, each detail-page suite keeps only page-level wiring/focus/announcement checks, and touched detail-page suites use shared helpers from `testing/roadmap-page.ts`.

## Measurement

At commit `89fa8d21` (estimates to re-verify case by case at delivery, `CHO-014` D12):

| Area                                                               | Measurement                                                                                                                                                                                                                                                                                                                                            | Verdict                                                                                                                                                                                                                        |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `roadmap-detail-page-{moved-mark,field-icons}.test.tsx`            | 998 lines (`moved-mark` 649L, 22 full-page renders for keep/clear state transitions in the 152L `useMovedMark` hook `editing/moved-mark.ts`; `field-icons` 349L, 11 full-page renders for 40L `components/field-name.tsx`)                                                                                                                             | Add a direct `useMovedMark` hook/state-transition test (`editing/moved-mark.test.ts` ~100–130L) and `components/field-name.test.tsx` (~40L); slim both page suites to wiring tests (~350–450L / 25–27 full-page renders saved) |
| `roadmap-detail-page-choosing-organisations.test.tsx`              | 581 lines: `STY-034` (`L113–296`) and `STY-038` (`L298–581`) stacked without folding + re-tests `sort-organisations`, `pending-changes`, `OpeningField`                                                                                                                                                                                                | Merge & slim (~170L / 8 tests saved)                                                                                                                                                                                           |
| `ProductDetails` / `RoadmapFacts` / Header repeats across 4 files  | `header.test.tsx:125–150,281–291,323–335,375–383`; `editing.test.tsx:1946–1962,1985–2017`; `last-updated.test.tsx:108–122`; `items.test.tsx:308–315,464–490,757–769`                                                                                                                                                                                   | Delete/merge (~180L / 13–14 renders saved)                                                                                                                                                                                     |
| Remaining detail-page cross-seam & intra-file overlaps             | `adding.test.tsx:1352–1444`, `quick-add.test.tsx:653–708`, `editing.test.tsx:256–269` vs `540–558` (~80L); `compact.test.tsx:477–585` (~55L); `details.test.tsx:536–546,935–978` & `tags.test.tsx:525–535` (~52L); `organisations.test.tsx:47–120` (~50L); `publishing-roadmap.test.tsx:458–556` (~45L); `moving.test.tsx:413–422` (10L verbatim dupe) | Slim/merge (~290L / ~22 tests saved)                                                                                                                                                                                           |
| Copy-pasted setup helpers in touched `roadmap-detail-page-*` files | `main()`, `card()`, `titlesUnder()`, `publish()` repeated across detail-page suites                                                                                                                                                                                                                                                                    | Export from `features/roadmaps/testing/roadmap-page.ts` and adopt across the touched detail-page files (~120–150L saved)                                                                                                       |

## Acceptance criteria

### S1: `useMovedMark` and `field-name.tsx` are tested at their lowest seams

**Given** `editing/moved-mark.ts` (`useMovedMark`) and `components/field-name.tsx`
**When** the chore is delivered
**Then** `editing/moved-mark.test.ts` holds `useMovedMark`'s keep/clear state-transition cases and `components/field-name.test.tsx` holds `field-name.tsx`'s component cases, and `roadmap-detail-page-moved-mark.test.tsx` and `roadmap-detail-page-field-icons.test.tsx` keep only page-level wiring checks.

### S2: Roadmap-detail page suites drop cross-seam duplicates and share helpers

**Given** the `roadmap-detail-page-*.test.tsx` files in Measurement and `features/roadmaps/testing/roadmap-page.ts`
**When** the chore is delivered
**Then** the duplicated cases in Measurement are merged or removed while preserving every focus, announcement, card and wiring assertion
**And** `main`, `card`, `titlesUnder` and `publish` are exported from `features/roadmaps/testing/roadmap-page.ts` and used by the touched detail-page suites.

### S3: All editor checks pass and `CHO-014` guarantees hold

**Given** `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:test`, and `pnpm knip`
**When** the chore is delivered
**Then** every check passes and `CHO-014` S4, S5, S8 and S9 hold for every cut.

## Decisions

- **D1** (owner, 2026-12-08, `$refine-sizing`): split from `CHO-086` as a `CHO-014` sub-chore isolating `roadmap-detail-page-*` suites and shared `roadmap-page.ts` helpers.

## Out of scope

- `roadmaps-api`/`components`/`app`/`domain`/`msw-server.test.ts` (`CHO-086`) and `families-page`/`roadmaps-page*`/`navigation`/`hooks`/`auth`/fake self-tests (`CHO-093`).
- Sheets-only detail-page blocks retired in `EPC-028` (`CHO-014` D13).
- Any change to editor production code.

## Delivery

### Departures

- **Counts** (agent, re-read case by case at `cd7bef2f`, `CHO-014` D12): the 27
  `roadmap-detail-page*.test.tsx` suites go from 633 tests to 569 (64 fewer) and from
  16,413 lines to 15,425 (988 fewer), and `testing/roadmap-page.ts` from 144 lines to
  177; the new `editing/moved-mark.test.ts` (24 tests, 503 lines) and
  `components/field-name.test.tsx` (7 tests, 52 lines) hold what moved down. By changed
  suite (lines, tests): `moved-mark` 667, 40 → 420, 24; `choosing-organisations` 581, 25
  → 404, 13; `field-icons` 349, 11 → 303, 8; `header` 384, 20 → 340, 15; `items` 807, 24
  → 756, 21; `last-updated` 414, 17 → 386, 15; `editing` 2,051, 71 → 2,001, 67; `adding`
  1,630, 62 → 1,586, 60; `quick-add` 801, 37 → 781, 35; `compact` 594, 23 → 530, 20;
  `details` 1,221, 43 → 1,192, 38; `tags` 986, 40 → 957, 39; `organisations` 181, 7 →
  129, 4; `publishing-roadmap` 631, 23 → 627, 21; `moving` 663, 25 → 636, 24; eleven of
  the other twelve lose only their copied helpers, and `matching` is unchanged. Fewer
  tests go than the estimate's ~65–70, and the hook test is longer than its ~100–130
  lines: it drives `useMovedMark` through the real pending-changes store and items read
  (`renderHookWithProviders`), so a co-lead's change and a read are the ones the page
  makes, rather than a hand-built state.
- **S1, `useMovedMark`** (agent): `editing/moved-mark.test.ts` holds every keep and clear
  case the page suite booted the page for. The page suite keeps what only the page holds:
  each control that marks (the Move menu within and across placements, the item dialog,
  Remove's Not doing, the compact row's cut label and its "Placed", which `CHO-091`
  added), what a mark shows (labels, New and Changed beside it, the announcements, the
  scroll to it, the Welsh), and one change of each kind the page wires to the hook:
  "Undo order" (D12's item left last), "Undo changes", a Refresh, "Publish roadmap",
  a publish of changes, a switch of view, an edit in the dialog and leaving the page.
  Cut, each with its holder in `moved-mark.test.ts`: "goes to the item moved next" and
  "is labelled for the last move of the same item…" (S6, "marks the item moved last");
  kept by "Undo order" on another placement, by "Undo changes" on an item moved within
  its placement (also `pending-orders.test.ts` "is left alone by an item's Undo
  changes…"), when a new item goes from before it (D17), and by a refused or failed
  publish (D12; "through a publish that wrote nothing", refused, not-listed and failed;
  a failed publish keeping the changes is `roadmap-detail-page-editing.test.tsx` "keeps
  the changes and says why when the write fails…"); cleared by "Undo order" on its own
  placement (the simpler of the two), by "Undo changes" back into a placement whose
  order is pending, by "Discard all" alone and after a move back that a Refresh kept, by
  a Refresh after a move that came to no change (both), one that finds the item gone or
  holds the move, and by removing it, not undone by "Undo removal". Each of the hook's
  conditions was broken in turn and a test went red (Scenario evidence). `moved`
  marking nothing when the item it is given shows nowhere is a guard with no trigger
  from the page (a move never takes an item off it), so no test holds it.
- **S1, `FieldName`** (agent): `components/field-name.test.tsx` holds which names carry
  which icon (tags, organisations on a card, `organisationIds` in a form and a review),
  that it goes before the name, hidden, the name reading as it did, and that every other
  name, an inherited key such as `toString` and no field stay plain.
  `roadmap-detail-page-field-icons.test.tsx` keeps one test for each screen that draws a
  name through it (a card, an opened compact row, the item form shut and open and its
  locked Tags, the review's conflict line and a removal's Current text, What changes,
  the Welsh card, form and review); its three card tests become one, and "shows the Add
  form's the same" goes, since the add and edit dialogs draw the one `ItemForm`
  (`edit-form.tsx`'s one `FieldName`). `lucide-react` puts `aria-hidden="true"` on every
  icon itself, so dropping ours leaves the icon hidden: the tests assert the property,
  whichever sets it.
- **S2, `choosing-organisations`** (agent): STY-034's and STY-038's tests of the one
  field fold together. STY-034 S1's list of checkboxes joins STY-038 S2's opening test,
  its Welsh group label joins STY-038 S7's Welsh test, its single unknown code is
  STY-038 S5's "names an unknown code while the field is shut, and open too", and its
  "says nothing of unknown codes for an item with none" becomes assertions in STY-038
  S1's and S2's tests; STY-034 S2's test, which confirms with the field open, now names
  STY-038 S4's open case, which goes. STY-038's "reads No organisations…", "shows the
  ticks again when the field is opened a second time" and "opens shut again after Done"
  join the tests whose state they start from. Cut to lower seams: STY-034 S8's Refresh
  dropping a choice a co-lead made (`pending-changes.test.ts` "is dropped by a read that
  finds a co-lead made the same choice, in any order (S8)"), STY-038 S1's "names All
  Wales first, then the others alphabetically" (`sort-organisations.test.ts` and
  `shortNamesOf`'s "names the listed organisations among `ids` by short name, sorted…";
  the shut line's wiring stays, Video clinics' set read in another order), and STY-038
  S3's Safari shut and S7's keyboard test (`opening-field.test.tsx` "moves focus to its
  button on shutting, where pressing a button does not focus it" and "opens and shuts by
  keyboard alone"; ticking a checkbox by Space is the browser's).
- **S2, `ProductDetails`, `RoadmapFacts` and the header** (agent): the page keeps one
  test of the facts' content, `header`'s "holds the facts as plain text in one list named
  Roadmap details, ending in Product details" (its date the last update's wiring). Cut:
  `header`'s "leaves out a fact the roadmap has not got…" (`product-details.test.tsx`
  "leaves out a fact the roadmap lacks…", `roadmap-facts.test.tsx` "shows each fact only
  when the roadmap has it"); `last-updated`'s date shown and left out
  (`roadmap-facts.test.tsx`'s first and third tests, and the header test above); `items`'
  "shows no family or category…" (`product-details.test.tsx` "leaves out empty fields
  and their labels" and "says there are no product details yet…"); and `editing`'s
  "shows no Edit while the details are closed, and ends the open details in it, after
  the fields" (`product-details.test.tsx` "ends the open details in its controls, after
  the fields, and shows them only while open"; the page's Edit absent while closed is
  asserted in the next test), whose "Changed, Undo changes and Edit together once open"
  joins the closed-state test before it. `header`'s Refresh asking to reconnect is
  `items`' "asks to reconnect when the session has expired, then reads each once
  (STY-057)"; "names More "More" … an ellipsis" and "is Jump to narrower than a tablet,
  with no row of placement links" join the header's first test; the Welsh row of
  placement links with no Neidio i is the English test's branch
  (`placement-navigation`'s "is Welsh in the links from a tablet's width (S7)" holds the
  Welsh row). `items`' "has no unplaced group…" is its first test, whose headings it
  lists exactly, and its wrong-format test joins "leaves the home page's roadmap list
  alone", which read the same failure; "says something went wrong, with Retry…" stays,
  the only test of the load failure's unknown message.
- **S2, the other overlaps** (agent, re-read against the Measurement):
  - `adding`, `quick-add`, `editing`: every close route (Cancel, Escape, the corner's
    Close) reaches `FormDialog`'s one `onClose`, its `finalFocus` the caller's opener
    (`form-dialog.test.tsx` "closes the dialog as Cancel does, through the caller"), so
    each dialog keeps its routes once: `adding`'s first table and `quick-add`'s S4 table
    keep every route, and the other tables run one each (the adding panel's two focus
    tests, Cancel and Escape; `quick-add`'s run ended, Escape; the item and roadmap
    dialogs' "dropping what was typed…", Escape, beside their Safari tests' Cancel).
    `editing:256–269` and `540–558` are no duplicate: each is the Safari focus return of
    its own opener (`use-item-dialog.ts`'s card opener, `use-roadmap-edit.ts`'s), so
    both stay.
  - `compact`: "keeps a choice for the next page" and "shows Cards where the choice
    can't be read, and the switch still works" are `hooks/use-items-view.test.ts` "is
    Cards until Compact is chosen, and remembers the choice" and "shows Cards, and still
    switches for the visit, when storage is blocked"; "shows a failed read as today, with
    no switch" is the loading and expired-session tests' branch (no items read), its
    panel `items`' S8 tests.
  - `details` and `tags`: "is no change when a detail (a tag) is added and removed
    again" are `pending-changes.test.ts` "is no change once the details are as they
    were…" and "is no change once the tags are as they were…". STY-039 S20's two tables
    run their rows in one page each, every assertion kept.
  - `organisations`: four tests of the card's names become one; the thirteenth
    organisation, served in any order, is `sort-organisations.test.ts` "puts the
    national organisation first, then sorts by the label shown" and "gives the same
    order whatever order the repository served", and the Welsh interface's English short
    names `roadmap-detail-page-items.test.tsx` "shows Welsh where an item has it, and
    English where not (S5, S12)" (its Sefydliadau field).
  - `publishing-roadmap`: "says so when no item has a recognised horizon" and "says
    nothing of it for an item in a horizon or section" are `pending-changes.test.ts`
    "leaves the public nothing to see until an item is in a horizon or section…"; the
    no items, edits to save, pending move, Unpublish and Welsh tests stay.
  - `moving`: "is no change once moved back (S5)" is `pending-changes.test.ts`'s test of
    that name.
- **Shared helpers** (agent, S2): `testing/roadmap-page.ts` exports `main`, `card` (the
  card or row element, which a suite wraps in `within` where it queries it),
  `titlesUnder` and `publish` (an action, "Publish changes" unless named), and its own
  helpers use `main`. The 24 detail-page suites that copied them drop their copies,
  beyond the touched ones, so none is left to drift; `compact`'s and `items`' `itemOf`,
  the inline `closest("li")` lookups of a shown card (in `organisations`, `one-language`,
  `english-in-welsh`, `read-only` and `quick-add`) and `publishing-roadmap`'s own `main`
  queries become the shared helpers. `matching` keeps the `main` queries its render helper
  returns, and `removing`'s confirm, which returns what the dialog listed, is
  `publishListing`, not a second `publish`.
- **Archived evidence tables** (agent): the Scenario evidence tables of STY-031,
  STY-038, STY-051 and CHO-038 name some of the tests cut here; they record what held
  each scenario when those records closed and are left as they were. No scenario is
  left without a test, so no archived record needs a `CHO-014` S5 Decisions entry.

### Contract for dependents

- A keep or clear rule of the moved mark goes in `editing/moved-mark.test.ts`; the page
  suite takes a test only for a new control that marks, a new change the page wires to
  the hook, or what the mark shows.
- Which field names carry an icon is `components/field-name.test.tsx`'s; a new screen
  that names fields gets one test in `roadmap-detail-page-field-icons.test.tsx`.
- A detail-page suite takes `main`, `card`, `titlesUnder` and `publish` from
  `testing/roadmap-page.ts` rather than its own copy.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `editing/moved-mark.test.ts` passes 24 of 24; each of twelve breaks of `moved-mark.ts` turned at least one red (dropping the clear for an item no longer shown, for a new "published" notice, or a "published" test that takes any notice; the re-check on a read; the placement-left check; the kind of move; the new item, pending placement and pending order that keep a move to another placement; `orderUndone` clearing every mark, or none; the place's index). `components/field-name.test.tsx` passes 7 of 7; dropping each icon, giving organisations the tag icon, `in` for `Object.hasOwn` and the icon after the name each turned one or more red. `roadmap-detail-page-moved-mark.test.tsx` (24, `CHO-091`'s compact "Placed" included) and `roadmap-detail-page-field-icons.test.tsx` (8) pass. |
| S2       | The 27 detail-page suites pass 569 of 569, with the two new suites 600 of 600; Departures names where each cut test is held. `main`, `card`, `titlesUnder` and `publish` are exported from `testing/roadmap-page.ts` and no detail-page suite defines its own `main`, `card`, `titlesUnder` or `publish` (`matching`'s render helper returns `main` queries).                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| S3       | `pnpm editor:lint`, `editor:typecheck`, `editor:test`, `knip`, `test:docs` and `format:check` pass (counts in the PR). Every behaviour assertion cut is held at the lower seam or by the page test Departures names, or joins another test (S4, S8); no scenario is left without a test (S5); each holder is a hook, component, domain or page test that outlives Sheets (S9).                                                                                                                                                                                                                                                                                                                                                                                                                                  |
