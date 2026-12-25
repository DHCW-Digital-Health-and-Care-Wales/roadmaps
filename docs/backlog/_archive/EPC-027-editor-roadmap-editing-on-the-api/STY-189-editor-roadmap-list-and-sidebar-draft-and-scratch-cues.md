# STY-189: See private edits and unpublished draft changes on roadmap cards

- **Status**: Done
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-198 (hard), STY-218 (hard), [Pass 3 design](../../../analysis/draft-and-scratch-navigation-cues-ux-analysis.md#settled-design) (settled)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015 §Editing, §Publication; ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — reconcile local edits, private saves and publication changes across tabs.
- **Delivered**: _(PR link in merge history)_

## Summary

In API mode, members can spot which shared drafts differ from the published
version without opening each roadmap. Editors can also find their own private
edits after reloading. Both cues can appear on one card. A roadmap with no
public version still says **Not published**. Google Sheets mode stays unchanged.

## Scope

Reconcile the roadmap list with local edits once for cards and, later,
[navigation](STY-219-find-private-edits-and-unpublished-drafts-in-navigation.md).
Apply Pass 3 design **1C** to both list views. No new API calls, writes or
changes to the public site.

## Acceptance criteria

### S1: `RoadmapCard` on `RoadmapsPage` reflects published, unpublished draft and private scratch state across reloads

**Given** a tenant in API mode with roadmaps that are (a) never published, (b) published
and up to date, (c) published with unpublished shared-draft changes ahead of the published
snapshot, and (d) holding the signed-in editor's private server scratch (or unsynced local
edits)
**When** an assigned Product Lead, Tenant Admin or Viewer opens or reloads `RoadmapsPage`
**Then** each `RoadmapCard` shows the settled calm badges and accessible description
distinguishing Not published, unpublished shared draft changes (visible to all members,
including Viewers), and the caller's own private scratch (visible to that editor alone —
never to a Viewer or another person)
**And** Google Sheets mode keeps its exact existing `RoadmapCard` badges

### S3: Accessibility, responsive layout, Welsh and glossary states hold

**Given** desktop (1280 px), collapsed rail and phone (375 px) viewports in light/dark
themes and English/Welsh (`cy`) locales
**When** rendered and checked with axe and keyboard navigation
**Then** card and sidebar indicators wrap without overflow or badge clutter, screen-reader
descriptions announce each state clearly without duplication, zero axe violations occur,
and any terminology settled in `draft-and-scratch-navigation-cues-ux-analysis` is
recorded in `docs/GLOSSARY.md`

### S4: Save and publication change different cues (R1 #9a, R2 #16a)

**Given** Carys saves a new shared draft of a published roadmap and makes another edit during Save
**When** the save succeeds
**Then** she sees both cues immediately, even before the next private sync; Huw sees only the draft change on refresh
**And** publishing the latest removes only the shared cue, publishing an earlier version brings it back, and unpublishing replaces it with **Not published**, keeping Carys's private cue throughout.

### S5: A refresh distinguishes a stale copy from new work (R1 #7a, #10a, R2 #17a)

**Given** Tab B loaded Carys's private edits before she saved them to the shared draft in Tab A
**When** she refreshes the list in Tab B
**Then** the old synchronised copy no longer qualifies; genuinely unsynchronised edits still do while she can edit
**And** a failed refresh retains the last confirmed state with the existing error. Losing edit access removes the private cue, not the tab's recovery options.

## Decisions

- **D1** (owner, 2026-12-12/13, drafting and publishing planning R1 #6a; R2 #4a, #6a; R3
  #1a): update `RoadmapCard` and `RoadmapNavigation` in API mode to reflect server-backed
  private scratch presence and draft-vs-published state across reloads, guided by its own
  focused UX prototype pass (`draft-and-scratch-navigation-cues-ux-analysis`) sharing the
  drafting-and-publishing sample world, while keeping Sheets mode untouched.
- **D2** (owner, 2026-12-14, `scratch-and-draft-save-ux-analysis` scope grilling #1a, #7a):
  UI copy speaks plain English ("private edits", never "scratch") across `RoadmapCard` and
  `RoadmapNavigation` (matching `STY-186` D3 / `STY-187` D3), and Pass 3 extends the
  shared DHCW sample world in
  [roadmap-drafting-and-publishing-ux-sample-world.md](../../../analysis/roadmap-drafting-and-publishing-ux-sample-world.md).
- **D3** (owner, 2026-12-15, Pass 3 scope #1–#3): settle Q2(a). Count and filter
  distinct roadmaps with your private edits (including unsynced edits in this tab)
  **or** unpublished shared draft changes, not just those with your edits. Count
  both together once. Not published alone does not qualify. Viewers get shared
  changes only. The sidebar, rail, phone menu and spoken total agree. Explore Q1
  (three hierarchies) and both Q3 labels in the
  [design review](../../../analysis/draft-and-scratch-navigation-cues-ux-analysis.md);
  Q1 and Q3 were subsequently settled in D5 and D6.
- **D4** (owner, 2026-12-15, Pass 3 feedback): align change indicators in one
  vertical column across roadmap and family rows, including the phone drawer.
  Keep the column on the folded rail. Drop product-stage tags such as **Beta**
  and **Live** from API-mode roadmap cards; they add little value here. Keep
  the service banner and the underlying stage data. Explore alternatives to the
  padlock for **Your private edits**: it suggests the roadmap cannot be edited.
  D5 supersedes the single column and rail indicators and settles the icon.
- **D5** (owner, 2026-12-15, Pass 3 selection): settle Q1 with
  [**1C** and **2C**](../../../analysis/draft-and-scratch-navigation-cues-ux-analysis.md#settled-design).
  - **Cards (1C):** put changes on a separate line, shared first, then **Your
    private edits** with the person and pen (`UserRoundPen`). Keep D4's removal
    of product-stage tags.
  - **Full sidebar and phone drawer (2C, alignment superseded by D6):** reserve two fixed columns across
    roadmap and closed-family rows. Person and pen goes on the left, file and
    pen on the right. Show both side by side, never stacked. Leave a missing
    icon's place empty so neither column shifts.
  - **Folded rail (2C2D):** no change icons on roadmap rows. Retain the count,
    initials, family colour and change descriptions in tooltips and accessible names.
  - **Narrowed navigation (2C3–2C5):** spell out the changes below the name.
    Stretch the family colour bar beside the whole text block, including every
    wrapped line in either language.
- **D6** (owner, 2026-12-15, Pass 3 follow-up): settle Q3(a) and revise D5's
  alignment in expanded navigation.
  - **Cards:** use **Unpublished draft changes** both after saving a newer
    shared draft and after publishing an earlier version while a newer draft
    remains. Keep version details on the roadmap (`STY-187`, `STY-188`).
    No publication still means **Not published**.
  - **Full sidebar and phone drawer:** right-align the icons as a group on
    roadmap and closed-family rows. A single icon occupies the same rightmost
    position regardless of kind. When both are present, show the person and
    pen first, then the file and pen, side by side. Leave no empty slot.
    Keep D5's icon-free rail rows and full-height family bars.
- **D7** (owner, 2026-12-15, Pass 3 navigation): use 2C5D's solid family
  colour bars without outlines wherever they appear in the sidebar, folded
  rail and phone drawer, in both themes. Give the active filter text more
  space after its yellow bar (12 px in the prototype), including wrapped lines.
- **D8** (owner, 2026-12-16, `STY-187` grilling R1 #8a, after consulting Opus): prefers
  [STY-217](STY-217-editor-secondary-save-and-publish-and-draft-status-cue.md) (split
  from `STY-187` D12) ahead of list/sidebar cues so `RoadmapDetailPage` already shows the
  matching `3A` header draft status cue when cards link into it.

- **D9** (owner, 2026-12-16, R1 #12a, R2 #13a–#14a): split for review after
  STY-198 and STY-218 (both hard, superseding D8). Keep the calculation and S1
  here. Move S2 and D3–D7's navigation work to STY-219. S3 applies to each
  story's surfaces. Until STY-219, navigation keeps its tab-only count and wording.
- **D10** (owner, 2026-12-16, R1 #3a, #11a): use **Your private edits** before
  and after sync. Keep sync and recovery on the roadmap. In All and Assigned,
  keep the title as the one draft link and describe each fact once. Leave page
  totals, assignment filtering, assignment tags and lead names alone.
- **D11** (owner, 2026-12-16, R1 #7a, #11a, R2 #17a): use the existing person-
  and tenant-scoped list, not per-card reads. For an editable roadmap combine
  STY-183's caller-only `hasScratch` with STY-186's unsynced delta, not every
  edit held in memory. A fresh list supersedes previously synced presence;
  STY-186 still owns reconciliation of the edits themselves.
- **D12** (owner, 2026-12-16, R1 #7a–#8a, R2 #15a): show confirmed private
  presence even if unreadable. Keep the cue through undo or discard until
  deletion is confirmed. Loss of edit access overrides presence immediately;
  leave STY-181/186 recovery and STY-198 warnings intact.
- **D13** (owner, 2026-12-16, R1 #9a, R2 #16a): reflect confirmed sync and
  discard in the list. Use the latest confirmed roadmap, including STY-187's
  `draftStatus.hasUnpublishedChanges`, on Save, Save and publish, Publish now,
  selected-version publication, Unpublish, conflict refresh and lost-answer
  recovery. Never infer status from an action or clear edits made during Save.
- **D14** (owner, 2026-12-16, R1 #9a–#11a): keep cards, draft header and later
  navigation consistent without a full refetch per operation. Keep the last
  successful list on refresh failure or session expiry for the same person and
  tenant; without one, use the existing loading, retry or reconnect path, not
  an empty result. A successful empty list remains empty.
- **D15** (owner, 2026-12-16, R1 #11a): keep Families and its confirmation,
  Account and Members links, assignments and detail/snapshot behaviour unchanged.
  Never use this combined set for sign-out, invitation or access-change warnings.
- **D16** (owner, 2026-12-16, sizing approval): D11–D13 consume cached
  `hasScratch` from STY-183, STY-226's delta activated by STY-186 and
  `draftStatus` mapped by STY-227 from STY-222. Only the combined calculation
  and card presentation start here.
- **D17** (owner, 2026-12-24, [STY-277](STY-277-choose-a-family-colour-from-swatches.md) D3):
  the navigation's colour bars take a thin light outline, superseding D7's "without
  outlines", since a family may now have DHCW's navy. The rest of D7 stands.

## Out of scope

- Assignment filtering and tags (`STY-196`), Account links (`STY-197`) and assigned
  leads on cards (`STY-170`).
- Cross-roadmap "Save all" action (`STY-195`, `Placeholder`).
- Live background polling updating list/sidebar badges while idle (`STY-191`,
  `Placeholder`).

## Delivery

### Departures

None. All acceptance scenarios (`S1`, `S3`, `S4`, `S5`) and decisions (`D1`–`D16`, keeping
navigation untouched until `STY-219` per `D9`) were delivered as specified.

### Contract for dependents

For `STY-219` (navigation cues, count, narrowed filter and family indicators) and future
drafting stories:

- **Pure domain calculation (`apps/editor/src/domain/roadmap/roadmap-change-cues.ts`)**:
  - `RoadmapChangeCues` (`{ unpublishedDraft: boolean; privateEdits: boolean }`),
    `NO_CHANGE_CUES`, `hasAnyChangeCue(cues)`, `roadmapChangeCues(roadmap, hasUnsyncedLocalEdits)`,
    and `reconcileRoadmapChangeCues(roadmaps, unsyncedLocalIds): ReadonlyMap<string, RoadmapChangeCues>`.
  - `unpublishedDraft` holds only when `roadmap.published && roadmap.draftStatus?.hasUnpublishedChanges === true`
    (visible to all members including Viewers; `false` when unpublished or in Google Sheets
    mode).
  - `privateEdits` holds only when `roadmap.canEdit && (roadmap.hasScratch || hasUnsyncedLocalEdits)`
    so loss of edit access (`!canEdit`) overrides presence immediately without disturbing
    `PendingChangesStore`, `STY-181`/`STY-186` recovery or `STY-198` `atRiskSource` warnings
    (`D12`, `D15`).
  - `reconcileRoadmapChangeCues` keeps only roadmaps with at least one cue, so `.size` is
    the exact distinct count of roadmaps with unpublished draft changes or the caller's
    private edits (counting both on one roadmap once and never counting **Not published**
    alone).
- **Shared reactive hook (`apps/editor/src/features/roadmaps/hooks/use-roadmap-change-cues.ts`, `apps/editor/src/features/roadmaps/editing/use-scratch-sync.ts`)**:
  - `useUnsyncedRoadmapIds(tenantSlug: string | null)` subscribes to
    `HeldState.scratchSync.unsyncedRoadmapIdsFor(tenantSlug)` via `useSyncExternalStore`
    with a no-op subscription when `tenantSlug === null`.
  - `useRoadmapChangeCues(roadmaps)` returns `{ byId, of }` (`ReconciledRoadmapChangeCues`),
    returning `byId: undefined` in Google Sheets mode, when no API session is held
    (`heldApiSessionOf(state) === null`), or before the roadmap list has loaded (`D14`),
    and an empty `Map` on a genuinely empty list `[]`. Keeps cues visible across refresh
    failure and session expiry for the same person and tenant (`heldApiSessionOf`).
- **Confirmed server scratch list-cache patching (`apps/editor/src/features/roadmaps/hooks/roadmap-queries.ts`, `editing/scratch-sync-controller.ts`, `editing/scratch-sync-registry.ts`, `editing/held-state.ts`)**:
  - `cachedRoadmapListRevision(queryClient, tenantSlug)` reads `dataUpdateCount` (which
    real list fetches and whole-roadmap replacements increment, and `patchCachedScratchPresence`
    leaves untouched) so scratch reads (`origin: "read"`) are ignored if a newer list
    observation updated the cache while the read was in flight (`S5`, `D11`).
  - `patchCachedScratchPresence(queryClient, tenantSlug, roadmapId, hasScratch, confirmation)`
    merges only `data` via `Query.setState` on `roadmapKeysFor(tenantSlug).list()`,
    preserving `dataUpdatedAt`, `dataUpdateCount`, any active list-refresh error
    (`status: "error"`, `error`), and session-end invalidation (`isInvalidated: true`),
    enforcing `!canEdit => !hasScratch`, leaving the array untouched when unread/absent/unchanged
    (zero per-operation refetch on the common path), and on confirmed writes (`origin: "write"`)
    superseding an already in-flight list fetch (re-fetching when active; cancelling with
    `revert: true` before patching and marking stale when inactive so `fetchStatus` returns
    to `"idle"`).
  - `ScratchSyncControllerOptions.scratchPresence` (`{ readToken, confirmed }`, threaded
    through `ScratchSyncRegistryOptions` and wired in `createAppHeldState`) fires
    only after confirmed server responses (`GET …/scratch`, `PUT …/scratch`, `DELETE …/scratch`,
    `POST …/save` / `…/save-and-publish` via `saveOutcome.roadmap.hasScratch`, and
    `checkPrivateEdits` guarded against newer writes via `presenceSeq` + `!busy`) while
    `stillCurrentOrDetach` / `runGen === generation && !writeHold.isLetGo` holds — never
    optimistically before confirmation or on failed undo/discard (`D12`, `D13`).
- **API-mode `1C` card UI & i18n (`components/change-cue-definitions.ts`, `components/roadmap-card.tsx`, `roadmap-grid.tsx`, `roadmap-groups.tsx`, `assigned-roadmaps.tsx`, `pages/roadmaps-page.tsx`, `i18n/locales/{en,cy}.ts`)**:
  - `CHANGE_CUE_DEFINITIONS` (`components/change-cue-definitions.ts`) holds the canonical
    ordered icon + `ParseKeys` label pairs (`FilePenLineIcon` +
    `roadmaps.draftStatus.unpublishedChanges`, then `UserRoundPenIcon` +
    `roadmaps.privateEdits.cue`) shared with `STY-219`, driving both visual and
    `aria-describedby` order on `RoadmapCard`.
  - `RoadmapCard` drops product-stage `statusLabel` tags and Sheets `<ChangedTag>` in API
    mode (`mode === "api"`), renders reconciled `changeCues` directly (defaulting to
    `NO_CHANGE_CUES`; `useRoadmapChangeCues` returns `NO_CHANGE_CUES` in Sheets mode or
    when signed out, and never sets `privateEdits` without `canEdit`), and keeps separate
    `aria-describedby` part IDs on the single title `<Link>`.
  - `RoadmapsPage` reconciles cues once with `useRoadmapChangeCues(roadmaps)` and passes
    `changeCues.of` through `RoadmapGroups` / `AssignedRoadmaps` -> `RoadmapGrid` ->
    `RoadmapCard`.

### Scenario evidence

| Scenario | Proof                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/src/domain/roadmap/roadmap-change-cues.test.ts` (`roadmapChangeCues (STY-189 S1, S4, S5, D11–D13)`, `reconcileRoadmapChangeCues (STY-189 → STY-219)`); `apps/editor/src/features/roadmaps/components/roadmap-card-changes.test.tsx` (`drops product-stage tags in API mode while keeping Google Sheets badges and ChangedTag intact`, `shows Unpublished draft changes before Your private edits on a separate line with a single link and non-duplicative accessible description`, `shows Not published without Unpublished draft changes, and still allows Your private edits on an unpublished roadmap`); `apps/editor/src/features/roadmaps/pages/roadmaps-page-change-cues.test.tsx` (`shows 1C card cues across All and Assigned views without stage tags, keeping totals and navigation unchanged (S1, D4, D9, D10)`, `shows Unpublished draft changes to a Viewer and never Your private edits (S1, D6)`); `apps/editor/tests/e2e/full-stack/roadmap-card-cues.spec.ts` (`persists private-edit and unpublished-draft card cues across reloads against the real API (STY-189 S1, S4)`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| S3       | `apps/editor/src/styles/contrast.test.ts` (`text status-info-fg on card is at least 4.5:1` in light and dark themes); `apps/editor/src/i18n/catalogue.test.ts`; `apps/editor/src/features/roadmaps/components/roadmap-card-changes.test.tsx` (`shows Unpublished draft changes before Your private edits on a separate line with a single link and non-duplicative accessible description`, `renders natural Welsh labels for both cues without duplication (S3)`); `apps/editor/tests/e2e/api/accessibility.spec.ts` (`roadmap cards with unpublished draft changes and private edits (STY-189 S3)` in light and dark themes); `apps/editor/tests/e2e/api/roadmap-list.spec.ts` (`in Cymraeg at 375px, a card carrying both change cues wraps cleanly in All and Assigned views without scrolling sideways (STY-189 S3)`, including axe scan); `docs/GLOSSARY.md` (`Status label`, `Your private edits`, `Unpublished draft changes`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| S4       | `apps/editor/src/features/roadmaps/hooks/roadmap-queries.test.ts` (`patchCachedScratchPresence (STY-189 D12–D14)`); `apps/editor/src/features/roadmaps/editing/scratch-sync-controller.test.ts` (`reports confirmed server scratch presence on GET, PUT, undo auto-DELETE, explicit Discard and unreadable Discard only after confirmation (STY-189 D12–D13)`, `uses saved roadmap.hasScratch on confirmed Save and ignores late PUT answers after detach (STY-189 D13)`, `ignores an older checkPrivateEdits answer once a newer PUT or DELETE starts or confirms (STY-189 D12–D13)`); `apps/editor/src/features/roadmaps/editing/held-state.test.ts` (`patches the tenant's cached roadmap list on confirmed sync and discard without touching atRiskSource (STY-189 D13–D15)`); `apps/editor/src/features/roadmaps/hooks/use-roadmap-change-cues.test.tsx` (`isolates unsynced local edits by tenant and keeps privateEdits during an in-flight edit across Save (S4, D11)`); `apps/editor/src/features/roadmaps/pages/roadmaps-page-change-cues.test.tsx` (`updates card cues through createAppHeldState without refetching the list on confirmed sync and Discard (S4, D12–D14)`); list-cache patches on save/publish/rollback/unpublish held by `use-controller-save.test.tsx`, `use-publish-snapshot.test.tsx`, `use-snapshot-publication-review.test.tsx` and `use-unpublish-roadmap.test.tsx`; `apps/editor/tests/e2e/full-stack/roadmap-card-cues.spec.ts`                                                                                                                                                                                                                                                        |
| S5       | `apps/editor/src/features/roadmaps/hooks/roadmap-queries.test.ts` (`preserves an active list-refresh error while patching hasScratch (STY-189 S5, D14)`, `keeps session-end invalidation intact on a successful cached list so reconnect still refetches (STY-189 D14)`, `supersedes an already in-flight list read when scratch presence flips so an older GET cannot overwrite it (STY-189 D12–D13)`, `cancels an inactive in-flight list fetch cleanly without leaving fetchStatus stuck on fetching (STY-189 D12–D13)`, `ignores a delayed scratch read superseded by a newer list observation, while keeping confirmed writes (STY-189 S5, D11)`); `apps/editor/src/features/roadmaps/editing/held-state.test.ts` (`does not let a delayed scratch GET restore hasScratch after a newer list refresh (STY-189 S5, D11)`); `apps/editor/src/features/roadmaps/editing/scratch-sync-controller.test.ts` (`reports true for unreadable scratches until unconditional discard confirms (STY-189 D12)`, `reports confirmed scratch presence from checkPrivateEdits and ignores late answers after detach or let-go (STY-189 D12–D13)`); `apps/editor/src/features/roadmaps/hooks/use-roadmap-change-cues.test.tsx` (`keeps cues visible for the same person and tenant while the session is expired (D14)`, `distinguishes a stale synced copy from genuinely unsynced local edits on refresh and drops private edits on access loss without affecting STY-198 warnings (S5, D11–D12, D15)`); `apps/editor/src/features/roadmaps/pages/roadmaps-page-change-cues.test.tsx` (`retains the last confirmed cues beside a failed Refresh alert even when a pending scratch PUT confirms, and through session expiry (S5, D14)`) |
