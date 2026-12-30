# STY-186: Activate live private edits, recovery and discard in the editor

- **Status**: Done — live API-mode scratch sync, hydration, Journey 1 recovery, Discard, retired parity shim, editing holds and glossary update
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-183 (hard), STY-181 (hard, Done), STY-226 (hard), [Pass 1 design](../../../analysis/scratch-and-draft-save-ux-analysis.md#settled-design) (settled)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-012, ADR-015 §Editing, §STY-143 to
  STY-150 amendments, §STY-166 amendments; ADR-018 §The editor; ADR-019 §What members and
  assigned leads may do
- **Suggested model**: Opus — coordinated activation of all writers and accessible recovery
- **Delivered**: _(PR link in merge history)_

## Summary

When a lead opens an editable roadmap, recover private edits and sync
each confirmed change. Show progress, Retry, Load latest, Discard and
access-loss recovery. Connect both existing Save and publish paths to the
same controller before enabling background writes. Keep the current Save
semantics until STY-187 and conservative leave warnings until STY-198.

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
  [IDA-001](../../../ideas/IDA-001-private-edits-tray-and-save-history.md).
- **D5** (owner, 2026-12-16, grilling R1 #1a, after consulting Opus): settles Q3 →
  auto-delete via `DELETE …/scratch?expectedVersion=<V>` when net edits drop to zero
  (scoped to user undo, confirmed Discard and reconcile — never lifecycle let-go paths,
  D15), and apply one write-back rule to every reconcile: if hydration or `More → Refresh`
  reconciliation changes the payload, write it back once (`PUT` if edits remain, `DELETE`
  if none do) so dropped-edit notices never recur on reload. Clear tracked `version` to
  `null` _before_ emptying the store on Save success so Save never fires a redundant
  `DELETE`.
- **D6** (owner, 2026-12-16, grilling R1 #2a, after consulting Opus): settles Q4 → fire
  `PUT …/scratch` immediately on each confirmed edit, serialised one request in flight at a
  time with in-flight coalescing (each `PUT` hands its returned `version` to the next). If
  Discard is confirmed while a `PUT` is in flight, wait for the `PUT` to settle, then send
  `DELETE ?expectedVersion=<returned version>`.
- **D7** (owner, 2026-12-16, grilling R1 #3a, after consulting Opus): resolves tag UUIDs on
  hydration by amending `STY-183` (D8) so `GET …/scratch` returns
  `tags: list[RoadmapTagResponse]` inside `scratch` (all active and retired tenant `tags`
  rows referenced by any UUID in `payload`, read in the same `begin_one_snapshot`
  transaction and explicitly filtered on `tenant_id` in addition to tenant RLS).
- **D8** (owner, 2026-12-16, grilling R1 #4a, after consulting Opus): on hydration, drop
  orphaned `items` entries (and any matching removal/dormant edits) whose item a co-lead
  deleted while closed, show a calm dismissible foot notice with a generic count (no title
  is stored in `items`), and write the reconciled payload back once (D5). Reconstruct each
  edited item's `ItemTarget.item` by overlaying each edited field's scratch base onto the
  current item, and each `ItemRemoval.item` wholly from `removal.baseline` (keeping
  hydrated `baseRevision`), held by a serialize → hydrate → re-`PUT` base-preservation
  regression test.
- **D9** (owner, 2026-12-16, grilling R1 #5a, after consulting Opus): retire `STY-183` D4's
  `DELETE`-then-`PUT(null)` parity shim in `STY-186` and make the sync controller the
  single writer of `version`. Save routes through the controller's queue (resolving
  `newTags` via `POST /tags` and using the synced version); edits made during Save wait
  behind it and sync with `expectedVersion: null` after success. Keep one stable
  case-folded, whitespace-collapsed pending-tag UUIDv7 map per roadmap seeded from hydrated
  `payload.newTags`, and rely on last-synced-state comparison so a refused/failed Save
  carrying `lastUpdated: { overwrite: true }` automatically re-syncs cleanly. Keep
  `republishIfPublished: true`, `Publish`/`Save` labels and `ItemDialog`/`RemovalDialog`
  copy until `STY-187`.
- **D10** (owner, 2026-12-16, grilling R1 #6a, after consulting Opus): on network/`5xx`,
  pause in `1A2` until explicit `Retry` (literal S2). On `401`, hold local edits and
  auto-resume versioned scratch `PUT`/`DELETE` only when the _same_ person returns
  `expired → connected` (never replaying an interrupted Save/Publish or an unconditional
  `1A6` `DELETE`, both of which must be confirmed again; `HeldState.discard` stops the
  queue and `WriteHoldStore.stamp`/`isLetGo` ignores late read/write answers across
  `"sign-out"`, `"tenant-removed"` and `"person-mismatch"`; resumed `409` enters `1A3`).
  Deduplicate `newTags` by lower-cased, whitespace-collapsed English name and treat
  `400`/`422` as a distinct non-retryable "couldn't save privately" state rather than a
  looping `Retry`.
- **D11** (owner, 2026-12-16, grilling R1 #7a, after consulting Opus): track
  `lastSyncedChanges` in the controller and compute the unsynced delta via a pure,
  unit-tested domain helper (defining edits undone since last sync cleanly) so `1A2`/`1A3`
  count only unsynced local edits. On `409 scratch.unreadable` (`1A6`), confirm before
  unconditional `DELETE …/scratch` by reusing `DiscardDialog` with `1A6`-specific copy.
- **D12** (owner, 2026-12-16, grilling R1 #8a, after consulting Opus): hold editing via a
  small React context provided by `RoadmapView` (no prop drilling) during initial
  `GET …/scratch` load, initial-load failure, `1A3` stale-tab `409` and `1A6` unreadable
  `409`. Keep an already-open `ItemDialog`/`RoadmapDialog`/`RemovalDialog` open on a
  background `409` with `Done` held (`aria-disabled`) and the reason shown (keeping
  close-on-`!canEdit` for `403`). On `More → Refresh`, also check `GET …/scratch`: adopt
  server scratch if clean and `version` changed, or enter `1A3` if unsynced edits exist.
- **D13** (owner, 2026-12-16, grilling R1 #10a, after consulting Opus): split S4's
  leave/sign-out clause (`beforeunload`, `DisconnectQuestion`) and cross-screen
  warning/notice alignment (`AccountPage`, `InvitationAcceptPage`, `AuthNotice`,
  `useLeadWrite` Admin fix, `AssignedLeadsPanel`/`Members` copy) into
  [STY-198](STY-198-unsynced-leave-warnings-and-cross-screen-private-edits-alignment.md)
  (`Proposed`). Interim cut between `STY-186` and `STY-198`: for edits loaded in the tab,
  leave/sign-out/discard notices over-warn on synced edits (cautious direction; a server
  scratch not opened in this tab is not yet noted on leaving/losing an organisation until
  `STY-198` ships), the editor never sends `DELETE …/scratch` on any let-go path (D15; the
  API still deletes scratches the person can no longer edit on tenant removal or Product
  Lead self-unassignment per `STY-166` / `STY-198` S2–S3), and the pre-existing
  `useLeadWrite` local-discard bug on stale-list Admin self-unassignment waits for
  `STY-198` (without deleting the retained server scratch). Even split, `STY-186` sits near
  `STY-168`/`STY-169` scale (expect 1–3 compactions).
- **D14** (owner, 2026-12-16, grilling R1 engineering invariants, after consulting Opus):
  (1) run scratch sync as an external store per `(tenant, roadmap)` alongside
  `HeldState`/registry — never drive `PUT`s from a `useEffect` (StrictMode
  double-invocation would send duplicate `PUT`s / self-`409`); (2) hydrate once per tab
  (only when store holds no edits and no tracked version; on remount compare versions);
  (3) keep `GET …/scratch` controller-owned (no window-focus TanStack Query refetch);
  (4) call `reconcileItems` and `reconcileRoadmap` explicitly after hydration; (5) handle
  mid-session `canEdit` flips (`false → true` hydrates; `true → false` enters `403`
  tab-only path; `!canEdit` never calls `GET …/scratch`).
- **D15** (agent, 2026-12-16, PR review hardening): zero-edit auto-`DELETE` (D5) fires
  **only** from an explicit user edit/undo reaching zero net edits, a confirmed Discard, or
  a hydration/Refresh reconcile reaching zero net edits — never from a lifecycle let-go
  (`HeldState.discard` for `"sign-out"`, `"tenant-removed"` or `"person-mismatch"`,
  including `InvitationAcceptPage`'s `redeemInvitation`, or `useLeadWrite`'s
  `store.discard(id)` on self-unassignment). Every let-go path detaches and resets the
  controller _first_ (stopping the queue, clearing `version`, `lastSyncedChanges` and
  pending tag map) before emptying the store; each reset advances a per-controller
  generation counter so late `GET`/`PUT`/`DELETE` answers from an earlier generation are
  ignored (alongside `HeldState.writeHold`'s `stamp` / `isLetGo` for session and tenant
  let-go), held by a controller unit test covering each let-go reason and stale-list Admin
  self-unassignment asserting no `DELETE` is sent and a late `PUT` answer leaves `version`
  as `null`.
- **D16** (owner, 2026-12-16, `STY-187` grilling R1 #3a, after consulting Opus): close the
  `PublishedStateDialog` / `setRoadmapPublished` scratch race in `STY-186` as well —
  whenever `"Publish roadmap"` sends pending edits (or `"Mark as updated today"` builds a
  date change via `markedUpdated(NO_CHANGES, today)`), route the write through `STY-186`'s
  single-writer sync/Save controller rather than letting
  `ApiRoadmapRepository.setRoadmapPublished` call `#saveChanges → PUT …/scratch` directly
  and bump `version` out from under the controller into a false `1A3` stale-tab conflict.
  (`STY-187` D8 subsequently replaces API-mode `"Publish roadmap"` with standalone
  `POST …/publish` without `"Mark as updated today"`.)
- **D17** (owner, 2026-12-16, sizing approval): [STY-225](STY-225-round-trip-editor-private-edits.md) supplies
  the port, adapter, structured queries and lossless conversion.
  [STY-226](STY-226-serialise-editor-scratch-sync-and-save.md) supplies the tested external store, unsynced delta,
  reconciliation and queue. This supersedes D13's size estimate, not its
  split of leave warnings to STY-198.
- **D18** (owner, 2026-12-16, sizing approval): keep S1–S6 here for activation,
  including D12's editing holds, D15's actual let-go paths, bilingual UI,
  glossary and full-stack proofs. Remove STY-220's parity shim and blind
  retry when connecting **both** D9 and D16 writers. No competing writers,
  even temporarily. STY-227 later distinguishes replay outcomes for drafting.
- **D19** (owner, 2026-12-30, STY-299 D1–D3): STY-299 replaces manual
  private sync recovery with safe retries and reconciliation across tabs.
  Preserve unsynced input and ask about clashes before losing work.

## Starting point

- Audited at `7bb7113e` (2026-12-16):
  - `apps/editor/src/features/roadmaps/editing/pending-changes-store.ts` holds browser
    edits in memory per tenant (`HeldState.pendingChanges.storeFor(tenantSlug)`); Sheets
    mode relies on this store directly, so API-mode scratch sync should layer an external
    per-`(tenant, roadmap)` controller alongside `HeldState` without altering Sheets mode.
  - `apps/editor/src/infrastructure/roadmaps-api/roadmap-scratch.ts` has three hydration /
    sync traps: (a) `sentEdits` (`:50`, asserted by
    `api-roadmap-repository-publish.test.ts:481`) strips edits beneath removals, so live
    scratch sync must preserve dormant edits beneath removals while Save keeps suppressing
    them; (b) `itemChange` (`:252-255`) reads `tagIds.base` from `item.tags` (not
    `FieldChange.base`) and `baseline()` (`:307-328`) rebuilds from `removal.item`, so
    hydration must rebuild `ItemTarget.item` with scratch bases overlaid and
    `ItemRemoval.item` wholly from `removal.baseline` (D8); and (c) `typedTagNames` (`:70`)
    deduplicates by exact `Set` string only, so pending tag IDs must key on lower-cased,
    whitespace-collapsed English name to satisfy `STY-183` D6 (D10).
  - `ApiRoadmapRepository` holds `#itemsRevisions` privately and `listRoadmapItems` does
    not return `revision`; `composeApi()` should share a per-tenant revision reader/map
    between `ApiRoadmapRepository` and the new scratch adapter without widening shared
    `RoadmapRepository` (follow `RoadmapAssignmentsRepository`, `STY-180`).
  - `reconcileOnRead` in `pending-changes-provider.tsx` fires only on TanStack Query
    `success` events, so hydration must invoke `reconcileItems` and `reconcileRoadmap`
    explicitly (D14).

## Out of scope

- Narrowing `beforeunload` / `DisconnectQuestion` warnings to unsynced edits only and
  aligning cross-screen notices/dialogs (`AccountPage`, `InvitationAcceptPage`,
  `AuthNotice`, `useLeadWrite` Admin self-unassign, `AssignedLeadsPanel`, `Members`)
  (`STY-198`).
- Decoupling Save from Publish and adding optional save notes (`STY-187`).
- Snapshot browsing (`STY-229`, `STY-188`) and choosing a snapshot to publish (`STY-218`).
- Roadmap cards (`STY-189`) and navigation (`STY-219`) for private edits and shared drafts.
- 23-day scratch expiry warning banner (`STY-194`, `Placeholder`).
- Cross-roadmap "Save all" (`STY-195`, `Placeholder`).

## Delivery

### Departures

- **S4 leave/sign-out clause split to `STY-198`**: per owner Decision D13 (2026-12-16,
  grilling R1 #10a), narrowing `beforeunload` and `DisconnectQuestion` warnings to
  unsynced local edits only and aligning cross-screen notices/dialogs (`AccountPage`,
  `InvitationAcceptPage`, `AuthNotice`, `useLeadWrite` Admin self-unassignment fix,
  `AssignedLeadsPanel` and `Members`) are deferred to `STY-198`. `STY-186` delivers
  confirmed server-scratch `DELETE …/scratch`, accessible Discard announcements, and every
  D15 let-go boundary (zero `DELETE` on `HeldState.discard`, `InvitationAcceptPage`, and
  `useLeadWrite` self-unassignment).
- **Save = publish semantics and button copy held until `STY-187`**: per owner Decision
  D9, `usePublish` keeps `republishIfPublished: true`, `PendingBar` keeps existing
  `Publish changes` / `Save changes` button labels, and `ItemDialog` / `RemovalDialog`
  keep their existing wording until `STY-187`.

### Contract for dependents

- **Single scratch writer (`STY-198`, `STY-227`, `STY-187`)**: `STY-220`'s parity shim is
  retired from `ApiRoadmapRepository` (`publishRoadmapChanges` and `setRoadmapPublished`
  with changes fail closed with `AppError("unknown")` and zero HTTP requests). Both
  `usePublish` and `usePublishedState` (when publishing with pending edits or `"Mark as
updated today"` even with zero edits, D16) share `useControllerSave`
  (`features/roadmaps/editing/use-controller-save.ts`) over `HeldState.scratchSync`'s
  per-`(tenantSlug, roadmapId)` `ScratchSyncController`, settling deferred `WriteHold`
  saves via `controller.settleDeferredSave` and distinguishing consumed uncertain saves
  by `mode` (`already-saved` with `mode: "save"` follows with standalone
  `POST …/publish` in `usePublishedState`). `ApiRoadmapScratchRepository`'s
  `onRoadmapResponse` feeds `ApiRoadmapRepository.rememberSnapshots` (`STY-185` D9),
  cleared alongside items revisions by `clearSessionCaches`. `composeApp()` (and
  `render-with-providers.tsx`) wires `HeldState.scratchSync.handleAuthState` through
  `syncScratchWithAuth` (`held-state.ts`, disposed on HMR).
- **Detail-page sync hook, policy predicates & editing hold context (`STY-187`, `STY-217`,
  `STY-198`)**: `useRoadmapScratchSync`
  (`features/roadmaps/editing/use-roadmap-scratch-sync.ts`) reads `AuthContext` directly
  so Sheets mode stays untouched, awaits fresh roadmap and items reads on mount/remount
  before hydrating (`!canEdit` never calls `GET …/scratch`), handles mid-session
  `canEdit` flips via `syncAccess` and post-detach re-hydration when `canEdit` still
  holds (e.g. Tenant Admin self-unassignment), wires `More → Refresh` and `Load latest`,
  shares `recheckRoadmapAccess` (`use-roadmap-write-scope.ts`) on `403`, refetches on
  `404` and `staleCacheAfterUnconfirmedSave`, derives `EditingHold`
  (`{ held: true; reason: "loading" | "load-failed" | "stale-conflict" | "unreadable" } | { held: false; reason: null }`),
  and exposes single-source `publishHeld` and `discardHeld` booleans. Pure phase
  predicates (`EDITING_HELD_PHASES`, `editingHoldReason`, `holdsPublish`,
  `holdsDiscard`, `showsOrphanNotice`, `scratchFootTone`) live in
  `scratch-sync-policy.ts`. `RoadmapView` provides `EditingHoldContext`
  (`useEditingHold()`); page edit controls hold (`aria-disabled`) and open edit dialogs
  show `<EditingHoldAlert />` while active, while `useItemDialog`, `useRoadmapEdit` and
  `useRemovalDialog` close on `!canEdit`.
- **UI components & i18n keys (`STY-187`, `STY-217`, `STY-198`)**: `PinnedFoot` accepts
  optional `tone?: "info" | "warning" | "destructive"`. `PendingBar` accepts optional
  `privateEdits?: { phase, updatedAt, version } | null` for API-mode `<N> private edits`
  and a quiet status sub-line (`Saved privately · HH:MM`) while keeping Sheets mode
  untouched. `ScratchSyncNotice` renders Journey 1 `orphans` (`role="note"`),
  `load-failed`, `1A2` `sync-failed`, `sync-invalid`, `1A3` `stale-conflict`, `1A4`
  `forbidden`, `1A6` `unreadable`, and `not-found` (using `common.retry` for Retry).
  `DiscardDialog` accepts `variant: "sheets" | "api" | "tab-only" | "unreadable"` and
  `busy?: boolean`. All bilingual keys live under `roadmaps.privateEdits.*` in `en.ts`
  and `cy.ts` (zero user-facing `"scratch"`).
- **Deliberately left for `STY-198` (D13)**: `beforeunload`, `DisconnectQuestion`,
  `AccountPage`, `InvitationAcceptPage`, `AuthNotice`, `AssignedLeadsPanel`/`Members`
  wording, and `useLeadWrite` preserving Tenant Admin edits on self-unassignment (which
  currently detaches the controller before local discard so server scratch is never
  deleted).
- **E2E accessible names**: `Load latest`, `Retry` (`Ceisio eto` in Welsh), `Discard
private edits`, `Discard your private edits?`, `private edit` / `private edits`, `Saved
privately · …`, `Syncing…`, `Dismiss message` (orphan notice).

### Scenario evidence

| Scenario                                                                                                                                                  | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 hydration (including dormant edits beneath removals & private tags), fresh-read remount guard, `!canEdit` no-`GET`, Sheets untouched                   | `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-private-edits.test.tsx` (`hydrates existing server scratch quietly with 1A1 status and shows dismissible orphan notice (S1, D4, D8)`, `never calls GET .../scratch for a read-only (!canEdit) roadmap (S1, D14)`, `checks GET .../scratch on More -> Refresh and adopts a newer scratch when clean (D12)`, `hydrates GET .../scratch when canEdit flips false -> true mid-session (D14)`, `waits for fresh items on remount before hydrating so edits to newly saved items are never dropped as orphans (S1, D8)`, `issues bounded fresh reads and completes hydration when list and items resolve staggered on cached remount (S1, D14)`, `releases the remount hold and hydrates when edit access is granted after revisiting a cached read-only roadmap (D14)`, `re-hydrates and unlocks editing after detach when canEdit stays true (Tenant Admin self-unassignment)`); `apps/editor/tests/e2e/full-stack/private-edits.spec.ts` (`syncs private edits live, hydrates dormant edits and private tags across reload with zero POST /tags, and deletes server scratch on Discard (STY-186 S1, S2, S4)`); `apps/editor/tests/e2e/api/read-only-roadmap.spec.ts` (`FakeApi` violation if `GET …/scratch` called on `!canEdit`); `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-items.test.tsx` & `roadmap-detail-page-read-only.test.tsx` (Sheets mode unchanged).                                                                                                  |
| S2 live serialised sync, quiet status, `1A2` pause & Retry, `sync-invalid`, `401` same-person resume, zero competing writers, deferred `WriteHold` resume | `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-private-edits.test.tsx` (`pauses on 1A2 sync failure, holds Publish, and recovers via explicit Retry (S2, D10)`, `shows a distinct non-retryable alert without Retry on 400/413/422 sync-invalid (D10)`, `closes an unconfirmed Publish dialog when an in-flight PUT fails into 1A2 so Retry is uncovered`); `apps/editor/src/app/composition.test.ts` (`resumes paused scratch PUT on same-person expired -> connected (STY-186 D10)`, `updates ApiRoadmapRepository snapshot cache from saveScratch and clears it on sign-out (STY-185 D9, STY-186 D18)`); `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository-publish.test.ts` (parity shim fail-closed with zero HTTP calls); `apps/editor/src/features/roadmaps/editing/scratch-sync-controller.test.ts` (`reports the consumed uncertain Save's mode in already-saved so callers never mistake save for save-and-publish (STY-186 D16)`, `settleDeferredSave applies undos recorded during Save and resumes syncing edits made during Save (STY-186)`); `apps/editor/src/features/roadmaps/editing/scratch-sync-policy.test.ts` (`UI phase predicates (STY-186)`); `apps/editor/src/features/roadmaps/editing/use-publish.test.tsx` & `use-published-state.test.tsx` (both Save and Publish-with-changes / Mark as updated today routed through controller, including uncertain-Save publish follow-up); `apps/editor/tests/e2e/full-stack/saving-and-publishing-roadmap.spec.ts` & `private-edits.spec.ts`. |
| S3 stale second-tab `409` (`1A3`), editing hold including open dialog, refresh-only `Load latest`                                                         | `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-private-edits.test.tsx` (`holds open ItemDialog Done on background 1A3 stale-tab 409, then recovers via Load latest (S3, D3, D12)`); `apps/editor/tests/e2e/full-stack/private-edits.spec.ts` (`stale second-tab 409 enters 1A3 inline hold, passes axe light/dark and 375px Welsh, and recovers via Load latest (STY-186 S3, S6)`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| S4 confirmed Discard deleting server scratch, accessible outcome, D15 let-go boundaries (leave/sign-out narrowing split to `STY-198` per D13)             | `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-private-edits.test.tsx` (`handles 1A5 confirmed Discard via versioned DELETE and clears the bar (S4, D6)`); `apps/editor/src/features/assignments/use-lead-write.test.tsx` (`detaches the roadmap's scratch controller before local discard on self-unassignment, sending zero DELETE and ignoring late PUT answers (STY-186 D15)`); `apps/editor/src/app/composition.test.ts` (`detaches scratch sync cleanly with zero DELETE and no resume on 409 auth.person_mismatch (STY-186 D10, D15)`); `apps/editor/src/features/roadmaps/editing/scratch-sync-registry.test.ts`; `apps/editor/tests/e2e/full-stack/private-edits.spec.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| S5 mid-edit `403` access loss (`1A4`) & `404` retirement recovery                                                                                         | `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-private-edits.test.tsx` (`handles 1A4 mid-edit 403 access loss truthfully, closes open edit dialog, and discards tab-only with zero DELETE (S5, D4)`); `apps/editor/tests/e2e/full-stack/mid-edit-access-loss.spec.ts` (`Save changes after unassignment leaves only Discard, with the Welsh notice in view at 375px (STY-181, STY-186)`, `Save and publish after unassignment takes keyboard focus from the notice through Discard to the heading (STY-181, STY-186)`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| S6 initial-load hold & retry, `1A6` unreadable scratch, DHCW tokens/contrast, axe, Welsh (`cy`), desktop/375 px phone, `GLOSSARY.md`                      | `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-private-edits.test.tsx` (`holds editing on retryable initial GET failure and recovers on Retry (D4, D12)`, `handles 1A6 409 scratch.unreadable with confirmed unconditional DELETE via DiscardDialog (D2, D11)`, `renders complete Welsh copy in API mode without exposing scratch (S6)`); `apps/editor/src/i18n/catalogue.test.ts`; `apps/editor/src/styles/contrast.test.ts`; `apps/editor/tests/e2e/full-stack/private-edits.spec.ts` (axe light/dark + 375 px Welsh); `docs/GLOSSARY.md` (`Pending edit`, `Scratch`, `Your private edits`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
