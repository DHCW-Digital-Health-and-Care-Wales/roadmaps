# STY-186: Editor live server scratch — hydration, auto-sync, stale-tab recovery and discard

- **Status**: Needs grilling — wires API-mode private server scratch with auto-sync,
  reload hydration, stale-tab conflict recovery, explicit discard and unsynced-only leave warnings
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-183 (hard), STY-181 (hard, Done),
  [scratch-and-draft-save-ux-analysis](../../analysis/scratch-and-draft-save-ux-analysis.md)
  (UX prototype prerequisite)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-012, ADR-015 §Editing, §STY-143 to
  STY-150 amendments, §STY-166 amendments; ADR-018 §The editor; ADR-019 §What members and
  assigned leads may do
- **Suggested model**: Opus — async background sync queue with version preconditions,
  hydration/reconciliation over shared draft, multi-tab conflict and access-loss recovery
- **Delivered**: _(PR link in merge history)_

## Summary

Separates local in-tab edits from the signed-in editor's private server scratch in API
mode while leaving Google Sheets mode untouched. Opening an editable roadmap hydrates any
existing server scratch over the shared draft so work survives closing a laptop or
switching devices. Every confirmed edit syncs quietly in the background to the server
scratch (carrying newly typed tag names privately without touching tenant tags), with a
calm sync indicator, retry on failure, stale second-tab conflict recovery, explicit
"Discard your private edits", unsynced-only tab-close/sign-out warnings, and mid-edit
access-loss recovery.

## Scope

Dedicated API-mode scratch port under `apps/editor/src/domain/` and adapter under
`apps/editor/src/infrastructure/roadmaps-api/` (leaving Sheets-shared `RoadmapRepository`
untouched), API-mode scratch hydration and background sync controller under
`apps/editor/src/features/roadmaps/editing/`, leave/sign-out warning split in
`PendingChangesProvider`, English and Welsh copy catalogues (`en.ts`, `cy.ts`),
`docs/GLOSSARY.md` updates settled during prototyping/grilling, and component plus
full-stack E2E tests. No decoupling of Save from Publish yet (`STY-187`).

## Acceptance criteria

### S1: Opening an editable roadmap in API mode hydrates the caller's existing server scratch

**Given** an assigned Product Lead or Tenant Admin who previously synced private edits to
a roadmap's server scratch, closed the tab (or signed in on another device) and reopened
that roadmap
**When** the roadmap and its items load in API mode
**Then** the editor reads `GET …/scratch`, overlays the caller's saved scratch (roadmap
fields, item edits — including dormant edits waiting beneath an active removal per
`ADR-012` / `STY-070`, so undoing a removal after reload restores them — new items,
placement orders, removals and private pending tag names) onto the shared draft with the
same visual change markers as local edits
**And** a Viewer or unassigned Product Lead (`!roadmap.canEdit`) never requests
`GET …/scratch`, and Google Sheets mode stays completely unchanged

### S2: Confirmed edits sync automatically to the private server scratch with quiet status and retry

**Given** an authorised editor on an active roadmap in API mode
**When** they confirm an edit (item form Done, Quick add, Move, Reorder, Remove or Product
details Done)
**Then** the edit appears immediately in the UI and queues a serialised `PUT …/scratch`
carrying `expectedVersion` (sending any newly typed tag names privately in the scratch
payload rather than calling `POST /tags`, and persisting dormant edits beneath removals
losslessly while Save continues to suppress them)
**And** a quiet status indicator reflects syncing, saved privately, or sync failed (with
an accessible Retry action and local edits preserved if the network or session fails; on
failure the queue stops and waits for an explicit Retry — never running an unattended
background retry loop that would extend the 60-minute idle session timeout under
`ADR-018` — and an expired session `401` preserves local edits and resumes after signing
in again)

### S3: A stale second tab or device is refused cleanly and recovers by refreshing

**Given** the same editor has one roadmap open in Tab A and Tab B, and Tab A syncs a newer
scratch version
**When** Tab B attempts a background `PUT …/scratch` with its older `expectedVersion` and
receives `409 scratch.version_conflict`
**Then** Tab B stops auto-syncing over Tab A's scratch, displays a clear non-destructive
notice explaining that newer private edits exist from another tab or device, and offers an
explicit action to refresh and load the latest server scratch (settled in Q2)

### S4: Discarding the scratch deletes it on the server, and leave/sign-out warns only on unsynced local edits

**Given** an editor with synced private scratch edits on a roadmap in API mode
**When** they confirm "Discard" (or close the tab / sign out)
**Then** confirming Discard calls `DELETE …/scratch`, clears both local and server
scratch state cleanly, and announces the outcome accessibly
**And** closing the tab (`beforeunload`) or signing out (`DisconnectQuestion`) warns **only**
while local edits are still in flight or failed to sync — once synced to the server
scratch, closing the tab or signing out proceeds without claiming edits will be lost (while
Google Sheets mode keeps its existing leave and Disconnect warnings unchanged)

### S5: Mid-edit access loss during scratch sync or discard recovers calmly (`STY-181`)

**Given** an assigned Product Lead whose assignment or edit role is ended in another
session while they are editing
**When** a background `PUT …/scratch` or `DELETE …/scratch` receives `403 authz.forbidden`
(or `404` on retirement)
**Then** background sync halts immediately, the editor refetches the roadmap and
assignments queries, transitions the page calmly to its read-only state (or not-found on
retirement) and explains in English and Welsh why the edits could not be synced, without
an infinite retry loop or raw error code

### S6: Loading, error, empty, accessibility, Welsh and glossary states hold

**Given** initial scratch-load failure, sync failure, stale-tab conflict, empty scratch,
Welsh (`cy`) locale and desktop/phone viewports
**When** rendered and exercised in component and full-stack E2E tests
**Then** every state uses DHCW tokens, manages keyboard focus accessibly with zero axe
violations and complete English/Welsh copy, and `docs/GLOSSARY.md` reflects the settled
`Scratch` / `Pending edit` terminology (updated as `scratch-and-draft-save-ux-analysis`
and this story settle)

## Open questions

- **Q3**: If a user makes an edit and then reverts that field back to the shared draft's
  value (so zero net edits remain in their scratch), should the editor call
  `DELETE …/scratch` automatically rather than storing an empty scratch row?
  - (a) Yes — automatically call `DELETE …/scratch` when the last edit is undone so no
    empty phantom scratch keeps `hasScratch: true` on the list/sidebar (recommended).
  - (b) Store an empty scratch row until explicit Discard — simpler sync loop, but shows
    false "unsaved scratch" indicators for a roadmap with zero changes.
- **Q4**: Should `PUT …/scratch` fire immediately on each confirmed edit (serialised one
  request in flight at a time, coalescing edits made while a request is in flight) or wait
  behind a short debounce (e.g. 500 ms)?
  - (a) Fire immediately on each confirmed edit, serialised with in-flight coalescing
    (recommended) — edits in this app are already discrete confirmed actions (Done, Quick
    add, Move, Reorder, Remove), not keystroke-by-keystroke typing, so immediate
    serialised sync minimises the window where closing the laptop leaves unsynced edits.
  - (b) Debounce 500–1000 ms after each confirmed edit — batches rapid Quick adds into
    fewer `PUT` requests, at a tiny window of unsynced state.

## Decisions

- **D1** (owner, 2026-12-12, drafting and publishing planning R1 #2a, #3a, #6a; R2 #2a,
  #4a, #6a; R3 #1a): sync confirmed edits automatically in the background to the private
  server scratch with `expectedVersion` stale-tab refusal, keeping newly typed tag names
  private inside the scratch until Save, narrowing tab-close/sign-out warnings in API mode
  to unsynced local edits only, extending `STY-181` `403` recovery to scratch sync, and
  updating `docs/GLOSSARY.md` as `scratch-and-draft-save-ux-analysis` and this story
  settle.
- **D2** (owner, 2026-12-13, `STY-183` grilling R1–R2, after consulting Opus): settles the
  `STY-183` wire contract this story consumes → (1) a `409 scratch.version_conflict` on
  `PUT …/scratch` does not distinguish "another tab wrote a newer scratch" from "another
  tab saved/discarded it", so the sync controller must call `GET …/scratch` to tell them
  apart and never blindly retry with `expectedVersion: null`; (2) `409 scratch.unreadable`
  on `GET …/scratch` offers explicit user recovery via unconditional `DELETE …/scratch`
  (never auto-deleting on `500`); (3) passing `?expectedVersion=<uuid>` on
  `DELETE …/scratch` requires adding a structured `query` option to `ApiHttpClient` (which
  currently rejects `?` in `path`); and (4) private pending tags are stored in top-level
  `payload.newTags: [{ id: UUID7, name: { en, cy } }]` referenced by `id` in `tagIds`
  (hydrated from `payload.newTags`, pruned on untag, and resolved via `POST /tags` at Save
  time with the same UUIDv7, swapping IDs only if `POST /tags` matched an existing tag).
- **D3** (owner, 2026-12-14, `scratch-and-draft-save-ux-analysis` scope grilling #1a,
  #2a, #6a, #7a): settles Q2 and UI vocabulary → (1) UI copy speaks plain English
  ("private edits", "saved privately", "Discard your private edits") rather than
  "scratch", keeping **Scratch** as the internal domain/API glossary term
  (`docs/GLOSSARY.md`);
  (2) on `409 scratch.version_conflict` (Q2a), Tab B pauses sync, checks `GET …/scratch`
  to distinguish a newer scratch from an already-saved/discarded one (D2), and offers
  refresh-only recovery ("Load latest", dropping only Tab B's unsynced local delta, with
  no overwrite option, per `ADR-015`); and (3) secondary dialogs outside
  `RoadmapDetailPage` (`ItemDialog`, `RemovalDialog`, `DisconnectQuestion`, `AccountPage`,
  `InvitationAcceptPage`, `AssignedLeadsPanel`, `Members`) take copy/rule alignment during
  story delivery without separate prototype artboards.
- **D4** (owner, 2026-12-14, `scratch-and-draft-save-ux-analysis` design selection #1a,
  #2a, #3a): settles Q1 → (1) **Journey 1 (Live private edits & recovery)**: Design `1A`
  (quiet `Saved privately · HH:MM` sub-line under `<N> private edits` in `PinnedFoot`,
  counting fields via shipped `countChanges()`, with failure + explicit `Retry`, truthful
  `403` access-loss copy stating saved private edits were deleted when access ended +
  tab-only `Discard` + active tab-close warning, `409 scratch.unreadable` explicit
  `Discard private edits`, and zero welcome-back banner on reload); (2) **Stale second-tab
  `409` (`1A3`)**: inline warning in `PinnedFoot` with all page edit controls and
  `Discard` held (`aria-disabled`) until `Load latest`; (3) **Initial `GET …/scratch`
  retryable network/5xx failure**: hold editing with a retryable foot alert until
  `GET …/scratch` succeeds so a fresh tab cannot overwrite an unloaded server scratch; and
  (4) **Deferred**: the `1C`-inspired expandable private-edits tray and save-history view
  is captured as a future backlog idea in
  [IDA-001](../../ideas/IDA-001-private-edits-tray-and-save-history.md).

## Starting point

- Audited at `666ec8a9` (2026-12-13):
  - `apps/editor/src/features/roadmaps/editing/pending-changes-store.ts` holds browser
    edits in memory per tenant (`HeldState.pendingChanges.storeFor(tenantSlug)`); Sheets
    mode relies on this store directly, so API-mode scratch sync should layer over or adapt
    this store cleanly without altering Sheets mode.
  - `apps/editor/src/features/roadmaps/editing/pending-changes-provider.tsx` runs
    `useLeaveWarning` (`beforeunload`) and `DisconnectQuestionContext`
    (`DisconnectQuestion` in `editing/disconnect-question.tsx:70`) whenever
    `registry.changedRoadmapCount() > 0`, and `reconcileOnRead` drops edits that the
    shared draft already holds on query refetch.
  - `apps/editor/src/infrastructure/roadmaps-api/roadmap-scratch.ts` maps
    `RoadmapChanges` → `PutRoadmapScratchRequest`, but its `sentEdits` helper (`:50`,
    asserted by `api-roadmap-repository-publish.test.ts:481`) currently strips edits
    beneath removals — so it is **not** lossless/invertible as written. Live scratch sync
    must preserve dormant edits beneath removals (which `roadmap_merge.py` already ignores
    on Save) and rebind targets and baselines accurately on hydration, covered by a
    serialize → hydrate → Undo regression test while keeping Save's suppression of removed
    items' edits intact.
  - `apps/editor/src/domain/roadmap/roadmap-repository.ts` is shared with Sheets mode;
    follow `RoadmapAssignmentsRepository` (`STY-180`) by adding a dedicated API-mode
    scratch port rather than widening `RoadmapRepository`.

## Out of scope

- Decoupling Save from Publish and adding optional save notes (`STY-187`).
- Snapshot list, read-only snapshot viewing and choosing a snapshot to publish (`STY-188`).
- Roadmap list and sidebar cues for server scratch and shared drafts (`STY-189`).
- 23-day scratch expiry warning banner (`STY-194`, `Placeholder`).
- Cross-roadmap "Save all" (`STY-195`, `Placeholder`).
