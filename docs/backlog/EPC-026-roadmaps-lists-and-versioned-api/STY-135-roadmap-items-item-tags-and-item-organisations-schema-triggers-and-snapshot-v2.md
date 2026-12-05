# STY-135: Roadmap items, item tags and item organisations schema, triggers and roadmap snapshot v2

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  `STY-130` is done, so it is ready for the owner to promote to `Needs grilling`
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-130](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-130-organisations-and-tags-schema-lists-snapshot-v2-and-seeder.md) (hard, Done)
- **Binding ADRs**: ADR-011, ADR-014, ADR-015 §Model the domain, not the spreadsheet, §Identity of rows, §Tenancy, §History, §EPC-026 amendments; ADR-017 §Schema conventions, §Migrations
- **Suggested model**: Opus — Alembic migration for three tenant-owned tables, details line-format CHECK, `'roadmap'` guard/summary triggers, roadmap snapshot v2 and PostgreSQL proofs

## Summary

Adds the relational item tables behind every roadmap in PostgreSQL: `roadmap_items` (with UUIDv7 primary keys, 8-character public IDs, six-placement checks, integer positions and format-checked bilingual details), `item_tags` and `item_organisations` (both as unordered sets referencing the tenant's lists). Enforces tenant isolation through forced row-level security and composite tenant foreign keys, guards all three tables under `'roadmap'` change sets, and upgrades roadmap sign-off snapshots to `schema_version = 2` (including items, tags and organisations while omitting the interim `published` boolean). Deterministic item seeding follows in `STY-136`.

## Why this is a placeholder

The owner agreed the bite-sized Sheets-mode parity skeleton (2026-12-05), splitting the item schema/snapshot migration from item seeding to keep each delivery focused. Column bounds, details line-format regex and exact snapshot v2 JSONB layout will be grilled before implementation.

## Rough shape of the work

_Not acceptance criteria._

- Add `roadmap_items` (`id` UUIDv7, `tenant_id`, `roadmap_id`, 8-char `public_id` unique per `(tenant_id, roadmap_id)`, `placement` CHECK of the six placements, positive integer `position` unique per `(tenant_id, roadmap_id, placement)`, bilingual text fields, format-checked `details_en`/`details_cy`, timestamps).
- Add `item_tags` (`tenant_id`, `item_id`, `tag_id`) and `item_organisations` (`tenant_id`, `item_id`, `organisation_id`) as unordered set join tables with composite tenant foreign keys (no `position` column on `item_tags` and no separate placement-order-version table).
- Enable forced RLS (`TENANT_POLICY`), `roadmaps_history_definer` read policies/grants, `'roadmap'` scope write-guard and `change_summaries` triggers, and update `sign_off_roadmap_change_set[_internal]` to emit `schema_version = 2` snapshots including items/tags/organisations and omitting `roadmaps.published`.
- Prove isolation, constraints, triggers and v2 snapshots against real PostgreSQL at 100% branch coverage.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): split schema, triggers and snapshot v2 (`STY-135`) from item seeding (`STY-136`) rather than splitting by table, so the roadmap snapshot schema bumps only once (v2) and drops the interim `published` flag in the same bump.
- **D2** (owner, 2026-12-05, parity planning): keep `item_tags` as an unordered set (matching `ADR-015`, no `position` column) and omit a separate placement-order-version table (`ADR-015` _EPC-026 amendments_).
