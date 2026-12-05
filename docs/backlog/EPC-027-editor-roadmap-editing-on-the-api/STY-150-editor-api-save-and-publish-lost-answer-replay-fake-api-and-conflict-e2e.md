# STY-150: Editor API-mode save-and-publish with edits, idempotent lost-answer replay, FakeApi and conflict E2E

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  promoted to `Needs grilling` alongside `STY-149`
- **Type**: Feature
- **Area**: Infrastructure + Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-149](STY-149-editor-api-roadmap-item-editing-wiring-scoped-hook-and-e2e.md) (hard)
- **Binding ADRs**: ADR-002, ADR-012, ADR-015 §Editing, §History, §Publication, ADR-017 §Errors, §The contract with the editor
- **Suggested model**: Opus — wires `setRoadmapPublished` with pending edits, adds idempotent lost-answer replay on save/save-and-publish, completes `FakeApi` and proves conflict review E2E

## Summary

Completes roadmap-editing parity in API mode by wiring `ApiRoadmapRepository.setRoadmapPublished` with pending edits ("Save and publish") through `POST /tags`, `PUT /scratch` and unconditional atomic `save-and-publish`, removing the last `not-implemented` stub on the editing path (completing full `ApiRoadmapRepository` parity once `STY-134` has also landed). Adds idempotent single-replay lost-answer settlement (reusing the same `Idempotency-Key` on a network drop for both `publishRoadmapChanges` and `setRoadmapPublished`, updating `EPC-027`'s delivery note), brings `FakeApi` to full parity, and proves co-lead conflict review and "Save and publish" end-to-end against PostgreSQL.

## Why this is a placeholder

Split from `STY-149` (owner, 2026-12-05) so "Save and publish" with pending edits, lost-answer replay semantics, `FakeApi` completion and conflict-review E2E stay focused and cleanly reviewable. Exact replay failure handling (falling back to `{ status: "unconfirmed" }` if the replay also drops) will be grilled before implementation.

## Rough shape of the work

_Not acceptance criteria._

- Wire `ApiRoadmapRepository.setRoadmapPublished(loaded, { published: true, changes })` through `STY-149`'s scratch/tag pipeline (passing `PUT /scratch`'s returned `version` as `scratchVersion` and handling a version-mismatch `409` cleanly) and `STY-148`'s atomic `save-and-publish`, translating `409` conflicts to `PublishedStateOutcome` (`refused`) and removing the last `not-implemented` branch on the roadmap-editing path.
- Implement single-replay lost-answer settlement on `AppError("network")` for `POST /save` and `save-and-publish` reusing the exact same `Idempotency-Key` (falling back to `{ status: "unconfirmed" }` if the replay also fails), and amend `EPC-027`'s delivery note accordingly.
- Complete `FakeApi` (`POST /tags`, `PUT /scratch`, `POST /save`, `save-and-publish`), run the full repository contract suite against `ApiRoadmapRepository`, and add full-stack Playwright E2E proving co-lead conflict review ("Keep mine" / "Use theirs") and "Save and publish" with pending edits.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus; refined in `STY-142` grilling R1 Q7a): settle a lost network answer on `POST /save`, `save-and-publish` and state-only `POST /publish`/`/unpublish` (moving both `setRoadmapPublished` paths together so they settle uniformly) by replaying once with the exact same `Idempotency-Key` (`ADR-015` idempotency guarantee), amending `EPC-027`'s re-read-only delivery note.
