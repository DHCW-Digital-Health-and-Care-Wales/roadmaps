# STY-281: Read who changed an item, when and why, from the API

- **Status**: Done
- **Type**: Feature
- **Area**: API + Docs
- **Epic**: [EPC-032-comparing-versions-and-item-history](../../EPC-032-comparing-versions-and-item-history/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-015 §History, §STY-147 amendments, §CHO-134 amendments; ADR-017;
  ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

Everyone in the organisation can read the saves that changed an item, newest first, each
with its author, date, note and exact changes. STY-282 shows the result in the editor.

## Scope

S4 covers item reads here. STY-288 applies the same access and paging rules to product details.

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
- **D7** (owner, 2026-12-28, EPC-032 sizing): move S5 to `STY-288` and share
  S3 and S4. Check item identity, link changes and Welsh text across removal and re-addition
  separately from the product field rules.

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
- A tag or organisation link is recorded against its item: `entity_type` `'item_tag'` or
  `'item_organisation'`, with the item's ID as `entity_id` and the list entry's ID in the
  value. `ix_change_summaries_tenant_id_entity` covers all three types.
- The `'added'` and `'removed'` rows already hold the item's fields and placement, and its tags
  and organisations have rows of their own in the same save, so no saved version need be read.
- `entity_id` alone can name items on two roadmaps. Join `change_sets` on
  `scope = 'roadmap'` and `scope_id`.

## Out of scope

- Showing it: STY-282.
- Publishing and unpublishing, and their notes: STY-284.
- Removing text saved in error from history: `content:redact`, reserved in `EPC-026`.

## Delivery

No page uses this yet, and nothing the editor or the public site reads or writes has changed.
There is no migration: the read is over `change_summaries` as migration `0010` writes them.

### Observations

- **Whether a text had Welsh is worked out once for each page, not for each change.** The
  first version asked the database again for every English edit, and took 2.4 s for a page of
  100 saves from an item changed 1,000 times. It now reads the Welsh as the page's oldest save
  began, in at most one row for each text, then follows it from save to save: 0.04 s for the
  same page. An item changed once on a roadmap of 3,000 saves takes 0.03 s, though 1.1 s on
  tables PostgreSQL has not analysed yet.
- [experiment:timely-startup-checks] 2026-12-28 STY-281/five-launches counter | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read each new worker's status three minutes after its launch | two had reported by then, and the other three were read at just under two minutes and already running | none, every worker started | STY-281 Delivery

### Text saved in error

Members could already read every saved version. Now they can also read each value an item's
saves changed, so taking text out of the stored versions by hand no longer hides it. ADR-015
_STY-281 amendments_ add those values to the manual fix that stands in for `content:redact`.
`STY-288` opens the product details' values in the same way, and extends that amendment.

### Contract for dependents

`GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/items/{itemId}/history`, for any active
member. `limit` is 1 to 100 (50 by default) and `beforeRevision` is the last page's
`nextBeforeRevision`, which is `null` on the last page. The types are `ItemHistoryResponse` and
those it names in `@roadmaps/api-types`.

- **`saves`** come newest first. Each has a `snapshot`, just as `GET …/snapshots` gives one
  (`RoadmapSnapshotResponse`), and one `change`. Order and mark saves by `snapshot.revision`.
- **`change.kind`** is `added`, `removed` or `edited`. The first two have the whole `item`, as a
  saved version's own `items` give one (`SnapshotRoadmapItemResponse`): as the save left it, or
  as it was just before it was removed. Its `position` is where it was, never a change.
- **An `edited` change** has `texts`, `placement` (`before` and `after`, or `null`), and `tags`
  and `organisations`, each with what was `added` and `removed`. At least one has something in
  it.
- **Each of `texts` is one language of one text**, with `before` and `after`, `null` where there
  was none. `field` is `title`, `description`, `expectedOutcome`, `phase` or `details`, whose
  outline is the same text a saved version gives. `hadWelsh` decides "(Saesneg)" for an `en`
  entry (the epic's _Words_). It is always `true` on a `cy` one.
- **`404`** answers an item the roadmap never held, and any roadmap the caller can't see. An
  item since removed keeps its history. A `beforeRevision` older than the item gives an empty
  page.

For `STY-288`, in `apps/api/src/roadmaps_api/`:

- **Paging:** `RoadmapSnapshotsRepository.list_saves_where` pages the saves that meet a
  condition on their change set, as `list_item_saves` (`repositories/roadmap_history.py`) calls
  it. Each save then reads as `GET …/snapshots` has it.
- **Access:** `readable_roadmap` before anything else, in one `begin_one_snapshot` transaction.
- **Welsh:** `_welsh_after` (`services/roadmap_history.py`) follows any columns ending `_cy`
  through rows of one thing alone. Give it the rows from before the page's oldest save, then
  each save's, oldest first. The query for the first, `welsh_changes_before`, reads an item's
  rows only, so the product details need their own. Carrying the Welsh from save to save works
  because a save that changes any Welsh is always listed.
- **Names and queries:** `ResolvedSnapshotLists.read_entries` takes family and category ids too,
  and `ListHistoryQuery` (`routes/roadmap_history.py`) is not the item's alone.

### Scenario evidence

Tests are in `apps/api/tests/integration/`.

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `test_roadmap_item_history.py` (`test_a_history_lists_each_save_that_changed_the_item`, `test_a_tag_or_organisation_taken_away_is_a_change_to_the_item`, `test_a_changed_text_says_whether_it_had_welsh_before_or_after_the_save`) |
| S2 | `test_roadmap_item_history.py` (`test_a_history_is_one_roadmap_s_alone`) |
| S3 | `test_roadmap_item_history.py` (`test_a_long_history_comes_a_page_at_a_time`) |
| S4 | `test_authorisation.py` (the route's `CALL_SPECS` entry, `test_an_item_s_history_is_isolated_across_tenants`); `test_roadmap_item_history.py` (`test_a_retired_roadmap_hides_its_items_histories_from_who_may_not_edit_it`, `test_a_history_gives_a_job_s_save_no_reference_to_it`) |
