# IDA-005: Rename, retire and reinstate tenant tags

- **Status**: Spark — deferred from category and organisation management as tags have their own Product Lead authoring flow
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

- Should tags live as a fourth section on the shared lists page or on their own tab/page, given a tenant may eventually have hundreds of tags?
- Should Product Leads also be able to merge two duplicate tags (reassigning items from one tag to another), or is rename + retire enough at first?
- Should Welsh names for tags be editable in the same view alongside English names?
- Because `STY-252`'s `GET /tags` lists only active tags used on non-retired drafts (and tags are retired, never hard-deleted, per `ADR-015` Option 15 so past snapshots stay readable while all rows count toward `CHO-082`'s `10,000` cap), should the Admin tag-management view (`lists:edit`) expose a dedicated read that also lists unused and retired tags?
