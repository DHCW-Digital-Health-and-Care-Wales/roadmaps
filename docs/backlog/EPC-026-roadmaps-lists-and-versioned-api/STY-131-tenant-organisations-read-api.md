# STY-131: Tenant organisations read API

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  promoted to `Needs grilling` alongside `STY-130`
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-130](STY-130-organisations-and-tags-schema-lists-snapshot-v2-and-seeder.md) (hard), [STY-128](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-128-families-categories-and-create-roadmap-api.md) (hard, Done)
- **Binding ADRs**: ADR-014, ADR-015, ADR-017 §Layering, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Sonnet — single read-only list endpoint following `GET /families` and `GET /categories`

## Summary

Exposes a tenant-scoped read endpoint returning active organisations so the editor's Families page and item forms can display and select NHS Wales bodies without hard-coding them. Any member of the tenant can read the list in deterministic order while retired entries and other tenants' rows stay hidden. `GET /tags` is deliberately omitted from Sheets-mode parity because nothing in the editor calls it; tag creation lands separately when item editing is wired.

## Why this is a placeholder

The owner agreed the bite-sized Sheets-mode parity skeleton (2026-12-05). Exact response field shape, ordering and authorisation coverage will be grilled with the rest of the lists read/write work.

## Rough shape of the work

_Not acceptance criteria._

- Add `GET /api/v1/tenants/{tenantSlug}/organisations` (`tenant_member()`) returning active (`retired_at IS NULL`) organisations (`id`, `code`, `shortName`, `name`, `national`) in deterministic order.
- Add repository and service methods beside `families` and `categories`, running read-only SQL with zero writes.
- Regenerate OpenAPI and `@roadmaps/api-types`, and add the route to the role-by-route authorisation matrix and cross-tenant 404 sweep.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): omit `GET /tags` from Sheets-mode parity because the editor derives tag suggestions from the roadmap's own items and `POST /tags` (`STY-144`) matches existing tags by folded name on the server.
