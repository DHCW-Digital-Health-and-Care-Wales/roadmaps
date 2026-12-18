# STY-229: Open and share a saved roadmap read-only

- **Status**: Done
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-184 (hard), STY-185 (hard), STY-187 (hard), STY-217 (hard), [Pass 2 design](../../../analysis/snapshots-and-publication-ux-analysis.md#settled-design) (settled)
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-010, ADR-015 §History, §Publication; ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — stable links, read-only rendering and draft state across navigation
- **Delivered**: _(PR link in merge history)_

## Summary

Every member can open the published version or follow a saved version
link through sign-in, read it without editing and return to their own work.
Earlier snapshots use the framed-paper design. The history panel follows in
STY-188 and publication review in STY-218.

## Acceptance criteria

### S2: Every tenant member inspects any single snapshot read-only, including the currently published version

**Given** a roadmap in API mode whose shared draft is ahead of its published version (or
with earlier snapshots in the list)
**When** a Product Lead, Tenant Admin or Viewer opens "View published version" or selects
any snapshot from the list
**Then** the editor loads `GET …/snapshots/{snapshotId}` and renders that snapshot's
roadmap details and items in a calm read-only view with an unmistakable banner naming the
snapshot (published / older revision, date, author) and a clear action to return to the
shared draft
**And** while viewing a snapshot, zero edit controls, scratch bars or item mutation
actions appear — and returning to the shared draft preserves any existing private scratch

### S6: Loading, empty, error, expired-session, accessibility, Welsh and glossary states hold

**Given** snapshot list/detail loading, network/API failure with Retry, expired session
(`401`), Welsh (`cy`) locale and desktop/phone viewports
**When** rendered
**Then** every state uses DHCW tokens, manages keyboard focus accessibly with zero axe
violations and complete English/Welsh copy, and `docs/GLOSSARY.md` reflects the settled
`Snapshot` / `Publication` terminology

### S8: Revisit a saved version without losing the draft (R1 #2a–#5a; R2 #16a, #21a)

**Given** Carys has private edits, a save note and a date choice in this tab
**When** she visits a snapshot, opens history again after a co-lead republishes,
then returns to the draft
**Then** history reflects the new publication without changing the selected snapshot,
filter or reading position, and Carys returns to her work with focus restored
**And** a colleague following her copied link through sign-in sees the same saved
version, not Carys's private work or the newly published version.

## Decisions

- **D1** (owner, 2026-12-16, sizing approval): take S2 verbatim from [STY-188](../../EPC-027-editor-roadmap-editing-on-the-api/STY-188-editor-snapshots-list-read-only-view-and-choosing-published-version.md)
  and share S6 and S8. Apply its D2, D5–D8 and D10–D15 to the detail port,
  route, read-only page, recovery, focus, copy link and return to the draft.
  Preserve sync, note, date and position; clear Publish now on leaving the draft.
- **D2** (owner, 2026-12-16, sizing approval): prove S2 via View published
  version and direct links, and S8's link and return behaviour. STY-188 adds
  list selection, filter and reopen cases. Preserve existing publication
  controls and isolate detail reads from the draft and Sheets mode. Keep
  STY-188 D8–D9's Pass 1 prerequisite: STY-228 supplies the slot and STY-217
  completes the draft controls that must still work on return.

## Starting point

- `apps/editor/src/features/roadmaps/components/roadmap-items.tsx` already renders
  items read-only with `canEdit={false}`.
- After adding the child route under `apps/editor/src/routes/`, run `pnpm editor:build`
  and commit the regenerated `apps/editor/src/routeTree.gen.ts`.

## Delivery

### Departures

- `3R2` unreadable snapshot (`409 roadmap.snapshot_unreadable`, `STY-188` D15) offers
  **Back to shared draft** and, whenever a different active published snapshot exists,
  **View published version**; opening the full history panel ("Choose another version")
  is deferred to `STY-188`, which adds that panel.
- Everything else matches `STY-229` D1–D2 and `STY-188` D2, D5–D8, D10–D15, keeping
  `STY-188` (history panel/list/filters) and `STY-218` (publication review/rollback) out
  of scope and Google Sheets mode untouched.

### Contract for dependents (`STY-188`, `STY-218`)

- **Domain port & models**:
  - `apps/editor/src/domain/roadmap/roadmap-snapshot.ts`: `SnapshotAuthor`,
    `RoadmapSnapshotMetadata`, `RoadmapSnapshotContent`, `RoadmapSnapshotDetail`,
    `EffectiveSnapshotStatus` (`isPublished`, `isLatestDraft`, `otherPublishedSnapshotId`),
    and `resolveSnapshotStatus`.
  - `apps/editor/src/domain/roadmap/roadmap-snapshots-repository.ts`:
    `ReadSnapshotOutcome`, `RoadmapSnapshotsRepository` (`getSnapshot(roadmap,
snapshotId, options?)` — ready for `STY-188` to add `listSnapshots`), and
    `RoadmapSnapshotsRepositoryFor`.
- **Infrastructure adapter & composition**:
  - `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-snapshots-repository.ts`:
    `ApiRoadmapSnapshotsRepository`, pre-validating UUID `$snapshotId` before sending HTTP
    requests, mapping `404`/`403` to non-disclosing `"not-found"` (`3R1`), mapping
    `409 roadmap.snapshot_unreadable` to `"unreadable"` (`3R2`), and deduplicating item
    `organisations` (including retired entries) onto `RoadmapSnapshotDetail.organisations`.
  - Exposed on `AppServices.snapshotsRepositoryFor` (`composeApp` returns `() => null` in
    Google Sheets mode and `perTenant` in API mode) and consumed via
    `useSnapshotsRepository(tenantSlug)` (`snapshots-repository-context.tsx`).
- **Query keys & hook**:
  - `apps/editor/src/features/roadmaps/hooks/snapshot-queries.ts`:
    `snapshotKeysFor(personId, tenantSlug)` (`all`, `roadmap(roadmapId)`,
    `detail(roadmapId, snapshotId)` — `STY-188` adds `list(...)` under `roadmap(roadmapId)`)
    and `roadmapSnapshotQueryOptions` (`refetchInterval: false`). Keys extend
    `tenantQueryKey` / `authScopedQueryKey` and stay outside `roadmapKeysFor` /
    `roadmapKeyScope`.
  - `apps/editor/src/features/roadmaps/hooks/use-roadmap-snapshot.ts`:
    `useRoadmapSnapshot(roadmap, snapshotId)`, using `heldApiSessionOf(state)?.personId`
    so cached snapshots remain visible during `3R3` session expiry.
- **Route, navigation & formatting helpers**:
  - Child hash route `apps/editor/src/routes/$tenantSlug/roadmaps.$roadmapId_.snapshots.$snapshotId.tsx`
    (URL `#/$tenantSlug/roadmaps/$roadmapId/snapshots/$snapshotId`) and
    `tenantLinks(tenantSlug).snapshot(roadmapId, snapshotId)` in `workspace-links.ts`.
  - `format-snapshot-time.ts` (`formatSnapshotTime` with `{ includeSeconds }`, plus
    `timestampsWithMinuteTies` for `STY-188`'s minute-collision handling),
    `format-snapshot-author.ts` (`formatSnapshotAuthor`), and
    `canonical-snapshot-url.ts` (`canonicalSnapshotUrl`).
- **UI extension slots & draft-return seam**:
  - `RoadmapHeaderProps.publicationActions` feeds `PublicationStatus`'s `action` slot when
    published in API mode (currently **View published version**; ready for `STY-188`
    **Snapshots** and `STY-218` **Publish latest**).
  - `FramedPaperSnapshot` (`bannerActions` slot) and `LatestDraftSnapshotBanner` (`actions`
    slot) accept `STY-188` (**Browse snapshots**) and `STY-218` (**Publish this version**).
  - `ReadOnlyRoadmapItems` (`components/read-only-roadmap-items.tsx`) renders saved
    snapshot items directly through `RoadmapItemCard` / `CompactItemRow` without touching
    `PendingChangesStore` or weakening `RoadmapItems`'s editing props; shared header and
    navigation pieces live in `PinnedRoadmapTitle`, `PlacementJumpRow`,
    `snapshotBannerFacts`, `useKeepInViewOnViewChange`, `actionLinkClasses`, and
    `PAGE_CONTAINER_BLEED_CLASSES` / `PAGE_CONTAINER_WIDTH_CLASSES`.
  - `HeldState.draftSession` (`DraftSessionStore` in `draft-session-store.ts`, cleared on
    sign-out, person-mismatch and tenant-removal) persists `useDraftSaveInputs` (`note`,
    `markUpdated`) and same-roadmap return state (`scrollY`, `focusTarget`) coordinated by
    `useDraftSnapshotReturn` and `useSnapshotExitCleanup` (`use-snapshot-return.ts`,
    matching routes via typed `router.state.matches` and restoring scroll once items render) and
    `focusPageTarget` (`components/layout/main-focus.ts`).
  - Semantic tokens `--snapshot-frame`, `--snapshot-frame-foreground` and
    `--snapshot-frame-hover` in `apps/editor/src/styles/globals.css` (with WCAG 2.2 AA
    pairs in `contrast.test.ts`) and `Button variant="frame"`.

### Scenario evidence

- **S2**: `api-roadmap-snapshots-repository.test.ts`, `roadmap-snapshot.test.ts`,
  `roadmap-header.test.tsx`, `roadmap-snapshot-page.test.tsx`, and
  `apps/editor/tests/e2e/full-stack/viewing-roadmap-snapshots.spec.ts` prove `View
published version` in API mode (omitted on unpublished `3A4` and Google Sheets mode),
  `F · Framed paper` on older snapshots (including older published versions), plain
  read-only appearance on the latest shared draft, zero edit/scratch/publish controls and
  zero pending overlays across roles, and retired list labels + 0-item empty snapshots.
- **S6**: `contrast.test.ts`, `tokens.test.ts`, `catalogue.test.ts`,
  `roadmap-snapshot-page.test.tsx`, `apps/editor/tests/e2e/api/accessibility.spec.ts`,
  `viewing-roadmap-snapshots.spec.ts`, and `docs/GLOSSARY.md` prove `3L1` loading, `3L5`
  network Retry, `3R1` non-disclosing unavailable link, `3R2` unreadable `409` without
  Retry, `3R3` expired-session retention, arrival/return focus, desktop 1280 px & phone
  375 px scroll pinning in light & dark themes and English & Welsh (`en` + `cy`) with
  zero horizontal overflow and zero axe violations.
- **S8**: `draft-session-store.test.ts`, `use-draft-save-inputs.test.ts`,
  `held-state.test.ts`, `main-focus.test.tsx`, `snapshot-queries.test.ts`,
  `return-path.test.ts`, `api-routing.test.tsx`, `roadmap-navigation.test.tsx`,
  `roadmap-snapshot-page.test.tsx`, and `viewing-roadmap-snapshots.spec.ts` prove
  private edits, save note, date choice, scroll position and return focus survive
  `draft → snapshot → Back to shared draft` while `2C2` `Publish now…` clears on leaving
  the draft, snapshot queries stay isolated by person/tenant/roadmap, and a signed-out
  colleague following a copied link lands directly on that exact saved version after
  signing in even after a newer version has been published.
