# STY-132: Tenant family create and update API

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  promoted to `Needs grilling` alongside `STY-130`
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-131](STY-131-tenant-organisations-read-api.md) (preferred order), [STY-128](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-128-families-categories-and-create-roadmap-api.md) (hard, Done)
- **Binding ADRs**: ADR-013, ADR-015 §Model the domain, not the spreadsheet, §History; ADR-017 §Errors, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Opus — idempotent `'lists'` change-set writes, per-field optimistic conflict contract, OpenAPI regeneration and editor error-table mapping

## Summary

Adds the Admin-only endpoints for creating a product family and renaming or recolouring an existing one within a tenant. Every write requires `lists:edit` and an `Idempotency-Key`, opens and signs off a `'lists'` change set and snapshot, enforces reserved folded English names across active and retired families, and checks per-field base values on update so concurrent edits by another Admin return structured field conflicts rather than overwriting silently. Regenerates the OpenAPI contract and maps new error codes in the editor's API error table.

## Why this is a placeholder

The owner agreed the bite-sized Sheets-mode parity skeleton (2026-12-05). Exact request/response shapes, name length bounds, conflict error codes and replay semantics will be grilled before implementation.

## Rough shape of the work

_Not acceptance criteria._

- Add `POST /api/v1/tenants/{tenantSlug}/families` (`tenant_permission(Permission.LISTS_EDIT)`, `Idempotency-Key`, client `UUID7` `id`, `name`, `colour`), recording a `'lists'` change set (`list_change`) and returning `409` on reserved name or idempotency conflict.
- Add `PATCH /api/v1/tenants/{tenantSlug}/families/{familyId}` (`lists:edit`, `Idempotency-Key`), accepting per-field base values for `name` and `colour` so concurrent changes return `409` with structured field conflicts matching `FamilyConflict`, `409` on reserved name taken, and `404` when missing or retired; never touching `name_cy` unless explicitly supplied.
- Regenerate OpenAPI and `@roadmaps/api-types`, map new `ErrorCode`s in the editor's API error table, and cover both routes in the authorisation matrix and cross-tenant sweep.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): `PATCH /families/{familyId}` accepts per-field base values and returns structured per-field conflicts (`409`) to preserve Sheets-mode conflict review (`FamilyConflict`) while skipping `members-changed` because foreign keys keep roadmaps live.
