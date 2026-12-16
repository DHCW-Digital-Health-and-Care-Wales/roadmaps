# STY-187: Editor Save to shared draft, optional note, secondary Save-and-publish and draft status cue

- **Status**: Needs grilling — decouples API-mode Save (`republishIfPublished: false`)
  from Publish, adds optional save note, secondary Save-and-publish and detail draft status cue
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

Separates promoting private scratch edits into the shared draft from publishing to the
public site in API mode. Saving a roadmap's scratch becomes the primary edit action —
calling `POST …/save` with `republishIfPublished: false` (creating a new immutable
snapshot without changing what public readers see), resolving any private pending tag
names via `POST /tags`, supporting an optional short save note, "Mark as updated today"
and co-lead three-way conflict review — alongside a clearly distinguished secondary "Save
and publish" shortcut (`POST …/save-and-publish`) and a calm draft-versus-published status
cue on `RoadmapDetailPage` visible to Product Leads, Tenant Admins and Viewers.

## Scope

API-mode save/save-and-publish wiring in `apps/editor/src/infrastructure/roadmaps-api/`,
decoupled pending bar, save dialog (optional note + "Mark as updated today" + secondary
Save-and-publish) and draft-versus-published status cue on `RoadmapDetailPage` /
`RoadmapHeader` / `RoadmapPublishing` under `apps/editor/src/features/roadmaps/`, English
and Welsh copy catalogues (`en.ts`, `cy.ts`), `docs/GLOSSARY.md` updates settled with
`scratch-and-draft-save-ux-analysis` and this story, and component plus full-stack E2E
tests. Google Sheets mode stays unchanged. Snapshot list, read-only snapshot viewing and
choosing a snapshot to publish live in `STY-188`.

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

## Open questions

- **Q3**: On `POST …/save` once `STY-187` stops sending `republishIfPublished: true` from
  API mode, should `STY-187` also clean up the unused `republishIfPublished` flag in
  `ApiRoadmapRepository` (leaving the API parameter optional/default `false` or removing
  it in a follow-on chore)?
  - (a) Stop sending `republishIfPublished: true` in `ApiRoadmapRepository` during
    `STY-187` and leave the API's optional `republishIfPublished` parameter defaulted to
    `false` (removable in a later cleanup chore once deployed) (recommended) — avoids
    breaking editor tabs opened before the deploy during rolling updates.
  - (b) Remove `republishIfPublished` from the API in `STY-187` — breaks rolling deploys
    if an older editor bundle sends it before refresh.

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

## Starting point

- Audited at `666ec8a9` (2026-12-13):
  - `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts:545-548`
    currently sends `{ scratchVersion: version, republishIfPublished: true }` on
    `POST …/save`; switching API mode to dedicated save-to-draft vs save-and-publish calls
    eliminates auto-republishing on save.
  - `apps/editor/src/features/roadmaps/editing/pending-changes-store.ts:24-35` derives
    `PublishAction = "publish" | "save"` solely from `roadmap.published`; in API mode
    saving to the shared draft is always a draft save regardless of `roadmap.published`,
    while Sheets mode retains `publishAction(roadmap)`.
  - `apps/editor/src/features/roadmaps/editing/roadmap-publishing.tsx` and
    `pending-bar.tsx` own the pinned footer bar, `PublishDialog`, `ConflictReviewDialog`
    and outcome notices; `RoadmapHeader`
    (`apps/editor/src/features/roadmaps/components/roadmap-header.tsx`) owns
    `NotPublishedNotice` and `RoadmapMoreMenu`.

## Out of scope

- Snapshot list, read-only single-snapshot view and choosing any snapshot to publish or
  revert publication (`STY-188`).
- Roadmap list (`RoadmapCard`) and sidebar (`RoadmapNavigation`) draft and scratch cues
  (`STY-189`).
- Discarding the shared draft back to the published version (`STY-193`, `Placeholder`).
- Background polling / live co-lead draft-update banner (`STY-191`, `Placeholder`).
- Cross-roadmap "Save all" (`STY-195`, `Placeholder`).
