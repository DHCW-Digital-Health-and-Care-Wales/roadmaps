# STY-190: Restore or revert the working shared draft to a previous snapshot

- **Status**: Placeholder — follow-on version-management work after core drafting and
  snapshot publishing (through `STY-218`; owner, 2026-12-12)
- **Type**: Feature
- **Area**: API + Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: STY-184 (hard), STY-185 (hard), STY-218 (preferred order)
- **Binding ADRs**: ADR-008, ADR-010, ADR-015 §History, §STY-147 amendments; ADR-017;
  ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — cross-version snapshot upgrade, retired list-entry
  flagging, `TM-40` item-ID collision remapping and forward `'restore'` change sets

## Summary

Lets an assigned Product Lead or Tenant Admin revert a roadmap's working shared draft to
the content of any previous snapshot as a new forward `'restore'` change set (without
rewriting history), upgrading older snapshot schema versions to the current schema,
flagging any retired list entries referenced by that snapshot for replacement before
publishing, and surfacing the restore flow cleanly in the editor's snapshot view.

## Why this is a placeholder

During the initial API-mode drafting and publishing rollout (`STY-183`–`STY-189`; owner,
2026-12-12, R1 #1a & #7a), leads can already revert what the public site shows by
choosing an earlier snapshot on `POST …/publish` (`STY-185`, `STY-218`) without touching
the shared draft. Restoring a past snapshot _into_ the working shared draft adds schema
upgrade paths, retired list-entry handling and `ADR-015` _STY-147 amendments_ item-ID
remapping. Promote to `Needs grilling` (and split into `EPC-026` API and `EPC-027` Editor
stories with UX prototyping) once `STY-218` has landed.

## Rough shape of the work

_Not acceptance criteria._

- **API (`EPC-026`)**: widen `open_roadmap_change_set[_internal]` to admit `kind =
'restore'` (storing a new v2 snapshot on sign-off); add
  `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/restore` taking
  `{ snapshotId, note? }` under `Idempotency-Key` and `STY-175` `FOR SHARE` edit-right
  locks; upgrade past snapshot schema versions to the current schema; give a restored item
  a fresh UUIDv7 if another roadmap's live item now holds its ID (`ADR-015` _STY-147
  amendments_); preserve references to retired families, categories, tags or organisations
  and return/flag them so the lead replaces them before publishing.
- **Editor (`EPC-027`)**: add a "Restore to shared draft" action on historical snapshots
  (distinct from "Publish this snapshot") with clear confirmation of what happens to the
  current shared draft and any active private scratch, plus guidance for any flagged
  retired list entries, with complete English and Welsh copy.

## Decisions

- **D1** (owner, 2026-12-12, drafting and publishing planning R1 #1a, #7a & R2 #5a):
  record reverting/restoring the working shared draft to a previous snapshot as a
  persistent `Placeholder` outside the initial MVP drafting and publishing rollout, to be
  split into API and Editor stories when promoted.
- **D2** (owner, 2026-12-16, `STY-188` R1 #1a): the preferred predecessor for
  publication rollback moves to `STY-218`; `STY-188` now delivers reading only.
