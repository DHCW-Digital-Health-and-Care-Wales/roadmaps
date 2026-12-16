# STY-217: Editor secondary Save-and-publish shortcut, SplitButton and draft status cue

- **Status**: Proposed — grilled with owner and Claude Opus 5.5 (2026-12-16, R1–R2, split
  from `STY-187`); adds atomic `Save and publish` (`2A2`/`2B1`), reusable `SplitButton`
  and `3A` header draft status cue
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-187 (hard),
  [scratch-and-draft-save-ux-analysis](../../analysis/scratch-and-draft-save-ux-analysis.md)
  (UX prototype prerequisite)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-012, ADR-015 §Editing, §History,
  §Publication; ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — atomic save-and-publish two-step dialog transitions, shadcn
  `ButtonGroup` + reusable `SplitButton` styling under DHCW tokens and role-aware header
  status cue
- **Delivered**: _(PR link in merge history)_

## Summary

Completes Pass 1 drafting and publishing on `RoadmapDetailPage` in API mode (split from
`STY-187`). Adds the clearly distinguished secondary atomic **"Save and publish"**
shortcut (`POST …/save-and-publish` with optional note and "Mark as updated today") —
reachable from inside `SaveDraftDialog` (`2A1` → Step 2 `2A2`), from a reusable
`SplitButton` caret on the API-mode foot bar (`2B1`), and from `NotPublishedNotice`'s
private-edits warning (`Save and publish instead…`) — together with the calm `3A`
draft-versus-published status cue under `Assigned leads` for Product Leads, Tenant Admins
and Viewers. Google Sheets mode stays untouched.

## Scope

API-mode `saveAndPublish` method on `STY-186`/`STY-187`'s drafting port & single-writer
controller (`POST …/save-and-publish` with optional `note`, returning the fresh `Roadmap`,
leaving Sheets-shared `RoadmapRepository` untouched), upstream shadcn `button-group` +
`separator` in `apps/editor/src/components/ui/` and copy-free reusable `SplitButton`
composite in `apps/editor/src/components/layout/split-button.tsx`, separate API-mode
two-row phone foot-bar component (`2B1`), in-place Step 2 `2A2` inside `SaveDraftDialog`
and replacing `NotPublishedNotice`'s `"Save to shared draft first…"` with `"Save and
publish instead…"`, `3A` header draft-vs-published status cue in `RoadmapHeader` plus
`contrast.test.ts` pair, English and Welsh copy (`en.ts`, `cy.ts`), and unit, component
plus full-stack E2E tests. Snapshot list, read-only viewing and Pass 2 header actions
live in `STY-188` and `STY-218`; cards follow in `STY-189` and navigation in `STY-219`.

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

### S2: `RoadmapDetailPage` shows a calm, unmistakable draft-vs-published status cue for all roles (split from `STY-187` S4, owner 2026-12-16, grilling R1 #8a)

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
  [CHO-112](../chores/CHO-112-reconcile-button-group-and-button-join-in-editor.md)). Build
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
  snapshot list and read-only snapshot viewing (`STY-188`, `STY-218`).
- Roadmap list (`RoadmapCard`) and sidebar (`RoadmapNavigation`) draft and scratch cues
  (`STY-189` and `STY-219` respectively).
- Reconciling `ButtonGroup` with `SegmentedSwitch`'s `Button join` axis (`CHO-112`).
