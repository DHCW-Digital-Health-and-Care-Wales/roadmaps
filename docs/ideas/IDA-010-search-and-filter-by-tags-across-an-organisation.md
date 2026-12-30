# IDA-010: Search and filter by tags across an organisation's roadmaps

- **Status**: Spark — captured while adding organisation-wide tag suggestions (`STY-252`, `STY-253`) so shared tag vocabularies support future cross-product discovery
- **Audience**: Product Lead + Tenant Admin + Viewer
- **Area**: Editor
- **Raised**: 2026-12-19
- **Origin**: Owner grilling on tenant list entry limits and shared tags (`CHO-082`, 2026-12-19)
- **Related**: [Product Lead](../backlog/personas/product-lead.md), [Tenant Admin](../backlog/personas/tenant-admin.md), [Viewer](../backlog/personas/viewer.md), `STY-252`, `STY-253`, `IDA-005`, [Global search analysis](../analysis/global-search-ux-analysis.md), [tag management analysis](../analysis/tag-management-ux-analysis.md)
- **Promoted to**: none

## Problem

An organisation like DHCW runs dozens of product roadmaps across clinical, data and
public-facing programmes. Today, members can see tags inside one roadmap at a time, but
have no way to ask "which items across all of our roadmaps are tagged with Welsh
language, Patient safety, or Cyber security?" without opening each roadmap separately.

## The idea

Let any member of an organisation pick one or more shared tags and see every matching
roadmap and item across the organisation in one calm view — linking straight into each
roadmap to read or edit.

- Members can spot cross-cutting themes, dependencies and duplicated effort across
  products in seconds.
- Tenant Admins and Product Leads can also see how widely a tag is used before renaming
  or retiring it (`IDA-005`).
- Consistent tag suggestions across the whole organisation (`STY-252`, `STY-253`) keep
  results clean and predictable.

## Conversation starters

- Should tag search live on the Roadmaps list as a filter, on its own dedicated Search or
  Tags view, or both?
- Should members be able to combine multiple tags (match any vs match all) and filter by
  horizon (Now / Next / Later) or published vs draft?
- Should public readers on the public site ever filter by tag too, or should tag search
  stay internal to the editor at first?
