# STY-281: Read who changed an item, when and why, from the API

- **Status**: Needs grilling — what counts as a change to an item, and what comes with it, are for the owner
- **Type**: Feature
- **Area**: API + Docs
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-015 §History, §STY-147 amendments, §CHO-134 amendments; ADR-017;
  ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

The API records who changed each field of an item, when and why, but nothing can read it.
This adds one read that returns an item's saves in order, each with its author, date, note
and exact changes, for everyone in the organisation. No one sees a difference in the editor
until STY-282 shows it. Four questions about what the history holds wait for the owner.

## Acceptance criteria

### S1: An item's history lists each save that changed it

**Given** a roadmap whose item was added, renamed, moved, given a tag and removed in five
saves by two people, one with a note
**When** an active member of the organisation reads that item's history
**Then** the API returns those five saves in the order the owner chooses (Q4, then Decisions),
each with its saved version as `GET …/snapshots` describes one: ID, revision, date, author,
note, and whether it is published or the latest draft
**And** a save that changed the item gives each changed field with its older and newer value
**And** the save that added it gives the whole item as it was then, with its place, tags and
organisations, and the one that removed it gives the same as it was just before
**And** a tag or organisation given or taken away is a change to the item, with the name the
list holds today
**And** a save that didn't touch the item is not among them.

### S2: A history belongs to one roadmap

**Given** an item ID that a second roadmap's history also holds (ADR-015 _STY-147
amendments_)
**When** a member reads the item's history on the first roadmap
**Then** only the first roadmap's saves are returned
**And** an item that was never on the roadmap answers `404`.

### S3: A long history comes a page at a time

**Given** an item changed in more saves than one page holds
**When** a member reads page after page, in that same order
**Then** each save is returned once, with nothing lost or repeated, even if someone saves in
between.

### S4: Only the organisation's members can read it

**Given** every kind of caller in the authorisation matrix
**When** each reads an item's history
**Then** any active member can, whatever their role; a member of another organisation and a
former member get `404`, and someone signed out `401`
**And** a retired roadmap answers `404` to anyone who may not edit it, before the item is
looked up
**And** the response never holds an email address or an internal reference to a job.

## Open questions

- **Q1**: Is a changed order a change to the item? Rhys drags one item to the top of Now, and
  the nine below it each move down one.
  - (a) No (recommended) — as in a comparison, order belongs to the horizon (`STY-192` D13),
    so none of the ten shows that save
  - (b) Only for the item dragged — but a save doesn't record which was dragged, so it would
    have to be worked out, and could be wrong
  - (c) Yes, all ten — true, but most of an item's history would be other items moving
- **Q2**: Do the product details have a history too? The mock-up shows one, opened by
  **History** on their card, but the story chosen (24) was about an item.
  - (a) Yes (recommended) — the same read, covering name, status, public product lead,
    vision and the rest; it is the only way to see who changed those
  - (b) Items only
- **Q3**: Should the history say how many saves passed without touching the item? The
  mock-up has "4 saves without a change", which opens to their dates and authors.
  - (a) Yes, the number alone (recommended) — it explains a gap, and **Version history**
    already lists every save
  - (b) Yes, opening to dates and authors, as in the mock-up
  - (c) No — only the saves that changed the item
- **Q4**: Which save comes first? Gareth wants to know who last changed an item.
  - (a) The newest (recommended) — answers that at once, and matches **Version history**
  - (b) The oldest, as in the mock-up — reads as a story from the start, but in a long
    history the latest save comes only after every older page has loaded

## Decisions

- **D1** (owner, 2026-12-28): this story comes from `STY-192` D9, and names tags and
  organisations as `STY-192` D8 does for a comparison: today's names, unsaid.

## Starting point

_Audited at `e7dd73190`._

- `record_roadmap_item_change_summary` (migration `0010`) writes a `'changed'` row for
  `position` on every item a save pushes along, so a read that doesn't leave it out shows
  items no one touched (Q1).
- A tag or organisation link is recorded against its item: `entity_type` `'item_tag'` or
  `'item_organisation'`, with the item's ID as `entity_id` and the list entry's ID in the
  value. `ix_change_summaries_tenant_id_entity` covers all three types.
- The `'added'` and `'removed'` rows already hold the item's fields and placement, and its tags
  and organisations have rows of their own in the same save, so no saved version need be read.
- `entity_id` alone can name items on two roadmaps. Join `change_sets` on
  `scope = 'roadmap'` and `scope_id`.
- Product details are `entity_type = 'roadmap'`. Its rows also cover `slug`, `short_name`,
  `last_updated` and `retired_at`, and `published` before migration `0011`. A comparison
  shows none of them, but for `last_updated` when nothing else differs (`STY-278` S6).

## Out of scope

- Showing it: STY-282.
- Publishing and unpublishing, and their notes: STY-284.
- Removing text saved in error from history: `content:redact`, reserved in `EPC-026`.
