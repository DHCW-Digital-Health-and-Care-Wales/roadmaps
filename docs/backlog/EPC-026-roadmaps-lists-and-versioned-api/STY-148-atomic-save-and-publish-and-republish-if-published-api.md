# STY-148: Atomic save-and-publish and republish-if-published API

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  promoted to `Needs grilling` once `STY-147` lands (`STY-141` done)
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-141](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-141-publish-and-unpublish-roadmap-api.md) (hard, Done), [STY-147](STY-147-scratch-backed-save-api-conflict-contract-and-merge-proofs.md) (hard)
- **Binding ADRs**: ADR-015 §Editing, §History, §Publication; ADR-017 §Errors, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Opus — two-change-set atomic transaction (`'save'` + `'publish'`), lock-checked republish-if-published mode and deadlock-free concurrency proofs

## Summary

Completes the transactional roadmap write API with atomic save-and-publish (two change sets, `'save'` then `'publish'`, sharing a `batch_ref` in one PostgreSQL transaction per `ADR-015` Option 26) and a server-decided "republish only if currently published" save mode. Deciding whether to republish under the roadmap lock prevents editing a published roadmap from accidentally republishing one a co-lead has just unpublished, while explicit "Publish roadmap with changes" always saves and publishes together. Proves atomic rollback and deadlock-free concurrency between list writes and roadmap saves against real PostgreSQL.

## Why this is a placeholder

Split from `STY-147` so the multi-change-set transaction, conditional republish mode and deadlock proofs land cleanly on top of the tested `'save'` path (owner, 2026-12-05). Exact endpoint shape (dedicated `/save-and-publish` vs mode flag on `/save`) and `roadmaps:publish` permission checks will be grilled before implementation.

## Rough shape of the work

_Not acceptance criteria._

- Support two publish-coupled save modes on top of `STY-147`'s save service (separately refusing retired roadmaps per `STY-137` S1/D2): unconditional `save-and-publish` (for `setRoadmapPublished(true, changes)`, requiring `roadmaps:publish` + edit right) and `republish_if_published` (for `publishRoadmapChanges`, checking `publications` under the roadmap lock so a concurrently unpublished roadmap is saved without being republished, and requiring `roadmaps:publish` when currently published).
- Open and sign off `'save'` then `'publish'` (`<Idempotency-Key>:publish`, sharing the tenant's idempotency-key namespace cleanly since client keys are UUIDs) in one transaction sharing `batch_ref`, rolling back both on any failure or conflict.
- Regenerate OpenAPI and `@roadmaps/api-types`, update the editor's API error table, expand the authorisation matrix, and prove both `ADR-015` guarantees: two change sets committing/rolling back atomically, and a concurrent list change + roadmap save completing without deadlock.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): include a server-side "republish only if currently published" mode decided under the roadmap lock so `publishRoadmapChanges` never clobbers a co-lead's concurrent unpublish.
- **D2** (owner, 2026-12-05, `STY-141` grilling R1 Q5a, with Opus): settle during `STY-147`/`STY-148` grilling whether `POST /publish` gains an optional content-snapshot precondition (keyed on the latest content snapshot, never raw `roadmaps.revision`) and whether `RoadmapResponse` needs `publishedRevision` / `hasUnpublishedChanges` once saves can leave a draft ahead of the active publication.
