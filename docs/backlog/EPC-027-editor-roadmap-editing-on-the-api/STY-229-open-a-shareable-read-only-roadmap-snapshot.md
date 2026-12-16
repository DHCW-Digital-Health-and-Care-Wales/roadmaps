# STY-229: Open and share a saved roadmap read-only

- **Status**: Proposed — split from STY-188 on 2026-12-16.
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-184 (hard), STY-185 (hard), STY-187 (hard), STY-217 (hard), [Pass 2 design](../../analysis/snapshots-and-publication-ux-analysis.md#settled-design) (settled)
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

- **D1** (owner, 2026-12-16, sizing approval): take S2 verbatim from [STY-188](STY-188-editor-snapshots-list-read-only-view-and-choosing-published-version.md)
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
