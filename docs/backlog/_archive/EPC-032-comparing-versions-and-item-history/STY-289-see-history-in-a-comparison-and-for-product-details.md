# STY-289: See history in a comparison and for product details

- **Status**: Done
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](../../EPC-032-comparing-versions-and-item-history/README.md)
- **Depends on**: STY-282 (hard), STY-288 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015 §History
- **Delivered**: _(PR link in merge history)_

## Summary

Readers can open **History** on any item in **Marked up**, including removed items and
those inside a panel of unchanged items. Product details have their own history on both a
comparison and a saved version.

## Scope

S1 and S3 extend the saved-version panel to comparisons. Apply STY-282 S2 and S4–S6 to
both histories, including date links, paging, errors, expired sessions and Welsh. Insert
markers from the page by revision as surrounding saves load, even if a version lacks the
item. A marker for a save already listed belongs on that entry.

## Acceptance criteria

### S1: Each card opens its item's history

**Given** a comparison, or a saved version's page in **Cards**
**When** a member chooses **History** in the top-right corner of an item's card
**Then** a side panel opens, headed **Item history** with the item's name
**And** on a phone the corner holds the icon alone, still named for a screen reader with the
item it belongs to
**And** closing the panel returns focus to that button, with the page where it was.

### S3: It marks the versions on the page

**Given** the panel opened from a comparison
**When** the member reads it
**Then** the two versions compared are marked "Comparing from" and "Comparing to", even
where they left the item alone, or don't hold it
**And** each sits in its place by date, once the saves around it have loaded
**And** opened from a saved version, that one is marked **Viewing**, as in **Version history**
**And** no other save that left the item alone is mentioned.

### S8: The product details have a history too (grilling Q9)

**Given** a roadmap whose product details have changed
**When** a member chooses **History** for them, in the top-right corner of their card on a
comparison, or at the foot of the opened **Product details** on a saved version's page
**Then** the panel opens headed **Product details history**, and works as an item's does
**And** **Last updated** is never listed.

## Decisions

- **D1** (owner, 2026-12-28, EPC-032 sizing): extend `STY-282` S1–S6 and take
  S8 here, following its D2–D4 and D6. The same panel serves the cards in `STY-280` and
  `STY-290`.

## Delivery

Nothing the editor or the public site writes has changed.

### Observations

- **One panel serves an item and the product details**, so its folder is now `history/` and
  its parts are named for a history rather than an item's.
- **Where the product details are the same, History is inside their opened panel**, in the same
  corner. A comparison where only the date changed, or nothing did, shows no cards, so it
  offers no history.
- **Each compared version waits by itself for the saves around it.** Both dates open their
  version, since neither is the page being read.
- **A removed item's History isn't struck.** `CardTopRow` keeps whatever is in a card's corner out
  of its struck text. The shared draft's own cards still have no History.
- **At the foot of Product details, a phone shows History as its icon alone**, as in the mock-up.
- **The Welsh marks are "Wrthi'n cymharu o hon" and "Wrthi'n cymharu â hon"**, a state like
  **Viewing**'s "Wrthi'n gweld", since "Cymharu â'r fersiwn hon" already names the link that
  starts a comparison. A Welsh speaker should check them.

- [experiment:timely-startup-checks] 2026-12-29 STY-289/nine-launches counter | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read each new worker's status three minutes after its launch | round 1's five launched together, and the four still out were read together at about three minutes; of the four later ones, two were read at about one and three minutes, and two reported before any read | none, every worker had started | STY-289 Delivery

### Contract for dependents

For the cards in `STY-280` and `STY-290`. Paths are under
`apps/editor/src/features/roadmaps/`, and the panel is in `history/`.

- **To add History to a card in a comparison**: `LoadedComparisonView` already calls
  `useHistoryPanel()` and renders the one `HistoryPanel`, so pass its `open` down as
  `onOpenHistory`. Put a `HistoryButton` in the `corner` of a `CardTopRow`, with the title as its
  children. Its `subject` is `{ kind: "item", id, title }` or `{ kind: "product" }`.
- **An entry's item** comes from `itemOf(entry)` (`comparison/marked-up.ts`): the newer version's,
  or the older's where it was removed.
- **Focus goes back to the button that opened the panel.** A view that replaces its cards while
  the panel is open must keep that button.
- **To mark the versions on another page**, pass `HistoryPanel` a `shown` list of
  `{ snapshot, readAt, mark }`. `historyEntries` puts each in its place by revision. Only
  **Viewing** loses its link.
- **The page must unmount when the person signed in changes**, as both do, or the heading would
  keep the last person's item.
- **Data**: `useHistory(roadmap, subject)` reads either history. `Save<Change>` and
  `SaveHistoryPage<Change>` (`apps/editor/src/domain/roadmap/save-history.ts`) are its types, and
  `editedProductFields` turns a save of the product details into marked fields, without
  **Last updated**.
- **In a test**, `FakeApi` serves the history of the NHS Wales App's product details as well as its
  items', those only in its published version included.

### Scenario evidence

`page` is `apps/editor/src/features/roadmaps/history/history.test.tsx`, and `accessibility` is
`apps/editor/tests/e2e/api/accessibility.spec.ts`.

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `page` (`opens from a changed, a removed and an unchanged item's card, never struck, and gives focus back`, and a change of person); `accessibility` (a phone's icon, and the page's scroll position) |
| S3 | `history-entries.test.ts` (`places each version compared as the saves around it load, and marks which it is`); `page` (`marks both versions, each once the saves around it load, and opens either`); `STY-282` S3 (**Viewing**) |
| S8 | `page` (_Product details history_, on both pages and in Welsh); `compared-fields.test.ts`; `api-roadmap-snapshots-repository.test.ts` (`listProductDetailsHistory`); `accessibility` (320 px in Welsh by keyboard); `viewing-roadmap-snapshots.spec.ts` (against the real API) |
