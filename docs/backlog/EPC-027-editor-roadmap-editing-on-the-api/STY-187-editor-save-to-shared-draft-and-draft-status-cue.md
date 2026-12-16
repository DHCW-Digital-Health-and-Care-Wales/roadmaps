# STY-187: Editor Save to shared draft, optional note, conflict review and `Publish now…`

- **Status**: Proposed — grilled 2026-12-16; Save to shared draft, note, conflict review,
  `Publish now…` and standalone publish; `Save and publish` and `3A` split to `STY-217`
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-184 (hard), STY-185 (hard), STY-186 (hard),
  [scratch-and-draft-save-ux-analysis](../../analysis/scratch-and-draft-save-ux-analysis.md)
  (UX prototype prerequisite)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-012, ADR-015 §Editing, §History,
  §Publication; ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — separates the editing/publishing state machine cleanly in
  API mode while keeping Sheets mode, three-way conflict review and lost-answer replay intact
- **Delivered**: _(PR link in merge history)_

## Summary

Separates promoting private edits into the shared draft from publishing to the public
site in API mode. Saving private edits becomes the primary edit action — calling
`POST …/save` without `republishIfPublished` (creating a new immutable snapshot without
changing what public readers see), resolving pending private tags via `POST /tags`,
supporting an optional 1,000-character save note, "Mark as updated today", co-lead
three-way conflict review and a post-save `Publish now…` follow-on — alongside aligning
`NotPublishedNotice`'s standalone `"Publish roadmap"` so nothing writes the scratch
outside `STY-186`'s controller. Secondary atomic `Save and publish` (`2A2`/`2B1`) and
the `3A` header status cue split into `STY-217`.

## Scope

Optional nested `draftStatus` on `Roadmap` (`domain/roadmap/roadmap.ts`) and
`NOTE_MAX_LENGTH = 1000` (`domain/roadmap/field-length.ts`), API-mode drafting port &
single-writer controller extensions (`saveDraft`, `publishSnapshot` returning the fresh
`Roadmap`, retiring `STY-185` D9's `#snapshots` map and extending `sendReplayingOnce` to
distinguish replay refusals) under `apps/editor/src/domain/` and
`apps/editor/src/infrastructure/roadmaps-api/` (leaving Sheets-shared `RoadmapRepository`
untouched), `PublishAction` `"draft"` and `HeldWrite` `"draft"`, API-mode
`SaveDraftDialog` (`2A1` on `Dialog` + `DialogForm`), live-cache-aware non-dwelling `2C2`
`Publish now…` notice, dedicated API-mode standalone `PublishSnapshotDialog` / hook
(shared by `2C2` and `NotPublishedNotice` / stuck `More`), `2B3`/`2A4`/`2C3` shared-draft
conflict review, `ItemDialog`/`RemovalDialog` D5 copy, English and Welsh copy (`en.ts`,
`cy.ts`), `docs/GLOSSARY.md` updates, and unit, component plus full-stack E2E tests.
Google Sheets mode stays unchanged. Secondary atomic `Save and publish` (`2A2`/`2B1`) and
the `3A` header draft status cue live in `STY-217`; snapshot list, read-only snapshot
viewing and choosing any snapshot to publish live in `STY-188` and `STY-218`.

## Acceptance criteria

### S1: Saving to the shared draft never auto-publishes a published roadmap in API mode

**Given** a published roadmap in API mode with private scratch edits by an assigned
Product Lead or Tenant Admin (including any newly typed tag names held privately in the
scratch)
**When** they choose the primary "Save to shared draft" action, optionally enter a short
save note and optionally tick "Mark as updated today", and confirm
**Then** the editor ensures the scratch is synced (resolving any pending typed tag names
via `POST /tags` first), calls `POST …/save` with `republishIfPublished: false` and the
optional `note` (replaying once on a lost answer under the same `Idempotency-Key`)
**And** the edits become part of the shared draft (visible to co-leads, Admins and
Viewers, creating a new snapshot), the caller's scratch is cleared, and the active
publication served on the public site remains unchanged at its earlier snapshot

### S2: Co-lead three-way merge and conflict review keep working on Save to shared draft

**Given** Lead A and Lead B both viewing the same roadmap in API mode, where Lead A saves
edits to the shared draft first
**When** Lead B saves non-overlapping edits (or edits overlapping Lead A's fields) to the
shared draft
**Then** non-overlapping edits merge cleanly into the shared draft in one save
**And** overlapping edits return `409 roadmap.conflict` and open `ConflictReviewDialog`
("Keep mine" / "Use theirs") framed in shared-draft terms rather than Sheets-publish
terms, with unlisted/retired tag or choice refusals (`not-listed`) keeping edits intact

### S3: A clearly distinguished secondary "Save and publish" shortcut publishes atomically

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

### S4: `RoadmapDetailPage` shows a calm, unmistakable draft-vs-published status cue for all roles

**Given** a roadmap in API mode that is unpublished, published and up to date with its
shared draft, or published with unpublished shared-draft changes ahead of the published
version
**When** an assigned Product Lead, Tenant Admin, unassigned Product Lead or Viewer opens
`RoadmapDetailPage`
**Then** the header shows calmly and unambiguously whether they are reading an unpublished
roadmap, a published roadmap matching the published version, or a shared draft ahead of
the published version (`viewer.md` V3), with no disabled edit clutter for read-only roles
**And** after a Product Lead saves to the shared draft on a published roadmap, the status
cue updates immediately to reflect unpublished draft changes waiting to be published

### S5: Sheets mode stays unchanged, and error, access-loss, Welsh and glossary states hold

**Given** Google Sheets mode, network/API failure, expired session (`401`), mid-edit
`403` access loss (`STY-181`), Welsh (`cy`) locale and desktop/phone viewports
**When** exercised in unit, component and full-stack E2E tests
**Then** Google Sheets mode keeps its exact existing "Publish changes" / "Save changes"
behaviour, API-mode failures preserve the scratch and manage focus accessibly with zero
axe violations and complete English/Welsh copy, and `docs/GLOSSARY.md` reflects the
settled `Draft` / `Save` / `Publish` terminology

### S6: Post-save `Publish now…` and standalone `"Publish roadmap"` pin the saved snapshot without writing the scratch (owner 2026-12-16, grilling R1 #3a, #4a; R2 #2a)

**Given** an authorised publisher (`roadmap.canPublish`) in API mode who either just saved
private edits to the shared draft (published or unpublished roadmap) or clicks `"Publish
roadmap"` in `NotPublishedNotice` / stuck `More` on an unpublished roadmap
**When** they use the post-save `2C2` `Publish now…` action or `"Publish roadmap"`
**Then** `2C2` stays visible without an 8-second auto-dismiss while `Publish now…` is
offered (clearing on Dismiss, publish completion, starting a new private edit, leaving
the page, or when live cache shows that snapshot already published), and confirming calls
`POST …/publish` with `{ snapshotId, expectedPublishedSnapshotId }` pinned from the
confirmed state (never modifying `last_updated` or writing `PUT …/scratch`, and handling
`409 roadmap.publication_conflict` by refreshing the roadmap and showing an info notice)
**And** when clicking `"Publish roadmap"` with private edits held, the dialog warns that
private edits stay private and are not included, keeping `"Publish roadmap"` primary and
offering secondary `"Save to shared draft first…"` (opening `2A1` with Cancel returning
focus to the trigger; replaced by `"Save and publish instead…"` in `STY-217`), while
members without `roadmap.canPublish` see neither `Publish now…` nor `"Publish roadmap"`

## Decisions

- **D1** (owner, 2026-12-12, drafting and publishing planning R1 #1a, #3a, #5a, #6a; R2
  #1a, #4a, #6a; R3 #1a): make "Save to shared draft" (`republishIfPublished: false`,
  automatically creating a snapshot with optional `note` and "Mark as updated today") the
  primary edit action in API mode, keep a clearly distinguished secondary "Save and
  publish" shortcut (`POST …/save-and-publish`), show a clear draft-vs-published status
  cue on `RoadmapDetailPage` for all roles, leave Google Sheets mode untouched, and update
  `docs/GLOSSARY.md` as `scratch-and-draft-save-ux-analysis` and this story settle.
- **D2** (owner, 2026-12-13, `STY-183` grilling R2 #5a, after consulting Opus): Save and
  Save-and-publish resolve active `payload.newTags` entries via `POST /tags` with their
  pending UUIDv7 before calling `POST …/save` (swapping IDs in `tagIds` and re-PUTting the
  scratch only when `POST /tags` matched an existing tag), matching `STY-186` D2.
- **D3** (owner, 2026-12-14, `scratch-and-draft-save-ux-analysis` scope grilling #1a,
  #3a, #4a, #5a, #6a, #7a): settles Q2 and narrows prototype scope → (1) UI copy speaks
  plain English ("private edits", "saved privately") rather than "scratch", keeping
  **Scratch** as the internal domain/API glossary term (`docs/GLOSSARY.md`); (2) the
  optional save `note` is an always-visible inline field inside the Save (and Save and
  publish) confirmation dialog with a visible 1,000-character limit/counter and a one-line
  hint that every member of the organisation (including Viewers) sees it in version
  history (Q2a); (3) `scratch-and-draft-save-ux-analysis` explores three interaction
  models for the secondary "Save and publish" shortcut while keeping the foot bar's
  primary action strictly Save to shared draft; and (4) Pass 1 draws `STY-187`'s
  draft-vs-published header status states only, reserving clean structural room for Pass 2
  (`STY-188`) to add "View published version" / "Snapshots" / "Publish latest".
- **D4** (owner, 2026-12-14, `scratch-and-draft-save-ux-analysis` design selection #4a
  hybrid, #5a, #6a): settles Q1 → (1) **Journey 2 (Save to shared draft & secondary
  Save-and-publish)** combines Design `2A` with three add-ons from `2B` and `2C`:
  keep `2A1`'s `Save to shared draft?` dialog (with `What changes`, editable inline
  optional note + `1,000`-char counter + tenant-visibility hint, `Mark as updated today`,
  primary `Save to shared draft`, and — below a divider for `canPublish` only —
  `Save and publish…` transitioning in-place to Step 2 `2A2`); pair `Save to shared draft`
  on `PinnedFoot` with `2B1`'s split-button caret `▾` (`canPublish` only) whose
  `Save and publish…` menu option jumps straight to `2A2`'s Step 2 confirmation (atomic
  `POST …/save-and-publish`, warning that the published version includes the current shared
  draft and any non-overlapping co-lead edits saved meanwhile, preserving the editable
  inline note and `Mark as updated today`); when the user saves to the shared draft only,
  show `2C2`'s post-save confirmation notice with a secondary `Publish now…` button
  (`canPublish` only) opening a snapshot-pinned publish confirmation calling
  `POST …/publish` (`{ snapshotId, expectedPublishedSnapshotId, note? }`, handling
  `409 roadmap.publication_conflict` per `STY-185` D3/D8); and on actual overlapping
  conflicts (`409 roadmap.conflict` — non-overlapping co-lead edits merge automatically on
  Save or load on Refresh), show `2B3`'s foot-bar warning notice (`"Someone else saved
changes to the shared draft — Review the changes"`) holding Save until resolved in
  `ConflictReviewDialog` (`2A4`/`2C3`, preserving note and date choice). (2) **Journey 3
  (Header status cue)**: Design `3A` (unified quiet status slot under `Assigned leads` —
  quiet green inline line when published & up to date, calm blue info strip when
  unpublished shared-draft changes exist, and shipped `NotPublishedNotice` when not
  published, reserving Pass 2 `STY-188` headroom). (3) **Interim sidebar wording**: keep
  shipped sidebar text (`"1 roadmap has unpublished changes"`) briefly while `STY-187`
  ships ahead of `STY-189` in Pass 3.
- **D5** (owner, 2026-12-16, `STY-186` grilling R1 #5a &
  `scratch-and-draft-save-ux-analysis`): align API-mode secondary dialog copy when Save
  decouples from Publish (held unchanged in `STY-186` D9 while `republishIfPublished: true`
  remains) — `ItemDialog` (`addItem.note`: _"It stays private until you save to the shared
  draft."_) and `RemovalDialog` (`removal.when`: _"It leaves the shared draft when you
  save."_, keeping _"Move to Not doing"_ offered first), leaving Google Sheets mode
  unchanged.
- **D6** (owner, 2026-12-16, grilling R1 #1a, after consulting Opus): settles Q3 and
  refines S1 (and D1) → omit `republishIfPublished` from editor `POST …/save` calls
  (relying on the API default `False` so removing it later never causes `422
extra_forbidden` under `ApiRequestModel`), keep `STY-187` strictly editor-side (`EPC-027`,
  zero API/OpenAPI churn), and file
  [CHO-111](../chores/CHO-111-remove-unused-republish-if-published-from-save-api.md)
  (`Proposed`) to remove `republishIfPublished` and `PublishMode.IF_PUBLISHED` from the
  API in a release after `STY-187` deploys.
- **D7** (owner, 2026-12-16, grilling R1 #2a, after consulting Opus): add one optional
  nested field on `Roadmap` (`draftStatus?: { latestSnapshotId: string; publication: {
snapshotId: string; publishedAt: string } | null; hasUnpublishedChanges: boolean }`,
  deriving `published = publication !== null` in `ApiRoadmapRepository`, omitted in Sheets
  mode, retiring `STY-185` D9's private `#snapshots` map), extend `STY-186`'s API-mode
  scratch/drafting port & single-writer controller with `saveDraft` and `publishSnapshot`
  returning the fresh `Roadmap` (leaving Sheets-shared `RoadmapRepository` untouched), add
  `"draft"` to `PublishAction` for API-mode catalogue keys (keeping `RoadmapCard` on
  `publishAction(roadmap)` until `STY-189`), and add a `HeldWrite` entry for draft
  saves (reusing `"published"` for publish and save-and-publish).
- **D8** (owner, 2026-12-16, grilling R1 #3a & R2 #2a, after consulting Opus): add S6 →
  implement API-mode standalone publishing through its own hook/dialog on the drafting port
  (never branching Sheets-shared `usePublishedState`). `"Publish roadmap"` in
  `NotPublishedNotice` / stuck `More` always calls standalone `POST …/publish`
  (`{ snapshotId: latestSnapshotId, expectedPublishedSnapshotId: null }`) with no `"Mark as
updated today"` checkbox (`0011_publications.sql`, closing the rogue `PUT …/scratch` race
  outside `STY-186`'s controller; also recorded in `STY-186` D16). With private edits held,
  warn that they stay private, keep `"Publish roadmap"` primary and offer secondary `"Save
to shared draft first…"` (opening `2A1` without carrying publish intent; Cancel returns
  focus to `NotPublishedNotice`'s trigger; covered in full-stack E2E; replaced by `"Save
and publish instead…"` in `STY-217`). `More` on a published roadmap keeps `"Unpublish
roadmap"` only until `STY-188`.
- **D9** (owner, 2026-12-16, grilling R1 #4a, after consulting Opus; refined in PR review):
  refines `2C2` (S6) → show `Publish now…` (`canPublish` only, absent — never disabled —
  without it) after saving on both published and unpublished roadmaps whenever the save
  was **not** answered by a lost-answer replay (`replayed === false` from D11, because
  `_replayed` returns `roadmap_now(...)` whose `latestSnapshot.id` can belong to a
  co-lead's later save; held by an adapter/controller test where a replay answers with a
  newer `latestSnapshot.id`) AND live cached `publication?.snapshotId !== savedSnapshotId`
  (covering saves that converge against an unpublished co-lead save — held by a
  controller/component test — and omitting `Publish now…` once that snapshot is already
  published). Pin `{ snapshotId, expectedPublishedSnapshotId }` from the `POST …/save`
  response (never refreshing `expectedPublishedSnapshotId` from cache, preserving `STY-185`
  D8's conflict guard). Disable 8 s `useNoticeDwell` while `Publish now…` is shown
  (clearing on Dismiss, publish completion, starting a new private edit, leaving the page,
  or any `STY-186` D15 controller reset/let-go; non-actionable confirmations keep 8 s
  dwell). Reuse the standalone publish confirmation (roadmap title, neutral timing,
  zero-public-items warning if applicable, always disclosing that publishing makes the
  shared draft at that version public including any co-lead changes merged or saved
  meanwhile, clarifying it publishes _that saved version_ rather than the newer shared
  draft if cached `latestSnapshotId` moved ahead, no duplicate note or date box, handling
  `409 roadmap.publication_conflict` via refresh + info notice).
- **D10** (owner, 2026-12-16, grilling R1 #5a, after consulting Opus; refined in PR review):
  build API-mode `SaveDraftDialog` on `Dialog` + `DialogForm` (`disablePointerDismissal`,
  scrollable `DialogBody`). Add `NOTE_MAX_LENGTH = 1000` in `field-length.ts`, validate
  with `tooLong(note, NOTE_MAX_LENGTH)` (trimmed code points, no HTML `maxLength` clip,
  blank-only normalised to omitted/`null`), link the `N / 1,000 characters` counter via
  `aria-describedby` (non-live; polite announcement + inline `FieldError` blocking submit
  only when over `1,000`), and name the tenant in the audience hint via
  `useWorkspaceTenant()` (`<ContentText>`, generic fallback). Keep `note` and `markUpdated`
  strictly in memory (never in `PUT …/scratch`, logs or error `params`, verified in E2E),
  preserved across conflicts, failures, `not-listed` and voluntary Cancel (deliberate
  API-mode departure from Sheets' reset-on-Cancel), and cleared on save success, when an
  `unconfirmed` save's post-Refresh `GET …/scratch` confirms the save landed (scratch
  absent or reconciled to zero edits), on Discard, on leaving the roadmap, or on any
  `STY-186` D15 controller reset/let-go so no note crosses a session or attaches to a
  later save. From `ConflictReviewDialog` (`2C3`), `Save to shared draft` always reopens
  `2A1` pre-filled.
- **D11** (owner, 2026-12-16, grilling R1 #6a, after consulting Opus; refined in PR review):
  retire `ApiRoadmapRepository.#saveScratch`'s blind `PUT`-and-retry loop on `409
scratch.version_conflict`. Extend `sendReplayingOnce` so callers distinguish first-attempt
  answers and refusals from replay answers and refusals (D9 withholds pinned
  `Publish now…` when a save was answered by a replay): first-attempt `409
scratch.version_conflict` closes the Save dialog and enters `STY-186`'s `1A3` stale-tab
  recovery (`GET …/scratch` + `Load latest`); replay `409 scratch.version_conflict` (after
  a lost network answer, e.g. a converged save whose scratch was deleted per `STY-148`)
  settles as `unconfirmed` (`WriteHold` Refresh), running `STY-186` D12's `GET …/scratch`
  adopt-or-`1A3` check **only** once the hold's Refresh completes and `!scope.letGo()`
  (never firing after `WriteHoldStore.discardAll()` / `discardTenant()` settles a held
  promise on `person-mismatch` or `tenant-removed`, held by a controller let-go test so a
  new person's scratch is never adopted).
- **D12** (owner, 2026-12-16, grilling R1 #8a, after consulting Opus; refined in PR review):
  split S3 (secondary atomic `Save and publish`, `2A2`/`2B1`) and S4 (`3A` quiet header
  draft status cue) verbatim into
  [STY-217](STY-217-editor-secondary-save-and-publish-and-draft-status-cue.md) (`Proposed`)
  so both PRs fit one delivery context window and full-diff review (`~1,600–2,100` lines
  each) while nothing `PUT`s the scratch outside `STY-186`'s single-writer controller.
  Interim cut between `STY-187` and `STY-188`: `STY-187` lets a lead publish an
  unpublished roadmap via `NotPublishedNotice` / stuck `More` and publish a just-saved
  draft immediately via `2C2` `Publish now…`, while once `2C2` is dismissed, cleared by
  leaving/reloading, or withheld on a replayed/`unconfirmed` save, publishing a later
  shared draft on an already-published roadmap waits for `STY-188`'s `"Publish latest"`
  (the Pass 1 → Pass 2 cut settled in D3/D4; `STY-217` adds the `3A` cue and direct
  `Save and publish` shortcuts ahead of `STY-188`).
- **D13** (owner, 2026-12-16, `STY-188` R1 #1a, #4a, #8a): refine D3, D8–D10 and D12.
  `STY-188` adds **View published version** and **Snapshots**; **Publish latest**
  waits for `STY-218`, extending D12's interim period. A visit
  to the same roadmap's snapshot clears **Publish now…** but keeps the note and date.
  Direct confirmation for first publication lasts through `STY-188`; `STY-218` routes
  both entry points through review. Superseding D8's cutoff, **Unpublish roadmap**
  stays in **More** on the draft.
- **D14** (owner, 2026-12-16, STY-189 R1 #12a, R2 #13a): D4's interim
  sidebar wording lasts until STY-219. D7's card markers still change in STY-189.

## Starting point

- Audited at `d289adfe` (2026-12-16):
  - `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts:545-548`
    currently sends `{ scratchVersion: version, republishIfPublished: true }` on
    `POST …/save`, and `:560-569` blindly retries `PUT` on `409 scratch.version_conflict`;
    `:819-828` routes `setRoadmapPublished` with changes (`markedUpdated(NO_CHANGES, today)`
    included) through `#saveChanges`. `packages/api-types` `SaveRoadmapRequest` already
    declares `republishIfPublished?: boolean`, so omitting it typechecks cleanly (D6).
  - `apps/editor/src/infrastructure/roadmaps-api/send-replaying-once.ts:39-44` rethrows a
    refused replay identically to a first-attempt refusal and hides replay provenance on
    successful answers, so D9/D11 extend it to distinguish attempt 1 from replay on both
    answers and refusals; `write-hold-provider.tsx:113` (`readUntilReleased`) runs
    TanStack Query reads only, so an `unconfirmed` save must trigger `STY-186` D12's
    `GET …/scratch` check once the hold's Refresh completes and `!scope.letGo()` (matching
    `use-publish.ts`).
  - `apps/editor/src/features/roadmaps/editing/pending-changes-store.ts:24-35` derives
    `PublishAction = "publish" | "save"` from `roadmap.published`; adding `"draft"` (D7)
    routes `ItemDialog`, `RemovalDialog`, `ConflictReviewDialog`, `RefusalNotice` and
    `PublishOutcomeNotice` via catalogue keys while `RoadmapCard:183` keeps
    `publishAction(roadmap)` until `STY-189`.
  - `apps/editor/src/features/roadmaps/pages/roadmap-detail-page.tsx:100` keys
    `RoadmapView` by `${tenantSlug ?? ""}/${roadmap.id}` only, so binding `note` and
    `markUpdated` to the controller's generation/reset counter (`STY-186` D15) prevents
    notes surviving `"person-mismatch"` or `"tenant-removed"` let-go (D10).
  - `apps/editor/tests/e2e/full-stack/editing-roadmap.spec.ts`,
    `saving-and-publishing-roadmap.spec.ts` and `fixtures/roadmap-journey.ts` assume Save
    auto-publishes a published roadmap and `"Publish roadmap"` bundles edits; update them
    for the decoupled Save + `Publish now…` / standalone publish flows.

## Out of scope

- Secondary atomic `Save and publish` shortcut (`2A2`, `2B1` reusable `SplitButton`, two-row
  API-mode phone foot bar) and `3A` quiet header draft status cue (`STY-217`).
- Removing unused `republishIfPublished` / `PublishMode.IF_PUBLISHED` from `apps/api/`
  (`CHO-111`).
- Snapshot list, read-only single-snapshot view and choosing any snapshot to publish or
  revert publication (`STY-188`, `STY-218`).
- Roadmap list (`RoadmapCard`) and sidebar (`RoadmapNavigation`) draft and scratch cues
  (`STY-189` and `STY-219` respectively).
- Discarding the shared draft back to the published version (`STY-193`, `Placeholder`).
- Background polling / live co-lead draft-update banner (`STY-191`, `Placeholder`).
- Cross-roadmap "Save all" (`STY-195`, `Placeholder`).
