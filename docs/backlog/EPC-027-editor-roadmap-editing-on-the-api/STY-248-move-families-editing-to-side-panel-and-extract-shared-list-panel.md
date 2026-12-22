# STY-248: Move family editing to the side panel and extract shared list-panel controls

- **Status**: Needs grilling — UX choices settled in D3 (`shared-lists-ux-analysis`, 2026-12-21), `STY-242` is `Proposed` and `STY-078` settled `SidePanel` (D5, 2026-12-22); awaits its own story grilling before moving to `Proposed`
- **Type**: Feature + Refactor + Copy
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-078](../EPC-019-edit-panels-that-keep-their-buttons-in-view/STY-078-settle-on-one-way-to-edit-after-the-trial.md) (hard — settled side panel), [STY-242](../EPC-026-roadmaps-lists-and-versioned-api/STY-242-tenant-category-create-and-update-api.md) (hard — replaces `nameEn` with paired bilingual `name` on `PATCH /families/{familyId}` per D9 and adds `GET /families/{familyId}/usage`), [STY-134](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-134-editor-api-family-add-change-wiring-tenant-holds-and-admin-e2e.md) (hard, Done); [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design) settled (2026-12-21)
- **Binding ADRs**: ADR-002, ADR-005, ADR-008, ADR-010, ADR-013, ADR-015, ADR-017 §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

Moves Product Family add and change editing from inline cards into the settled right-hand side panel across both Google Sheets and API modes, matching how roadmaps and items are edited (`STY-078`), and extracts shared list-panel, confirmation and conflict-review primitives for Categories (`STY-245`) and Organisations (`STY-246`). In API mode, family forms also add an optional Welsh name field, while Google Sheets keeps Welsh family names read-only (`ADR-013`). Retiring families stays out of scope (`IDA-004`). Panel confirmation, conflict review and Welsh field placement are settled in D3; story grilling confirms remaining delivery details.

## Scope

Domain family input/edit types and `ApiRoadmapRepository` support for optional Welsh family names (`domain/`, `infrastructure/roadmaps-api/`, keeping Google Sheets Welsh values untouched per `ADR-013`), refactoring `FamiliesSection` add/change flows onto the settled `SidePanel` shell (`components/layout/side-panel.tsx`, `DialogContent position="right"`) across both Sheets and API modes (`features/roadmaps/`), extracting reusable shared-list panel, blast-radius confirmation and per-field conflict-review components for `STY-245`–`STY-247`, bilingual English and Welsh copy reviewed with the `copywriter` skill (`i18n/`), an `ADR-008` amendment note clarifying that reference-list names are edited as English + optional Welsh pairs distinct from future Welsh roadmap-prose editing, and unit, MSW, jsdom, Sheets E2E and full-stack Playwright tests.

## Acceptance criteria

### S1: Family add and change open in the settled side panel in both Google Sheets and API modes, using reusable shared-list primitives

**Given** a user allowed to edit Product Families in either Google Sheets mode or API mode (`lists:edit`) viewing the shared lists page
**When** they choose Add a family or Change on an existing family
**Then**:

- The form opens in `FormDialog`'s settled right-hand side panel on desktop/tablet (and bottom sheet on phones) rather than inline inside the list or card, keeping pinned header/footer actions, Escape/close behaviour and opener focus return (`STY-078`, `EPC-011`)
- The list-entry panel shell, blast-radius confirmation and per-field conflict-review primitives are extracted cleanly so `STY-245`, `STY-246` and `STY-247` reuse them without duplicating dialog, confirmation or conflict scaffolding
- Cancelling, closing or saving returns focus cleanly to the opener or updated row with zero regressions in Google Sheets mode (including copied-cell atomic rewrites and `members-changed` / `row-changed` conflict recovery)

### S2: API-mode family forms support optional Welsh names while Google Sheets stays read-only for Welsh

**Given** a Tenant Admin adding or changing a Product Family in API mode, and a user adding or changing a Product Family in Google Sheets mode
**When** they open Add or Change on a family and submit
**Then**:

- In API mode, Add and Change include an optional Welsh name input (placed per `shared-lists-ux-analysis`, with no control-level `lang` attribute per `ADR-008` and `<WrittenText written="cy">` wherever displayed), mapping empty string `""` in domain state to `null` on `POST /families` (`name.cy`) and `PATCH /families/{familyId}` (`nameCy: { base, value }`, where `value: null` clears an existing Welsh name)
- Local validation checks Welsh name length (`<= 300` code points) and applies `CHO-080`'s settled invisible-character rule, while allowing blank Welsh names and per-field conflict review when `nameCy` conflicts concurrently
- In Google Sheets mode, no Welsh name input is shown and existing `Name (cy)` cells remain untouched (`ADR-013`)

### S3: Role, session, tenant-isolation and write-hold invariants stay intact across both modes

**Given** API-mode `Product Lead`s, `Viewer`s, `Admin`s whose session expires or whose role drops mid-session, multi-tenant navigation, and Google Sheets mode
**When** they view or interact with `FamiliesSection`
**Then**:

- API `Product Lead`s and `Viewer`s continue seeing no Add or Change controls and keep the quiet Admin-only note (`STY-133`, `STY-134`)
- An open side panel survives a mid-session `lists:edit` drop and surfaces `403` cleanly on submit; submitting after session expiry runs reconnect first; switching tenants closes and resets open panels and notices without locking or holding another tenant; lost network answers settle cleanly via existing family settlement and tenant-scoped `WriteHold`s

### S4: Accessibility, bilingual copy, `ADR-008` rule, dual-mode E2E and screenshots hold

**Given** desktop and phone viewports, light and dark themes, English and Welsh locales, Google Sheets fake-backed E2E and the real API + PostgreSQL full-stack suite
**When** component, accessibility and Playwright suites run
**Then**:

- Keyboard focus, modal dismissal and axe checks pass with zero violations across Add, Change, confirmation and conflict states on desktop and phone
- Every new English and Welsh string follows the `copywriter` skill (`ADR-008`), and `ADR-008` records that reference-list entry names are English + optional Welsh pairs edited together rather than part of the later Welsh roadmap-prose pass
- Existing Sheets-mode family E2E tests pass on the side panel, a parallel-safe full-stack Playwright spec in `cwm-aur` adds and updates a retry-unique family including setting and clearing its Welsh name, and before/after UI screenshots are published on the PR

## Tests

Follow `apps/editor/AGENTS.md` seams: pure domain tests for optional Welsh family input validation and paired `name` change/conflict handling, stateless MSW tests for `ApiRoadmapRepository.addFamily` / `changeFamily` (`""` ↔ `null` mapping and paired `name` conflicts), jsdom page and shared-component tests covering both Sheets and API modes, Sheets-mode Playwright E2E and a parallel-safe full-stack Playwright spec in `cwm-aur`.

## Open questions

- **Q4**: Delivery sequencing for the settled D3 layout (the layout itself is settled; only which story ships it is open): should `STY-248` introduce the top section tabs (`Families | Categories | Organisations`) and right-aligned `+ Add a family` toolbar across Sheets and API modes now, or keep the single-page layout until `STY-245`?
  - (a) Ship the tabs and toolbar in `STY-248` (recommended) — lands the shared page frame once so `STY-245` and `STY-246` only wire their editable sections.
  - (b) Keep the single-page layout in `STY-248` and move tabs/toolbar to `STY-245` — keeps `STY-248` focused on side-panel extraction, deferring the page-layout shift.
- **Q5**: How should Google Sheets mode populate the in-panel blast-radius confirmation step (D3) when `GET /families/{familyId}/usage` exists only in API mode?
  - (a) Derive affected roadmaps from the already-loaded `roadmaps` list in Sheets mode while using `GET /families/{familyId}/usage` in API mode (recommended) — preserves Sheets's current confirmation accuracy with no extra spreadsheet read.
  - (b) Show a generic confirmation warning without roadmap counts in Sheets mode — simpler Sheets branch, less informative than today's `FamilyChangeDialog`.
- **Q6**: After saving a family change or addition in `SidePanel`, where should focus land (S1 mentions opener or updated row; today's `FamiliesSection` moves focus to the outcome notice)?
  - (a) Move focus to the section outcome notice on save, and return to the opener (or heading if removed) on cancel/close (recommended) — matches existing `FamiliesSection` and `STY-134` focus announcements.
  - (b) Always return focus to the opener (or updated row's Change button) via `SidePanel`'s `finalFocus` and rely on a polite live region for the notice — simpler `SidePanel` wiring, changes existing family-save focus order.
- **Upstream blockers**: None — `shared-lists-ux-analysis` (D3), `STY-242` (`Proposed`, D7–D9) and `STY-078` (`Proposed`, D3–D5) are all settled.

## Decisions

- **D1** (owner, 2026-12-18; expanded 2026-12-21 via `DEF-065` D5): Reference-list entry fields (Families, Categories, and Organisations' `Full name`, `Short name` and optional `Abbreviation`) are short official pairs edited as English + optional Welsh inputs now, distinct from the deferred Welsh roadmap-prose editing experience; Families joins Categories and Organisations in supporting optional Welsh names in API mode so the shared lists page is consistent, with an intuitive bilingual English/Welsh editing UX pattern chosen in `shared-lists-ux-analysis` rather than fixed in advance.
- **D2** (owner, 2026-12-18): Moving `FamiliesSection` from inline forms onto the settled side panel (`STY-078`) is delivered as its own cross-mode story ahead of `STY-245` so Sheets-mode refactors and reusable list-panel primitives stay cleanly separated from API-only Category and Organisation features.
- **D3** (owner, 2026-12-21, [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design)): Resolves Q1(a) (in-panel blast-radius confirmation step when `Change` panel is open and `usage > 0`, backed in API mode by `STY-242`'s `GET /families/{familyId}/usage` for accurate draft + pinned-publication impact), Q2(b) (dedicated conflict-only step inside the side panel reusing `FamilyConflictReview`'s `DismissibleNotice variant="warning"` + `Yours`/`Theirs` cards), and Q3(a) (stacked concept `<fieldset>` English/Welsh pairs with `EN` DHCW Blue `--status-info-*` and `CY` DHCW Plum `--dhcw-nhsw-colour-tag-pink-*` tags, inverted in dark theme). Also introduces top section tabs (`Families | Categories | Organisations`) and right-aligned `+ Add a family` on the section toolbar.
- **D4** (owner, 2026-12-21, `STY-243` grilling R2 #1a, with Opus): Adopts `STY-242` D9 — `PATCH /families/{familyId}` uses paired `name: { base: { en, cy }, value: { en, cy } }` beside `colour` (with `STY-242` updating `lists.ts`'s `zFamilyConflictParams` to 2 fields `name` (`{ en, cy }`) and `colour` (`string`) in its PR), so `STY-248` wires API-mode Welsh family editing and one paired Name conflict card in `FamilyConflictReview` rather than expanding to 3 split conflict fields. Changes: S2.
- **D5** (owner, 2026-12-22, `STY-078` grilling R2 #1a–#2a, with Opus): Builds `STY-248`'s shared list-entry panel shell on `STY-078`'s app-wide `SidePanel` (`apps/editor/src/components/layout/side-panel.tsx`, composing `DialogContent position="right"` with uniform `disablePointerDismissal`, `busy`-guarded close and required `finalFocus`), composing `<DialogHeader>` / `<DialogTitle ref={titleRef} tabIndex={-1}>` / `<DialogBody>` / `<DialogForm>` / `<DialogFooter>` directly for its three-step edit / confirmation / conflict flow (`FormDialog` is deleted in `STY-078`). Changes: Scope, S1.

## Starting point

Audited at `803f2b719` (updated at `d609287cf` for `STY-242` D9):

- `FamiliesSection` (`features/roadmaps/families/families-section.tsx`) writes through `RoadmapRepository.addFamily` and `changeFamily` in **both** Google Sheets and API modes (`api-roadmap/lists.ts:178` currently hardcodes `name: { en: input.name, cy: null }`, while `POST /families` already accepts `name.cy`).
- Because `RoadmapRepository` is shared with Sheets (`describeRoadmapRepositoryContract`), optional Welsh editing on `FamilyInput` / `FamilyEdit` must preserve Sheets's read-only `Name (cy)` rule (`ADR-013`) — e.g. Sheets ignores/omits Welsh changes and `FamiliesSection` renders the Welsh input only in API mode.
- `ADR-008` (_DEF-041/DEF-042 amendments_) requires **no control-level `lang` attribute** on editable `<input>` controls (so the Welsh/English accessible label language is never overridden); mark displayed Welsh names with `<WrittenText written="cy">`.
- `FamilyEntry` already displays `family.name.cy` or `"No Welsh name"`, and `family.name.cy` in the domain model uses `""` when absent (`to-localised-text.ts:6-11` maps `null` → `""`).
- `STY-242` D9 replaces `nameEn` with paired `name: { base: { en, cy }, value: { en, cy } }` on `PATCH /families/{familyId}` and updates `apps/editor/src/infrastructure/roadmaps-api/api-roadmap/lists.ts` to parse 2-field `family.conflict` (`name` with `current: { en, cy }`, `colour` with `current: string`) in its own PR; `STY-248` exposes the Welsh input and renders both `EN`/`CY` lines inside the paired Name conflict card.

## Out of scope

- Retiring and reinstating Product Families (`IDA-004`).
- Assigning or unassigning roadmaps directly from the family editing panel (`IDA-007`).
- Editing Categories ([STY-245](STY-245-editor-api-category-add-and-change-for-tenant-admins.md)) and Organisations ([STY-246](STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md), [STY-247](STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).
- Google Sheets Welsh family name editing (`ADR-013`).
