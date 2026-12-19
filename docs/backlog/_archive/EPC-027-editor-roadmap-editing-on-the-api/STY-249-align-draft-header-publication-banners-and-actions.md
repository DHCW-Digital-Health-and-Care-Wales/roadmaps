# STY-249: Align draft header publication banners and actions

- **Status**: Done
- **Type**: Feature + Copy + Docs
- **Area**: Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-008, ADR-010, ADR-015 §Editing, §Publication; ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — focused draft-header banner copy, compact icon-free button alignment, bilingual catalogues and component/page tests
- **Delivered**: _(PR link in merge history)_

## Summary

Updates the roadmap header's publication banners after review of the drafting and publishing changes. When an editor viewing a published roadmap with unpublished shared-draft changes also has private edits on screen, the blue status banner says they are viewing both the latest shared draft and their private edits rather than the shared draft alone. On an unpublished roadmap, the "Not published" banner's "Publish roadmap" button drops its globe icon and matches "Publish latest" in compact size and sentence case across API and Google Sheets modes. The quiet green "Published" line stays unchanged.

## Scope

Draft-header status presentation and publish button in `features/roadmaps/` (`RoadmapView` passing whether private edits are currently overlaid on the page through `RoadmapHeader` into `PublicationStatus`, and `PublishRoadmapButton` using compact `size="sm"` with no icon while **More → Publish / Unpublish roadmap** keeps `PublishedStateIcon`), new English and Welsh catalogue keys for the combined shared-draft-and-private-edits header state reviewed with the `copywriter` skill (`i18n/`), small glossary alignment on delivery (`docs/GLOSSARY.md`), and unit/component, page, accessibility/contrast and UI screenshot verification across API and Google Sheets modes.

## Acceptance criteria

### S1: The unpublished-changes header banner incorporates private edits when the editor holds them

**Given** a published roadmap in API mode whose shared draft is ahead of the active publication (`draft-ahead`)
**When** an assigned Product Lead or Tenant Admin has one or more private edits overlaid on the roadmap page (`countChanges(changes) > 0`: synced to server scratch, unsynced locally, or remaining locally after mid-edit `403` access loss until discarded)
**Then** the blue header status banner displays the combined title (`"Unpublished changes"`) and note (`"You're viewing the latest shared draft and your private edits. The public site shows the version published on {{date}}."`, falling back to `"You're viewing the latest shared draft and your private edits. The public site shows the version currently published."` when the publication date is unparseable), keeping the trailing **View published version**, **Snapshots** and **Publish latest** controls intact
**And** when no private edits are overlaid on the page (after saving or discarding the last edit, while initial scratch hydration is pending or failed, or for a Viewer or unassigned Product Lead), the banner continues to show `"Unpublished draft changes"` and `"You're viewing the shared draft…"`, the quiet green `"Published · … · No unpublished draft changes."` line (`up-to-date`) and `"Not published"` strip stay unchanged when private edits exist, and roadmap cards and navigation keep `"Unpublished draft changes"` unchanged

### S2: The "Not published" banner's "Publish roadmap" button matches "Publish latest" in size, icon-free style and sentence case

**Given** an unpublished roadmap viewed by a member who may publish it, in API mode or Google Sheets mode
**When** the roadmap header renders the `"Not published"` banner
**Then** the `"Publish roadmap"` button renders as a compact secondary button (`size="sm"`) with no leading globe icon — matching `"Publish latest"` — and uses sentence case (`"Publish roadmap"` in English, `"Cyhoeddi'r map trywydd"` in Welsh)
**And** its focusable-when-disabled behaviour, keyboard focus restoration on return from the snapshot page (API mode), confirmation flow (Google Sheets mode) and **More → Publish roadmap** (keeping its leading icon inside the **More** menu alongside the other icon-led menu items) stay unchanged

### S3: Welsh copy, glossary, accessibility, contrast and Sheets-mode compatibility hold

**Given** English (`en`) and Welsh (`cy`) locales, light and dark themes, desktop (`1280 px`) and phone (`375 px`) viewports, and both API and Google Sheets modes
**When** the updated `"Unpublished changes"` (with private edits) and `"Not published"` banners are rendered
**Then** every new or edited English and Welsh string follows the `copywriter` skill with key and placeholder parity, [GLOSSARY.md](../../../GLOSSARY.md)'s **Your private edits** and **Unpublished draft changes** entries note the combined header banner, both banners render without `role="status"` or `aria-live`, wrap cleanly without horizontal overflow and pass WCAG 2.2 AA contrast with zero axe violations, and before/after screenshots show both banners

## Tests

Follow `apps/editor/AGENTS.md` seams:

- Component tests in `publication-status.test.tsx` (English, Welsh, unparseable date fallback, `draft-ahead` with and without `hasPrivateEdits`, `up-to-date` unchanged with `hasPrivateEdits`, verifying no live region) and `roadmap-header.test.tsx` (wiring `hasPrivateEdits`, compact icon-free `"Publish roadmap"` trigger, and **More** keeping its icon).
- Page tests in `roadmap-detail-page-draft-save.test.tsx` and `roadmap-detail-page-read-only.test.tsx` proving the banner switches to `"Unpublished changes"` as soon as a private edit is overlaid on a `draft-ahead` roadmap (including mid-edit `403` until discarded) and reverts immediately on save or discard, stays `"Unpublished draft changes"` when initial scratch hydration fails, and never shows private-edit wording to Viewers or unassigned Product Leads.
- Existing API-mode accessibility (`tests/e2e/api/accessibility.spec.ts`), full-stack and Google Sheets header/structure Playwright suites to verify layout, focus, contrast and Sheets compatibility.

## Decisions

- **D1** (owner, 2026-12-19, post-delivery feedback #1–#2 & grilling R1 #3a): Keep no-private-edits `draft-ahead` copy unchanged (`"Unpublished draft changes"` / `"You're viewing the shared draft…"`), and with private edits show `"Unpublished changes"` / `"You're viewing the latest shared draft and your private edits. The public site shows the version published on {{date}}."` (keeping **Publish latest** intact).
- **D2** (owner, 2026-12-19, grilling R1 #1a): Keep the `up-to-date` (`3A1`) quiet green `"Published · {{date}} · No unpublished draft changes."` line (and `Not published`) unchanged when private edits exist, because it describes the shared draft vs publication without claiming `"You're viewing the shared draft"` and avoids layout churn on the first edit while `PrivateEditsBar` already anchors private edits at the foot.
- **D3** (owner, 2026-12-19, grilling R1 #2a): Derive `hasPrivateEdits` from edits currently overlaid on the page (`draftMode && countChanges(changes) > 0`) rather than `roadmapChangeCues().privateEdits`, so the banner always matches what is literally visible on screen (including un-discarded mid-edit `403` edits, and never claiming private edits are shown while initial scratch hydration is pending or failed).
- **D4** (owner, 2026-12-19, grilling R1 #4a): Drop the globe icon (`<PublishedStateIcon>`) and set `size="sm"` on `PublishRoadmapButton` in the `"Not published"` banner across both API and Google Sheets modes, while keeping the leading globe / crossed-eye icons on **More → Publish / Unpublish roadmap** so every item in **More** stays icon-led.
- **D5** (agent, 2026-12-19): Add sibling header catalogue keys (such as `unpublishedChangesWithPrivate*`) instead of altering `roadmaps.draftStatus.unpublishedChanges`, because `CHANGE_CUE_DEFINITIONS` shares `unpublishedChanges` on roadmap cards and navigation where shared draft changes and private edits stay distinct cues (`STY-189`, `STY-219`).

## Starting point

Audited at `50b167e4f`:

- `roadmaps.publishRoadmap.action.publish` is already sentence case in both catalogues (`"Publish roadmap"` in `en.ts`, `"Cyhoeddi'r map trywydd"` in `cy.ts`); the visual mismatch on `main` is `PublishRoadmapButton` omitting `size` (defaulting to `size="default"`, 40 px tall, `text-body`) and rendering `<PublishedStateIcon>`, whereas `publishLatestAction` uses `buttonVariants({ variant: "secondary", size: "sm" })` (32 px tall, `text-body-xs`, no icon).
- `PublishRoadmapButton` has a single render call site (`RoadmapHeader`'s `NotPublishedNotice` slot, shared by API and Google Sheets modes), so updating it aligns both modes; `PublishedStateIcon` remains in use by `RoadmapMoreMenu` (`PublishedStateItem`), so keep `published-state-icon.tsx`.
- `roadmaps.draftStatus.unpublishedChanges` is shared by `PublicationStatus` and `CHANGE_CUE_DEFINITIONS` (cards and navigation); keep it `"Unpublished draft changes"` and add dedicated keys for the combined banner state.

## Out of scope

- Changing the quiet green `"Published"` (`up-to-date`) line when private edits exist (D2).
- Roadmap card and navigation change-cue wording (`STY-189`, `STY-219`).
- Read-only snapshot framing and pinned-header layout ([STY-250](../../EPC-027-editor-roadmap-editing-on-the-api/STY-250-unify-read-only-snapshot-framing-and-slim-pinned-header.md)).

## Delivery

### Departures

- **Slow save read-back test expectation** (agent, routine alignment with D3): in `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-draft-save.test.tsx` (`updates the 3A header status cue immediately from the save response while list read-back is still pending (STY-228 S2)`), `useControllerSave` patches the cached roadmap list before read-back finishes while `PendingChangesStore` still holds the local edit overlaid until read-back settles; updated that test to assert `"Unpublished changes"` (with private edits) during the pending read-back window and `"Unpublished draft changes"` immediately once `finishListRead()` settles.
- **More-menu icon test seam** (agent, routine path drift): `## Tests` named `roadmap-header.test.tsx` for checking that **More** keeps its leading `<PublishedStateIcon>`, whereas the test lives at the closer `apps/editor/src/features/roadmaps/components/roadmap-more-menu.test.tsx` seam so both **Publish roadmap** and **Unpublish roadmap** are held once without header-level duplication.

### Contract for dependents

- **`PublicationStatusProps.hasPrivateEdits` & `RoadmapHeaderProps.hasPrivateEdits`** (`apps/editor/src/features/roadmaps/components/publication-status.tsx`, `roadmap-header.tsx`, `pages/roadmap-detail-page.tsx`): optional boolean defaulting to `false`, derived strictly in `RoadmapView` as `draftMode && countChanges(changes) > 0` (D3). Affects only `status.kind === "draft-ahead"` (`3A2`); `"up-to-date"` (`3A1`) and `"not-published"` (`3A4`) ignore it (D2).
- **Combined header catalogue keys** (`apps/editor/src/i18n/locales/{en,cy}.ts`): `roadmaps.draftStatus.unpublishedChangesWithPrivate`, `unpublishedChangesWithPrivateNote` (`{{date}}`) and `unpublishedChangesWithPrivateNoteFallback`. `roadmaps.draftStatus.unpublishedChanges` stays `"Unpublished draft changes"` / `"Newidiadau drafft heb eu cyhoeddi"` for `CHANGE_CUE_DEFINITIONS` (cards and navigation, D5).
- **`PublishRoadmapButton`** (`apps/editor/src/features/roadmaps/editing/published-state-dialog.tsx`): renders `<Button variant="secondary" size="sm" focusableWhenDisabled ...>` with no leading `<PublishedStateIcon>` across both API and Google Sheets modes; `PublishedStateIcon` remains in `published-state-icon.tsx` for `RoadmapMoreMenu`'s **Publish / Unpublish roadmap** items (D4).

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | Red-then-green in `apps/editor/src/features/roadmaps/components/publication-status.test.tsx` (`incorporates private edits into 3A2 draft-ahead…`, unparseable date fallback, `keeps 3A1 up-to-date and 3A4 not-published unchanged…`), `apps/editor/src/features/roadmaps/components/roadmap-header.test.tsx` (`wires hasPrivateEdits into 3A2 draft-ahead and reverts to shared-draft copy when false`), `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-draft-save.test.tsx` (pending/failed hydration, synced hydration, discard, unsynced local edit, save, slow read-back settlement, mid-edit `403` until discard), `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-read-only.test.tsx` (Viewer and unassigned Product Lead), `apps/editor/tests/e2e/api/accessibility.spec.ts` (API `3A2` + private edits, cards and navigation)                           |
| S2       | Red-then-green in `apps/editor/src/features/roadmaps/components/roadmap-header.test.tsx` (`renders Publish roadmap without a leading icon and keeps focusable-when-disabled behaviour`), `apps/editor/src/features/roadmaps/components/roadmap-more-menu.test.tsx` (`keeps a leading decorative icon on More -> Publish / Unpublish roadmap`), `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-draft-save.test.tsx` (return focus restoration on snapshot back link), `apps/editor/tests/e2e/structure.spec.ts`, `focus-indicator.spec.ts`, `roadmap-controls.spec.ts`, `publishing-roadmap.spec.ts`, `apps/editor/tests/e2e/accessibility.spec.ts`, `apps/editor/tests/e2e/api/accessibility.spec.ts`, and before/after screenshots under `.artifacts/screenshots/STY-249/` confirming compact `size="sm"` alignment with `Publish latest` across API and Google Sheets modes |
| S3       | `apps/editor/src/i18n/catalogue.test.ts` (key, placeholder and tag parity), `apps/editor/src/features/roadmaps/components/publication-status.test.tsx` (Welsh `3A2` + fallback, no live region), `apps/editor/tests/e2e/api/accessibility.spec.ts` (light/dark WCAG 2.2 AA axe scans on both banners + 375 px Welsh reflow without horizontal overflow covering `"Newidiadau heb eu cyhoeddi"` and `"Cyhoeddi'r map trywydd"`), `apps/editor/tests/e2e/accessibility.spec.ts` (Sheets light/dark/Welsh phone axe scans), `docs/GLOSSARY.md` (`Your private edits` and `Unpublished draft changes` entries), and before/after screenshots under `.artifacts/screenshots/STY-249/`                                                                                                                                                                                                            |
