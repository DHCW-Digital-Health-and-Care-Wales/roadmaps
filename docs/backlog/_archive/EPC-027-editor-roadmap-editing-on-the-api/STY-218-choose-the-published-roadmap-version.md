# STY-218: Choose the published roadmap version or unpublish the roadmap

- **Status**: Done
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-185 (hard), STY-187 (hard), STY-217 (hard), STY-229 (hard), STY-188 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015 §Publication, ADR-017, ADR-018, ADR-019
- **Suggested model**: Opus — exact-version confirmation, concurrent publication and recovery across the full drafting journey
- **Delivered**: _(PR link in merge history)_

## Summary

An assigned Product Lead or Tenant Admin can review and publish any saved version,
including an earlier one, without changing the shared draft or including private edits.
They can also take the whole roadmap out of the published set. The public site reflects
the choice on its next successful update. This does not restore old content into the draft.

## Scope

Add publication actions to [STY-229](STY-229-open-a-shareable-read-only-roadmap-snapshot.md)'s
read-only page and the draft header in API mode. Reuse STY-227's drafting port and
publication handling, not the Sheets toggle. Follow
[Pass 2, design 2B and recovery frames](../../../analysis/snapshots-and-publication-ux-analysis.md#settled-design).

## Acceptance criteria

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

### S7: A co-lead changes publication during confirmation (STY-188 D3, R1 #12a)

**Given** Carys reviewed November's version while December's was published
**When** Rhys publishes another version or unpublishes before Carys confirms Publish
**Then** a publication conflict refreshes the current status, keeps November selected
and requires fresh confirmation; if November is already published, show that state
without claiming a new publication
**And** Unpublish instead warns before confirmation that it removes whichever version
is published when processed, even one a co-lead has just substituted.

### S8: Private edits cannot be checked on a direct visit (STY-188 R2 #20a)

**Given** an authorised publisher follows a saved version link and the private read fails
while access and publication status are known
**When** they review publication
**Then** warn that private edits could not be checked and will not be included, offer
Retry and still allow publication of the reviewed snapshot.

## Decisions

- **D1** (owner, 2026-12-16, `STY-188` R1 #1a): move S3–S5 here verbatim and apply S6
  to both stories. STY-188 delivers reading first; this story adds the writes and full
  journey. In S5 publish the second save after the Viewer check, then republish the first
  so rollback changes the public result. Verify the public read at each step.
- **D2** (owner, 2026-12-16, R1 #8a; `STY-188` D6): **Publish roadmap** in the notice
  and sticky **More**, and **Publish latest** on a draft ahead of publication, open
  the exact saved page before **Publish this version**. No action on history rows or
  for an already published choice. Keep post-save **Publish now…** and atomic
  **Save and publish** as the two shortcuts.
- **D3** (owner, 2026-12-16, R1 #9a–#10a): confirm the chosen save time, author, public
  item count and full save note. Identify what it replaces (fetch by ID if off-page),
  timing, unchanged draft and zero-item warning. Scroll the body, keep actions in reach,
  focus Cancel and restore trigger focus on cancellation. Separate publication and
  unpublication note inputs wait for `STY-192`.
- **D4** (owner, 2026-12-16, R1 #11a, R2 #20a): check local and server private edits
  even on direct visits. Explain that saving creates a new shared draft version and
  cannot change this snapshot. **Return to draft to save** carries no publish intent.
  Keep this warning alongside the zero-item warning. S8 never bypasses access checks,
  an expired session or an unresolved write hold.
- **D5** (owner, 2026-12-16, R1 #12a, #14b): refresh before **More → Unpublish roadmap**
  on the draft. Send `{}` without a version guard. End the active publication, not the
  saved versions; never fall back to an older one. Keep the existing no-check, no-warning
  policy for the last published roadmap. No public-site deployment change.
- **D6** (owner, `STY-188` D3, D5–D6; 2026-12-16, R2 #21a): S3 sends
  `{ snapshotId, expectedPublishedSnapshotId }` from confirmation (explicit null on
  first publish). Never retarget a newer draft; correct stale “latest” wording.
  Refresh shared status and both histories per STY-188 D14, retaining selection and
  filter. A later publication takes precedence over a replayed success.
- **D7** (agent, 2026-12-16): apply [Pass 2 recovery](../../../analysis/snapshots-and-publication-ux-analysis.md#3-recovery-in-all-designs).
  Replay a lost answer once with identical key and body, then hold writes until Refresh.
  After `401` recheck access and publication before reconfirming; never auto-submit.
  On `403` recheck rights and apply STY-181 recovery only to lost edit access.
  For an unreadable snapshot offer another version, not repeated submission.
- **D8** (agent, 2026-12-16): S4's Q2 is [STY-188 D5 Q2a](STY-188-editor-snapshots-list-read-only-view-and-choosing-published-version.md#decisions).
  **Save and publish instead…** retires with the notice dialog (`STY-217` D6).
  **Return to draft to save** leads back to the draft's split button for either
  **Save to shared draft** or **Save and publish…**, never an edit of the reviewed version.
- **D9** (owner, 2026-12-16, sizing approval): D1's reading prerequisite
  is STY-229's saved page and STY-188's history panel. Keep the full rollback
  proof here, including refreshing both histories after a publication change.

## Delivery

### Departures

- **Retained Pass 1 `2C2` shortcut `401` behaviour**: Pass 2's `PublishVersionDialog` and
  `UnpublishRoadmapDialog` implement full `3R3` inline expiry with post-reconnect access
  and publication rechecking and never auto-submit. The retained Pass 1 `2C2` **Publish
  now…** shortcut (`PublishSnapshotDialog`, `STY-187`) keeps `STY-057`'s `useSessionAction`
  carry-on after reconnect (bounded server-side by `ROADMAPS_PUBLISH` object checks and
  `expectedPublishedSnapshotId`).

### Contract for dependents

For `STY-189` (roadmap cards), `STY-219` (navigation cues) and future drafting stories:

- **Domain (`domain/roadmap/roadmap-snapshot.ts`, `roadmap-scratch-repository.ts`)**:
  - `publicSnapshotItemCount(items)` counts placed items (`placement !== null`) in a
    resolved snapshot; `shouldApplyPublicationUpdate(cached, incoming, options)` and
    `applyPublicationUpdate(roadmaps, incoming, options)` enforce `D6` publication
    precedence using server-issued `publishedAt` / `snapshotId` (never the browser clock)
    so a later publication never loses to a stale or replayed response.
  - `RoadmapScratchRepository` adds `checkPrivateEdits(roadmap, { signal? })`
    (`CheckPrivateEditsOutcome`: `"present" | "absent" | "unreadable" | "not-found"`) and
    `unpublishRoadmap(roadmap)` (`UnpublishRoadmapOutcome`), routed through shared
    `infrastructure/roadmaps-api/publish-snapshot.ts` (`sendUnpublish`, `isReplayedForbidden`
    under single-replay `Idempotency-Key`).
- **Controller, session & write holds (`editing/scratch-sync-controller.ts`, `editing/draft-session-store.ts`, `editing/use-snapshot-return.ts`, `write-hold/write-hold-context.ts`)**:
  - `ScratchSyncController` adds `checkPrivateEdits` (asserting roadmap ownership,
    delegating to `repository.checkPrivateEdits`, and reporting `401` centrally through
    `onUnauthenticated`) and `unpublishRoadmap`, sharing one serialised
    `runPublicationWrite` helper with `publishSnapshot`; `syncAccess` leaves `latestItems`
    untouched when `!roadmap.canEdit`. Local + server private-edit checks live in
    `useSnapshotPrivateEdits`.
  - `DraftReturnFocusTarget` adds `"publish-roadmap"`, `"publish-latest"` and `"save"`
    (wired via `useRecordReturnToSave` to `PrivateEditsBar`'s required `saveButtonRef`)
    so every return-state write stays in `use-snapshot-return.ts`.
  - `useHasActiveWriteHold()` reads the tab-wide `WriteHoldStore` so publication review
    controls refuse bypassing an unresolved write hold (`D4`).
- **Shared auth, recheck, settlement & metadata lookup (`features/auth/use-sign-in-again-check.ts`, `features/auth/components/sign-in-again-outcome-alerts.tsx`, `hooks/roadmap-queries.ts`, `hooks/snapshot-queries.ts`, `hooks/use-snapshot-metadata-lookup.ts`, `editing/use-publication-recheck.ts`, `editing/settle-publication-write.ts`, `editing/use-snapshot-private-edits.ts`, `editing/publication-session-recheck.tsx`, `components/snapshot-saved-line.tsx`)**:
  - `useSignInAgainCheck` and `SignInAgainOutcomeAlerts` share API mode's "Sign in again ->
    I've signed in" flow across `ReconnectDialogProvider` and `PublicationSessionRecheck`.
  - `RefetchRoadmap` defines the shared roadmap refetch callback shape;
    `cachedSnapshotMetadata` checks detail cache (`keys.detail`) before history pages;
    `useSnapshotMetadataLookup` wraps `useQuery` (`retry: false`) to fetch an off-page
    replaced snapshot by ID (`getSnapshot`) with `"unavailable"` fallback on non-`401`
    errors and central `QueryCache.onError` handling on `401` (`D3`).
  - `usePublicationRecheck` / `settleRefreshedRoadmap`, `createPublicationSettler`
    (with `settleLanded(result, reconciled => …)` and `settleFailure`), and
    `SnapshotSavedLine` share `3R3` reconnect recheck, reconciled completion-notice
    gating, post-write hold settlement and metadata formatting across `usePublishSnapshot`,
    `useSnapshotPublicationReview` and `useUnpublishRoadmap`.
- **Exact-version review & API-mode unpublish (`editing/use-snapshot-publication-review.ts`, `editing/publish-version-dialog.tsx`, `editing/publish-version-notice.tsx`, `editing/use-unpublish-roadmap.ts`, `editing/unpublish-roadmap-dialog.tsx`, `editing/unpublish-roadmap-notice.tsx`, `components/publish-version-button.tsx`, `components/roadmap-header.tsx`)**:
  - Both hooks expose a single `canConfirm` boolean consumed by `confirm()` and each
    dialog's Confirm button (`disabled={!state.canConfirm}`).
  - `RoadmapHeaderProps` adds `publishLatestAction` (gated once by `RoadmapHeader` on
    `3A2`) and `publishRoadmapButton` (focus return ref on `3A4`). `FramedPaperSnapshot`
    and `LatestDraftSnapshotBanner` accept `publishAction` (`PublishVersionButton`, WCAG
    2.5.3 dated accessible name, omitted when already published, unreadable, or without
    `canPublish`); `SnapshotHistoryRow` carries no publish/unpublish controls (`D2`).
  - `PublishSnapshotDialog` retains only the `2C2` **Publish now…** path (`askPinned`).
  - Google Sheets publish/unpublish (`usePublishedState`, `PublishedStateDialog`,
    `PublishedStateNotice`) remains gated on `!draftMode` and untouched.
- **Public-mode E2E read (`apps/api/scripts/api.sh`, `apps/api/tools/public_read.py`, `apps/editor/tests/e2e/full-stack/fixtures/public-read.ts`)**:
  - `api.sh public-read-e2e <tenant-slug>` runs `tools.public_read` against `roadmaps_e2e`
    under `ROADMAPS_SERVE_MODE=public` as `roadmaps_site_reader_login`, and
    `readPublicRoadmaps` parses the output with `zPublicRoadmapsResponse`.

### Scenario evidence

| Scenario | Proof                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S3       | `apps/editor/src/domain/roadmap/roadmap-snapshot.test.ts` (`counts only placed items as public items`, `lets a later publication take precedence over an older or replayed update`); `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-scratch-repository.test.ts` (`ApiRoadmapScratchRepository.publishSnapshot (STY-227 S1, STY-187 D7–D9)`, `ApiRoadmapScratchRepository.unpublishRoadmap (STY-218 D5, D7)`); `apps/editor/src/features/roadmaps/hooks/use-snapshot-metadata-lookup.test.tsx` (`resolves synchronously from detail cache or history list cache without a network read`, `fetches an off-page snapshot by ID via useQuery and resolves to loaded`); `apps/editor/src/features/roadmaps/editing/use-snapshot-publication-review.test.tsx` (`counts only placed public items, sends explicit expectedPublishedSnapshotId null on first publish, and invalidates both histories`, `corrects stale 'latest' wording when a deferred refresh resolves a newer shared draft while keeping the reviewed snapshot selected (D6)`, `withholds the published completion notice when a newer co-lead publication supersedes a replayed publish (D6)`); `apps/editor/src/features/roadmaps/editing/use-unpublish-roadmap.test.tsx` (`refreshes before opening confirmation, resolves published snapshot metadata, sends unpublish and invalidates both histories`, `handles $label on pre-confirm refresh without opening confirmation (D5)`, `refuses letting a replayed unpublish overwrite a later co-lead publication in cache using server timestamps (D6)`); `apps/editor/src/features/roadmaps/components/roadmap-header.test.tsx` (`renders publishLatestAction only on 3A2 draft-ahead, never on 3A1, 3A4 or Google Sheets mode (STY-218 D2)`); `apps/editor/src/features/roadmaps/pages/roadmap-snapshot-page-publishing.test.tsx` (`renders Publish this version with WCAG 2.5.3 dated label on an unpublished snapshot and keeps history rows free of publish actions (D2)`, `omits Publish this version on $label (D2, ADR-019)`, `announces publication once on success (S3, S6)`, `opens latest draft via 3A2 Publish latest, preserves unsaved private edits across Back to shared draft, and restores focus to Publish latest (D2)`, `wires API-mode More -> Unpublish roadmap confirmation with active-voice race warning and Cancel focus return (S3, S7, D5)`) |
| S4       | `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-scratch-repository.test.ts` (`ApiRoadmapScratchRepository.checkPrivateEdits (STY-218 S4, S8, D4)`); `apps/editor/src/features/roadmaps/editing/use-snapshot-publication-review.test.tsx` (`classifies local synced and direct-visit server private edits (S4, D4)`); `apps/editor/src/features/roadmaps/pages/roadmap-snapshot-page-publishing.test.tsx` (`renders full confirmation details, zero-item + private-edits warnings together, focuses Cancel, and restores focus to trigger or banner fallback when trigger detaches (S3, S4, S6, S7, D3, D4)`); `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-draft-save.test.tsx` (`opens the latest saved snapshot page from Publish roadmap, warns about private edits in PublishVersionDialog, and returns to the draft with no publish intent (STY-218 D2, D4, D8)`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| S5       | `apps/editor/tests/e2e/full-stack/choosing-published-version.spec.ts` (`publishes v1, keeps v1 public while v2 is drafted (verified by a Viewer), publishes v2 via Publish latest, reverts to v1 keeping v2 draft, and unpublishes via More — checking GET /api/v1/public/cwm-aur/roadmaps at every step (STY-218 S5, D1, D9)`, `recovers cleanly from mid-edit 403 access loss on publish (3W3) and passes 375px Welsh dialog reflow (STY-218 S5, S6)`); `apps/editor/tests/e2e/full-stack/publishing-roadmap.spec.ts` (`a Product Lead publishes a roadmap they added, then unpublishes it, each kept after a reload`); `apps/editor/tests/e2e/full-stack/saving-and-publishing-roadmap.spec.ts` (`saves to shared draft with optional note (never in PUT scratch), reviews Publish roadmap on snapshot page with private edits, publishes via Publish now… and handles 409 publication conflict (STY-187 S1, S6, D8–D10; STY-218 D2, D8)`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| S6       | `apps/editor/src/i18n/catalogue.test.ts` (`%s starts each name with its label, so a spoken label finds it (WCAG 2.5.3)`); `apps/editor/src/features/roadmaps/editing/use-publication-recheck.test.tsx` (`runs refetchRoadmap once on same-person expired -> connected and surfaces failed -> Retry -> rechecked`, `re-marks expired when a recheck itself fails with 401`, `routes missing and lost-publish results to onMissing and onForbidden`, `ignores an in-flight recheck that resolves after the dialog closes`); `apps/editor/src/features/roadmaps/editing/use-snapshot-publication-review.test.tsx` (`drops canOpen after 3R2 snapshot-unreadable until the snapshot refreshes (D7)`, `opens a write hold on 3W2 unconfirmed response (D7)`, `ignores retryPrivateEditsCheck when closed or expired and wires 3R3 reconnect recheck without auto-submitting (S6, D7)`); `apps/editor/src/features/roadmaps/editing/use-unpublish-roadmap.test.tsx` (`sets canConfirm to false when an active write hold opens while confirmation is open (D7)`, `shows publish-only 3W3 forbidden notice when canEdit remains on unpublish 403 (D7)`, `calls controller.syncAccess and suppresses duplicate notice when edit access ends with local edits on unpublish 403 (3W3, D7)`, `wires 3R3 401 into usePublicationRecheck without auto-submitting on reconnect (S6, D7)`); `apps/editor/src/features/roadmaps/pages/roadmap-snapshot-page-publishing.test.tsx` (`wires 3R2 unreadable Choose another version to open Snapshots and hides Publish this version (D7)`, `renders natural Welsh PublishVersionDialog copy with zero scratch wording (S6)`, `renders natural Welsh UnpublishRoadmapDialog copy with active-voice race warning and zero scratch wording (S6, S7)`); `apps/editor/tests/e2e/api/accessibility.spec.ts` (`exact-version PublishVersionDialog (rollback + private edits, zero-item + S8 check failure) and API-mode UnpublishRoadmapDialog (STY-218)`)                                                                                                                                                                                                                                                                                                                                                                                                                 |
| S7       | `apps/editor/src/features/roadmaps/editing/use-snapshot-publication-review.test.tsx` (`keeps the reviewed snapshot selected across 3W1 replaced, 3W4 unpublished and already-published 409 conflicts (S7, D6)`); `apps/editor/src/features/roadmaps/pages/roadmap-snapshot-page-publishing.test.tsx` (`renders full confirmation details, zero-item + private-edits warnings together, focuses Cancel, and restores focus to trigger or banner fallback when trigger detaches (S3, S4, S6, S7, D3, D4)`, `wires API-mode More -> Unpublish roadmap confirmation with active-voice race warning and Cancel focus return (S3, S7, D5)`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| S8       | `apps/editor/src/features/roadmaps/editing/scratch-sync-controller.test.ts` (`reports 401 from checkPrivateEdits centrally through onUnauthenticated unless detached (STY-218 D4)`); `apps/editor/src/features/roadmaps/editing/use-snapshot-publication-review.test.tsx` (`enters S8 check-failed with Retry on transient private-read failure and blocks Retry/confirm under an active write hold (S8, D4)`, `refuses S8 bypass on 403 private-edit read and handles $label (D4, 3W3)`, `refuses S8 bypass on 401 private-edit read and expires auth centrally (D4, 3R3)`); `apps/editor/tests/e2e/api/accessibility.spec.ts` (`exact-version PublishVersionDialog (rollback + private edits, zero-item + S8 check failure) and API-mode UnpublishRoadmapDialog (STY-218)`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
