# STY-217: Save and publish atomically from the dialog or split button

- **Status**: Done
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-187 (hard), STY-228 (hard), [Pass 1 design](../../../analysis/scratch-and-draft-save-ux-analysis.md#settled-design) (settled)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-012, ADR-015 §Editing, §History,
  §Publication; ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — atomic confirmation, keyboard transitions and responsive split controls
- **Delivered**: _(PR link in merge history)_

## Summary

Authorised publishers can save and publish together from the draft
dialog, the foot bar's split button or the first-publication warning.
Preserve the note and date, make the effect on co-lead changes explicit
and keep Save to shared draft primary. Reuse STY-228's header.

## Acceptance criteria

### S1: A clearly distinguished secondary "Save and publish" shortcut publishes atomically (split from `STY-187` S3, owner 2026-12-16, grilling R1 #8a)

**Given** an editor holding `roadmap.canPublish` with scratch edits on a published or
unpublished roadmap in API mode
**When** they choose the secondary "Save and publish" shortcut (with optional note and
"Mark as updated today") and confirm
**Then** the confirmation states unmistakably that saving and publishing will merge their
scratch with the current shared draft (including any non-overlapping co-lead edits saved
in the meantime) and make the resulting shared draft the published version on the public
site, and confirming calls `POST …/save-and-publish` atomically
**And** a member without `roadmap.canPublish` sees no "Save and publish" shortcut, and
an unpublished roadmap's primary save still saves to the shared draft without publishing

### S3: Reusable `SplitButton`, two-row phone foot bar, Welsh, contrast and Sheets-mode isolation hold (owner 2026-12-16, `STY-187` grilling R1 #7a, #8a; R2 #1a)

**Given** desktop (1280 px) and phone (375 px) viewports, light and dark themes, English
(`en`) and Welsh (`cy`) locales, and Google Sheets mode
**When** the API-mode foot bar (`SplitButton`), `2A2` dialog and `3A` header status cue
are rendered and exercised in component, contrast and full-stack E2E tests
**Then** `SplitButton` renders an unbroken bottom bar, divider and keyboard focus on both
halves (collapsing to a plain `Button` without `role="group"` when `menu` is omitted),
the API-mode phone bar stacks cleanly with Welsh `"Cadw i'r drafft a rennir"` + `▾` +
`"Gwaredu"`, `3A1`/`3A2` pass WCAG 2.2 AA contrast in both themes with zero axe
violations, and Google Sheets mode stays completely unchanged

## Decisions

- **D1** (owner, 2026-12-16, `STY-187` grilling R1 #8a, after consulting Opus; refined in
  PR review): split `STY-187` S3 (`2A2`/`2B1` atomic `Save and publish`) and S4 (`3A`
  header draft status cue) verbatim into this story so `STY-187` and `STY-217` each fit
  one delivery context window and full-diff review (`~1,600–2,100` lines each), with
  `STY-187` providing immediate post-save `2C2` `Publish now…` and `NotPublishedNotice`
  publishing before this story adds the direct `Save and publish` shortcuts and persistent
  `3A` header cue (leaving standalone `"Publish latest"` after `2C2` clears to `STY-218`
  per `STY-187` D3/D4/D12).
- **D2** (owner, 2026-12-16, `STY-187` grilling R1 #5a, #6a & R2 #2a, after consulting
  Opus): extend `STY-187`'s `SaveDraftDialog` (`Dialog` + `DialogForm`) with in-place Step
  2 `2A2` (`Save and publish <Title>?`, warning that the published version includes the
  current shared draft and any non-overlapping co-lead edits saved meanwhile, preserving the
  editable inline note, counter, tenant hint and `Mark as updated today`). Move focus to
  Step 2's title when transitioning from `2A1` (updating the dialog's accessible name);
  show `Back` (returning focus to `Save and publish…`) **only** when entered from `2A1`,
  omitting `Back` when opened directly from `2B1`'s `▾` menu or `NotPublishedNotice`; let
  Escape close the whole dialog. In `NotPublishedNotice`'s standalone publish warning when
  private edits exist, **replace** `STY-187`'s `"Save to shared draft first…"` with
  `"Save and publish instead…"` opening `2A2` directly (never showing three actions). A
  `409 roadmap.conflict` on `POST …/save-and-publish` routes to `ConflictReviewDialog`
  (`2C3`, keeping note & date tick, always reopening `2A1`), and `409
scratch.version_conflict` follows `STY-187` D11 (first-attempt → `1A3`, replay →
  `unconfirmed` `WriteHold` with scratch check). On success, show `2B4`'s confirmation
  notice (`"Changes saved and published. The public site shows them after its next
update."`, 8 s dwell).
- **D3** (owner, 2026-12-16, `STY-187` grilling R1 #7a & R2 #1a, after consulting Opus):
  install upstream shadcn `button-group` (`pnpm dlx shadcn add button-group --cwd
apps/editor` → `components/ui/button-group.tsx` + `separator.tsx`, adapted to DHCW
  tokens/2 px `shadow-control` bar and seam styling inside `button-group.tsx`, dropping
  unused `ButtonGroupText` for `knip`; keep `SegmentedSwitch` on `Button join` because its
  holder `span` blocks direct-child selectors, documenting both in `button-group.tsx`'s
  header and tracking the overlap in
  [CHO-112](../../chores/CHO-112-reconcile-button-group-and-button-join-in-editor.md)). Build
  one reusable, copy-free `SplitButton` composite in
  `apps/editor/src/components/layout/split-button.tsx` (`menu?: ReactNode` of
  `DropdownMenuItem`s, `side="top"` configurable, caller-supplied `menuLabel`/`groupLabel`,
  single `disabled`/`focusableWhenDisabled` driving both halves, collapsing to a plain
  `Button` with no `role="group"` wrapper when `menu` is omitted — e.g. `!canPublish`).
  Capture before/after screenshots verifying the unbroken bottom bar across both halves
  and separator, keyboard focus on each half, and disabled state.
- **D4** (owner, 2026-12-16, `STY-187` grilling R1 #7a & R2 #1a, after consulting Opus):
  build a separate API-mode foot-bar component (leaving Sheets' `PendingBar` untouched)
  that stacks count + sync status above the action buttons below `sm` — a deliberate
  API-mode amendment to `STY-060` D3 ("one row at every width") so full English and Welsh
  `"Save to shared draft"` / `"Cadw i'r drafft a rennir"` + `▾` + `"Discard"` /
  `"Gwaredu"` fits at 375 px without crowding. Hold the `▾` caret `aria-disabled` under
  the exact same conditions as `Save to shared draft` (`1A2`, `1A3`, `1A6`, saving in
  flight, unresolved `2B3` conflicts) and omit it completely when `!canPublish || !canEdit`.
- **D5** (owner, 2026-12-16, `STY-187` D4 & grilling R1 #7a, R2 #1a, after consulting
  Opus): render Design `3A` in one unified slot directly under `Assigned leads` inside
  `RoadmapHeader`'s `detailsBlock` (`LEFT_OUT` when stuck) in API mode only — `3A1` quiet
  green inline line (`Published · <date> · No unpublished draft changes.`, using
  `formatDateAndTime(Date.parse(publication.publishedAt), t).date`), `3A2`/`3A3` calm blue
  left-bordered info strip (`border-l-4 border-status-info-border bg-status-info-bg
text-status-info-fg`, with a right-hand `action` slot reserved for `STY-188` Pass 2
  buttons), and `3A4` shipped `NotPublishedNotice` when `publication === null`. Render
  `3A1` and `3A2` without `role="status"` live regions (matching `NotPublishedNotice` so
  page loads never double-announce while `2C2`/`2B4` announce writes), keep zero edit or
  publish clutter for Viewers and unassigned leads, and add
  `["status-success-fg", "background"]` to `apps/editor/src/styles/contrast.test.ts` (zero
  new colour tokens).
- **D6** (owner, 2026-12-16, `STY-188` R1 #1a, #8a): D5's action slot takes
  **Snapshots** and **View published version** in `STY-188`, then **Publish latest**
  in `STY-218`. At that point first publication also opens the saved page, replacing
  D2's direct notice dialog. Keep the atomic shortcuts on the draft.
- **D7** (owner, 2026-12-16, sizing approval): [STY-228](STY-228-show-draft-and-publication-status-in-the-header.md)
  takes S2 and D5's header and contrast work. Share S3 by surface and
  complete it here with S1 and D2–D4, including the atomic port/controller
  method, all entry points, both languages and full-stack proof.
  This supersedes D1's sizing assumption.
- **D8** (owner, 2026-12-16, sizing approval): D6's header actions arrive in
  STY-229 (View published version), STY-188 (Snapshots) and STY-218
  (Publish latest and first-publication review). CHO-112 stays separate.
- **D9** (owner, 2026-12-30, STY-311 D1): retire the combined action in
  API mode, including the split button and save dialog prompt. Keep review
  of the confirmed save available from the banner.

## Starting point

- Audited at `d289adfe` (2026-12-16):
  - `apps/editor/src/components/ui/button.tsx:29` already skips the active press offset on
    `aria-haspopup` (`active:not-aria-[haspopup]:translate-y-px`), and
    `apps/editor/build/primitive-restyle-lint.ts` forbids border/padding/size overrides on
    `components/ui/*` primitives from outside `components/ui/`, so all split-seam and
    `shadow-control` continuity styling belongs in `components/ui/button-group.tsx`.
  - `apps/editor/src/features/roadmaps/components/roadmap-header.tsx:271-289` renders
    `NotPublishedNotice` inside `detailsBlock` directly under `{access}` (`AssignedLeads`);
    replacing that conditional in API mode with the unified `3A` status component keeps
    sticky-header `LEFT_OUT` and Sheets mode untouched.
  - `apps/editor/src/styles/contrast.test.ts:15-57` already tests
    `["status-info-fg", "status-info-bg"]` in both themes; adding
    `["status-success-fg", "background"]` (`#004c23` on `#ffffff` light, `#cce5d8` on
    `#0e1b2f` dark) covers `3A1` with zero new tokens.
  - `apps/editor/src/features/roadmaps/write-hold/write-hold-store.ts:11-24`: reuse
    `HeldWrite` `"published"` when `POST …/save-and-publish` enters `WriteHold`
    (`STY-187` D7).

## Out of scope

- Decoupled `Save to shared draft` (`2A1`), `2C2` `Publish now…`, standalone publish
  confirmation and shared-draft conflict review (`STY-187`).
- Pass 2 header actions (`View published version`, `Snapshots`, `Publish latest`),
  snapshot list and read-only snapshot viewing (`STY-229`, `STY-188`, `STY-218`).
- Roadmap list (`RoadmapCard`) and sidebar (`RoadmapNavigation`) draft and scratch cues
  (`STY-189` and `STY-219` respectively).
- Reconciling `ButtonGroup` with `SegmentedSwitch`'s `Button join` axis (`CHO-112`).

## Delivery

### Departures

- **S2 / D5 already landed in `STY-228`** (owner, D7): delivered S1 and completed S3
  (D2–D4, D7–D8), reusing `STY-228`'s `3A` header slot and `useControllerSave`'s
  authoritative list cache patch so atomic `Save and publish` updates the header to `3A1`
  immediately.
- **Controller `canPublish` enforcement, `409 roadmap.snapshot_unreadable`, `403` handling and incomplete-publication recovery**
  (agent, security & correctness hardening): gated `mode: "save-and-publish"` on
  `roadmap.canPublish` in `blockedSaveOutcome`, `ScratchSyncController`, and `usePublish`
  so non-publishers fail closed with zero HTTP calls; added `{ status: "snapshot-unreadable" }`
  to `SaveScratchOutcome` and mapped `409 roadmap.snapshot_unreadable` in
  `ApiRoadmapScratchRepository.#postSave` (preserving private edits without entering `1A6`);
  returned `{ status: "unconfirmed" }` from `#postSave` on a replayed `403` after a lost
  answer (so `WriteHold` Refresh checks whether the first send landed) while keeping
  `ScratchSyncController` `"synced"` on a first-send `403` from `POST …/save-and-publish`
  so publish-only revocation shows a targeted failure alert while retaining private edits
  (full edit-access loss still enters `1A4` via `syncAccess`); derived the `WriteHold`
  label directly from `mode` in `useControllerSave` so unconfirmed `save-and-publish` on
  an unpublished roadmap holds `"published"`; and when `save-and-publish` recovers an
  earlier uncertain `save-draft` (`already-saved`), explicitly warned that nothing was
  published yet (`kind: "saved-not-published"`, refining `STY-187` D9 so `Publish now…` is
  pinned from the verified fresh read-back only after explicit `Save and publish` consent,
  while `save-draft` recovery keeps `STY-187` D9's fail-closed withholding).
- **Retired temporary `usePublishedState` API-mode `publishWithChanges` bridge** (agent,
  structural cleanup): now that `usePublish` owns both `"save-draft"` and atomic
  `"save-and-publish"` via `useControllerSave`, removed the superseded API-mode
  `publishWithChanges` branch from `usePublishedState`, the dead `target` override from
  `useSetRoadmapPublished`, and unused `beforeReadBack`, `writeLabel`,
  `removeStoreOnNotFound` and `public` plumbing from `useControllerSave`, keeping Google
  Sheets Publish/Unpublish and API-mode Unpublish (including active-save `pending`
  coordination) intact.
- **Non-text contrast pair for primary split-button seam** (agent, ADR-010): added
  `>= 3:1` assertions for `--header-border` on `primary` and `primary-hover` in both
  light and dark themes to `apps/editor/src/styles/contrast.test.ts` (zero new tokens).

### Contract for dependents

- **`ButtonGroup` & `ButtonGroupSeparator`** (`apps/editor/src/components/ui/button-group.tsx`,
  `separator.tsx`): upstream shadcn primitives adapted to DHCW tokens, 1 px split-seam
  (`variant="default"` uses `--header-border` capped with `border-primary`; `variant="secondary"`
  uses `--input`), unbroken 2 px `shadow-control` / `shadow-control-edge` bottom bar, and
  `disabled` (`data-disabled`) opacity/shadow removal. Unused `ButtonGroupText` is omitted.
  `SegmentedSwitch` stays on `Button join` (`CHO-112`).
- **`SplitButton`** (`apps/editor/src/components/layout/split-button.tsx`): reusable,
  copy-free composite accepting `menu?: ReactNode` (`DropdownMenuItem`s), `groupLabel`,
  `menuLabel`, `variant`, `size`, `phone` (primary half only so both halves stay identically
  tall), `side` (default `"top"`), `align`, `disabled`, `focusableWhenDisabled`,
  `menuTriggerRef` and `onMenuOpenChangeComplete`. Collapses to a plain `<Button>` with no
  `role="group"` wrapper when `menu` is omitted/null/false. Closes an open menu when
  `disabled` flips `true`.
- **`PrivateEditsBar` & untouched `PendingBar`** (`apps/editor/src/features/roadmaps/editing/private-edits-bar.tsx`,
  `pending-bar.tsx`): API mode renders `PrivateEditsBar` (two-row layout below `sm` with
  `SplitButton` and `useMenuChoice` hand-off); Google Sheets mode renders single-row
  `PendingBar` (`action: "publish" | "save"`), completely isolated from API-mode concerns.
- **`SaveDraftDialog` (`2A1` + in-place Step 2 `2A2`)** (`apps/editor/src/features/roadmaps/editing/save-draft-dialog.tsx`):
  takes `step: SaveDraftStep` (`"draft" | "publish"`), `enteredFromDraft`, `title`,
  `canPublish`, `noItems`, `onStepChange` and `onConfirm(step)`. Moves focus to Step 2's
  `DialogTitle` (`tabIndex={-1}`, `focus-visible:focus-ring` in `dialog.tsx`) on `2A1` →
  `2A2`, renders `Back` (returning focus to `"Save and publish…"`) only when
  `enteredFromDraft`, preserves `useDraftSaveInputs` (`note`, `markUpdated`) across steps
  and conflicts, and closes whole dialog on Escape. `PublishSnapshotDialog` offers
  `"Save and publish instead…"` (`canSaveAndPublishInstead`, `onSaveAndPublishInstead`)
  opening `2A2` directly without `Back`.
- **Atomic `usePublish` & `PublishNotice`** (`use-publish.ts`, `use-controller-save.ts`,
  `pending-changes-store.ts`, `publish-outcome-notice.tsx`): `usePublish` accepts
  `(today?, note?, mode = "save-draft")`; `PublishNotice` adds `savedAndPublished?: true`
  on `"published"` (`2B4`, 8 s dwell, zero `Publish now…`) and `"failed"`,
  `kind: "saved-not-published"` (persistent warning alert with `Publish now…` when
  `save-and-publish` recovers an earlier `save-draft`), and `kind: "snapshot-unreadable"`.
  `roadmapFootTone` maps `"snapshot-unreadable"` to `"destructive"` and
  `"saved-not-published"` to `"warning"`.
- **i18n keys** (`apps/editor/src/i18n/locales/{en,cy}.ts`): `roadmaps.draftSave.splitButton.*`,
  `roadmaps.draftSave.saveAndPublish.*` and `roadmaps.publishSnapshot.saveAndPublishInstead`
  (replacing `saveDraftFirst`; zero user-facing `"scratch"`).

### Scenario evidence

- **S1 — Secondary atomic "Save and publish" shortcut, warning, `canPublish` gating & conflict/replay safety**:
  - Proven test-first (observed red check, then green) in
    `api-roadmap-scratch-repository.test.ts` (`409 roadmap.snapshot_unreadable`, replayed
    `403` returning `unconfirmed`), `scratch-sync-policy.test.ts` (`blockedSaveOutcome`
    `!canPublish` guard, `roadmapFootTone`), `scratch-sync-controller.test.ts` (`!canPublish`
    zero-HTTP block, `snapshot-unreadable`, first-send publish-only `403` preserving
    synced scratch), `use-controller-save.test.tsx` (`WriteHold` `"published"` on
    unpublished `unconfirmed`, `snapshot-unreadable`, publish-only vs full `403`,
    `already-saved` returning refreshed `roadmap`), and `use-publish.test.tsx` (atomic
    `POST …/save-and-publish`, immediate `3A1` cache patch, `2B4` notice, `!canPublish`
    fail-closed, `WriteHold` `"published"`, and incomplete-publication warning +
    `Publish now…` when recovering an earlier `502` `save-draft`).
  - Proven in `save-draft-dialog.test.tsx`, `publish-outcome-notice.test.tsx`,
    `roadmap-detail-page-draft-save.test.tsx`, and full-stack Playwright
    `saving-and-publishing-roadmap.spec.ts` (all three entry points `2A1` → `2A2`, `2B1`
    `▾` → `2A2`, `NotPublishedNotice` `"Save and publish instead…"` → `2A2`; co-lead
    non-overlapping merge & `409 roadmap.conflict` → `2C3` → `2A1` preserving note & date
    tick; `Idempotency-Key` lost-answer replay; `!canPublish` zero controls and
    unpublished primary `Save to shared draft` staying unpublished).
- **S3 — Reusable `SplitButton`, two-row phone foot bar, Welsh, contrast & Sheets-mode isolation**:
  - Proven in `button-group.test.tsx`, `split-button.test.tsx`, `private-edits-bar.test.tsx`,
    `catalogue.test.ts` (EN/CY parity, 6 Welsh plurals, WCAG 2.5.3 foot-bar labels),
    `contrast.test.ts` (`--header-border` on `primary`/`primary-hover`, `3A1`/`3A2` in both
    themes), `saving-and-publishing-roadmap.spec.ts` (light & dark axe on `2A1`/`2A2`, 375 px
    Welsh `SplitButton` + `2A2` zero horizontal overflow), and before/after screenshots across
    desktop (1280 px) and phone (375 px), light and dark themes, English and Welsh.
