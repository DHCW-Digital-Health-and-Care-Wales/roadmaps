# STY-185: Snapshot-pinned publishing and optional save notes API

- **Status**: Proposed — grilled with owner and Claude Opus 5.5 (2026-12-13, R1); ready to
  deliver once `STY-184` lands
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: STY-141 (hard, Done), STY-148 (hard, Done), STY-154 (hard, Done),
  STY-175 (hard, Done), STY-184 (hard)
- **Binding ADRs**: ADR-015 §Editing, §History, §Publication, §STY-130 and STY-132
  amendments, §STY-140 amendments, §STY-166 amendments; ADR-017 §Errors, §The contract
  with the editor; ADR-019 §What members and assigned leads may do, §Enforcement;
  ADR-020 §Validation
- **Suggested model**: Opus — publication snapshot validation, idempotency hash evolution,
  concurrency/access locking and keeping the editor adapter and full-stack E2E green
- **Delivered**: _(PR link in merge history)_

## Summary

Replaces blind "publish whatever is latest" on `POST …/publish` with explicit snapshot
selection and an optimistic publication precondition
(`{ snapshotId, expectedPublishedSnapshotId }`), so a Product Lead or Admin can publish
the exact shared-draft snapshot they reviewed — without accidentally publishing a
co-lead's unseen save or silently rolling back a co-lead's newer publication — or choose
an earlier snapshot to revert what the public site shows without altering the shared
draft. Also exposes optional change-set `note` on `POST …/save`,
`POST …/save-and-publish`, `POST …/publish` and `POST …/unpublish`, and keeps the parity
editor adapter and full-stack E2E green ahead of the new editor UI.

## Scope

API route/service/repository updates (`wire.py` `ChangeSetNote`, `errors.py`
`roadmap.publication_conflict`, `routes/roadmaps.py`, `services/roadmaps.py`,
`services/roadmap_save.py`, `services/edit_rights.py`, `repositories/publications.py`,
reusing `STY-184`'s shared `roadmap_snapshot.py` parser, list-entries-by-ID resolver,
`409 roadmap.snapshot_unreadable` and `logs.py` `roadmap_id`) under
`apps/api/src/roadmaps_api/`, `ADR-015` amendments (_History_ and Binding rules for
`change_sets.note` redaction plus `docs/analysis/identity-threat-model.md`, and
_STY-130 and STY-132 amendments_ for snapshot-pinned publish convergence and
`expectedPublishedSnapshotId`), OpenAPI and `packages/api-types` regeneration, minimal
editor `api-error.ts` (`roadmap.publication_conflict`) and `ApiRoadmapRepository`
(`#snapshots` cache, `setRoadmapPublished` and `asAsked`) updates under
`apps/editor/src/infrastructure/`, and real-PostgreSQL integration, concurrency,
idempotency, public-read verification and authorisation tests (`CALL_SPECS` with
`SAME_ORIGIN_JSON_HEADERS`). Zero DB migration. No new editor dialogs or snapshot picker
UI (`STY-187`, `STY-188`, `STY-218`).

## Acceptance criteria

### S1: `POST …/publish` pins any valid v2 snapshot of the roadmap, including an earlier one

**Given** an active roadmap with stored v2 snapshots `S1` (earlier) and `S2` (latest),
and an authorised caller holding `roadmaps:publish` plus edit rights to the roadmap
**When** they call `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/publish` with
`{ "snapshotId": S2 }` and later with `{ "snapshotId": S1 }`
**Then** each call ends any active publication and inserts a new active `publications` row
pinning the requested `snapshotId` in one `'publish'` change set (leaving the shared draft
and `roadmap_items` unchanged)
**And** `GET /api/v1/public/{tenantSlug}/roadmaps` serves the exact pinned snapshot (`S1`
after reverting the publication), and `RoadmapResponse` reports `published: true`,
`publishedSnapshotId: S1` and `hasUnpublishedChanges: true` (since `S2` remains the latest
draft)

### S2: `POST …/publish` refuses invalid, foreign or unreadable snapshots and keeps convergent no-ops and idempotency

**Given** an authorised caller calling `POST …/publish` with `{ "snapshotId": X }` and an
`Idempotency-Key`
**When** `X` is unknown, belongs to another roadmap or tenant, or is a `'lists'` snapshot
**Then** the API writes nothing and answers `404 request.not_found`; any snapshot that
fails the shared `PublicReadService` v2 parser and public-read mapping (`schema_version
!= 2`, unreadable payload or unmappable list reference, so a pinned snapshot can never
trigger a tenant-wide `500` on `GET /api/v1/public/{tenantSlug}/roadmaps`) is refused per
Q2, proved with a public-read test
**And** publishing the `snapshotId` already pinned by the active publication rolls back
with no change set and answers `200 OK` (convergent no-op, `ADR-015` _STY-130 and STY-132
amendments_), so a no-op's `Idempotency-Key` is not persisted and is judged afresh on a
later call (`test_publish_roadmap.py:338`), whereas for a **committed** `'publish'` write,
an exact retry with the same `Idempotency-Key` and `snapshotId` replays `200 OK` and
reusing that key with a different `snapshotId` answers `409 request.idempotency_conflict`

### S3: `POST …/save` and `POST …/save-and-publish` accept an optional bounded `note`

**Given** an authorised editor saving a scratch via `POST …/save` or
`POST …/save-and-publish`
**When** they send an optional `note` (trimmed via `wire.REQUEST_TEXT`, 1..1000 code
points, or `null`/omitted)
**Then** the API stores the trimmed `note` on the `'save'` change set (and hashes `note`
into the idempotency `request_hash`), rejects blank-only or over-length notes with `422`,
and `GET …/snapshots` returns that `note` on the resulting snapshot
**And** on a convergent no-op save that keeps no `'save'` change set, no empty change set
is written

### S4: Existing access guards, editor adapter and full-stack E2E stay green

**Given** `STY-175`'s `FOR SHARE` access-change guards and today's parity editor
**When** `POST …/publish`, `POST …/save` and `POST …/save-and-publish` run under
concurrent role/assignment revocation and the full-stack E2E suite runs
**Then** access-change races stay closed, `ApiRoadmapRepository.setRoadmapPublished` sends
the roadmap's `latestSnapshotId` from `STY-184`, and all API, contract and full-stack E2E
checks pass

## Decisions

- **D1** (owner, 2026-12-12, drafting and publishing planning R1 #3a, #4a & R2 #1a, #4a):
  require explicit `snapshotId` on `POST …/publish` so leads can publish the exact
  reviewed snapshot or revert publication to an earlier snapshot without altering the
  shared draft; expose optional `change_sets.note` on save routes; and wire
  `ApiRoadmapRepository` to pass `latestSnapshotId` in the same PR so full-stack E2E stays
  green while the editor UI transitions.
- **D2** (owner, 2026-12-13, `STY-184` grilling R1 #1a/#6a/#7a & R2 #1a/#2a, after
  consulting Opus): aligns `STY-185` with `STY-184` D2, D7 and D8 → `RoadmapResponse`
  carries `latestSnapshot` (`{ id, revision }`), `publication` (`{ snapshotId, revision,
publishedAt } | null`) and `hasUnpublishedChanges: bool` (dropping flat `published`,
  `latestSnapshotId`, `publishedSnapshotId` and `publishedRevision`), so
  `ApiRoadmapRepository` caches `latestSnapshot.id` from list and every write response;
  refusing an unreadable/non-v2 snapshot on publish reuses `409 roadmap.snapshot_unreadable`
  (`STY-184` D7) if Q2(a) is chosen; and any `'publish'`/`'unpublish'` change-set notes
  (if Q1(a) is chosen) store no snapshot and belong to `STY-192` rather than
  `GET …/snapshots`.
- **D3** (owner, 2026-12-13, grilling R1 #1a, after consulting Opus): settles Q5 → require
  `{ snapshotId }` immediately on `POST …/publish` (pre-production, matching `STY-183` D4;
  no bodyless transition shim, keeping `PolicyAPIRoute`'s `STY-105 D8` media-type guard
  untouched). Rely on `ApiRequestModel` `extra="forbid"`, include `snapshotId` (plus
  `expectedPublishedSnapshotId` and `note`, D4/D8) in `_open_publication_change`'s
  `request_hash`, and note the pre-production hash-shape change.
- **D4** (owner, 2026-12-13, grilling R1 #2a, after consulting Opus): settles Q1 → accept
  optional `note` (`ChangeSetNote = Annotated[str, REQUEST_TEXT, Field(min_length=1,
max_length=NOTE_MAX_LENGTH)]`, `null`/omitted accepted, blank-only or `>1000` → `422`,
  hashed into `request_hash` with omitted/`null` as `None`) on `POST …/save`,
  `POST …/save-and-publish`, `POST …/publish` and `POST …/unpublish`. `POST …/unpublish`
  takes a required JSON body `UnpublishRoadmapRequest` (`{}` for no note); convergent no-op
  publish/unpublish keeps no change set and drops `note` cleanly; `sendReplayingOnce`
  reuses the exact same body/note on replay.
- **D5** (owner, 2026-12-13, grilling R1 #3a, after consulting Opus; reconciled with D2 /
  `STY-184` D7): settles Q2 → validate snapshots via `STY-184` D6's shared
  `roadmap_snapshot.py` parser and list-entries-by-ID resolver across both `POST …/publish`
  and `roadmap_save._publish`: on `POST …/publish`, run `open (replay detected under lock)
→ hold_edit_right → answer a replay → load by (tenant_id, scope="roadmap",
scope_id=roadmap_id, id=snapshot_id) (404 if absent) → validate → convergent no-op`
  (preserving `STY-175`'s replay-after-revocation refusal); in `roadmap_save._publish`, run
  `load → validate → convergent no-op` after the save's existing `lock_editable` and replay
  checks. Refuse unreadable/non-v2 snapshots with `409 roadmap.snapshot_unreadable`
  (reusing `STY-184` D7 per D2, logged at `error` level as `roadmap_snapshot.unreadable`
  with `tenant_id`, `roadmap_id`, `snapshot_id`, `reason`; rolling back the whole
  transaction and keeping the scratch on a converging `save-and-publish`), and allow
  earlier v2 snapshots naming still-stored retired list entries.
- **D6** (owner, 2026-12-13, grilling R1 #4a, after consulting Opus): settles Q3 → on
  `POST …/save-and-publish` and `POST …/save` (`republishIfPublished: true`), store `note`
  on `'save'` when `'save'` commits (paired `'publish'` in the same `batch_ref` keeps
  `note=None` so `STY-192` avoids duplicates), store `note` on `'publish'` when `'save'`
  converges and only `'publish'` commits, and drop `note` when both converge to a no-op
  (no change set kept); hash `note` in `_request_hash` across all three `PublishMode`s.
- **D7** (owner, 2026-12-13, grilling R1 #5a, after consulting Opus): settles Q4 → amend
  `ADR-015` _History_ (and Binding rules) and `docs/analysis/identity-threat-model.md` in
  `STY-185`'s PR so `change_sets.note` across every change-set kind is explicitly within
  `content:redact` (`roadmaps_redaction_definer`) scope (noting append-only `request_hash`
  handling alongside other hashed user-typed inputs when redaction is designed), and record
  that `note` never enters logs or error `params`.
- **D8** (owner, 2026-12-13, grilling R1 #6a, after consulting Opus): refines S1/S2 →
  require `expectedPublishedSnapshotId: UUID | null` on `POST …/publish` (`null` = expect
  currently unpublished, `<uuid>` = expect currently pinning `<uuid>`, hashed into
  `request_hash`, matching `STY-183` D4), checked under the roadmap lock after
  `open → hold_edit_right → replay`, load, validation and convergent no-op
  (`active.snapshot_id == snapshot_id` still converges `200 OK`). Mismatch refuses with
  `409 roadmap.publication_conflict` (`params: {}`, mapped in `api-error.ts` as
  `{ kind: "unknown", retryable: false }`, keeping `roadmap.conflict` strictly for save
  merges per `ADR-017`), blocking silent rollback of a co-lead's newer publication without
  blocking rollbacks when a co-lead only saved a draft. Amend `ADR-015` _STY-130 and
  STY-132 amendments_ in `STY-185`'s PR for the updated publish convergence rule and
  precondition.
- **D9** (owner, 2026-12-13, grilling R1 #7a, after consulting Opus; aligned with D2):
  refines S4 → `ApiRoadmapRepository` keeps a private `#snapshots` map (`roadmapUuid → {
latestSnapshotId, publishedSnapshotId }`) populated from every `RoadmapResponse`
  (`latestSnapshot.id` and `publication?.snapshotId ?? null`), with no click-time cold
  `listRoadmaps()` fallback (failing closed with `AppError("unknown")` if uncached).
  `setRoadmapPublished` sends `{ snapshotId, expectedPublishedSnapshotId }` on publish and
  `{}` on unpublish, maps `409 roadmap.publication_conflict` via one `listRoadmaps()` read
  to `{ status: "changed", roadmap }` (or `roadmap-not-found` if absent), and tightens
  `asAsked` on publish to `answered.publication?.snapshotId === snapshotId`
  (`answered.publication === null` on unpublish).

## Starting point

- Audited at `edd15b8a` (2026-12-13):
  - `apps/api/src/roadmaps_api/repositories/publications.py` already separates
    `latest_snapshot_id()` from `publish(snapshot_id, change_set_id=...)`; `publications`
    enforces `fk_publications_tenant_id_snapshot_id_snapshots` on `(tenant_id, roadmap_id,
snapshot_id)` and `uq_publications_tenant_id_roadmap_id_active` on `ended_at IS NULL`
    only, so re-pinning an earlier snapshot (`S1 → S2 → S1`) needs zero DB migration. Load
    snapshots explicitly by `(tenant_id, scope="roadmap", scope_id=roadmap_id, id=snapshot_id)`
    after `hold_edit_right` rather than relying on FK violations (`404`, never `500`).
  - `apps/api/src/roadmaps_api/authz/routing.py:102` sets
    `expects_body = self.body_field is not None`, and FastAPI populates `body_field` even
    for optional body parameters, so `enforce_json_media_type` (`STY-105 D8`) stays intact
    with required JSON bodies on both `POST …/publish` and `POST …/unpublish` (update
    `CALL_SPECS` in `test_authorisation.py` to `SAME_ORIGIN_JSON_HEADERS`).
  - `apps/api/src/roadmaps_api/services/roadmaps.py:423` currently hashes
    `{"op": "roadmap.publish", "roadmapId": str(roadmap_id)}`; include `snapshotId`,
    `expectedPublishedSnapshotId` and `note` (and `note` in `roadmap.unpublish` and all
    three `PublishMode`s of `services/roadmap_save.py:392`). `open_editable_change`
    (`services/edit_rights.py:149`) needs an optional `note: str | None = None` pass-through.
  - `apps/api/src/roadmaps_api/logs.py:37-64` already allow-lists `snapshot_id` and
    `reason`, and `STY-184` (hard dependency, or `STY-183` ahead of it) adds `roadmap_id`.
  - `0011_publications.sql:299-307` forbids `'publish'` change sets from modifying
    `roadmaps.last_updated` (so "Mark as updated today" belongs exclusively on `'save'`
    and `'save-and-publish'`, never standalone `POST …/publish`).
  - `apps/api/src/roadmaps_api/routes/roadmaps.py:149`: keep `republishIfPublished`
    supported on `POST …/save` until `STY-187` stops sending `true` from the editor (and
    remove it in `CHO-111` in a release after `STY-187` deploys; ahead of `STY-218`'s
    earlier-snapshot rollback picker, `STY-217` S1's secondary "Save and publish" — split
    from `STY-187` S3 — explicitly confirms publishing the merged shared draft).
  - `apps/editor/src/app/composition.ts:97-103` memoises one `ApiRoadmapRepository` per
    tenant, so every `Roadmap` loaded in the editor will populate `#snapshots` once D9 adds
    the cache; standalone publish tests in `api-roadmap-repository.test.ts:1712` currently
    publish on a fresh repository with no prior list/create call, so D9 must update them to
    seed `#snapshots` via `listRoadmaps()` or `addRoadmap()`. `useSetRoadmapPublished`
    (`:95-97`) and `usePublishedState` (`:245-247`) already handle
    `{ status: "changed", roadmap }` natively.

## Out of scope

- Editor Save-to-shared-draft UI with optional note (`STY-187`).
- Editor snapshot browsing (`STY-188`) and publication rollback UI (`STY-218`).
- Restoring an earlier snapshot into the shared draft (`STY-190`, `Placeholder`).
- Discarding the shared draft back to the published version (`STY-193`, `Placeholder`).
