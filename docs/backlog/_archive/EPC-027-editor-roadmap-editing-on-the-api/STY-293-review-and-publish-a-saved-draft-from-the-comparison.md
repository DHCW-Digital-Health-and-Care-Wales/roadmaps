# STY-293: Review the changes and publish the draft from the same page

- **Status**: Done
- **Type**: Feature
- **Area**: Features/UI + Routing + i18n (en + cy) + E2E
- **Epic**: EPC-027-editor-roadmap-editing-on-the-api
- **Depends on**: STY-218, STY-278, STY-279, STY-280, STY-290, DEF-087 (hard)
- **Binding ADRs**: ADR-002, ADR-004, ADR-005, ADR-008, ADR-010, ADR-015 §Publication, ADR-018, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

A Product Lead can see what the public would gain or lose, read either version in
full and publish the draft they reviewed without going back through the editor.
Readers can inspect the same changes. The existing draft link leads here until
STY-294 simplifies the banner and the route after saving.

## Acceptance criteria

### S1: Review the net change since publication

**Given** an API roadmap with a published version and a newer shared draft
**When** a member opens the comparison from the draft
**Then** **Review changes** opens on **Changes** for those exact saves, naming the
roadmap, published version and latest draft with save times, authors and notes
**And** the briefing makes removals easy to find by name, even if the total number
of items stays the same. Retain change navigation, Marked up, Before and after,
the remembered view, collapsible unchanged content and item history
**And** private edits stay out, with their exclusion clear when present.

### S2: Read either version in full

**Given** a review in progress
**When** the reader chooses **Full draft** or **Published version** and returns to **Changes**
**Then** the same saved versions remain selected, including after a newer save, with
the review position, expanded sections, view and keyboard focus restored
**And** the full views use the existing read-only frame and ordered content. Copy link
identifies the displayed save or pair. Back to shared draft returns to the initiating
control where available, without a second exit with the same destination.

### S3: One confirmation for the exact draft

**Given** permission to publish and a verified comparison from the active publication
to the latest draft
**When** the lead chooses **Publish this draft…** on Changes or Full draft
**Then** one confirmation identifies the roadmap, selected save, author, full note,
public item count, what it replaces, and when the site will reflect it. Show a changed
Last updated date even alongside other changes, zero-item and private-edit warnings
as applicable, and a way back to save private edits without publication intent
**And** Cancel takes initial focus and returns to the opening control and view.
Only **Publish draft** submits. On success announce once, remove the action and
reconcile the draft, publication and history, preserving any private or newer edits.

### S4: Keep other comparisons safe to explore

**Given** a Viewer, a member without publish rights, the published view, or a pair
other than current publication to latest draft
**When** the reader opens a link or uses **Compare with…**
**Then** there is no direct publication action for that view. General comparisons keep
their existing navigation and sharing. A deliberate rollback still starts from an
individual earlier version and leaves the shared draft unchanged
**And** distinguish identical content from a date-only change. Explain what switching
identical saves would do and give publication less emphasis.

### S5: A changed or uncertain publication cannot be silently accepted

**Given** another lead can save, publish or unpublish during review
**When** confirmation opens or a write conflicts
**Then** recheck the publication and candidate. Never substitute a newer draft.
Offer review of a newer save or the explicit earlier-version path. On a changed
baseline offer fresh review, or explain that this save is already published
**And** preserve the expected publication guard, permission and session checks,
private-edit recovery and uncertain-write holds of STY-218. Never auto-submit
**And** loading, missing or unreadable versions cannot offer publication of a
partial comparison. Identify the failure and retain retry and readable destinations.

### S6: Review on a phone and by keyboard

**Given** English or Welsh at desktop or 375 px in either theme
**When** a member reads and navigates the review
**Then** visible focus and controls fit without horizontal scrolling. Put publication
beside the draft on desktop and after the briefing on a phone. Repeat at the end
of a long review. Keep the pinned controls for reading.

## Decisions

- **D1** (owner, 2026-12-29, [Option B](../../../analysis/review-before-publishing-ux-analysis.md#settled-design)):
  the verified comparison is sufficient review. A full read is optional. Supersedes
  STY-218 D2's mandatory trip to a saved page for this pair and STY-278 S11's
  duplicate exit. Existing version sharing and explicit rollback remain.
- **D2** (owner, 2026-12-29, styling instruction): preserve DEF-087. Underline
  navigation links, use buttons for actions and the existing segmented control for
  in-page view selection. Keep the exact-version write contract and Sheets unchanged.
- **D3** (agent, 2026-12-29): use the verified version identities over column order.
  Comparisons sort by save revision even when an earlier version will replace a later one.
- **D4** (owner, 2026-12-30, recorded in `STY-303` D1, D2 and D5 and `STY-304` D1): **Full draft**
  becomes **Latest draft**, tabs replace the segmented control for the page (D2), publishing comes before the briefing on a phone, and the confirmation
  repeats the briefing's summary, starting focus on its heading where **Cancel** would be out of
  sight (`STY-304` D3, agent). Changes S2, S3 and S6.
- **D5** (owner, 2026-12-30, STY-300 D3 and D7): extend S3 and S5 so a
  newer shared save alone leaves the reviewed save publishable in place.
  Retain the public version check and the separate rollback route.

## Delivery

### Departures

None.

### Contract for dependents

STY-294 can continue to use `tenantLinks(tenantSlug).comparison(roadmapId,
latestSnapshotId, publishedSnapshotId)`. The comparison reads both saves and
checks their identities against the roadmap. The selected full view is local
to this pair. Copy link in either full view shares its individual saved page.
The shared draft's two links, History and the post-save shortcut stay in place
for STY-294.

Review checks access and both IDs on opening and again on explicit submission.
A save racing the final read can still become the latest draft. The existing
API pins the chosen save and guards the expected publication, so that newer
save stays unpublished. No API, public data or Sheets contract changes.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `roadmap-comparison-page.test.tsx` (private edits and named removals in the briefing) |
| S2, S6 | `accessibility.spec.ts` (review by keyboard and at phone width), `viewing-roadmap-snapshots.spec.ts` (return to the draft) |
| S3 | `roadmap-comparison-review.test.tsx` (reversed pair, changed date and publication), `roadmap-snapshot-page-publishing.test.tsx` (shared confirmation warnings) |
| S4 | `roadmap-comparison-review.test.tsx` (readers and stale pairs), `compare-with.test.tsx`, `roadmap-comparison-page.test.tsx` (identical and date-only saves) |
| S5 | `roadmap-comparison-review.test.tsx` (changed versions, permission, interrupted reads, session recovery and write conflicts), `use-snapshot-publication-review.test.tsx` (session and write holds) |
