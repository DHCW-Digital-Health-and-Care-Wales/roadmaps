# STY-142: Editor API-mode publish and unpublish state toggle, tenant-scoped hold and E2E

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  promoted to `Needs grilling` once `STY-141` and `STY-139` land
- **Type**: Feature
- **Area**: Infrastructure + Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-141](../EPC-026-roadmaps-lists-and-versioned-api/STY-141-publish-and-unpublish-roadmap-api.md) (hard), [STY-139](STY-139-role-and-assignment-aware-read-only-gating-on-roadmap-detail-page.md) (hard)
- **Binding ADRs**: ADR-002, ADR-015 §Publication, ADR-017 §Errors, §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — wires state-only `setRoadmapPublished`, tenant-scopes `useSetRoadmapPublished`, updates `FakeApi` and adds publish/unpublish E2E

## Summary

Wires "Publish roadmap" and "Unpublish roadmap" (without pending edits) in API mode to `POST /roadmaps/{id}/publish` and `/unpublish` with `Idempotency-Key`, while leaving `setRoadmapPublished` with pending `changes` on `not-implemented` until `STY-150` wires atomic save-and-publish. Binds the active tenant scope and write stamp on `useSetRoadmapPublished` (`EPC-027` delivery notes), updates `FakeApi`, and proves an Admin or assigned Product Lead publishing and unpublishing a roadmap end-to-end against PostgreSQL.

## Why this is a placeholder

The owner agreed the bite-sized Sheets-mode parity skeleton (2026-12-05), delivering state-only publish/unpublish ahead of the scratch and three-way merge editing path (`STY-143`–`STY-150`). Exact lost-answer handling and `changed` vs `set` mapping will be grilled before implementation.

## Rough shape of the work

_Not acceptance criteria._

- Implement `ApiRoadmapRepository.setRoadmapPublished` for `{ published: false }` and `{ published: true }` without `changes` (continuing to reject with `not-implemented` when `changes` are passed until `STY-150`), passing `Idempotency-Key` and settling a lost answer cleanly.
- Bind tenant scope, keys and `useWriteStamp()` in `useSetRoadmapPublished`'s `onMutate` so read-back and write holds stay scoped to the tenant that started the mutation.
- Update `FakeApi` (`POST /publish`, `POST /unpublish`) and add a parallel-safe full-stack Playwright E2E journey publishing and unpublishing a roadmap.

## Decisions

- **D1** (owner, 2026-12-05, parity planning): deliver state-only publish/unpublish wiring here (`STY-142`) and wire `setRoadmapPublished` with pending `changes` once atomic save-and-publish lands (`STY-150`).
