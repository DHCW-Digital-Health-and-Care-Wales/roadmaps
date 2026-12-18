# STY-225: Round-trip editor private edits without losing their original values

- **Status**: Done — API-only scratch port, HTTP adapter, structured `query`, shared per-tenant revision store and lossless conversion
- **Type**: Feature
- **Area**: Domain + Infrastructure
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-183 (hard), STY-185 (preferred order)
- **Binding ADRs**: ADR-002, ADR-012, ADR-015 §Editing, ADR-017, ADR-018, ADR-019
- **Suggested model**: Opus — lossless conversion between stored payloads and editor changes
- **Delivered**: _(PR link in merge history)_

## Summary

Prepare the API-mode editor to read and write private edits without
losing the values used for conflict review. Pending tag names stay private.
The new adapter is exercised at its HTTP boundary, not connected to live
editing yet. The current Save paths and Sheets mode keep working.

## Acceptance criteria

### S1: Private edits survive a round trip (STY-186 S1, D2, D7–D10)

**Given** edits to roadmap fields, items, orders, new items and a removal with dormant edits
**When** the adapter serialises, hydrates over changed shared data and serialises again
**Then** the original revision, edited bases, removal baseline and pending tag identities survive
**And** it distinguishes dropped orphan edits for reconciliation, prunes unused private tags
and makes no tenant tag write during private sync.

### S2: Versioned requests preserve the server outcome (STY-186 D2, D10)

**Given** the API-only scratch port and the revision read with the roadmap items
**When** it reads, writes or discards private edits through the generated contract
**Then** it distinguishes absence, unreadable data, stale versions and request failures
**And** PUT carries the expected version and DELETE supports a structured version query
or explicit unconditional recovery without widening the Sheets repository.

## Decisions

- **D1** (owner, 2026-12-16, sizing approval): extract the adapter and conversion
  obligations of [STY-186](../../EPC-027-editor-roadmap-editing-on-the-api/STY-186-editor-live-server-scratch-sync-hydration-and-discard.md) D2, D7–D10. Use STY-220's writes and STY-221's read
  and private tags. Share the revision reader, keep stable normalised pending
  IDs and preserve dormant edits separately from Save's effective changes.
- **D2** (owner, 2026-12-16, sizing approval): leave production writers
  untouched. STY-226 owns serialisation of requests; STY-186 activates the
  controller and owns the original end-to-end scenarios.

## Delivery

### Departures

- **None.** The domain port, HTTP adapter, structured `query` support on
  `ApiHttpClient`, shared per-tenant revision store and lossless bidirectional
  conversion match S1, S2 and `STY-186` D2 and D7–D10. Existing Save paths
  (including `STY-220`'s temporary parity shim and dormant-edit suppression in
  `scratchWrite`) and Google Sheets mode are untouched.

### Contract for dependents

- **API-only domain port (`STY-226`, `STY-186`)**:
  `apps/editor/src/domain/roadmap/roadmap-scratch-repository.ts` defines
  `RoadmapScratchRepository`, `RoadmapScratchRepositoryFor`, `PendingTag`,
  `HydratedScratch`, `ReadScratchOutcome`, `WriteScratchInput`,
  `WriteScratchOutcome`, `DiscardScratchGuard`, `DiscardScratchOutcome`,
  `collapseTagName` and `pendingTagKey`. Timestamps (`updatedAt`) are epoch
  milliseconds (`Date.parse`), matching `Member` and `ApiSession`.
  - `itemsRevision(roadmap)`: returns the last `listRoadmapItems` revision
    recorded for `roadmap.itemsLocation` in that tenant, or `undefined` before a
    read or after sign-out.
  - `readScratch(roadmap, items, { signal }?)`: resolves to
    `{ status: "loaded", scratch }`, `{ status: "absent" }`,
    `{ status: "unreadable" }` (on `409 scratch.unreadable`, an unresolvable tag
    UUID, a non-tenant tag UUID in a base/baseline, duplicate `newTags` IDs, or a
    blank required title) or `{ status: "not-found" }` (on `404 request.not_found`).
    Rejects with `AppError` for `401` (`unauthenticated`), `403` (`forbidden`),
    `5xx`/network (`retryable: true`) and invalid `baseRevision < 1`
    (`invalid-response`), or with the signal's abort reason on cancellation.
    `scratch.reconciliation` carries `droppedOrphanCount` (active item edits
    whose item a co-lead deleted — converged removals and their dormant edits are
    dropped without incrementing it) and `changed` (whether any orphan, converged
    removal, empty item edit or unused/duplicate pending tag was dropped/pruned,
    signalling one write-back per `STY-186` D5/D8).
  - `writeScratch(roadmap, { changes, baseRevision, expectedVersion, pendingTags? })`:
    sends one `PUT …/scratch` (no `POST /tags`, no `Idempotency-Key`, never
    replayed on network failure), preserving dormant item edits beneath active
    removals and pruning `payload.newTags` to referenced pending tags with stable
    UUIDv7s keyed by `pendingTagKey`. Resolves to
    `{ status: "written", version, updatedAt, pendingTags }`,
    `{ status: "version-conflict" }` (`409 scratch.version_conflict`),
    `{ status: "invalid" }` (`422 request.invalid` or envelope-less `400`/`413`/`422`,
    non-retryable per `STY-186` D10) or `{ status: "not-found" }`. Rejects with
    `AppError` for `401`/`409 auth.person_mismatch` (`unauthenticated`), `403`
    (`forbidden`) and `5xx`/network.
  - `discardScratch(roadmap, guard)`: takes an explicit `DiscardScratchGuard` —
    `{ mode: "versioned", expectedVersion }` sends `?expectedVersion=<uuid>`
    (refusing a blank version before sending), while `{ mode: "unconditional" }`
    omits the query parameter for explicit `409 scratch.unreadable` recovery.
    Bodyless, no `Content-Type`, no `Idempotency-Key`, never replayed. Resolves
    to `{ status: "discarded" }`, `{ status: "version-conflict" }` or
    `{ status: "not-found" }`; rejects with `AppError` for `401`, `403` and
    `5xx`/network.
- **Structured `query` on `ApiHttpClient` (`STY-226`, `STY-188`)**:
  `ApiRequestOptions.query` (`Readonly<Record<string, string | undefined>>`)
  encodes defined parameters via `URLSearchParams`, omits `undefined` entries
  with no trailing `?`, keeps `?`/`#` forbidden in `path`, refuses empty
  parameter names with `TypeError`, and never includes query values in error
  diagnostics.
- **Shared per-tenant revision store & composition (`STY-226`, `STY-186`)**:
  `createRoadmapItemsRevisionStore()`
  (`apps/editor/src/infrastructure/roadmaps-api/roadmap-items-revisions.ts`) is
  shared per tenant between `ApiRoadmapRepository` and
  `ApiRoadmapScratchRepository` in `composeApi()`, isolated across tenants, and
  cleared on `onSignOut` (covering both sign-out and `auth.person_mismatch`,
  `ADR-018`). `AppServices.scratchRepositoryFor` exposes it (`() => null` in
  Sheets mode, outside any tenant, and by default in `renderWithProviders`).
  `createTestStoredScratchResponse`
  (`apps/editor/src/infrastructure/roadmaps-api/testing/roadmap-scratch-response.ts`)
  builds `GET …/scratch` fixtures from `PutRoadmapScratchRequest` bodies.

### Scenario evidence

| Scenario                                                                         | Held by                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 lossless round-trip, bases, removal baseline, dormant edits & pending tag IDs | `apps/editor/src/domain/roadmap/roadmap-scratch-repository.test.ts` (`collapseTagName`, `pendingTagKey`); `apps/editor/src/infrastructure/roadmaps-api/roadmap-scratch.test.ts` (`privateScratchWrite` → `hydrateScratch` over co-lead-changed shared data → `privateScratchWrite`, `undoRemoval` recovery, tenant tag rename, Save suppression).                                                       |
| S1 orphan reconciliation, private tag pruning & zero `POST /tags` writes         | `roadmap-scratch.test.ts` (active orphan edits, converged removals + dormant edits, unreferenced `newTags` pruning, untag pruning, unreadable tag UUIDs); `api-roadmap-scratch-repository.test.ts` (HTTP-boundary write → read over changed items → write asserting empty `POST /tags` log).                                                                                                            |
| S2 structured `query`, shared per-tenant revision reader & API-only scratch port | `api-http-client.test.ts` (structured `query` encoding, `undefined` omission, special chars, `?`/`#` path guard, empty key refusal, safe diagnostics); `api-roadmap-scratch-repository.test.ts` (`itemsRevision`, all `GET`/`PUT`/`DELETE` outcomes, versioned vs unconditional discard, no replay); `composition.test.ts` (Sheets `null`, per-tenant sharing, cross-tenant isolation, sign-out clear). |

Test-first: implemented in three red-green TDD slices before production edits.
Slice 1 (`api-http-client.test.ts`) failed on missing `query` encoding and empty-key
refusal before `api-http-client.ts` edits. Slice 2
(`roadmap-scratch-repository.test.ts`, `roadmap-scratch.test.ts`) failed on the
missing domain module and unimplemented `privateScratchWrite`/`hydrateScratch`
before implementation. Slice 3 (`api-roadmap-scratch-repository.test.ts`,
`composition.test.ts`) failed on the missing adapter module and missing
`services.scratchRepositoryFor` before implementation.
