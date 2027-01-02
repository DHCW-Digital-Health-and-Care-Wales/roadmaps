# STY-311: Save to the shared draft before publishing in API mode

- **Status**: Proposed — save-only journey, fixed post-save banner link and live-state rules settled in grilling rounds 1–2.
- **Type**: Feature + Refactor
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-217 (hard), STY-294 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-017, ADR-018, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

In API mode, saving shares private edits to the shared draft for colleagues and never publishes through the editor. Everyone who can edit gets one plain **Save to shared draft** button with no split menu or combined save-and-publish step. After a confirmed, unpublished save, a publisher's banner offers **Review the version you saved** (`Adolygu'r fersiwn a gadwoch chi`), keeping the link stable and updating accurately if what is public changes. Standalone publication, unpublishing, rollback and Google Sheets mode stay unchanged. Removing the combined API route remains in CHO-155 until older tabs are accounted for.

## Scope

Retire the API-mode combined save-and-publish flow across the editor's domain, infrastructure, editing features/UI, shared button primitives, English and Welsh catalogues, and tests (unit, component, page, contrast and full-stack E2E). Keep `apps/api/` and `packages/api-types/` untouched (CHO-155) and leave Google Sheets mode unchanged.

## Acceptance criteria

### S1: One plain Save to shared draft button and save-only confirmation in API mode (EPC-033 R3 Q4, D1)

**Given** an API-mode roadmap with private edits (published or unpublished) and a member holding `canEdit` (with or without `canPublish`)
**When** they use the private-edits foot bar and save confirmation dialog
**Then** the foot bar shows one plain **Save to shared draft** button with no split-button caret or dropdown menu (keeping the stacked two-row phone layout below `sm` for English and Welsh), and the confirmation dialog shows only the save-to-shared-draft step (preserving **What changes**, the optional note with counter and audience hint, and **Mark as updated today**, with no **Save and publish…** prompt, Step 2 or zero-items warning)
**And** confirming calls `POST …/save` without changing the public version.

### S2: Conflict recovery, return-to-save focus and save `403` handling hold without a combined mode (D1, D9)

**Given** an API-mode roadmap after retiring the combined save-and-publish path
**When** a publisher uses **Return to draft to save** from a saved version or comparison, resolves a `409 roadmap.conflict` refusal, or encounters a `403` on save
**Then** **Return to draft to save** focuses the plain **Save to shared draft** button, conflict review reopens the save dialog preserving the note and date choice, and a first-send `403` on save follows the standard edit-access-lost path
**And** a replayed `403` after a lost answer remains on the unconfirmed write-hold path.

### S3: Post-save banner links to the exact save with a fixed label (grilling R1–R2, D3)

**Given** a publisher (`canPublish`) completes a confirmed, non-replayed draft save `S1` that does not already match the active publication
**When** the **Saved to shared draft** banner appears
**Then** its link is always labelled **Review the version you saved** (Welsh: **Adolygu'r fersiwn a gadwoch chi**) and opens the comparison of `S1` against the live publication when published, or `S1` in full when unpublished, keeping the roadmap header's separate **Review changes** / **Review draft** link on the latest draft
**And** non-publishers, replayed saves, recovered uncertain saves (`already-saved`), and saves that already match what is public get no review link in the banner (never guessing which version was saved), while leaving the header's ordinary review link available when eligible.

### S4: Post-save banner stays quiet on a newer draft and tracks live status while `S1` remains eligible (grilling R1–R2, D3, D4, D6)

**Given** the **Saved to shared draft** banner for `S1` is showing, recording the publication active at save time (`P0` or `null`)
**When** a co-lead saves a newer draft `S2`, publishes `S1`, rolls back or unpublishes, or the reader edits or leaves the page
**Then** the banner follows these rules:

| State after saving `S1`                                                | Banner wording, link and focus                                                                                                                                        |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `S1` becomes public                                                    | Clear the banner; move focus to the roadmap heading if focus was inside it                                                                                            |
| `S1` is still latest, publication changed (e.g. rollback or unpublish) | Keep **Review the version you saved** against the live baseline; use _"The public site shows…"_ or _"This roadmap isn't published."_ (not _"still shows"_ or _"yet"_) |
| `S1` is no longer latest, `P0` unchanged or nothing is public          | Stay quiet and keep **Review the version you saved** pointing to `S1` (using _"This roadmap isn't published."_ if unpublished since)                                  |
| Reader edits or leaves the page                                        | Clear the banner                                                                                                                                                      |

### S5: Post-save banner drops its link when `S1` is superseded and another version goes public (grilling R1 Q2a & R2, D4, D6)

**Given** the **Saved to shared draft** banner for `S1` is showing and `S1` is no longer the latest draft
**When** a different version (neither `S1` nor `P0`) becomes public
**Then** the banner keeps **Saved to shared draft**, replaces the status sentence with _"A different version is now published."_ (taking priority over _"matches the version on the public site"_), and removes the review link
**And** removing the link does not start the 8-second auto-dismiss timer, moves focus to the banner if focus was on the link, and keeps the link removed for the rest of this banner's life even if the roadmap is later unpublished.

### S6: Combined save-and-publish editor code, outcomes and copy are retired without affecting Sheets or standalone publication (D1, D2, D9)

**Given** the editor codebase, English and Welsh catalogues, mocks and tests
**When** combined save-and-publish handling is removed from the API-mode domain, scratch repository, controller, hooks, notices and dialogs
**Then** no API-mode editor path can invoke `POST …/save-and-publish` (removing `SaveScratchMode`, `saveAndPublish`, `publishWithChanges`, `savedAndPublished`, `saved-not-published`, save-side `snapshot-unreadable`, unused `public` save flags, the save-and-publish `403` branch and dead `roadmaps.draftSave.splitButton.*` / `roadmaps.draftSave.saveAndPublish.*` keys)
**And** standalone publication (`POST …/publish`, including its `snapshot-unreadable` handling and zero-items warning), unpublishing, deliberate rollback and Google Sheets mode (`PendingBar`, `PublishDialog`, `PublishedStateDialog`/`Notice` and its Sheets `saveAndPublish` copy) remain intact.

### S7: Edge-joining primitives follow one settled rule once SplitButton and ButtonGroup retire (supersedes CHO-112 S1, D8)

**Given** `SplitButton`, `ButtonGroup`, `ButtonGroupSeparator` and `Separator` have no remaining callers after S1
**When** those four unused components and the primary split-button seam contrast assertion are removed (keeping `useMenuChoice` and `--header-border` for their remaining callers)
**Then** `Button`'s `join` axis is the sole edge-joining mechanism in `apps/editor/src/components/ui/`, `SegmentedSwitch` keeps its exact DHCW appearance and accessible focus fill across desktop row and 320 px Welsh stacked layouts in light and dark themes with zero lint exemptions, and `pnpm knip` passes cleanly.

### S8: English, Welsh, responsive layouts and full-stack journeys hold

**Given** English (`en`) and Welsh (`cy`), light and dark themes, and phone (320 px / 375 px) and desktop (1280 px) viewports
**When** a publisher saves to the shared draft, follows **Review the version you saved** and publishes separately against the real API
**Then** the foot bar and banner link render cleanly with zero horizontal overflow or axe violations, saving leaves the public API unchanged and only standalone publication updates it, and full-stack E2E specs (including lost-answer replay, co-lead conflict review, and snapshot viewing) run without any combined save-and-publish helper.

## Tests

Cover policy, controller, hook, dialog, banner live-state transitions (focus and dwell), `SegmentedSwitch`, catalogue parity and contrast at the editor's lower seams (`apps/editor/AGENTS.md`). Use full-stack Playwright (`saving-and-publishing-roadmap.spec.ts` and `viewing-roadmap-snapshots.spec.ts`) to prove against PostgreSQL and the public read API that saving never changes what is public, that standalone publication after review updates it, and that lost-answer replay and co-lead conflict recovery hold end to end.

## Decisions

- **D1** (owner, 2026-12-30, EPC-033 R3 Q4, option C): retire **Save and publish** completely in API mode. This supersedes STY-217’s combined action and the part of STY-294 S4 and D2 retaining it. Review remains available from the banner after saving.
- **D2** (agent, 2026-12-30): remove editor use first. CHO-155 removes the combined API route after older editor clients have been accounted for. Keep standalone publication, unpublishing and deliberate rollback.
- **D3** (owner, 2027-01-02, STY-311 grilling R1–R2, with Opus): always label the post-save banner link **Review the version you saved** (`Adolygu'r fersiwn a gadwoch chi`) — dropping _"just"_ so it stays true while open and fits on one line in Welsh at 320 px/375 px — and keep the banner quiet when a co-lead saves a newer draft (S3, S4). Refines STY-294 S4's banner link labels only; header links stay **Review changes** / **Review draft**.
- **D4** (owner, 2027-01-02, STY-311 grilling R1 Q2a & R2, with Opus): keep the **Saved to shared draft** confirmation rather than clearing silently when what is public changes after saving `S1`, updating the wording accurately and dropping the link only when `S1` is no longer latest and a different version has been published since (S4, S5).
- **D5** (agent, 2027-01-02, grilling R1–R2, with Opus): keep STY-294's existing review-recognition and `ReviewRecovery` handover when a newer draft arrives before clicking the banner, over carrying banner-origin intent early; publishing a superseded save in place with the dismissible footer stays in STY-300 (D8–D10).
- **D6** (agent, 2027-01-02, grilling R1–R2, with Opus): store the publication ID active at save time (`P0` or `null`) on the draft notice so S4–S5 can tell whether publication changed without extra reads, and suppress auto-dismiss when another person's action removes the link so the explanation cannot vanish unread.
- **D7** (agent, 2027-01-02, grilling R1, with Opus): keep `SaveDraftDialog` role-neutral rather than adding publisher-only signposting inside the dialog, and withhold `savedSnapshotId` on replayed/recovered saves rather than guessing the latest snapshot (S1, S3).
- **D8** (agent, 2027-01-02, grilling R1, with Opus): retire the unused split-button primitives instead of keeping dead UI code (`knip`), and carry CHO-112 S1 in S7 so CHO-112 closes as `Superseded`.
- **D9** (agent, 2027-01-02, grilling R1, with Opus): keep `PrivateEditsBar`'s stacked `< sm` phone layout rather than collapsing to one row (needed for long Welsh copy and sync status), and collapse the dual save-mode plumbing to one draft-only path (S1, S2, S6).

## Starting point

Audited at `386ae6e1`:

- `roadmap-publishing.tsx` currently passes `alreadyMatchesPublished={publicationState(roadmap)?.kind === "up-to-date"}`, which tests the latest draft rather than `savedId` and contradicts the banner when a co-lead saves and publishes `S2` while `S1`'s banner is showing.
- `PublishOutcomeNotice` calls `useNoticeDwell(published && !reviewLink, onDismiss)`, which starts the 8-second auto-dismiss timer as soon as a live update drops `reviewLink`.
- `POST …/save` (`PublishMode.NONE`, which the editor sends) never calls `_publish` and never returns `409 roadmap.snapshot_unreadable` (among write paths, only publishing calls — standalone `POST …/publish`, `POST …/save-and-publish`, or legacy `republishIfPublished: true` until CHO-111 — do; snapshot detail `GET` can also return it).
- When `POST …/save` converges without creating a new snapshot (`apps/api/src/roadmaps_api/services/roadmap_save.py:638`), the API rolls back (releasing the roadmap lock) before reading `roadmap_now()`, so a concurrent co-lead save in that window can supply the returned `latestSnapshotId`; STY-311 keeps `apps/api/` untouched and pins the non-replayed response as STY-294 does today.
- `POST …/save-and-publish` stays live on the API until CHO-155 so pre-deploy tabs keep working; do not assert _"saving never publishes"_ as a server-wide invariant until CHO-155.
- `apps/editor/tests/e2e/full-stack/viewing-roadmap-snapshots.spec.ts` calls the `saveAndPublish` helper five times as test setup and must switch to save-then-publish via review.
- `docs/GLOSSARY.md` (Publish entry) and `docs/backlog/EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md` still describe API-mode **Save and publish** and `SplitButton`; update both when delivering this story, and leave root `README.md` (which describes Google Sheets) untouched.

## Out of scope

- Publishing a superseded save in place from comparison with the dismissible newer-draft footer and superseded-save tab label (STY-300).
- Retiring `POST …/save-and-publish` and `SaveAndPublishRoadmapRequest` from the API (CHO-155).
- Returning the original save's snapshot ID on an `Idempotency-Key` replay (STY-301 / future API change if needed).
- Google Sheets mode retirement (EPC-028).
