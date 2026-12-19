# IDA-004: Retire and reinstate product families

- **Status**: Spark — deferred from category and organisation retirement to keep Sheets-shared family editing clean for now
- **Audience**: Tenant Admin + Product Lead
- **Area**: Editor
- **Raised**: 2026-12-18
- **Origin**: Owner slice grilling on Tenant Admin category and organisation management
- **Related**: [Tenant Admin](../backlog/personas/tenant-admin.md), `STY-132`, `STY-134`, `STY-244`, `STY-247`, `STY-248`
- **Promoted to**: none

## Problem

Once Tenant Admins can retire and reinstate categories and organisations, product families will be the odd one out on the shared lists page. When a programme winds down or a family is created by mistake, Admins have no way to stop Product Leads choosing it for new roadmaps while keeping historical roadmaps and past versions intact.

## The idea

Offer the same Retire and Reinstate lifecycle for product families in API mode as for categories and organisations:

- Retiring a family confirms which active and published roadmaps currently belong to it, removes it from new-roadmap choices, and keeps its name reserved so history stays unambiguous.
- Existing roadmaps still in a retired family keep showing under it cleanly, with a clear cue when editing product details, and an Admin can reinstate the family at any time.

## Conversation starters

- On the Roadmap list and navigation sidebar, should roadmaps still belonging to a retired family stay grouped under that family heading (perhaps quietly marked) or move to ungrouped?
- Should retiring a family be allowed while active roadmaps still sit in it, or should Admins be guided to reassign them first?
- Is this worth shipping immediately after category and organisation retirement, or once Google Sheets retires?
