# DEF-091: The sample history says unchanged tags were removed and added

- **Status**: Proposed — the owner triaged it: fix, at low priority (D1)
- **Severity**: Low — sample data in development only; a real save records just what changed
- **Area**: Infrastructure
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Delivered**: _(PR link in merge history)_

## Summary

In the development sample data, one item's history lists the same tags and organisations as both
removed and added in a single save. Anyone checking or demonstrating **History** on "Book GP
appointments" sees changes that nobody made. People's own saves are not affected.

## Reproduce

At commit `57b15a37c` on the default branch, with a freshly seeded local database:

1. Run the editor in API mode and open a saved version of **NHS Wales App**.
2. Choose **History** on "Book GP appointments" and find the save "Refined GP appointment details
   and recorded video consultations decision".

**Expected**: Only the one tag and the one organisation that the save added are listed.
**Actual**: Three tags and three organisations are listed as added. Two of each are also listed
as removed.

## Cause

Verified by reading: `_apply_item_edit` in `apps/api/tools/seed/roadmap_seeding.py` deletes all of an
item's tag and organisation links, then links the new set, so each link that stays is recorded as
removed and added. A real save (`apps/api/src/roadmaps_api/services/roadmap_save.py`) unlinks only
what was removed.

Only this item shows it, wherever its history opens: on a saved version, in Cards or Compact, and in
a comparison. Of the sample edits that `rg -n -A25 'RoadmapItemEdit\(' apps/api/tools/seed/tenants`
lists, one gives `tags` or `organisations`: `book-gp-appointments` in `dhcw.py`.

## Acceptance criteria

### S1: The sample history lists only what changed

**Given** a sample save that changes some of an item's tags and organisations and keeps others
**When** that item's history is read
**Then** those kept are listed as neither added nor removed.

## Decisions

- **D1** (owner, 2026-12-31, chat): fix it? → Yes, at low priority.
