# STY-285: Work out what differs between two saved versions

- **Status**: Proposed — the design and its details are agreed
- **Type**: Feature
- **Area**: Domain
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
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
