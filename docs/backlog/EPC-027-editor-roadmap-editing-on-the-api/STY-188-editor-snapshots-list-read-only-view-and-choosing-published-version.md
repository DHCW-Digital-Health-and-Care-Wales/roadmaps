# STY-188: Editor snapshots list, read-only snapshot view and choosing the published version

- **Status**: Needs grilling — adds API-mode snapshot list, read-only single-snapshot view
  (including published version) and choosing any snapshot to publish or revert publication
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-184 (hard), STY-185 (hard), STY-187 (hard), STY-217 (hard),
  [Pass 2 design](../../analysis/snapshots-and-publication-ux-analysis.md#settled-design) (UX prototype settled in D5–D7)
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-010, ADR-015 §History, §Publication;
  ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — read-only snapshot viewing state/routing, snapshot picker
  and publication rollback UX, role gating for Viewers vs publishers and full-stack E2E
- **Delivered**: _(PR link in merge history)_

## Summary

Completes the API-mode publication workflow by letting every tenant member browse a
roadmap's immutable snapshots and view any single snapshot read-only — including comparing
mentally against the currently published version ("View published version") or inspecting
an older snapshot — and letting authorised publishers (`roadmap.canPublish`) choose either
the latest shared-draft snapshot or any earlier snapshot to become the published version
served on the public site (effectively reverting what public readers see without changing
the shared draft), or unpublish the roadmap.

## Scope

Dedicated API-mode snapshots/publications port under `apps/editor/src/domain/` and
adapter under `apps/editor/src/infrastructure/roadmaps-api/` (leaving Sheets-shared
`RoadmapRepository` untouched), snapshot list, read-only single-snapshot view mode (and
route/search param if chosen by prototype), snapshot-pinned Publish/Revert and Unpublish
dialogs under `apps/editor/src/features/roadmaps/`, English and Welsh copy (`en.ts`,
`cy.ts`), `docs/GLOSSARY.md` updates settled with `snapshots-and-publication-ux-analysis`
and this story, and component plus full-stack E2E tests covering the entire
edit → scratch → draft → publish → revert-publication lifecycle. No side-by-side diff
(`STY-192`) and no restore-into-draft (`STY-190`).

## Acceptance criteria

### S1: Every tenant member views a roadmap's snapshot list with published and latest-draft markers

**Given** an active roadmap in API mode with multiple saved snapshots (`STY-184`)
**When** an assigned Product Lead, Tenant Admin, unassigned Product Lead or Viewer opens
the roadmap's snapshots view
**Then** the editor lists snapshots newest revision first, showing revision/version,
author display name (or system label), timestamp, optional save note, and clear markers
for which snapshot is currently published (if any) and which is the latest shared draft
**And** pagination ("Load older snapshots" if paginated per `STY-184` Q1) works cleanly,
and Google Sheets mode shows no snapshot UI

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

### S3: Authorised publishers choose the latest or any earlier snapshot to become the published version (or unpublish)

**Given** an editor holding `roadmap.canPublish` on a roadmap in API mode with multiple
snapshots (e.g. published at rev 3, shared draft at rev 4, earlier snapshot at rev 2)
**When** they choose to publish the latest snapshot (rev 4), or choose an earlier
snapshot (rev 2) to revert what the public site shows, or unpublish the roadmap
**Then** the confirmation states plainly which snapshot will become the published version
on the public site (explicitly noting when reverting to an earlier snapshot that the
shared draft stays unchanged, and warning if the chosen snapshot has zero public items)
**And** confirming calls `POST …/publish` with `{ snapshotId }` (or `POST …/unpublish`)
under single-replay idempotency, updates the roadmap's publication status immediately,
and announces the outcome accessibly; members without `roadmap.canPublish` (Viewers,
unassigned Product Leads) see no publish/unpublish controls

### S4: Publishing while holding unsynced or unsaved scratch edits is unambiguous

**Given** an editor who has unsaved private scratch edits on a roadmap and clicks
"Publish" for the shared draft's latest snapshot (or another snapshot)
**When** the publish confirmation opens
**Then** the dialog makes it unmistakable that publishing pins the chosen saved snapshot
and does **not** include unsaved private scratch edits (settled in Q2, offering the clear
path to Save to shared draft first or Save and publish if they meant to include them)

### S5: Full-stack E2E proves the end-to-end drafting, publishing and publication-rollback journey

**Given** the real API, PostgreSQL 18 and API-mode editor in `pnpm editor:test:e2e:full-stack`
**When** an assigned Product Lead edits an item (auto-syncing private scratch), reloads
the page (verifying scratch hydration), saves to the shared draft with a note, publishes
that snapshot, makes and saves a second draft change (verifying the published snapshot
stays unchanged and a Viewer sees both the draft-ahead status and the published snapshot
read-only), and then publishes the earlier snapshot to revert the public version
**Then** every step succeeds cleanly, mid-edit `403` access loss on publish recovers
cleanly (`STY-181`), and `GET /api/v1/public/{tenantSlug}/roadmaps` (or active
publication state) reflects the chosen snapshot at every stage

### S6: Loading, empty, error, expired-session, accessibility, Welsh and glossary states hold

**Given** snapshot list/detail loading, network/API failure with Retry, expired session
(`401`), Welsh (`cy`) locale and desktop/phone viewports
**When** rendered
**Then** every state uses DHCW tokens, manages keyboard focus accessibly with zero axe
violations and complete English/Welsh copy, and `docs/GLOSSARY.md` reflects the settled
`Snapshot` / `Publication` terminology

## Open questions

- **Q1**: Which implementation details remain for the selected design? D5–D7
  settle the flows and appearance.
  - **Link** — **a child route (recommended)** or a query parameter. The editor
    drops query parameters when returning from sign-in.
  - [Other details for grilling](../../analysis/snapshots-and-publication-ux-analysis.md#decisions-needed)
    include labels, page size, confirmation content and what happens if publication
    changes during unpublishing.

## Decisions

- **D1** (owner, 2026-12-12/13, drafting and publishing planning R1 #1a, #4a; R2 #1a, #4a,
  #6a; R3 #1a): include a snapshot list, read-only single-snapshot viewing (including "View
  published version"), and choosing any snapshot — including an earlier snapshot prior to
  the currently published one to revert publication without changing the shared draft —
  guided by `snapshots-and-publication-ux-analysis`, updating `docs/GLOSSARY.md` as
  designs and this story settle, and deferring side-by-side diffs (`STY-192`) and
  restoring into the shared draft (`STY-190`).
- **D2** (owner, 2026-12-13, `STY-184` grilling R1 #3a/#4a/#7a, after consulting Opus):
  `GET …/snapshots` uses keyset pagination (`limit`, `beforeRevision`,
  `nextBeforeRevision`), so `STY-188` wires "Load older snapshots"; snapshot `revision`
  numbers have gaps because `'publish'` and `'unpublish'` consume revisions without storing
  snapshots, so the UI identifies versions to users by timestamp (with author, save note
  and Published / Latest draft markers), never contiguous "version 1, 2, 3" numbers; and
  system/platform author labels (`author.kind` `"system"` / `"platform_job"`, plus fallback
  for `displayName: null`) are localised in `en.ts`/`cy.ts`.
- **D3** (owner, 2026-12-13, `STY-185` grilling R1 #1a/#2a/#3a/#6a, after consulting Opus):
  `POST …/publish` requires `{ snapshotId, expectedPublishedSnapshotId, note? }`
  (`expectedPublishedSnapshotId` from the `roadmap.publication?.snapshotId ?? null` the
  user confirmed; mismatch refuses with `409 roadmap.publication_conflict` so the editor
  refreshes instead of silently overwriting a co-lead's concurrent publish), `POST …/unpublish` takes a required
  JSON body `{ note? }` (`{}` when no note), and pinning an earlier v2 snapshot naming
  still-stored retired list entries is permitted (unreadable/non-v2 snapshots answer
  `409 roadmap.snapshot_unreadable`).
- **D4** (owner, 2026-12-14, `scratch-and-draft-save-ux-analysis` scope grilling #1a,
  #5a): UI copy speaks plain English ("private edits", never "scratch") across all three
  passes (matching `STY-186` D3 / `STY-187` D3), and Pass 1 reserves clean header headroom
  for this story's "View published version" / "Snapshots" / "Publish latest" controls.
- **D5** (owner, 2026-12-14, [Pass 2 scope](../../analysis/snapshots-and-publication-ux-analysis.md)
  #1a, #2a, #3a):
  - **Q1** was left for design review. D6 and D7 record the resulting choices.
  - **Q2a**: allow publishing any chosen saved snapshot while the lead has private edits,
    including edits still in this tab. Warn that they stay private and offer a route to
    save them first. Requiring a save or discard could delay an urgent correction.
  - **Q3a**: give each saved snapshot a stable, shareable editor URL. Back, Forward,
    reload and a colleague's link should reach that same snapshot even if someone has
    since published another one. Local selection alone would lose the meeting link.
- **D6** (owner, 2026-12-14, [Pass 2 selection](../../analysis/snapshots-and-publication-ux-analysis.md#outcome)):
  - **1B**: open history in a side panel on desktop and a bottom sheet on phones.
    Selecting a version opens its read-only page. Reopen history from that page.
  - **2B**: review the chosen version before confirming publication. Keep Unpublish
    in More on the draft. Pass 1's immediate post-save and Save and publish paths remain.
  - An earlier version looks too similar to the editable draft at a glance in
    `1B3`–`1B4`. Make that difference visible even after scrolling. The phone
    study led to D7.
- **D7** (owner, 2026-12-15, [F · Framed paper](../../analysis/snapshots-and-publication-ux-analysis/read-only-framed-paper-prototypes.html)):
  - Use **F** on desktop and phone for snapshots older than the latest shared
    draft, including an older published snapshot. Keep **Published version**
    when applicable. The latest draft keeps its existing appearance.
  - Combine **B**'s plum frame around the saved roadmap with **C**'s stacked
    sheets, folded corner and tilted **Read only** stamp. Keep the stamp, save
    time, **Back to shared draft** and **Copy link** visible while scrolling
    (`1F1`–`1F2` in light theme, `1F3`–`1F4` in dark theme).
  - F replaces the appearance of earlier versions in `1B3`–`1B4`. D6 still
    governs navigation and publication. The stamp describes the saved content.
    An authorised lead can still publish that version.
- **D8** (owner, 2026-12-16, `STY-187` grilling R1 #8a, after consulting Opus): depends
  hard on [STY-217](STY-217-editor-secondary-save-and-publish-and-draft-status-cue.md)
  (split from `STY-187` D12) because this story mounts its Pass 2 `"View published
version"`, `"Snapshots"` and `"Publish latest"` controls inside `STY-217`'s `3A` header
  status slot.

## Starting point

- Audited at `666ec8a9` (2026-12-13):
  - `apps/editor/src/features/roadmaps/editing/use-published-state.ts` and
    `published-state-dialog.tsx` currently model publishing as a binary toggle
    (`publishing = !roadmap.published`); once `STY-187` decouples Save from Publish, a
    published roadmap whose shared draft is ahead (or any roadmap with multiple snapshots)
    needs Publish/Republish/Revert-to-snapshot alongside Unpublish.
  - `apps/editor/src/features/roadmaps/components/roadmap-items.tsx` already renders a
    clean read-only view when `canEdit={false}` (`STY-139`), which the read-only
    single-snapshot view can reuse directly.
  - `apps/editor/src/routes/` uses TanStack Router hash history (`ADR-004`); any new route
    regenerates `apps/editor/src/routeTree.gen.ts` via `pnpm editor:build`.

## Out of scope

- Restoring/reverting the working shared draft to a previous snapshot (`STY-190`,
  `Placeholder`).
- Side-by-side comparison of snapshots or draft vs published and `change_summaries`
  history drill-down (`STY-192`, `Placeholder`).
- Discarding the shared draft back to the published version (`STY-193`, `Placeholder`).
- Roadmap list and sidebar draft/scratch indicators (`STY-189`).
