# STY-143: Roadmap scratches schema, owner-only RLS and PUT scratch API

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  `STY-135` and `STY-137` are done, so it is ready for the owner to promote to `Needs
grilling`
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-135](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-135-roadmap-items-item-tags-and-item-organisations-schema-triggers-and-snapshot-v2.md) (hard, Done), [STY-137](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-137-roadmap-items-read-api-shared-edit-check-and-capability-hints.md) (hard, Done)
- **Binding ADRs**: ADR-015 §Editing, §Tenancy, §CHO-005 amendments, §EPC-026 amendments; ADR-017 §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Opus — Alembic migration with owner-only forced RLS, bounded scratch payload wire model with per-field bases, `PUT /scratch` route and isolation proofs

## Summary

Adds `roadmap_scratches` — one private JSONB scratch row per person per roadmap — enforced by owner-only forced row-level security (so not even a Tenant Admin can read another person's scratch) and exempt from change-set guards. Exposes `PUT /roadmaps/{roadmapId}/scratch` (upsert) carrying per-field, placement-order and item-removal bases plus `base_revision` metadata and returning the scratch's incremented `version`, so `STY-147`/`STY-148` always read from the expected scratch version per `ADR-015` (preventing a second tab's write from silently overwriting edits between `PUT` and `POST /save`). `GET` and `DELETE` scratch routes stay out of parity until live server-scratch UX lands.

## Why this is a placeholder

The owner agreed the bite-sized Sheets-mode parity skeleton (2026-12-05), combining the simple change-set-free `roadmap_scratches` table with `PUT /scratch` while omitting unused `GET`/`DELETE` routes. Exact JSONB payload schema, `ADR-020` collection bounds and optimistic `version` fields will be grilled before implementation.

## Rough shape of the work

_Not acceptance criteria._

- Add `roadmap_scratches` (`tenant_id`, `roadmap_id`, `person_id`, `schema_version`, `base_revision`, `version`, JSONB `payload`, `warned_at`, timestamps) with composite PK/unique on `(tenant_id, roadmap_id, person_id)`, forced owner-only RLS (`tenant_id = app.tenant_id AND person_id = app.person_id`), and no change-set guard trigger.
- Add `PUT /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch` guarded by `STY-137`'s edit-right check plus an explicit retired-roadmap refusal, validating a strictly bounded `ApiRequestModel` payload (`ADR-020` collection/string bounds, bounding details length before line-by-line parsing with `fullmatch`, `CHO-005` UTC+14 `lastUpdated` date bound, per-field `base`/`value`/`overwrite`, placement order `base`/`items`, removals and new items), upserting the caller's scratch row (incrementing `version` and returning it so `POST /save` in `STY-147` enforces `ADR-015`'s version check across concurrent tabs), and settling how later access-end / roadmap-retirement deletion interacts with owner-only RLS.
- Regenerate OpenAPI and `@roadmaps/api-types`, prove owner-only RLS (including Admin refusal) against real PostgreSQL, and cover the route in the authorisation matrix and cross-tenant sweep.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): combine `roadmap_scratches` schema and `PUT /scratch` upsert into one small story, deferring `GET`/`DELETE /scratch` and live multi-tab scratch refresh UI until live server-scratch UX while keeping `version` returned for `POST /save` (`ADR-015`).
- **D2** (owner, 2026-12-05, parity planning, amending `ADR-015`): carry per-field, placement-order and removal bases inside `roadmap_scratches.payload` with `base_revision` kept as metadata.
