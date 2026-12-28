# EPC-032: Comparing versions and item history — what changed, and who changed it

- **Status**: Needs grilling — the design is settled; the split into stories and a few details
  wait for the owner
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-010, ADR-015, ADR-017, ADR-019

## Summary

Staff can already list a roadmap's saved versions and open any one of them. They can't see
what differs between two, or who changed an item and why, except by reading both and
remembering. This epic adds **Compare with…** to a saved version's page: a short briefing,
then the roadmap with its changes marked, or both versions side by side. It also adds
**History** to each item, showing every save that touched it. Everyone in the organisation
can use both. Nothing here changes a roadmap or what the public sees. Private edits, putting
an old version back and Google Sheets mode are left out.

## Owner decisions waiting

- Whether this split into stories and its order (_Sequencing_) is right
- Whether comparing a version with the one before it is enough to show what one save changed
  across a whole roadmap. `STY-192` first described a list of every save's changes as well,
  and no story here holds that

## Findings

_Audited at `e7dd73190` on 2026-12-28._

### F1 — A saved version can only be read by itself

`GET …/snapshots` lists a roadmap's saved versions and `GET …/snapshots/{snapshotId}` reads
one, for every active member (`STY-184` S4). `RoadmapSnapshotPage` shows one at a time, and
nothing in `apps/editor/src` compares two. Both reads give the editor all it needs, so a
comparison takes **no API change**.

### F2 — Who changed an item is recorded, and never shown

Each save writes a `change_summaries` row for every field, tag and organisation it changed
(`record_roadmap_item_change_summary`, `record_roadmap_change_summary`), beside who saved,
when and their note. No route reads a roadmap's or an item's: `rg -n 'summaries_for'
apps/api/src` finds the repository's method and one caller, which replays an invitation.

### F3 — An old version shows today's names

A saved version is returned with the organisation's current list names (ADR-015
_Publication_, Option 2), so a renamed tag never shows as a change. The owner accepts that
for the comparison (`STY-192` D8).

### F4 — When a version was public, and why, is kept but not shown

`publications` keeps each period a version was public, and `'publish'` and `'unpublish'`
change sets keep a note. The API returns only the last publication time.

## Design

1. **The comparison follows the
   [settled design](../../analysis/compare-versions-ux-analysis.md#settled-design)** and its
   [mock-up](../../analysis/compare-versions-ux-analysis/compare-versions-chosen-design.html)
   (F1), which the owner agreed over seven rounds, recorded as `STY-192` D6–D17. Where the
   mock-up and a story's scenario differ, the scenario holds.
2. **The editor works out the difference**, in one place in `domain/`, from the two versions
   as read. The briefing, both views and the steps between changes show that one result, so
   they can't disagree (F1).
3. **Item history has its own API read** over `change_summaries` (F2), since comparing every
   pair of versions in turn would be slow for a long history.
4. **Today's names, unsaid**, in both (F3).
5. **Unchanged:** a saved version's page apart from the two new buttons, the shared draft's
   page, publishing, the public site, and Google Sheets mode, which has no saved versions.

## Shared assumptions and contracts

### What counts as a difference

- An item is matched by its ID within the roadmap (ADR-015 _STY-147 amendments_), so a
  renamed item is one edit, never a removal and an addition.
- An item can be **added**, **removed**, **moved** to another horizon or section, or
  **edited**, or both moved and edited.
- A changed order is one change for each horizon or section, comparing only the items both
  versions keep there. It is never credited to an item (`STY-192` D13).
- The product details are one change, however many of their fields differ. Name, family,
  category and Welsh text count. **Last updated** doesn't, unless nothing else differs.

### Words

- Say only what differs, never why, or whether it is early, late or good: "moved from Next to
  Now", whichever way it went (`STY-192` D11).
- What didn't change is "the same". Interface copy says **version**, never "snapshot"
  (`STY-251`).
- Colour is never the only sign: every kind of change has a word and an icon, removed words
  are struck through and added words underlined.

### Who can use it

Every active member of the organisation, whatever their role (ADR-019 Option 1). A retired
roadmap stays hidden from anyone who may not edit it, as for its saved versions (`STY-184`
D4).

## Sequencing

`STY-278` comes first: it brings the comparison and its **Marked up** view, which is useful
by itself. `STY-279` (the briefing and the steps between changes) builds on it, and
`STY-280` (**Before and after**) on both, since switching views keeps the reader at the same
numbered change. `STY-281` is API only and can run beside any of them. `STY-282` shows its
history in the editor, on the cards of both views, so it needs `STY-280` and `STY-281`.
`STY-283` (the names lists had at the time) and `STY-284` (when each version was public) are
placeholders that nothing else waits for.

## Out of scope

- **Private edits in a comparison**: only saved versions are compared. Come back to it if
  people ask to check their edits this way before saving.
- **Putting an old version back into the shared draft**: `STY-190`.
- **History on the shared draft's own page**: the owner placed it on a comparison and on a
  saved version (`STY-192` D9). The cards there already carry their editing controls.
- **Everything one person changed**, across roadmaps: no one has asked for it.

## Related

- [Comparing two versions](../../analysis/compare-versions-ux-analysis.md), with the 30
  designs this one came from
- [Snapshots and publication](../../analysis/snapshots-and-publication-ux-analysis.md)
- [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md) and
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md), which built the saved
  versions and their pages
- `STY-192`, which held this work before it was split
- [Product Lead](../personas/product-lead.md), [Tenant Admin](../personas/tenant-admin.md)
  and [Viewer](../personas/viewer.md) personas
