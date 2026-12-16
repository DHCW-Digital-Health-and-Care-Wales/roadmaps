# STY-188: Browse all snapshots or published versions and open a saved roadmap read-only

- **Status**: Proposed — agreed 2026-12-16; choosing the published version moves to STY-218.
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-184 (hard), STY-185 (hard), STY-187 (hard), STY-217 (hard),
  [Pass 2 design](../../analysis/snapshots-and-publication-ux-analysis.md#settled-design) (UX prototype settled in D5–D7)
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-010, ADR-015 §History, §Publication;
  ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — snapshot routing, filtered pagination and preserving private edits across navigation
- **Delivered**: _(PR link in merge history)_

## Summary

Every tenant member can browse all saved versions of a roadmap or just those chosen
for publication. They can open the currently published version or follow a meeting link
to an earlier one, then return to the shared draft without losing private work.
[STY-218](STY-218-choose-the-published-roadmap-version.md) adds publishing from this view.

## Scope

API-only snapshot read port and adapter, tenant route, history panel, read-only
page, English and Welsh copy, glossary and tests. Leave the Sheets-shared
`RoadmapRepository` and existing publishing paths untouched.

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

### S6: Loading, empty, error, expired-session, accessibility, Welsh and glossary states hold

**Given** snapshot list/detail loading, network/API failure with Retry, expired session
(`401`), Welsh (`cy`) locale and desktop/phone viewports
**When** rendered
**Then** every state uses DHCW tokens, manages keyboard focus accessibly with zero axe
violations and complete English/Welsh copy, and `docs/GLOSSARY.md` reflects the settled
`Snapshot` / `Publication` terminology

### S7: Find published versions without interim saves (R1 #7a, #13a; R2 #15a–#19a)

**Given** November's snapshot was published again after December's, with interim drafts
**When** a member switches from **All snapshots** to **Published versions**
**Then** November appears once, ahead of December, with up to ten matching versions per
page and **Load older snapshots** while more remain
**And** both views show the save details and **Last published** date where applicable;
only the current publication carries **Published**
**And** a never-published selection stays open behind the panel. Explain its absence
and offer **Show all snapshots**. If nothing has ever been published, explain that
instead and offer the same action.

### S8: Revisit a saved version without losing the draft (R1 #2a–#5a; R2 #16a, #21a)

**Given** Carys has private edits, a save note and a date choice in this tab
**When** she visits a snapshot, opens history again after a co-lead republishes,
then returns to the draft
**Then** history reflects the new publication without changing the selected snapshot,
filter or reading position, and Carys returns to her work with focus restored
**And** a colleague following her copied link through sign-in sees the same saved
version, not Carys's private work or the newly published version.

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
- **D9** (owner, 2026-12-16, R1 #1a): split for review. Keep S1–S2 here; move S3–S5
  verbatim to [STY-218](STY-218-choose-the-published-roadmap-version.md), including
  D3's writes, D5–D7's publication actions and D8's **Publish latest**. S6 applies
  to both. Until then STY-187/STY-217's draft publication controls continue unchanged.
- **D10** (owner, 2026-12-16, #2a confirmed R2, R1 #3a): use the child path
  `#/$tenantSlug/roadmaps/$roadmapId/snapshots/$snapshotId` (roadmap slug). Sign-in
  drops queries. Keep panel and filter local. Highlight the parent roadmap; ordinary
  links from cards, sidebar, rail, drawer, Account and Members always open the draft.
  **View published version** links to the active snapshot only when one exists.
- **D11** (owner, 2026-12-16, R1 #4a): a same-roadmap visit keeps sync running,
  private edits, note, date choice, scroll and return focus in this tab. Clear
  **Publish now…** on leaving the draft. A cold visit uses the banner for focus and
  normal private-edit recovery on return. Existing sign-out and access-loss rules apply.
- **D12** (owner, 2026-12-16, R1 #6a, #7a, #13a; R2 #15a–#17a): **Snapshots** names
  the panel, **version** the actions. Request ten per page in either filter. Default to
  **All snapshots** in save order. **Published versions** uses STY-184 D9–D10, not
  client-side filtering or evidence of site deployment. Show local save times with extra
  precision for ties, original notes and distinct last-publication dates in both views.
- **D13** (owner, 2026-12-16, R2 #16a, #18a–#19a): preserve the filter within the
  roadmap only. Keep never-published rows out of the filtered results (S7). For a
  matching linked version beyond the loaded pages, show its date in the heading and
  mark **Viewing** when reached; do not fetch intervening pages just to locate it.
- **D14** (owner, 2026-12-16, R1 #5a, R2 #21a): separate snapshot detail and each
  filter's pages from draft list/item queries, scoped to person, tenant and roadmap.
  Reconcile current status, selection and loaded history on Refresh, panel reopen and
  successful publication changes. Preserve position and filter; never mix cursors or
  overwrite draft content. No idle polling (`STY-191`).
- **D15** (agent, 2026-12-16): apply [Pass 2 recovery](../../analysis/snapshots-and-publication-ux-analysis.md#3-recovery-in-all-designs).
  Retry only failed reads, keep loaded rows and focus the first appended date. Offer
  another version for `roadmap.snapshot_unreadable`; unavailable links disclose no
  other tenant or roadmap. Announce copy success or direct readers to the address bar.

## Starting point

- `apps/editor/src/features/roadmaps/components/roadmap-items.tsx` already renders
  items read-only with `canEdit={false}`.
- After adding the child route under `apps/editor/src/routes/`, run `pnpm editor:build`
  and commit the regenerated `apps/editor/src/routeTree.gen.ts`.

## Out of scope

- Choosing a version to publish, unpublishing and the full rollback journey (`STY-218`).
- Restoring/reverting the working shared draft to a previous snapshot (`STY-190`,
  `Placeholder`).
- Side-by-side comparison of snapshots or draft vs published and `change_summaries`
  history drill-down (`STY-192`, `Placeholder`).
- Discarding the shared draft back to the published version (`STY-193`, `Placeholder`).
- Roadmap cards (`STY-189`) and navigation (`STY-219`) for private edits and shared drafts.
