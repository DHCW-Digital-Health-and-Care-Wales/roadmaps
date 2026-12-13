# STY-185: Snapshot-pinned publishing and optional save notes API

- **Status**: Needs grilling — requires explicit `snapshotId` on `POST …/publish` (latest
  or earlier snapshot) and adds optional `note` on `POST …/save` and `POST …/save-and-publish`
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: STY-141 (hard, Done), STY-148 (hard, Done), STY-154 (hard, Done),
  STY-175 (hard, Done), STY-184 (hard)
- **Binding ADRs**: ADR-015 §Editing, §History, §Publication, §STY-140 amendments,
  §STY-166 amendments; ADR-017 §Errors, §The contract with the editor; ADR-019 §What
  members and assigned leads may do, §Enforcement; ADR-020 §Validation
- **Suggested model**: Opus — publication snapshot validation, idempotency hash evolution,
  concurrency/access locking and keeping the editor adapter and full-stack E2E green
- **Delivered**: _(PR link in merge history)_

## Summary

Replaces blind "publish whatever is latest" on `POST …/publish` with explicit snapshot
selection (`{ snapshotId }`), so a Product Lead or Admin can safely publish the exact
shared-draft snapshot they reviewed — without accidentally publishing a co-lead's unseen
concurrent save — or choose an earlier snapshot to revert what the public site shows
without altering the shared draft. Also exposes the database's existing optional `note`
column on `POST …/save` and `POST …/save-and-publish`, and updates `ApiRoadmapRepository`
in the same change so full-stack E2E stays green ahead of the new editor UI.

## Scope

API route/service/repository updates (`routes/roadmaps.py`, `services/roadmaps.py`,
`services/roadmap_save.py`, `repositories/publications.py`) under
`apps/api/src/roadmaps_api/`, OpenAPI and `packages/api-types` regeneration, minimal
`ApiRoadmapRepository.setRoadmapPublished` wiring in `apps/editor/src/infrastructure/`,
and real-PostgreSQL integration, concurrency, idempotency, public-read verification and
authorisation tests. No new editor dialogs or snapshot picker UI (`STY-187`, `STY-188`).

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

## Open questions

- **Q1**: Should `POST …/publish` (and `POST …/unpublish`) also accept an optional `note`
  on the `'publish'`/`'unpublish'` change set (e.g. recording why a lead reverted the
  published version to an earlier snapshot)?
  - (a) Accept optional `note` on `POST …/publish` and `POST …/unpublish` too, using the
    same `1..1000` trimmed rule as `POST …/save` (recommended) — free at the DB layer
    (`change_sets.note` already exists for every change-set kind) and captures audit
    context when reverting a publication, even if `STY-188`'s MVP UI leaves it optional.
  - (b) Keep `note` on `POST …/save` and `POST …/save-and-publish` only — slightly smaller
    surface until publication history UI (`STY-192`) displays publish/unpublish notes.
- **Q2**: How should `POST …/publish` refuse a snapshot of the roadmap that fails the
  shared `PublicReadService` v2 parser and public-read mapping (`schema_version != 2`,
  unreadable payload or unmappable list reference), and should pinning an earlier snapshot
  whose items name a now-retired list entry be allowed as-is (matching `PublicReadService`,
  which still renders retired entries) or flagged during grilling?
  - (a) Refuse unreadable snapshots with `409 roadmap.snapshot_unreadable` (reusing
    `STY-184` D7's unified error code rather than adding a second code for the same
    condition) before opening/signing off the publication so `PublicReadService` can never
    be pointed at a snapshot that would cause a tenant-wide `500`, and allow earlier
    snapshots referencing still-stored retired list entries (confirming in `STY-188`
    grilling whether to show an informational note) (recommended) — explicit, fail-closed
    domain refusal proved by a public-read test.
  - (b) Answer `404 request.not_found` for non-publishable snapshots as well — avoids
    exposing snapshot readability on publish, at the cost of diverging from `STY-184` D7's
    `409 roadmap.snapshot_unreadable` on `GET …/snapshots/{snapshotId}`.
- **Q3**: On `POST …/save-and-publish`, when the save converges (writes no new draft
  change set) and publishes the existing latest snapshot under the primary key (`STY-148`),
  should the optional `note` be stored on the `'publish'` change set or only on `'save'`?
  - (a) Store `note` on `'save'` when a save commits, and on `'publish'` too (or when the
    save converges and only `'publish'` commits, per Q1) (recommended) — preserves the
    user's note cleanly in both branches without losing it on a convergent save-and-publish.
  - (b) Store `note` only on `'save'`, dropping it when the save converges — simpler, since
    a converged save created no new snapshot.
- **Q4**: `change_sets.note` is the first user-typed free-text field stored in immutable
  history and returned by `STY-184` to every tenant member (Viewers included), yet
  `ADR-015` _History_'s redaction bullet does not currently list `change_sets.note`. How
  should redaction cover save notes?
  - (a) Amend `ADR-015` _History_ in `STY-185`'s PR so `change_sets.note` is explicitly
    within the reserved `content:redact` (`roadmaps_redaction_definer`) work's scope
    (recommended) — keeps every user-typed text surface redactable under governance without
    blocking MVP delivery.
  - (b) Record unredactable `change_sets.note` values as an accepted residual risk for the
    owner and warn authors in `STY-187` Q2 that notes are permanent across the tenant.
- **Q5**: Should `POST …/publish` tolerate a bodyless call for one transition release
  during rolling deploys (for editor tabs opened before `STY-185` ships)?
  - (a) Accept an omitted/empty body for one transition release (resolving the latest
    snapshot, as today, and refusing it per Q2 if it fails the shared public-read mapping)
    alongside `{ snapshotId }`, then require `{ snapshotId }` unconditionally via a
    recorded follow-on cleanup chore once `STY-188` ships (recommended) — prevents `422`
    on already-open editor tabs during deploy.
  - (b) Require `{ snapshotId }` immediately in `STY-185` — removes the legacy path in one
    PR, accepting `422` on stale tabs opened before deploy until refreshed.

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

## Starting point

- Audited at `666ec8a9` (2026-12-13):
  - `apps/api/src/roadmaps_api/repositories/publications.py` already separates
    `latest_snapshot_id()` from `publish(snapshot_id, change_set_id=...)`, and PostgreSQL
    enforces `fk_publications_tenant_id_snapshot_id_snapshots` on `(tenant_id, roadmap_id,
snapshot_id)`.
  - `apps/api/src/roadmaps_api/services/roadmaps.py:423` currently hashes
    `{"op": "roadmap.publish", "roadmapId": str(roadmap_id)}`; adding `snapshotId` to that
    hash ensures reusing an `Idempotency-Key` with a different `snapshotId` fails closed
    with `409 request.idempotency_conflict`.
  - `0011_publications.sql:299-307` forbids `'publish'` change sets from modifying
    `roadmaps.last_updated` (so "Mark as updated today" belongs exclusively on `'save'`
    and `'save-and-publish'`, never standalone `POST …/publish`).
  - `apps/api/src/roadmaps_api/routes/roadmaps.py:149`: keep `republishIfPublished`
    supported on `POST …/save` until `STY-187` stops sending `true` from the editor.

## Out of scope

- Editor Save-to-shared-draft UI with optional note (`STY-187`).
- Editor snapshot picker and publication rollback UI (`STY-188`).
- Restoring an earlier snapshot into the shared draft (`STY-190`, `Placeholder`).
- Discarding the shared draft back to the published version (`STY-193`, `Placeholder`).
