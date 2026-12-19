# IDA-002: Reorder categories to control public landing-page order

- **Status**: Spark — deferred from Tenant Admin category and organisation management to keep initial list editing compact
- **Audience**: Tenant Admin + Public reader
- **Area**: Editor + Public site
- **Raised**: 2026-12-18
- **Origin**: Owner slice grilling on Tenant Admin category and organisation management
- **Related**: [Tenant Admin](../backlog/personas/tenant-admin.md), `STY-157`, `STY-242`, `STY-245`
- **Promoted to**: none

## Problem

When a Tenant Admin adds a new category in API mode, it is appended to the end of the tenant's category list. On the public site's landing page, categories appear in that stored order, so an organisation cannot place a prominent new care area near the top or rearrange categories as its portfolio priorities shift.

## The idea

Let Tenant Admins reorder their tenant's active categories directly from the shared lists page — for example with clear Move up / Move down controls matching how roadmap items are reordered — and show the updated order immediately on the public site after its next update.

- Active categories appear in the editor in the same order public readers see on the landing page.
- Reordering confirms clearly when published roadmaps are affected so the change never surprises a colleague or public reader.

## Conversation starters

- Should the editor's category dropdowns on roadmap forms also follow the custom public-site order, or stay alphabetical for quicker scanning?
- How should retired categories behave when active categories are reordered, and where should a reinstated category return?
- Should reordering save immediately on confirmation, or allow several moves in a draft order before saving once?
