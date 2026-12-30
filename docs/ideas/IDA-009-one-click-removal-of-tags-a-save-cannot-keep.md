# IDA-009: Remove tags a save cannot keep in one click

- **Status**: Spark — revisit alongside tag retirement (`IDA-005`) when tag refusals on Save become a realistic routine flow
- **Audience**: Product Lead + Tenant Admin
- **Area**: Editor
- **Raised**: 2026-12-19
- **Origin**: Owner grilling on tenant list entry limits (`CHO-082`, 2026-12-19)
- **Related**: [Product Lead](../backlog/personas/product-lead.md), [Tenant Admin](../backlog/personas/tenant-admin.md), `CHO-082`, `IDA-005`, [tag management analysis](../analysis/tag-management-ux-analysis.md)
- **Promoted to**: none

## Problem

When a Product Lead tries to save edits across several roadmap items and one or more new
tags cannot be accepted — either because an Admin has retired that tag name or because
the organisation has reached its tag limit — the editor names the affected tags and keeps
every edit safe. Today, however, the Lead must open each edited item one by one to find
and remove those tags before saving again.

## The idea

Offer a single action right inside the save refusal notice to strip every tag the save
cannot keep (both retired tags and tags over the limit) from the Lead's pending edits,
leaving every other change and save note untouched so they can save immediately.

- One button handles every refused tag in that save rather than treating retired tags and
  over-limit tags differently.
- Removing a tag manually in an item form and using the one-click button keep the notice
  in step, clearing it automatically once no blocked tags remain in pending edits.
- If removing those tags leaves no pending edits at all, the roadmap returns cleanly to
  its saved state.

## Conversation starters

- Should the one-click button remove all refused tags (retired and over-limit together),
  or should retired tags still ask the Lead to pick a replacement first?
- Should clicking the button immediately clear the tags and let the Lead press Save
  themselves, or confirm before clearing when several items are affected?
- Is this worth building at the same time as tag retirement (`IDA-005`) so both ship as
  one cohesive experience?
