# STY-185: Pin the reviewed snapshot when publishing a roadmap

- **Status**: Done — `POST …/publish` pins a chosen validated v2 snapshot under `expectedPublishedSnapshotId` (`409 roadmap.publication_conflict`), `POST …/publish` and `POST …/unpublish` require JSON bodies with optional `note`, `roadmap_save._publish` shares publish-time v2 snapshot validation, `ApiRoadmapRepository` caches snapshot IDs and handles `roadmap.publication_conflict`, and `ADR-015` is amended
- **Type**: Feature
- **Area**: API + Infrastructure + Docs
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: STY-141 (hard, Done), STY-148 (hard, Done), STY-154 (hard, Done), STY-175 (hard, Done), STY-184 (hard, Done), STY-224 (hard, Done)
- **Binding ADRs**: ADR-015 §Editing, §History, §Publication, §STY-130 and STY-132
  amendments, §STY-140 amendments, §STY-166 amendments; ADR-017 §Errors, §The contract
  with the editor; ADR-019 §What members and assigned leads may do, §Enforcement;
  ADR-020 §Validation
- **Suggested model**: Opus — publication preconditions, snapshot validation and lost-answer replay
- **Delivered**: _(PR link in merge history)_

## Summary

Publish the exact snapshot a lead reviewed, including an earlier version,
without changing the shared draft or silently replacing a co-lead's newer
publication. Require JSON bodies on Publish and Unpublish, accept optional
notes on both and update the editor adapter in the same delivery. No new
editor controls or database migration.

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
- **D10** (owner, 2026-12-16, sizing approval): [STY-224](STY-224-accept-notes-on-roadmap-saves.md) takes S3,
  the Save side of D4 and D6–D7, superseding D7's PR timing. Keep S1,
  S2 and S4 here. Apply D3–D5 and D8–D9 to standalone publication and
  D5's validation to every publish path. STY-222 provides D2's status shape.

## Starting point

- Audited at `edd15b8a` (2026-12-13);
  [STY-224](STY-224-accept-notes-on-roadmap-saves.md)
  and
  [STY-184](STY-184-roadmap-publication-status-snapshot-list-and-single-snapshot-read-api.md)
  have since delivered the save-side note pieces (`wire.ChangeSetNote`,
  `open_editable_change(..., note=...)`, save `request_hash` note hashing) and shared v2
  snapshot validation:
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
    `expectedPublishedSnapshotId` and `note` (and `note` in `roadmap.unpublish`). Reuse
    `wire.ChangeSetNote` and `open_editable_change(..., note=...)` from `STY-224`.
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
- Editor snapshot browsing (`STY-229`, `STY-188`) and publication rollback UI (`STY-218`).
- Restoring an earlier snapshot into the shared draft (`STY-190`, `Placeholder`).
- Discarding the shared draft back to the published version (`STY-193`, `Placeholder`).

## Delivery

### Departures

- `apps/api/openapi-public.json` and `packages/api-types/src/public/generated/{types,zod}.gen.ts`
  gained `"roadmap.publication_conflict"` inside the shared `ErrorCode` enum when
  regenerating the contract (the same shared-enum behaviour as `STY-184`'s
  `"roadmap.snapshot_unreadable"`). No public read path or response schema changed.
- S1's original wording predated D2 (`STY-222`) and D10 (`STY-224`): `RoadmapResponse`
  carries `latestSnapshot`, `publication` and `hasUnpublishedChanges` rather than flat
  `published`/`publishedSnapshotId`, and S3 / save-side D4, D6 and D7 were delivered in
  `STY-224`.

### Contract for dependents

- **Standalone publication & unpublication (`STY-187`, `STY-218`, `STY-192`).**
  - `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/publish` (`roadmaps:publish`
    and the roadmap edit right) takes required JSON `PublishRoadmapRequest`
    (`snapshotId: UUID`, required `expectedPublishedSnapshotId: UUID | null`, optional
    `note: ChangeSetNote | None = None`; `extra="forbid"`, non-JSON refused `415`).
  - Under the roadmap lock, execution runs strictly in order:
    `open_editable_change(..., note=note)` (checking edit right `FOR SHARE` and detecting
    replay under lock) → replay `200 OK` → shared
    `services/roadmap_snapshots.py:load_resolved_snapshot` (explicit `(tenant_id,
scope="roadmap", scope_id=roadmap_id, id=snapshot_id)` load raising
    `404 request.not_found` for unknown, foreign-roadmap, foreign-tenant or `'lists'`
    snapshots, then resolving current lists and raising `409 roadmap.snapshot_unreadable`,
    logging `roadmap_snapshot.unreadable` cleanly without payload or `note`; valid earlier
    v2 snapshots naming still-stored retired list entries are accepted) → convergent no-op
    (`active.snapshot_id == snapshot_id` rolls back with no change set, drops `note`,
    leaves `Idempotency-Key` unpersisted, answers `200 OK`) → precondition check
    (`PublicationPrecondition(expected_published_snapshot_id)`; mismatch rolls back and
    raises `409 roadmap.publication_conflict` with `params: {}`) → end active publication
    and insert new active publication pinning `snapshotId` (leaving shared draft,
    `roadmap_items` and `roadmaps.last_updated` unchanged).
  - `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/unpublish` (`roadmaps:publish`
    and the roadmap edit right) takes required JSON `UnpublishRoadmapRequest` (`{}` for no
    note; optional `note: ChangeSetNote | None = None`), hashes normalised `note` into
    `request_hash`, and converges with rollback and dropped `note` when already
    unpublished.
  - Notes on standalone `'publish'` and `'unpublish'` change sets sit within
    `content:redact` scope and never enter structured logs or error `params` (`ADR-015`
    _STY-224 amendments_ and _STY-185 amendments_).
- **Shared publish-time validation across save-backed publish (`STY-217`, `CHO-111`).**
  - `services/roadmaps.py:pin_snapshot` (with `PublicationPrecondition` optional and
    omitted on save-backed publish) delegates snapshot lookup and validation to
    `services/roadmap_snapshots.py:load_resolved_snapshot` and is shared by
    `RoadmapsService.publish_roadmap` and `roadmap_save._publish` (`PublishMode.ALWAYS` on
    `POST …/save-and-publish` and `PublishMode.IF_PUBLISHED` on `POST …/save` with
    `republishIfPublished: true`). When save-backed publishing refuses an unreadable/non-v2
    snapshot with `409 roadmap.snapshot_unreadable`, the entire transaction rolls back and
    the caller's private scratch is preserved (including on a converging
    `save-and-publish`).
  - `republishIfPublished` remains supported on `POST …/save` until `STY-187` stops
    sending it and `CHO-111` removes it.
- **Editor adapter & error mapping (`STY-227`, `STY-187`, `STY-218`).**
  - `api-error.ts` maps `"roadmap.publication_conflict"` to
    `{ kind: "unknown", retryable: false }`.
  - `ApiRoadmapRepository` holds a temporary private `#snapshots` cache populated from
    every `RoadmapResponse` (`listRoadmaps`, `addRoadmap`, `publishRoadmapChanges`,
    `setRoadmapPublished`), fails closed (`AppError("unknown")`) with no cold list read if
    uncached on standalone publish, maps `409 roadmap.publication_conflict` via one
    `listRoadmaps()` read to `{ status: "changed", roadmap }` (or `roadmap-not-found` if
    absent), and checks `answered.publication?.snapshotId === snapshotId` on standalone
    publish replay. `STY-227`/`STY-187` retire `#snapshots` once the domain `Roadmap`
    model carries draft and publication snapshot IDs.

### Scenario evidence

| Scenario                                                                                                                                                                                                        | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 snapshot-pinned publish, rollback `S2 → S1`, unchanged draft & `last_updated`, retired list entries, public-read proof & `RoadmapResponse` status                                                            | `apps/api/tests/test_publish_roadmap_request.py`; `apps/api/tests/integration/test_publish_roadmap.py` (`test_publish_pins_s2_then_reverts_to_earlier_s1_and_re_pins_s2_verified_on_public_read` including `public_client` proof, `test_publish_allows_earlier_v2_snapshot_naming_still_stored_retired_list_entries`, `test_an_assigned_lead_unpublishes_a_roadmap_ending_its_publication`, `test_omitted_and_null_notes_hash_identically_for_replay`, `test_a_publish_key_reused_with_a_different_payload_answers_409_without_leaking_note`).                                                                                                                                                                                                                                                                                                             |
| S2 foreign/unknown/`'lists'` `404`, unreadable/non-v2 `409` across standalone & save-backed publish, convergent no-op before precondition, `409 roadmap.publication_conflict`, idempotency, notes & non-leakage | `apps/api/tests/test_publish_roadmap_request.py`; `apps/api/tests/integration/test_publish_roadmap.py` (`404` unknown/foreign-roadmap/foreign-tenant/`'lists'`, `409 roadmap.snapshot_unreadable` non-v2/corrupt-JSONB/missing-list-entry/foreign-list-entry + public-read protection + clean logs, convergent no-op dropping `note` & unpersisted key, `409 roadmap.publication_conflict` including concurrent race & convergent-before-precondition, `409 request.idempotency_conflict` across `snapshotId`/`expectedPublishedSnapshotId`/`note`, `415`/`422` media-type & body validation, note & snapshot payload non-leakage across `422`/`409`/`403`/`404`); `apps/api/tests/integration/test_save_and_publish.py` & `test_roadmap_save_api.py` (D5 `_publish` validation, full rollback & scratch preservation on committing and converging saves). |
| S4 `FOR SHARE` access-change races, authz matrix, OpenAPI & `packages/api-types`, `ApiRoadmapRepository` `#snapshots`, conflict refresh & tightened `asAsked`                                                   | `apps/api/tests/integration/test_access_change_races.py` (both race orders & replay-after-revocation for snapshot-pinned publish with `note` and unpublish with `note`, plus save & save-and-publish); `apps/api/tests/integration/test_authorisation.py` (`CALL_SPECS` JSON bodies, cross-tenant snapshot publish `404`); `apps/api/tests/test_openapi.py`, `test_export_openapi.py`, `test_wire_contract.py`, `test_logs.py`; `apps/editor/src/infrastructure/roadmaps-api/api-error.test.ts`, `api-roadmap-repository.test.ts`, `api-roadmap-repository-publish.test.ts`; `apps/editor/src/app/api-mode.test.tsx`; full-stack E2E suite run on PR CI.                                                                                                                                                                                                   |

Test-first: delivered across four red-green slices before production edits. Slice 1
(`test_publish_roadmap_request.py`) failed collection with `ImportError` for
`PublishRoadmapRequest`/`UnpublishRoadmapRequest`, then passed green. Slice 2
(`test_publish_roadmap.py`) failed on the new snapshot-pinned/precondition/note
expectations before updating `services/roadmaps.py` and `routes/roadmaps.py`, then passed
green. Slice 3 (`test_save_and_publish.py`, `test_roadmap_save_api.py`,
`test_access_change_races.py`, `test_authorisation.py`) failed on the D5 `_publish`
validation tests before wiring `pin_snapshot` into `roadmap_save._publish`, then passed
green. Slice 4 (`pnpm editor:typecheck` failed on unmapped `"roadmap.publication_conflict"`
in `api-error.ts`/`api-error.test.ts`; `api-roadmap-repository.test.ts` and
`api-roadmap-repository-publish.test.ts` failed on the D9 `#snapshots`, JSON body,
`409 roadmap.publication_conflict` and tightened `asAsked` assertions) passed green after
updating `api-error.ts` and `api-roadmap-repository.ts`.
