# STY-139: Role- and assignment-aware read-only gating on the roadmap detail page

- **Status**: Done — `Roadmap` carries required `canEdit`/`canPublish`, and the roadmap's
  page shows a Viewer or an unassigned Product Lead a clean read-only page
- **Type**: Feature + Copy
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-138](STY-138-editor-api-roadmap-items-read-match-lists-and-viewing-e2e.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — adds required `canEdit`/`canPublish` booleans on `Roadmap`, wires clean read-only states on `RoadmapDetailPage` with no interim flags, and adds multi-role E2E
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/461

## Summary

Makes the roadmap detail page role- and assignment-aware using required `canEdit` and `canPublish` booleans on `Roadmap` (supplied by the API in API mode and `true` in Sheets mode, with zero temporary interim gating flags). Viewers and unassigned Product Leads see a clean read-only detail page — standalone Refresh button, read-only empty states, quiet `"No items"` under empty placements, a quiet read-only permission note, and zero Edit, Add, Quick add, Move, Reorder, Remove or Publish/Unpublish buttons — while Admins and assigned Product Leads see both edit and publish controls.

## Scope

Domain `Roadmap` type (`canEdit: boolean`, `canPublish: boolean`), Sheets/API/in-memory repositories setting both fields, `RoadmapDetailPage` and its subcomponents (`RoadmapHeader`, `RoadmapMoreMenu`, `NotPublishedNotice`, `EditableProductDetails`, `RoadmapItems`, `EditableItem`, `CompactItemRow`), bilingual copy (`en.ts`, `cy.ts` via the `copywriter` skill), component tests, `FakeApi` / API E2E, full-stack Playwright multi-role E2E, and before/after screenshots (`screenshots.md`). No backend changes (`STY-137`) and no write-mutation wiring (`STY-142`, `STY-149`).

## Acceptance criteria

### S1: Required `canEdit` and `canPublish` capability fields on `Roadmap` with zero interim flags (R1 Q8a, R2 Q3a)

**Given** a `Roadmap` returned by any `RoadmapRepository`
**When** `listRoadmaps()` or `addRoadmap()` returns a roadmap
**Then**:

- `Roadmap` (`apps/editor/src/domain/roadmap/roadmap.ts`) carries required `canEdit: boolean` and `canPublish: boolean` fields (no optional fallbacks or `mode === "sheets"` checks in UI components)
- `GoogleSheetsRoadmapRepository` and `createInMemoryRoadmapRepository` set `canEdit: true, canPublish: true` (overridable in test helpers); `ApiRoadmapRepository.toRoadmap` maps `roadmap.canEdit` and `roadmap.canPublish` directly from `RoadmapResponse`
- `RoadmapDetailPage` reads `roadmap.canEdit` and `roadmap.canPublish` directly with **no** temporary pre-`STY-142` or pre-`STY-149` gating flags (reversing `STY-139` D1, since there are no live API users before MVP and clicking an unwired write already surfaces the translated `"This can't be changed here yet."` message)

### S2: Clean read-only controls, header and empty states when `!canEdit` and/or `!canPublish` (R1 Q9a)

**Given** a user viewing a roadmap on `RoadmapDetailPage`
**When** `roadmap.canEdit` is `false` and/or `roadmap.canPublish` is `false`
**Then**:

- When `!canEdit`:
  - `RoadmapHeader` hides `AddItemButton`, and `RoadmapMoreMenu` omits `"Edit product details"`
  - `EditableProductDetails` omits `EditControls` (`ProductDetails` receives no `actions`, while the disclosure itself remains readable)
  - `RoadmapItems` omits `QuickAdd` in every placement, omits `ItemDialog`/`RemovalDialog` triggers, and on an empty roadmap (`0 items`) omits `AddItemButton` and replaces the `"Add what the product is doing now, next and later."` prompt with read-only bilingual copy (e.g. `"This roadmap doesn't have any items yet."`, reviewed via `copywriter`)
  - For any placement with `0 items` on a populated roadmap when `!canEdit`, all six placement headings remain rendered (so `JumpToMenu` and `PlacementLinks` targets stay valid and consistent) with quiet muted `"No items"` (`roadmaps.items.noneInPlacement`) in place of an empty `<ul>`
  - `EditableItem` renders `RoadmapItemCard` with no `actions`, and `CompactItemRow` with optional `actions`/`drop` omitted (rendering no empty action or drop wrapper containers while keeping chevron expand/collapse and `ItemFields` working)
- When `!canPublish`:
  - `RoadmapMoreMenu` omits `"Publish roadmap"` / `"Unpublish roadmap"`
  - On an unpublished roadmap (`!roadmap.published`), `NotPublishedNotice` still renders (`"Not published"` / `"The public site doesn't show this roadmap."`) **without** `PublishRoadmapButton`
- When **both** `!canEdit` and `!canPublish` (only Refresh would remain in More):
  - `RoadmapHeader` renders the existing standalone `RefreshButton` (icon-only below `640px` (`sm:`), matching `RoadmapsPage`) instead of a 1-item `"More"` dropdown
- When `canEdit` and `canPublish` are both `true` (Sheets mode, API Admin, API assigned Product Lead): every control renders and behaves identically to today

### S3: Quiet read-only permission note when `roadmap.canEdit === false` (R1 Q10a)

**Given** a user viewing a roadmap where `roadmap.canEdit === false` (Viewer or unassigned Product Lead)
**When** `RoadmapHeader` renders
**Then**:

- A quiet muted line renders under the roadmap's facts block explaining in English and Welsh that only Admins and assigned product leads can edit this roadmap (using the glossary's **Admin** and **Product Lead** terms, reviewed via the `copywriter` skill, mirroring `STY-133`'s quiet note on `/families`)
- The note does not render when `roadmap.canEdit === true` (and hides visually with the details block when the header sticks, via `LEFT_OUT`)

### S4: Multi-role component tests, full-stack Playwright E2E and screenshots

**Given** the API-mode editor build running against the real API + PostgreSQL
**When** component, API E2E, full-stack E2E and Sheets regression tests run
**Then**:

- Component tests cover all capability combinations (`canEdit`/`canPublish` true/false, standalone `RefreshButton`, read-only empty roadmap, empty placement `"No items"` with `JumpToMenu`, unpublished notice without Publish button, read-only `CompactItemRow` expand/collapse, and English + Welsh read-only permission note)
- Full-stack Playwright E2E verifies:
  - Viewer (`Huw Thomas`) on `nhs-wales-app` (all six placements populated), `welsh-nursing-care-record` (partially populated, with empty placements) and `national-data-resource` (unpublished, empty): sees standalone Refresh button, read-only note, `"No items"` under empty placements on `welsh-nursing-care-record`, `"Not published"` notice without Publish button and read-only empty-roadmap copy without Add button on `national-data-resource`, and zero Edit/Add/Quick-add/Move/Remove/Publish controls across all three
  - Unassigned Product Lead (`Lowri Williams`) on `welsh-nursing-care-record`: sees the clean read-only detail page, `"No items"` under empty placements and the read-only note
  - Admin (`Rhiannon Davies`) on `choose-pharmacy` and assigned Product Lead (`Lowri Williams`) on `nhs-wales-app` / `choose-pharmacy`: see Add an item, More (with Edit product details and Publish/Unpublish), card Edit/Move/Remove and Quick add controls, and no read-only note
- Before/after screenshots are captured in light and dark themes at desktop (`1280px`) and phone (`375px`), plus Welsh width checks across breakpoints (`validation.md` Visible UI row) and axe accessibility checks on the read-only detail page; Sheets-mode E2E stays green with zero regressions

## Tests

- Component tests in `roadmap-detail-page.test.tsx` / `roadmap-detail-page-items.test.tsx` (and `roadmap-header.test.tsx` / `compact-item-row.test.tsx`) for `canEdit`/`canPublish` combinations, standalone Refresh button, read-only empty states, `JumpToMenu` targets and Welsh read-only copy.
- Full-stack Playwright E2E spec covering Viewer, unassigned Product Lead, assigned Product Lead and Admin on seeded DHCW roadmaps + axe check + Welsh breakpoint check + Sheets regression.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus — **reversed by D2**): keep API-mode roadmap/item edit controls gated off until `STY-149` wires `publishRoadmapChanges` so users cannot build pending edits that fail with `not-implemented` when publishing in `STY-142`.
- **D2** (owner, 2026-12-05, grilling R1 Q8a & R2 Q3a, with Opus): reverse D1 and drop **all** temporary interim gating flags (both edit and publish) — there are no live API users before MVP, so throwaway flags are wasted effort. Add required `canEdit: boolean` and `canPublish: boolean` to `Roadmap` (supplied by each repository, `true` in Sheets mode) and wire `RoadmapDetailPage` directly to them.
- **D3** (owner, 2026-12-05, grilling R1 Q9a & Q10a, with Opus): when `!canEdit && !canPublish`, render standalone `RefreshButton` instead of a 1-item More dropdown; keep all six placement headings with quiet `"No items"` (`roadmaps.items.noneInPlacement`) for empty placements; show read-only empty-roadmap copy without Add button; keep `NotPublishedNotice` without Publish button; omit empty `CompactItemRow` action/drop wrappers; and show a quiet muted read-only permission note when `roadmap.canEdit === false` (reviewed with `copywriter`).

## Starting point

- Audited at `37bbd72e`:
  - Only 7 files in `apps/editor/src/` construct a `Roadmap` literal (`test-roadmap.ts`, `new-roadmap.ts`, `roadmap-index-parser.ts`, `api-roadmap-repository.ts`, `list-match.test.ts`, `roadmap-index-parser.test.ts`, `api-roadmap-repository.test.ts`), making required `canEdit`/`canPublish` fields a compact change.
  - `apps/editor/src/features/roadmaps/components/refresh-button.tsx` already provides the standalone `RefreshButton` used by `RoadmapsPage`; `apps/editor/src/i18n/locales/en.ts:583` already defines `roadmaps.items.noneInPlacement` (`"No items"`); `en.ts:1197` already defines `not-implemented` (`"This can't be changed here yet."`).
  - `NotPublishedNotice` (`not-published-notice.tsx`) currently requires `action: ReactNode`; make `action` optional so `!canPublish` renders the notice cleanly with no button.
  - `apps/editor/tests/e2e/full-stack/fixtures/test.ts:23-29` currently defines Viewer and Product Lead personas only; add the seeded DHCW Admin (`Rhiannon Davies`, from `apps/api/tools/seed/personas.py`) to the fixture for S4's Admin E2E.

## Out of scope

- Wiring `setRoadmapPublished` (`POST /publish`, `POST /unpublish`) in the editor ([STY-142](../../EPC-027-editor-roadmap-editing-on-the-api/STY-142-editor-api-publish-unpublish-toggle-tenant-hold-and-e2e.md)).
- Wiring `publishRoadmapChanges` and editing/conflict review ([STY-149](../../EPC-027-editor-roadmap-editing-on-the-api/STY-149-editor-api-roadmap-item-editing-wiring-scoped-hook-and-e2e.md), [STY-150](../../EPC-027-editor-roadmap-editing-on-the-api/STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md)).
- Mid-session role-drop handling for open edit forms (covered naturally once editing writes go live in `STY-149`).

## Delivery

### Departures

- **The capability cases at the page seam** (agent, S4): each control's rule reads the
  roadmap the page holds, so every capability case is one test in
  `roadmap-detail-page-read-only.test.tsx`, the lowest seam that holds them all (root
  `AGENTS.md`), rather than one file per component as _Tests_ lists.
- **"Make it match" is gated too** (agent, S2): it writes, so it shows only with
  `canEdit`, and its hint "Choose its family under Product details." goes with it. No
  roadmap the API lists is out of step (`STY-138`) and every Sheets roadmap has
  `canEdit`, so neither mode changes today.
- **A data source with no roles** (agent, S1): `planNewRoadmap` (the domain's plan of an
  added roadmap, used by the Sheets adapter and the in-memory double) and the Sheets
  roadmap index parser set both `true`; `createTestRoadmap` defaults both to `true`,
  overridable. The parser test's three literal roadmaps gained the two fields.
- **The read-only empty roadmap keeps its title** (agent, S2, `copywriter`): "No items
  yet" stays and the description becomes "What the product is doing now, next and later
  will show here.", since the record's example said the title again.
- **The permission note says "change"** (agent, S3, `copywriter`): "Only admins and
  assigned product leads can change this roadmap.", as `STY-133`'s note on the Families
  page says "add or change".
- **The API suite scans and measures; the journeys run full-stack** (agent, S4): as
  `STY-138`, axe scans the read-only page and an empty, not published, read-only page in
  both themes from `FakeApi` (`tests/e2e/api/accessibility.spec.ts`), and
  `tests/e2e/api/read-only-roadmap.spec.ts` holds the Welsh widths: 375 px, then 639 and
  640, 767 and 768, 1023 and 1024 px, at the top and once stuck. `FakeApi.readOnly(slug)`
  lists a roadmap as a Viewer gets it. The roles' journeys are
  `tests/e2e/full-stack/roadmap-rights.spec.ts`.
- **`RefreshButton` takes a `className`** (agent, S2): it stands in More's cell of the
  header's grid narrower than a tablet.
- **Jump to starts the narrow row without Add** (agent, S2, from review): narrower than
  a tablet, with no "Add an item" before it, Jump to spans the header's third row from
  its start, rather than sit a gap in from the title.
- **Changes pending before a role is lost** (agent, S2): a member whose `canEdit` a
  Refresh reads as gone keeps each card's and row's tags and a placement's "Order
  changed", with no Edit, Move, Remove, Undo changes or Undo order. The pending bar's
  publish and discard still follow the pending changes, not `canEdit`: the API's
  refusal of the write is the control there (`STY-149`), and gating the bar for a role
  dropped mid-session is out of scope.

### Contract for dependents

- `Roadmap.canEdit` and `Roadmap.canPublish` are required: the API adapter maps them from
  `RoadmapResponse`, and a data source with no roles sets both `true`.
- The roadmap's page reads them from the roadmap as read. With `canEdit` it offers "Add
  an item", "Edit product details", quick add, each item's Edit, Move, Remove and Undo
  changes, each placement's Undo order, and "Make it match"; with `canPublish`, "Publish
  roadmap" and "Unpublish roadmap" (the notice's and More's). `STY-142` and `STY-149`
  wire those controls' writes behind these gates. The pending bar is behind neither: it
  follows pending changes, which a member may hold after losing `canEdit`, so `STY-149`
  handles the API's refusal of its write.
- `RoadmapMoreMenu`'s `onEdit`, `NotPublishedNotice`'s `action` and `CompactItemRow`'s
  `actions` and `drop` are optional; `EditableItem`, `RoadmapItems` and
  `PlacementHeading` take `canEdit`, and `PendingMarks` (`edit-controls.tsx`) shows an
  item's tags with no control.
- `FakeApi.readOnly(slug, tenantSlug = "dhcw")` lists that roadmap with both `false`;
  the full-stack fixture names DHCW's seeded Admin, `RHIANNON`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `api-roadmap-repository.test.ts` (each roadmap's rights as the API answers them, three combinations, and the whole mapping), `new-roadmap.test.ts`, the repository contract's lists for the Sheets adapter and the in-memory double: red before the code                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| S2, S3   | `roadmap-detail-page-read-only.test.tsx` (15 tests): the header's controls for each capability combination, Refresh in place of More and reading again, items with no control and _No items_ under each empty placement, Jump to keeping all six and jumping to an empty one, product details with no Edit, a compact row opening and closing with no control, the empty not published roadmap, the notice with and without Publish roadmap, changes pending before the rights were lost (tags kept, no Undo order), "Make it match", and the Welsh copy. Written after the code; each new condition shown red by breaking it alone, but the compact row's two omitted wrappers, a gap jsdom can't see (the screenshots show it) |
| S4       | `tests/e2e/full-stack/roadmap-rights.spec.ts` (4 tests: Viewer on three roadmaps, unassigned Product Lead, Admin, assigned Product Lead); `tests/e2e/api/accessibility.spec.ts` (2 new scans, both themes); `tests/e2e/api/read-only-roadmap.spec.ts` (7 widths in Welsh); Sheets-mode `pnpm editor:test:e2e` green; screenshots in the PR                                                                                                                                                                                                                                                                                                                                                                                       |
| Gate     | full gate on the branch before review, and again at the reviewed head after the review fixes: `pnpm repo:test` 379; `pnpm editor:test` 183 files, 3810 tests (3811 after); `pnpm editor:build`; `pnpm editor:test:e2e` 455 passed; `pnpm editor:test:e2e:api` 35 passed; `pnpm editor:test:e2e:full-stack` 14 passed, 1 skipped (as before); `pnpm knip`, `api-types` checks (9 tests), skill scripts (75), `pnpm test:docs` (159)                                                                                                                                                                                                                                                                                               |
