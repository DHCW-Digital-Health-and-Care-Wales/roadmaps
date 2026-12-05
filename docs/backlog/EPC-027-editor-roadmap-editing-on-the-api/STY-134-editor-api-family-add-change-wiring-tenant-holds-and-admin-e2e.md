# STY-134: Editor API-mode family add and change wiring, tenant-scoped holds and Admin E2E

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  promoted to `Needs grilling` alongside `STY-132`
- **Type**: Feature
- **Area**: Infrastructure + Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-132](../EPC-026-roadmaps-lists-and-versioned-api/STY-132-tenant-family-create-and-update-api.md) (hard), [STY-133](STY-133-editor-api-organisations-read-admin-only-families-gating-and-e2e.md) (hard)
- **Binding ADRs**: ADR-002, ADR-013, ADR-015, ADR-017 §Errors, §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — wires `addFamily` and `changeFamily`, tenant-scopes family write hooks, updates `FakeApi` and adds Admin E2E

## Summary

Completes `/#/$tenantSlug/families` parity in API mode for Tenant Admins by wiring `ApiRoadmapRepository.addFamily` and `changeFamily` to `POST /families` and `PATCH /families/{familyId}` with `Idempotency-Key`, per-field conflict mapping and lost-answer settlement. Binds the active tenant scope and write stamp when `useAddFamily` and `useChangeFamily` start (`EPC-027` delivery notes) so family writes never leak across tenant switches or sign-out, and proves Admin family creation and renaming/recolouring end-to-end against PostgreSQL.

## Why this is a placeholder

Split from `STY-133` (owner, 2026-12-05) so Admin family writes, conflict translation and tenant-scoped write holds land in their own focused delivery. Exact lost-answer settlement and input bounds will be grilled alongside `STY-132`.

## Rough shape of the work

_Not acceptance criteria._

- Implement `ApiRoadmapRepository.addFamily` (`UUID7` `id`, `Idempotency-Key`, `name-taken`, lost-answer settlement via `listFamilies`) and `changeFamily` (`Idempotency-Key`, per-field base values, mapping `409` conflicts to `FamilyOutcome`, ignoring `FamilyEdit.members` since FKs keep roadmaps live), with unit/MSW tests.
- Scope `useAddFamily` and `useChangeFamily` mutations in `onMutate` with the active tenant's keys/hold and `useWriteStamp()`.
- Update `FakeApi` (`POST /families`, `PATCH /families/{id}`) and add a parallel-safe full-stack Playwright E2E journey for an Admin adding and updating a family.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): `ApiRoadmapRepository.changeFamily` ignores `FamilyEdit.members` and never emits `members-changed`, because foreign keys update member roadmaps live.
