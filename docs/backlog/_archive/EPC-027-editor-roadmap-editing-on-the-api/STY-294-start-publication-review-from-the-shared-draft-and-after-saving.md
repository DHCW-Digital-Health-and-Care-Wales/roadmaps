# STY-294: Start publication review from the shared draft and after saving

- **Status**: Done
- **Type**: Feature
- **Area**: Features/UI + Routing + i18n (en + cy) + E2E
- **Epic**: EPC-027-editor-roadmap-editing-on-the-api
- **Depends on**: STY-293 (hard)
- **Binding ADRs**: ADR-002, ADR-004, ADR-005, ADR-008, ADR-010, ADR-015 §Publication, ADR-018, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

Product Leads have one clear route to check and publish saved changes, both
when revisiting the roadmap and immediately after saving. The banner explains
what is public and what remains private. Version history stays available across
publication states.

## Acceptance criteria

### S1: One route for publishers and a quiet route for readers

**Given** a published API roadmap with a newer shared draft
**When** a member opens the roadmap
**Then** the blue strip identifies the publication with a date where known and links
to **View published version**. A publisher gets **Review changes** first and a
sentence explaining they can publish after review. Other readers get **See what's
changed**. Both open STY-293 for the exact published and latest saves
**And** remove **Publish latest**. When private edits are shown, distinguish them
and explain their exclusion. Keep the private editing bar and its save action.

### S2: History belongs to the roadmap

**Given** any member on an API roadmap, published or unpublished
**When** they open **History** from the roadmap tools outside the status strip
**Then** the existing panel opens with its filters, selection, reading position and
return focus. Keep it discoverable for read-only users and accessible on phones,
using More if needed. The up-to-date state has no review prompt.

### S3: No publication to compare against

**Given** a never-published or currently unpublished roadmap
**When** a publisher follows **Review draft** from the notice or corresponding sticky action
**Then** open the exact latest saved draft in full and require one deliberate
confirmation. Readers without permission see no publish prompt. Keep unpublishing
in More for published roadmaps and leave Sheets behaviour unchanged.

### S4: Saving leads to review of the save

**Given** a confirmed save eligible for the existing post-save shortcut
**When** the publisher follows the notice's **Review changes** or **Review draft**
**Then** review that exact save against the active publication or open it in full
if there is no publication. A later save never silently takes its place. Do not
offer the shortcut on replay, uncertain outcome or an already public save
**And** retire the direct **Publish now…** confirmation path. Preserve the separate
atomic **Save and publish…** choice, confirmation and co-lead merge warning.

### S5: Reach review and return safely

**Given** English or Welsh at 375 px and desktop in both themes
**When** navigating by keyboard or pointer, including after cancelling confirmation
**Then** underlined navigation links and action buttons stay distinct, wrap and
retain visible focus. Returning restores the appropriate trigger or a safe fallback
if a notice or trigger has gone. Access loss, session expiry and pending writes
cannot bypass the publication checks
**And** exercise saving, reviewing, publishing, rollback and unpublishing against
the real API, including verification of which save is public.

## Decisions

- **D1** (owner, 2026-12-29, [Option B](../../../analysis/review-before-publishing-ux-analysis.md#settled-design)):
  combine comparison and publication entry for publishers, keep the published link,
  move History out of the strip and start first publication in the full draft.
  Replaces the entry choices in STY-188 D8, STY-218 D2, STY-249 and STY-278 S11.
- **D2** (owner, 2026-12-29, Option B): replace the STY-187 post-save shortcut with
  exact-save review. Keep STY-217's separately chosen combined action. No change to
  the shared data contract.
- **D3** (owner, 2026-12-29, styling instruction): keep DEF-087's navigation links
  underlined, including Review changes and Review draft. Reserve buttons for actions.
- **D4** (owner, 2026-12-30, STY-311 D1): retire the combined action
  retained by S4 and D2. Keep the banner link to review that exact save.
- **D5** (owner, 2027-01-02, STY-311 grilling R1–R2, D3): change the
  post-save banner link label in S4 to **Review the version you saved**
  (`Adolygu'r fersiwn a gadwoch chi`) across published and unpublished
  states so it stays distinct from the header's **Review changes** /
  **Review draft** links to the latest draft.

## Delivery

### Departures

None.

### Contract for dependents

`useRoadmapPublicationControls` uses the latest save for the header and
`savedSnapshotId` for the notice. A later read can change the comparison's
publication but cannot identify the save being reviewed. The notice clears on
leave. Returning from it or a closed menu focuses the roadmap heading.
History keeps its visible label on desktop and uses a named icon button on phones.
The API, shared data format and Sheets behaviour are unchanged.

### Scenario evidence

- **S1** — `roadmap-comparison-page.test.tsx` covers both roles, private edits,
  exact routes and return focus. `publication-status.test.tsx` covers missing dates.
- **S2** — `snapshot-history-panel.spec.ts` exercises reading position and focus.
  `viewing-roadmap-snapshots.spec.ts` checks selection and filters with the API.
- **S3** — `roadmap-detail-page-draft-save.test.tsx` checks first review and a return
  to private edits. `roadmap-rights.spec.ts` checks who gets the link.
- **S4** — `use-publish-draft-save.test.tsx` covers replay and uncertain saves.
  `roadmap-detail-page-draft-save.test.tsx` distinguishes the saved and later drafts.
- **S5** — `accessibility.spec.ts` checks the header and Welsh phone layout.
  `saving-and-publishing-roadmap.spec.ts` exercises conflicting publication,
  replay and the atomic choice. `choosing-published-version.spec.ts` checks
  the public API after saving, publication, rollback and unpublishing.
