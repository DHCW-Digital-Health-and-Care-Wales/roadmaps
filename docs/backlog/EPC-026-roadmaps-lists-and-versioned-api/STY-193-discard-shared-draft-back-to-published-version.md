# STY-193: Discard shared draft back to the published version

- **Status**: Placeholder — follow-on shared-draft reset capability after MVP drafting and
  publishing (through `STY-218`; owner, 2026-12-12)
- **Type**: Feature
- **Area**: API + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: STY-184 (hard), STY-187 (preferred order), STY-218 (preferred order)
- **Binding ADRs**: ADR-008, ADR-010, ADR-015 §Editing, §History, §STY-147 amendments;
  ADR-017; ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — new `'discard'` roadmap change-set kind in PostgreSQL,
  item-ID collision remapping on reset, co-lead impact confirmation and authz proofs

## Summary

Lets any assigned Product Lead or Tenant Admin abandon an unpublished shared draft in one
deliberate step (`POST …/discard`), returning the roadmap's shared draft to its currently
published snapshot (or to empty items if never published) as an immutable forward
`'discard'` change set (`ADR-015` Option 3), while leaving previous snapshots intact in
history.

## Why this is a placeholder

Discarding a person's own _private scratch_ (`DELETE …/scratch`) is covered in the initial
MVP rollout (`STY-220`, `STY-186`), while discarding the _shared draft_ (`POST …/discard`)
was explicitly deferred (owner, 2026-12-12, R1 #7a & R2 #5a) because it requires a new DB
migration widening roadmap change-set routines to `'discard'`, item-ID remapping rules if
re-materialising removed items (`ADR-015` _STY-147 amendments_) and co-lead impact UX.
Promote to `Needs grilling` (splitting into `EPC-026` API and `EPC-027` Editor stories)
once `STY-187` and `STY-218` have landed.

## Rough shape of the work

_Not acceptance criteria._

- **API (`EPC-026`)**: widen `open_roadmap_change_set[_internal]` to admit `kind =
'discard'` (storing a new v2 snapshot on sign-off); add
  `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/discard` under `Idempotency-Key`
  and `STY-175` `FOR SHARE` edit-right locks (optionally checking `expectedLatestSnapshotId`
  so a lead does not accidentally wipe a newer co-lead save), resetting working tables to
  the active publication's snapshot (or clearing items if never published) and remapping
  any item ID now held by another roadmap's live item. Note when grilling: because
  `STY-222` (STY-184 D3) derives `hasUnpublishedChanges` from comparing `publication.snapshotId` with
  `latestSnapshot.id`, a `'discard'` that stores a new snapshot leaves
  `hasUnpublishedChanges: true` unless it re-pins the active publication or the UI accepts
  that state.
- **Editor (`EPC-027`)**: add a clearly gated "Discard shared draft" action on
  `RoadmapDetailPage` (only when editable and shared draft differs from published) with
  confirmation naming co-lead impact and explaining that history keeps earlier snapshots,
  with complete English and Welsh copy.

## Decisions

- **D1** (owner, 2026-12-12, drafting and publishing planning R1 #7a & R2 #5a): record
  discarding the shared draft back to the published version (`POST …/discard`) as a
  persistent `Placeholder` outside the initial MVP rollout.
- **D2** (owner, 2026-12-16, `STY-188` R1 #1a): keep publication selection ahead
  of discard by following `STY-218` after the split.
