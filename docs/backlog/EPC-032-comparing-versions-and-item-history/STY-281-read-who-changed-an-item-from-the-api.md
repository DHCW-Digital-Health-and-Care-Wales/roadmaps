# STY-281: Read who changed an item, when and why, from the API

- **Status**: Proposed — what the history holds is agreed
- **Type**: Feature
- **Area**: API + Docs
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-015 §History, §STY-147 amendments, §CHO-134 amendments; ADR-017;
  ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

The API records who changed each field of an item, when and why, but nothing can read it.
This lets everyone in the organisation read the saves that changed an item, newest first, each
with its author, date, note and exact changes. The product details have the same. No one sees a
difference in the editor until STY-282 shows it.

## Acceptance criteria

### S1: An item's history lists each save that changed it

**Given** a roadmap whose item was added, renamed, moved, given a tag and removed in five
saves by two people, one with a note
**When** an active member of the organisation reads that item's history
**Then** the API returns those five saves, newest first, each with its saved version as
`GET …/snapshots` describes one: ID, revision, date, author, note, and whether it is published
or the latest draft
**And** a save that changed the item gives each changed field with its older and newer value
**And** the save that added it gives the whole item as it was then, with its place, tags and
organisations, and the one that removed it gives the same as it was just before
**And** a tag or organisation given or taken away is a change to the item, with the name the
list holds today
**And** a change to a text's English says whether that text had Welsh before or after the save
**And** a save that didn't touch the item is not among them, nor counted
**And** nor is one that only changed the item's place in the order of its horizon or section,
and a listed save never gives that as a change.

### S2: A history belongs to one roadmap

**Given** an item ID that a second roadmap's history also holds (ADR-015 _STY-147
amendments_)
**When** a member reads the item's history on the first roadmap
**Then** only the first roadmap's saves are returned
**And** an item that was never on the roadmap answers `404`.

### S3: A long history comes a page at a time

**Given** an item changed in more saves than one page holds
**When** a member reads page after page, each older than the last
**Then** each save is returned once, with nothing lost or repeated, even if someone saves in
between.

### S4: Only the organisation's members can read it

**Given** every kind of caller in the authorisation matrix
**When** each reads the history of an item, or of the product details (S5)
**Then** any active member can, whatever their role; a member of another organisation and a
former member get `404`, and someone signed out `401`
**And** a retired roadmap answers `404` to anyone who may not edit it, before the item is
looked up
**And** the response never holds an email address or an internal reference to a job.

### S5: The product details have a history too (grilling Q9)

**Given** a roadmap whose vision, family and product lead changed in three saves, and whose
**Last updated** date alone changed in a fourth
**When** a member reads the history of its product details
**Then** the API returns the three, and the save that created the roadmap with the details as
they were then, as S1 returns an item's, in S3's pages
**And** it covers every field a comparison counts as product details: name, status, product
lead, vision, service description, family and category, in both languages but for the product
lead, who has one name
**And** a change to a text's English says whether that text had Welsh, as in S1
**And** a family or category has the name its list holds today
**And** it never lists **Last updated**, or anything else a comparison leaves out, such as the
short name or retiring the roadmap, and leaves out a save that changed nothing else.

## Decisions

- **D1** (owner, 2026-12-28): this story comes from `STY-192` D9, and names tags and
  organisations as `STY-192` D8 does for a comparison: today's names, unsaid.
- **D2** (owner, 2026-12-28, EPC-032 grilling Q8 #a): the newest save comes first, over the
  mock-up's oldest first. Settles S1 and S3's order.
- **D3** (owner, 2026-12-28, EPC-032 grilling Q9 #a): the product details have a history too,
  without the saves that changed only **Last updated**. Adds S5.
- **D4** (owner, 2026-12-28, EPC-032 grilling Q10 #a, with Opus): saves that didn't touch the
  item aren't mentioned or counted, over the mock-up's "4 saves without a change".
- **D5** (owner, 2026-12-28, EPC-032 grilling, on `STY-192` D13): moving an item doesn't add to
  the history of the items it pushes down, nor to its own unless it changed horizon or
  section, because order belongs to those. Changes S1.
- **D6** (agent, 2026-12-28): the read says whether a changed text had Welsh, because each
  language's change is recorded alone, and the editor needs to know to name it (epic, _Words_).

## Starting point

_Audited at `e7dd73190`._

- `record_roadmap_item_change_summary` (migration `0010`) writes a `'changed'` row for
  `position` on every item a save pushes along, so a read that doesn't leave it out shows
  items no one touched (D5).
- A `'changed'` row names one language's column, such as `description_en`, and says nothing of
  the other. Whether there was Welsh before or after that save (D6) comes from a
  `description_cy` row in the same save, else the nearest earlier one, else the `'added'` row.
  Go no further back than the latest `'added'` row: an item can be removed, then added back
  with its ID.
  The product details' `'roadmap'` rows work the same way.
- A tag or organisation link is recorded against its item: `entity_type` `'item_tag'` or
  `'item_organisation'`, with the item's ID as `entity_id` and the list entry's ID in the
  value. `ix_change_summaries_tenant_id_entity` covers all three types.
- The `'added'` and `'removed'` rows already hold the item's fields and placement, and its tags
  and organisations have rows of their own in the same save, so no saved version need be read.
- `entity_id` alone can name items on two roadmaps. Join `change_sets` on
  `scope = 'roadmap'` and `scope_id`.
- Product details are `entity_type = 'roadmap'`. Its rows also cover `slug`, `short_name`,
  `last_updated` and `retired_at`, and `published` before migration `0011`, which S5 leaves
  out.

## Out of scope

- Showing it: STY-282.
- Publishing and unpublishing, and their notes: STY-284.
- Removing text saved in error from history: `content:redact`, reserved in `EPC-026`.
