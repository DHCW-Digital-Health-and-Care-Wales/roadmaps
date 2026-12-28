# STY-285: Work out what differs between two saved versions

- **Status**: Done
- **Type**: Feature
- **Area**: Domain
- **Epic**: [EPC-032-comparing-versions-and-item-history](../../EPC-032-comparing-versions-and-item-history/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-008, ADR-015 §Publication, §STY-147 amendments
- **Delivered**: _(PR link in merge history)_

## Summary

The editor works out the differences once so that the briefing, the steps and both ways of
reading the comparison agree. This gives them the changes in page order and the words to
mark. The first page to show them follows in STY-278.

## Scope

The domain takes two saved versions of the same roadmap as read. It applies the epic's
_What counts as a difference_ and supplies the facts needed for _Words_ in either language.
The interface owns the wording and marks.

## Acceptance criteria

### S1: A change has one place in the comparison

**Given** two versions in either order, including an item renamed and moved in one save
**When** the editor compares them
**Then** it takes the lower revision as **From** and the higher as **To**
**And** matches items by ID, keeping the old and new values and placements
**And** the moved and edited item has both changes at one stop in its new place
**And** added items appear in their new place, removed ones in their old place, and unchanged
items and fields remain available to open.

### S2: Only a change in relative order counts

**Given** an addition, removal or move that shifts the positions of other items
**When** the items that stayed in the same horizon or section keep their relative order
**Then** there is no order change
**And** when those items swap places, their heading has one change with both orders.

### S3: The result identifies what to mark in each language

**Given** changes to text, detail lines, tags and organisations
**When** the editor compares the fields
**Then** it identifies removed, added and retained words, detail lines in place and whole
tags and organisations by ID, using today's names
**And** it distinguishes English and Welsh edits and whether each changed English text had
Welsh in either version, even when the reader would see the same fallback text.

### S4: Product details count once and the date stands apart

**Given** two versions with several changed product fields from the epic's comparison
**When** the editor compares them
**Then** they make one change with all the differing fields, excluding **Last updated**
**And** if no item, order or product field differs, the result distinguishes identical versions
from a date added, removed or changed, with the dates concerned.

## Decisions

- **D1** (owner, 2026-12-28, EPC-032 sizing): take the domain rules behind
  `STY-278` S3, S4, S6 and S9 first so they can be checked apart from the page. The product
  fields are those in `STY-288` S5. Neither history read is needed to compare versions.

## Starting point

_Audited at `e7dd73190`._

- `changedFields` in `domain/roadmap/find-edited-item.ts` compares an item with its edited
  copy for publishing. It treats some differences as nothing (tags by ID alone) and others as
  more than a reader sees (`writtenHorizon`), so check each field before reusing it.
- The API's `position` counts within a placement, and removing one item moves every later
  one up. Compare the order of the items both versions keep, never the numbers.

## Delivery

No page uses this yet, and nothing the editor reads or writes has changed.

### Departures

From the mock-up, not from a scenario; where the two differ the scenario holds (the epic's
Design 1), so the agent took both. The analysis lists them under _What the stories changed_.

- **A word that stays the same is never marked**, even a short one between two changed
  words. The mock-up marked words of three letters or fewer there as removed and added, so
  that a rewritten phrase read as one change. S3 asks for the retained words, and a screen
  reader would have heard that "and" was removed. Neighbouring words replaced together are
  still one removed run and one added.
- **A removed item sits among the items it was with**, after the one it followed, not at the
  foot of its horizon or section. `STY-278` S3 says it "sits where it was".

### Contract for dependents

Paths are from `apps/editor/src/domain/roadmap/`. Each story exports the types it needs by
name, since `pnpm knip` refuses one that nothing imports.

- **`compareVersions(one, other)`** (`compare-versions.ts`) takes two `VersionRead`s in
  either order, each a `RoadmapSnapshotDetail` with its query's `dataUpdatedAt` as `readAt`,
  and gives a `VersionComparison`. It throws where a saved item has no ID or placement, which
  `toRoadmapItem` never lets through.
- **`changes`** holds each change once, in page order, so a change's index gives its number
  and an empty list means the versions are the same. Its entries are the same objects as in
  `productDetails` and `placements`.
- **`placements`** has every horizon and section, some with nothing to show. `items` is what
  **Marked up** shows there. `movedAway` is what left, for the notes in `STY-280` S2, so
  **Before and after** needs a heading where either holds an item.
- **`kind`** is `product-details`, `order`, `added`, `removed`, `changed` or, for an item in
  `placements` alone, `same`. A `changed` item is `moved`, `edited` or both.
- **`fields`** hold every field either version has, with `changed` on each. A text or outline
  has one entry for each language written. An English entry's `hasWelsh` decides "(Saesneg)"
  (the epic's _Words_).
- **To count and show the fields that are the same**, take from each field the entry its
  reader sees. In Welsh that is the `cy` one or, where there is none, the `en` one. In
  English it is the `en` one. Tags, organisations, family, category and product lead have one
  entry, with no language.
- **`words`** and **`lines`** are marked `same`, `removed` or `added`. Leave out `added` for
  the older side and `removed` for the newer. A run can start or end with white space, or
  be white space or punctuation alone, as where a hyphen became a space, so `STY-278`
  decides how to show that.
- **`lastUpdated`** is `null` unless `changes` is empty, then says what happened to the date
  (`STY-278` S6).
- **Show names from the comparison**, not from the two versions as read: a list entry renamed
  between the two reads has the later read's name in it. `organisations` serves both
  versions' cards.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `compare-versions.test.ts` (`compareVersions: items`) |
| S2 | `compare-versions.test.ts` (`compareVersions: order`) |
| S3 | `marked-text.test.ts`; `compare-versions.test.ts` (`compareVersions: an item's fields`) |
| S4 | `compare-versions.test.ts` (`compareVersions: product details`) |
