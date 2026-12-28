# STY-289: See history in a comparison and for product details

- **Status**: Proposed — the design and its details are agreed
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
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
