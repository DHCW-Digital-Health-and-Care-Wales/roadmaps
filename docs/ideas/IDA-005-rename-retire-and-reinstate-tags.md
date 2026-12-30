# IDA-005: Rename, retire and reinstate tenant tags

- **Status**: Exploring — design chosen in the [tag management UX analysis](../analysis/tag-management-ux-analysis.md), awaiting an epic
- **Audience**: Product Lead + Tenant Admin
- **Area**: Editor
- **Raised**: 2026-12-18
- **Origin**: Owner grilling on Tenant Admin list management (2026-12-18)
- **Related**: [Tenant Admin](../backlog/personas/tenant-admin.md), [Product Lead](../backlog/personas/product-lead.md), `STY-144`, `CHO-082`, `STY-252`, `STY-253`, `IDA-009`, `IDA-010`
- **Promoted to**: none

## Problem

In API mode, any Product Lead can introduce new tags by typing them on a roadmap item, and every tag becomes part of the tenant's shared tag list. Over time, typos, near-duplicates (such as "Patient safety" and "Patient Safety work") and obsolete themes accumulate, with no way in the editor to fix a tag's spelling everywhere at once, add its Welsh name, or retire unused tags.

## The idea

Provide a calm Tag management view where Product Leads (for renaming) and Tenant Admins (for retiring and reinstating) can tidy the tenant's shared tags:

- Renaming a tag updates it across every item and published roadmap that carries it, with a clear count of affected items and roadmaps before confirming.
- Retiring a tag stops it being suggested or chosen on new items while preserving it on items that already carry it, and Admins can reinstate it if needed.

## Conversation starters

The [analysis](../analysis/tag-management-ux-analysis.md) answers the questions first asked here:
where tags live, combining, Welsh names, unused and retired tags, and renaming a tag someone has
in unsaved edits. Its _Open questions for the epic_ lists what is left.
