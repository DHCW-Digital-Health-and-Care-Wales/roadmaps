# EPC-027 delivery notes

What agents delivering or reviewing this epic's stories need, beside
[EPC-024's](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md). See
`docs/AGENTS.md`.

- **A roadmap's id in API mode is its slug, unique only within its tenant**: keep
  anything held per roadmap per tenant. Pending edits and the `removed` set live in one
  store per tenant (`HeldState.pendingChanges.storeFor(tenantSlug)`), `cachedRoadmapItems`
  takes the tenant, and a write hold records its tenant and reads back through that
  tenant's repository and keys (`STY-129`). A write served next goes through
  `useWriteHold()` and the scope's store, never a store or key without a tenant, and a
  page's state held per roadmap is keyed by tenant and roadmap, as `RoadmapView` is
  (`STY-142`).
- **A write to the API** under an `Idempotency-Key` settles through `settleWrite`
  (`infrastructure/roadmaps-api/settle-write.ts`, `CHO-143`), which hands `send` its key;
  pass that to `ApiHttpClient.post` or `patch`, with no `signal`. Only a write whose
  answer is lost, or is an unreadable 2xx, is sent once more, under the same key. Parse
  the domain value inside `send`, so that a bad one counts as unreadable. A replay answers
  with what the API holds now, so read that answer, not the request, and use `replayed`
  where the difference matters. This supersedes `STY-134` D4 and `STY-129`'s re-read rule.
  - The route's mapper is its replay allowlist: name only refusals the API can't answer
    once the first send has landed, nearly always because it answers an exact replay before
    it checks them. `request.not_found` and `scratch.version_conflict` settle a first send
    only. A replay refused with anything else is `unconfirmed`, and copy for it never says
    nothing was changed; but a 401 always rejects, on either send.
  - `settle-write.test.ts` holds which refusals settle a write, so an adapter's tests hold
    only what its own route adds.
  - Roadmap, family and publication writes hold on `unconfirmed` (`useWriteHold`). Member,
    invitation and assignment writes stay off `WriteHoldProvider` (`DEF-015`, `STY-113`
    D11, `STY-168` D6): they refetch what they changed, and check the session when a
    replay was refused as `forbidden` or `not-found`.
  - `PUT`/`DELETE …/scratch` (guarded by `expectedVersion`) and `POST /tags` (the next save
    converges) are the only tenant writes sent without it.
  - Every mutation runs offline at once (`networkMode: "always"` in `createQueryClient()`),
    so none waits unsent behind a locked dialog. Set it on no hook.
- **A refusal naming choices no longer listed is named from the lists as cached when the
  write began** (`STY-149`): the read after it lists them no more, so `usePublish` and
  `usePublishedState` take `cachedChoiceLists` at the start and the notice names what
  those hold, tags by the names the write sent.
- **A write served on the API binds its scope when it starts**: TanStack Query hands a
  pending mutation the newest render's options, so keys, read-back and hold taken from
  the render would follow the tab to another tenant. Return them from `onMutate` (or pass
  them in the mutation variables when the caller itself needs the bound scope after
  `mutateAsync`, as `useSetRoadmapPublished`/`usePublishedState` do, `STY-142` D4), with
  `since: useWriteStamp()()` so an answer after a sign-out or the tenant's removal holds
  nothing, and use them in `onSuccess`, `onSettled` and `holdAfterWrite`, as `useAddRoadmap`
  does (`STY-129`). A mutation key naming the tenant (`["family-write", tenantSlug]`,
  `STY-134`) resets the observer on a scope change, so a page test can't see the
  start-bound binding: hold what it adds (the hold's tenant, `since`, a per-call
  read-back) in a hook test through `renderHookWithProviders`' `scope`.
  The Sheets-mode write hooks predate this and don't. The stamp stops only the hold: a
  write that settles pending edits or sets a notice takes `useRoadmapWriteScope()()` as
  it starts and checks its `letGo()` once the answer comes, and again before a held
  read-back settles, so nothing returns after a sign-out or the tenant's removal; its
  mutation's `onSuccess` and `onSettled` check it first, as the cache's keys don't name
  the person (`STY-149`).
- **A roadmap's page shows a write only to a member who may make it** (`STY-139`): a new
  control that changes the roadmap renders only with `roadmap.canEdit`, and one that
  publishes or unpublishes it only with `roadmap.canPublish`, read from the roadmap as
  read; a data source with no roles sets both `true`. When a read removes edit access, pending
  changes stay tagged with only Discard in the pending bar. An open conflict review
  closes and its notice can be dismissed (`STY-181`). The API checks access on every
  write. Cover the read-only side in
  `roadmap-detail-page-read-only.test.tsx`.
- **Tags on the API are known by ID, in the API's order** (`STY-155`): a read gives each
  tag its UUID, sorted by `lower(btrim(name_en)), id`, and `changedFields` compares tags
  as an ID set when all have IDs. A pending tags value is a string in the order typed, so
  a check comparing it with a read compares names as a set, case-folded, once every tag
  read has its ID, as `reconcileEdits`' held test does (`STY-149`): "Patients, Carers"
  read back as "Carers, Patients" is held. A tag typed new is `id: null` until the
  write's read gives it one; `publishRoadmapChanges` adds it by `POST /tags` first, and
  sends every tag an item already holds, retired ones too, by its ID.
- **A full-stack write spec adds its roadmap through `fixtures/roadmaps.ts`**
  (`apps/editor/tests/e2e/full-stack/`, `STY-149`, `STY-150`): `addRoadmapAs`,
  `openRoadmapAs` and `reloadRoadmap`, and drives its page through the helpers that load no
  Sheets fake: `tests/e2e/fixtures/form-dialogs.ts`, `product-details.ts`,
  `item-locators.ts` and `published-state.ts`, and its own `fixtures/roadmap-journey.ts`.
  A co-lead signs in beside `page`'s person on `otherPage`, a browser context of its own
  held to the same guards. A fault the API cannot produce on cue (a lost answer) goes
  around a real request with `page.route` and `route.fetch()` (`CHO-079`). Assigned leads are
  changed through the page's panel with `fixtures/assigned-leads.ts`, never by calling
  the API from the spec; Cwm Aur's Dafydd Owen (`DAFYDD`) is a Product Lead assigned to
  nothing, free to be a spec's co-lead (`STY-168`).
- **No fake of the API's writes** (`CHO-079`): how API mode is tested is ADR-006 _CHO-079
  amendments_ and `apps/editor/tests/e2e/AGENTS.md`.
- **Who leads a roadmap is two reads, reconciled in one place** (`STY-170` D22): a
  roadmap's `canEdit` and the assignments can disagree either way, so anything that shows
  leads beside `canEdit` goes through `reconcileLeads` (`domain/assignments/`) and
  re-reads both with `useLeadsCheck`, as Roadmap detail (`useRoadmapLeads`) and the
  roadmap list's cards (`useRoadmapsWithLeads`) do; never name the reader on a roadmap
  they may not change.
- **Cached `Roadmap.hasScratch` is caller-only and cleared with `canEdit`** (`STY-183`
  D10): `ApiRoadmapRepository` maps `RoadmapResponse.hasScratch` into every cached
  `Roadmap` (`false` in Sheets mode, `createTestRoadmap`, `createTestRoadmapResponse` and
  `FakeApi.listed()`). Anything that withdraws `canEdit` in cached roadmaps or fakes
  (`useLeadWrite.withdrawEditing`, `FakeApi.readOnly`) clears `hasScratch: false` beside
  it so `!canEdit => !hasScratch` holds even before a refetch settles.
- **Private scratch adapter shares per-tenant `itemsRevisions` with `ApiRoadmapRepository`**
  (`STY-225`): `apiTenantRoadmapsFor` pairs both per tenant over one
  `RoadmapItemsRevisionStore` (cleared on `onSignOut` in `composeApi()`) and exposes
  `AppServices.scratchRepositoryFor` (`null` in Sheets mode and outside a tenant);
  `discardScratch` requires an explicit `DiscardScratchGuard` (`versioned` or
  `unconditional`), neither `writeScratch` nor `discardScratch` replays on network
  failure or calls `POST /tags`, and callers carry both `pendingTags` and `resolvedTags`
  across `readScratch`/`writeScratch` calls so value-only tenant tag UUIDs survive sync.
- **External local discards auto-detach the scratch controller with zero `DELETE`**
  (`STY-226`, `STY-186`): `HeldState.scratchSync` holds one `ScratchSyncController` per
  `(tenantSlug, roadmapId)` in API mode (`null` in Sheets mode), wired to `authClient` via
  `syncScratchWithAuth` in `composeApp()` and `render-with-providers.tsx`. Any
  `store.discard`, `discardAll` or `removeRoadmap` auto-detaches synchronously
  (`STY-186` D15); `HeldState.discard` and `useLeadWrite` self-unassignment detach before
  clearing stores. Every non-user `store.update` must pass `{ source: "reconcile" }`.
- **Single scratch writer and editing hold seam** (`STY-186`): `ApiRoadmapRepository`'s
  parity shim is retired (fail-closed with zero HTTP calls); `usePublish` and
  `usePublishedState` share `useControllerSave`, and `RoadmapView` mounts
  `useRoadmapScratchSync` (awaiting fresh reads on remount before hydrating) plus
  `EditingHoldContext` (`EditingHoldAlert` inside open edit forms). See archived `STY-186`
  _Contract for dependents_ for props, policy predicates and keys.
- **Ask `HeldState.scratchSync` for unsynced work in API mode, not `changedRoadmapCount`**
  (`STY-198`): use `atRiskSource(mode, held)` (`at-risk-source.ts`) or
  `useUnsyncedRoadmapCountInTab()` (`use-scratch-sync.ts`) for leave, sign-out and
  invitation prompts so synced private edits do not over-warn while Sheets mode stays on
  `PendingChangesRegistry`; read cached `hasScratch` (`cachedRoadmaps`) before
  `forgetTenantData` on tenant removal, and check the fresh re-read `canEdit` in
  `useLeadWrite` so Tenant Admins keep edits on self-unassignment. See archived `STY-198`
  _Contract for dependents_.
- **A replayed save is not a fresh confirmation (`STY-227`)**: read `Roadmap.draftStatus`
  directly (there is no `#snapshots` cache), withhold post-save review whenever
  `replayed === true`, treat a replayed `409 scratch.version_conflict` as an `unconfirmed`
  write hold (not `1A3`) with a `!scope.letGo()` post-Refresh check, and send save `note`
  only on `POST …/save` / `…/save-and-publish`. See archived `STY-227` _Contract for
  dependents_.
- **Shared-draft action and draft-state reset gotchas (`STY-187`)**: use
  `editAction(roadmap, draftMode)` for API-mode editing (`"draft"` when
  `scratchSync.controller !== null`) while Sheets-mode `RoadmapCard` stays on
  `publishAction(roadmap)`; bind any roadmap-local draft inputs or `2C2` notices to
  `ScratchSyncSnapshot.generation` and `consumedUncertainSaves` (via `useDraftSaveInputs`
  and `store.clearDraftNotice`) so nothing crosses `person-mismatch`, `tenant-removed` or
  `403`. See archived `STY-187` _Contract for dependents_ and STY-294 below.
- **Unified `3A` header status slot and `draftStatus` cache invariant (`STY-228`)**:
  `publicationState(roadmap)` (`domain/roadmap/roadmap.ts`) classifies the roadmap for
  `RoadmapHeader` and `roadmap-publishing.tsx` (`alreadyMatchesPublished`), trusting
  `roadmap.published` for `"not-published"` so the header and publish triggers stay in
  step; Pass 2 header controls (`STY-229`/`STY-188`/`STY-218`) plug into
  `PublicationStatus`'s `action` slot (shared strip layout in `StatusStrip`).
  `useControllerSave` patches the cached roadmap list with the authoritative
  `savedRoadmap` before read-back on both `save-draft` and `save-and-publish`, and
  `useSetRoadmapPublished` uses `withPublished` (`domain/roadmap/roadmap.ts`) so
  unpublishing clears `draftStatus.publication` and `hasUnpublishedChanges` immediately.
  See archived `STY-228` _Contract for dependents_.
- **API-mode foot bar and atomic `Save and publish` (`STY-217`)**: API mode renders
  `PrivateEditsBar` (`SplitButton` over upstream `ButtonGroup`), not `PendingBar` (Sheets
  only); `SegmentedSwitch` stays on `Button join` (`CHO-112`). `usePublish` owns both
  `"save-draft"` and `"save-and-publish"`, with `canPublish` enforced fail-closed at the
  UI, hook and controller layers. See archived `STY-217` _Contract for dependents_.
- **Read-only snapshot detail & draft return seam (`STY-229`, `STY-250`)**: snapshot queries live
  under `snapshotKeysFor(personId, tenantSlug)` outside `roadmapKeysFor` (zero draft
  invalidation, `refetchInterval: false`); read-only snapshot lists use
  `ReadOnlyRoadmapItems` without touching `PendingChangesStore`; and same-roadmap
  draft save inputs plus return scroll/focus live in `HeldState.draftSession` through
  `useDraftSnapshotReturn` / `useSnapshotExitCleanup` (clearing on unrelated routes and
  dropping `2C2` / `saved-not-published` notices on leave). Every saved snapshot renders
  in `FramedPaperSnapshot` with three mutually exclusive headings derived from
  `snapshotKind()` (`domain/roadmap/roadmap-snapshot.ts`: **Published version**,
  **Latest draft**, **Earlier version**), `SnapshotHistoryRow` uses the same rule to omit
  **Latest draft** whenever `effective.isPublished` is true, and the slimmed pinned header ends at the
  dotted line (notices, `<h1>`, `RefreshButton`, `ProductDetails`, `AssignedLeads` and
  `PlacementJumpRow` live below `placeRef`; trailing `LEFT_OUT` parts release the header
  on forward Tab via `leftOutFocus`). See archived `STY-229` and `STY-250`
  _Contract for dependents_.
- **Snapshot history panel, dual cursor streams & reconciliation (`STY-188`, `STY-251`)**:
  `SnapshotHistoryPanel` (`SidePanel`, keeping `DialogHeader` free
  of focusable controls per `CHO-026`) reads `all` and `published` (`publishedOnly=true`)
  pages through separate infinite queries under `snapshotKeysFor(personId, tenantSlug)`
  (`.list(roadmapId, filter)`, `refetchInterval: false`). Tests and screenshots target UI
  labels **History**, **Version history** and **Saved versions**, while code, catalogue
  keys and `/snapshots/$snapshotId` routes stay `snapshot` (`STY-251`). Never assert
  `nextBeforeRevision <= lastSnapshot.revision` (`publishedOnly=true` cursors are publish
  change-set revisions). Per-roadmap filter and reading position live in
  `HeldState.draftSession` via `useSnapshotHistoryPanel` (cleared on roadmap change,
  sign-out, person-mismatch and tenant removal); `useRoadmapWriteSettlement` and
  `Refresh` reconcile history via `invalidateRoadmapSnapshots` without touching
  `roadmapKeysFor`. See archived `STY-188` and `STY-251` _Contract for dependents_.
- **Exact-version publication & API-mode unpublish (`STY-218`)**:
  Saved pages and comparisons share publication checks. In API mode,
  **Manage → Unpublish roadmap** runs through `useUnpublishRoadmap` (never `usePublishedState`,
  which stays Google Sheets only). Both paths share `canConfirm` as the single confirm
  guard, `usePublicationRecheck` (`3R3`, central `401` reporting, never auto-submitting),
  `createPublicationSettler` (checking reconciled publication before announcing so a later
  publication wins under `D6`), `applyPublicationUpdate` (server timestamps only), and
  `useSnapshotMetadataLookup` (`keys.detail` before history pages). See archived `STY-218`
  _Contract for dependents_.
- **Reconciled change cues and confirmed scratch list-cache patching (`STY-189`, `STY-219`)**:
  cards and navigation share `useRoadmapChangeCues` (`features/roadmaps/hooks/use-roadmap-change-cues.ts`),
  `changeCueKind` / `combineRoadmapChangeCues` (`domain/roadmap/roadmap-change-cues.ts`), and
  `CHANGE_CUE_DEFINITIONS` / `NAVIGATION_CHANGE_CUE_DEFINITIONS` (`features/roadmaps/components/change-cue-definitions.ts`),
  staying separate from `STY-198`'s `atRiskSource` and `useChangedRoadmapCount` (`STY-189` D15).
  `NavigationFilterProvider` (`features/roadmaps/navigation/navigation-filter-provider.tsx`, mounted in
  `routes/__root.tsx`) owns the single `NavigationChangeSummary` (`NavigationChangeSummaryContext`)
  fed to `RoadmapNavigation`, `ChangeCountAnnouncement` and both phone `NavigationMenuButton`s,
  resetting filter, narrowing and spoken totals on person/organisation scope changes (`STY-219` D6–D7).
  Confirmed scratch reads/writes patch cached `hasScratch` via `scratchPresence` ->
  `patchCachedScratchPresence` (`roadmap-queries.ts`), while Save/publication replace whole cached
  roadmaps and `useLeadWrite.withdrawEditing` clears `hasScratch` on self-unassignment. See archived
  `STY-189` and `STY-219` _Contract for dependents_.
- **A shared list edits in the side panel under its own tab (`STY-248`)**: follow
  `FamiliesSection`. Its `SidePanel` stays mounted, with `open` apart from what is being
  edited; a saved or `gone` write calls `outcome.confirmed()` and its notice, in the
  section's one `PinnedFoot`, takes focus. While the panel is open the page is
  `aria-hidden`, so a test finds nothing there by role, the page's own notes included: a
  message for someone in the panel goes inside it. In a full-stack spec, check that a save
  left the page alone by where the row sits on screen, never `scrollY`, which moves when a
  spec beside it adds a row above.
- **What changing a shared list's entry affects comes from the API's usage, never from cached
  roadmaps (`STY-274`)**: read it with `useUsageImpact` and show it with
  `ListChangeConfirmation`. The API's ids are `Roadmap.itemsLocation`, not `Roadmap.id`, so
  give a test's roadmaps a slug and a UUID that differ. `queryClient.query` settles a
  cancelled read with an earlier answer if one is cached, so the hook drops that first. See
  archived `STY-274` _Contract for dependents_.
- **A shared list's section is built from `features/roadmaps/shared-lists/` (`STY-245`)**:
  follow `features/roadmaps/categories/`, the smallest with both Add and Change. Gate every
  write control on the admin repository not being `null` as well as on `mayEdit`, which is
  always true in Google Sheets mode. See archived `STY-245`, `STY-246` and
  `STY-275` _Contract for dependents_, and `STY-247`'s for a row action that asks first in a
  dialog.
- **The cached categories and organisations include retired ones (`STY-271`)**: pass a list
  through `activeEntries()` before offering, counting or listing it, and leave it whole to
  name what a roadmap or item holds or to check a name is free. See archived `STY-271`
  _Contract for dependents_.
- **A refused list write is explained by the list its own read-back left (`STY-276`)**: take
  it with `useListSinceWrite`, never `getQueryData`, which gives an older list once that read
  has failed, and never read the list again. See archived `STY-276` _Contract for
  dependents_.
- **Whatever may change which tags are in use calls `invalidateTags` once it lands
  (`STY-253`)**, never `invalidateQueries` alone: a read begun before a Save carries on after
  its dialog closes, and would pass for fresh. Gate what the Tags field shows on the sign-in
  mode, never on whether the tags have been read. See archived `STY-253` _Contract for
  dependents_.
- **Publication review (STY-293, STY-294)** uses the existing comparison URL with both
  save IDs. Keep the draft first so **Compare with…** keeps that save. Only a
  verified current pair can publish. A single saved page still owns deliberate
  rollback. Both use `useSnapshotPublicationReview` and `PublishVersionDialog`.
  The draft header uses the latest save. The notice uses only `savedSnapshotId`
  from a confirmed, non-replayed save, even after a newer save. Both compare
  with the active publication or open the saved page when unpublished.
  **History** stays in the roadmap tools. When both links have the same name,
  scope the post-save link to its status notice and the header link to
  `[data-slot=sticky-header]` in tests.
