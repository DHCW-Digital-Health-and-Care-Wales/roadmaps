# STY-227: Distinguish draft saves, pinned publication and replay outcomes

- **Status**: Done — `draftStatus` mapping, retired `#snapshots` cache, drafting and pinned-publication port and controller methods, `"draft"` write hold and replay provenance
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-184 (hard), STY-185 (hard), STY-186 (hard), STY-198 (preferred order)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-012, ADR-015 §Editing, §History, §Publication; ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — replay provenance and scoped write holds
- **Delivered**: _(PR link in merge history)_

## Summary

Prepare the editor to save a draft without publishing it and publish
a specific snapshot without writing private edits. A lost answer must not
turn a co-lead's later save into the version offered for publication.
Keep existing visible behaviour until STY-187 switches the controls.

## Acceptance criteria

### S1: Drafting returns confirmed roadmap state (STY-187 D2, D6–D9)

**Given** an API roadmap with snapshot status and private edits
**When** the drafting port saves a draft or publishes a confirmed snapshot
**Then** draft Save omits `republishIfPublished`, resolves active tags through the controller
and sends any note only on Save, while publication uses both confirmed IDs without a scratch write
**And** both return the fresh roadmap, including status, without a second snapshot cache.

### S2: A replay is not a fresh confirmation (STY-187 D9, D11)

**Given** a lost Save answer and a replay under the same key and body
**When** the replay returns a newer roadmap or refuses the scratch version
**Then** the controller exposes replay provenance rather than treating the latest ID as the saved one
**And** a replayed version refusal holds writes until Refresh and checks private edits only
in the original live scope; a first-attempt refusal enters stale-tab recovery instead.

## Decisions

- **D1** (owner, 2026-12-16, sizing approval): extract the non-visual work in
  [STY-187](../../EPC-027-editor-roadmap-editing-on-the-api/STY-187-editor-save-to-shared-draft-and-draft-status-cue.md) D2, D6–D9 and D11. Map `draftStatus` from STY-222, retire STY-185's
  temporary cache, support draft write holds and preserve Sheets and current
  production Save behaviour. STY-186 already removed the blind PUT retry.
- **D2** (owner, 2026-12-16, sizing approval): STY-187 still owns the
  original scenarios and changes both user journeys together. CHO-111 must
  wait for STY-187 deployment, not this internal capability.

## Delivery

### Departures

- **Additional infrastructure mapping for `STY-218` D7**: `PublishSnapshotOutcome` maps
  `409 roadmap.snapshot_unreadable` to `{ status: "snapshot-unreadable" }` at the
  infrastructure boundary (through shared `sendPinnedPublish` in
  `infrastructure/roadmaps-api/publish-snapshot.ts`) so `features/` never inspects
  `ApiError.code` (`ADR-002`, `ADR-008`). `ApiRoadmapRepository.setRoadmapPublished`
  keeps rethrowing that refusal to preserve the Sheets-shared `PublishedStateOutcome`
  contract.
- **Uncertain-save recovery cleanups (`ScratchSyncController`)**: `settleConsumedUncertainSave`
  now passes freshly read `items` into `settleAfterSave` so post-save edits rebase onto
  server tag IDs; `runRefreshCheck` clears `autoSyncPausedUntilEdit` when confirming the
  same uncertain version so dirty deltas auto-sync without an extra edit, adopts a newer
  server scratch when `store` holds zero local edits (e.g. zero-edit `"Mark as updated
today"`), and clears `uncertainSave` on `unreadable`.
- **`usePublishedState` post-uncertain-save check**: when an earlier uncertain Save on an
  unpublished roadmap lands and the fresh read-back shows `fresh.published === true` (e.g.
  a co-lead published meanwhile), `usePublishedState`'s `already-saved` fallback sets
  `{ kind: "changed" }` instead of sending a redundant standalone `POST …/publish`,
  matching `409 roadmap.publication_conflict` handling.
- **Accepted residual on replayed `409` → `absent`**: matching `STY-226`'s settled
  unconfirmed-save rule, `GET …/scratch` returning `absent` after a replayed
  `409 scratch.version_conflict` settles the uncertain save as landed because the API
  deletes the scratch on both a converged Save (`STY-148`) and a Discard in another tab.

### Contract for dependents

- **`Roadmap.draftStatus` & retirement of `#snapshots` (`STY-187`, `STY-228`, `STY-217`, `STY-229`, `STY-188`, `STY-218`)**:
  - `apps/editor/src/domain/roadmap/roadmap.ts` exports `RoadmapDraftStatus`
    (`{ latestSnapshotId: string; publication: { snapshotId: string; publishedAt: string } | null; hasUnpublishedChanges: boolean }`)
    and adds optional `draftStatus?: RoadmapDraftStatus | undefined` on `Roadmap`.
  - Shared `toRoadmap(response)` (`apps/editor/src/infrastructure/roadmaps-api/to-roadmap.ts`)
    maps `RoadmapResponse` for both `ApiRoadmapRepository` and `ApiRoadmapScratchRepository`,
    deriving `published = publication !== null` and populating `draftStatus`. Google Sheets
    mode omits `draftStatus` (`undefined`).
  - `ApiRoadmapRepository`'s private `#snapshots` map (`rememberSnapshots`, `clearSnapshots`)
    and `ApiRoadmapScratchRepository`'s `onRoadmapResponse` callback are retired.
    `ApiRoadmapRepository.setRoadmapPublished` reads `loaded.draftStatus` directly (failing
    closed with `AppError("unknown")` and zero HTTP calls when absent or blank).
    `useSetRoadmapPublished.setPublished` accepts an optional `target?: Roadmap` override so
    post-uncertain-save publish in `usePublishedState` uses the freshly read-back `Roadmap`.
- **Drafting and pinned-publication port (`STY-187`, `STY-217`, `STY-218`)**:
  - `apps/editor/src/domain/roadmap/roadmap-scratch-repository.ts` widens `SaveScratchMode`
    to `"save" | "save-draft" | "save-and-publish"`, adds `SaveDraftInput` (with optional
    `note?: string | null | undefined`), `PublishSnapshotInput` (`{ snapshotId, expectedPublishedSnapshotId }`,
    structurally excluding `note`), `PublishSnapshotOutcome` (`published` with `roadmap` and
    `replayed`, `changed` with fresh `roadmap`, `unconfirmed`, `snapshot-unreadable`,
    `roadmap-not-found`), and extends `SaveScratchOutcome["saved"]` with `roadmap: Roadmap`
    and `replayed: boolean`.
  - `ApiRoadmapScratchRepository.saveDraft` posts `POST …/save` omitting
    `republishIfPublished` (relying on the API default `False`, `STY-187` D6), trims `note`
    and omits blank/`null`/`undefined` values (never placing `note` in `PUT …/scratch`,
    logs or error messages/params). Existing `saveScratch` keeps `mode: "save"` on
    `republishIfPublished: true` parity and `mode: "save-and-publish"` with optional `note`.
  - `ApiRoadmapScratchRepository.publishSnapshot` and `ApiRoadmapRepository.#publishSnapshot`
    share `sendPinnedPublish` (`apps/editor/src/infrastructure/roadmaps-api/publish-snapshot.ts`),
    posting `POST …/publish` with both confirmed snapshot IDs, zero `PUT …/scratch` or
    `POST /tags` calls and no `note`, mapping `409 roadmap.publication_conflict` via one
    roadmaps read to `changed` (or `roadmap-not-found`), treating mismatched/unpublished
    replay answers as `unconfirmed`, and mapping `409 roadmap.snapshot_unreadable` and
    `404 request.not_found`.
- **Replay provenance & version-conflict split (`STY-187` D9, D11)**:
  - `sendReplayingOnce` (`apps/editor/src/infrastructure/roadmaps-api/send-replaying-once.ts`)
    returns a discriminated union `{ status: "answered", answer, replayed }`,
    `{ status: "unconfirmed" }`, or `{ status: "refused", error, replayed }`.
  - On `POST …/save` and `POST …/save-and-publish`, a first-attempt (`replayed: false`)
    `409 scratch.version_conflict` returns `{ status: "version-conflict" }` (`1A3`
    stale-tab recovery); a replayed (`replayed: true`) `409 scratch.version_conflict`
    returns `{ status: "unconfirmed" }` (`WriteHold` Refresh).
- **Controller, draft write hold & `useControllerSave` (`STY-187`, `STY-217`, `STY-218`)**:
  - `ScratchSyncController` adds `saveDraft(options?)` (serialised FIFO, active-only
    `POST /tags`, re-PUT only on swapped tenant UUID, `note` forwarded only on Save,
    `afterSaved` receiving `{ public, roadmap, replayed }`), `publishSnapshot(roadmap, input)`
    (serialised FIFO with zero scratch writes, runnable even when unattached/`idle` or in
    scratch recovery phases without altering scratch state, rejecting `403` without entering
    `forbidden`, resolving `404` without entering `not-found`, and handling `401` by
    entering `unauthenticated` only when attached in `synced`/`syncing` while preserving
    unattached `idle` and recovery/terminal scratch phases without auto-resuming publish),
    and `recheckUnconfirmedSave(roadmap, items)` (verifying
    `!writeHold.isLetGo(uncertainSave.stamp, tenantSlug)` before enqueuing `GET …/scratch`,
    detaching with zero `GET` after `discardAll()` / `discardTenant()`, passing `items`
    into `settleAfterSave` on `absent`, clearing `autoSyncPausedUntilEdit` on same-version
    `loaded`, adopting a newer scratch when zero local edits exist, and clearing
    `uncertainSave` on `unreadable`).
  - `HeldWrite` (`write-hold-store.ts`) adds `"draft"` with English and Welsh titles in
    `roadmaps.hold.title.{landed,lost}.draft`.
  - `useControllerSave` supports `mode: "save-draft"`, `note`, returns `roadmap` and
    `replayed` on `{ kind: "saved" }`, treats an earlier consumed `save-draft` as fulfilling
    `save-draft` (and parity `"save"` only when `!roadmap.published`, never
    `"save-and-publish"` or published parity `"save"`), and attaches a `!scope.letGo()`-guarded
    post-Refresh `controller.recheckUnconfirmedSave` callback on `{ kind: "unconfirmed" }`.

### Scenario evidence

| Scenario                                                                                                                                                                                                                                             | Held by                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1 `draftStatus` mapping, Sheets omission & `#snapshots` retirement                                                                                                                                                                                  | `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.test.ts`, `apps/editor/src/infrastructure/google-sheets/roadmap-index-parser.test.ts`, `apps/editor/src/app/composition.test.ts`, `apps/editor/src/features/roadmaps/editing/use-published-state.test.tsx`                                                                                     |
| S1 `saveDraft` omitting `republishIfPublished`, active-only tag resolution, Save-only note isolation, `publishSnapshot` without scratch writes & `"draft"` write hold                                                                                | `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-scratch-repository.test.ts`, `apps/editor/src/features/roadmaps/editing/scratch-sync-controller.test.ts`, `apps/editor/src/features/roadmaps/editing/use-controller-save.test.tsx`, `apps/editor/src/features/roadmaps/write-hold/write-hold-provider.test.tsx`, `apps/editor/src/i18n/catalogue.test.ts` |
| S2 `sendReplayingOnce` answer/refusal provenance, co-lead newer snapshot replay (`replayed: true`), first-attempt vs replayed `409 scratch.version_conflict` & `!scope.letGo()` post-Refresh isolation across `person-mismatch` and `tenant-removed` | `apps/editor/src/infrastructure/roadmaps-api/send-replaying-once.test.ts`, `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-scratch-repository.test.ts`, `apps/editor/src/features/roadmaps/editing/scratch-sync-controller.test.ts`, `apps/editor/src/features/roadmaps/editing/use-controller-save.test.tsx`                                             |
