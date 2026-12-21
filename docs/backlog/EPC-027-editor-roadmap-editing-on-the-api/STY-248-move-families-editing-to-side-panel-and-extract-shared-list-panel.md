# STY-248: Move family editing to the side panel and extract shared list-panel controls

- **Status**: Needs grilling — UX choices (Q1–Q3) settled in `shared-lists-ux-analysis` (2026-12-21); story grilling confirms remaining delivery details
- **Type**: Feature + Refactor + Copy
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-078](../EPC-019-edit-panels-that-keep-their-buttons-in-view/STY-078-settle-on-one-way-to-edit-after-the-trial.md) (hard — settled side panel), [STY-242](../EPC-026-roadmaps-lists-and-versioned-api/STY-242-tenant-category-create-and-update-api.md) (hard — adds optional `nameCy` to `PATCH /families/{familyId}` and `GET /families/{familyId}/usage`), [STY-134](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-134-editor-api-family-add-change-wiring-tenant-holds-and-admin-e2e.md) (hard, Done); [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design) settled (2026-12-21)
- **Binding ADRs**: ADR-002, ADR-005, ADR-008, ADR-010, ADR-013, ADR-015, ADR-017 §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

Moves Product Family add and change editing from inline cards into the settled right-hand side panel across both Google Sheets and API modes, matching how roadmaps and items are edited (`STY-078`), and extracts shared list-panel, confirmation and conflict-review primitives for Categories (`STY-245`) and Organisations (`STY-246`). In API mode, family forms also add an optional Welsh name field, while Google Sheets keeps Welsh family names read-only (`ADR-013`). Retiring families stays out of scope (`IDA-004`). Panel confirmation, conflict review and Welsh field placement are settled in D3; story grilling confirms remaining delivery details.

## Scope

Domain family input/edit types and `ApiRoadmapRepository` support for optional Welsh family names (`domain/`, `infrastructure/roadmaps-api/`, keeping Google Sheets Welsh values untouched per `ADR-013`), refactoring `FamiliesSection` add/change flows onto `FormDialog`'s settled side panel across both Sheets and API modes (`features/roadmaps/`), extracting reusable shared-list panel, blast-radius confirmation and per-field conflict-review components for `STY-245`–`STY-247`, bilingual English and Welsh copy reviewed with the `copywriter` skill (`i18n/`), an `ADR-008` amendment note clarifying that reference-list names are edited as English + optional Welsh pairs distinct from future Welsh roadmap-prose editing, and unit, MSW, jsdom, Sheets E2E and full-stack Playwright tests.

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

Follow `apps/editor/AGENTS.md` seams: pure domain tests for optional Welsh family input validation and `nameCy` change/conflict handling, stateless MSW tests for `ApiRoadmapRepository.addFamily` / `changeFamily` (`""` ↔ `null` mapping and `nameCy` conflicts), jsdom page and shared-component tests covering both Sheets and API modes, Sheets-mode Playwright E2E and a parallel-safe full-stack Playwright spec in `cwm-aur`.

## Open questions

- **Q1**: When changing a family in use (or later a category or organisation), how should blast-radius confirmation present inside or alongside the side panel? _Settled visually in `shared-lists-ux-analysis` before grilling._
  - (a) A confirmation step inside the side panel itself (replacing the form body or revealing a clear confirmation view with Confirm / Back buttons) (recommended if prototype confirms calm flow) — avoids stacking a modal `AlertDialog` over a modal side panel on desktop and phone.
  - (b) A modal `AlertDialog` opened on top of the side panel — matches existing `FamilyChangeDialog` behaviour, at the cost of nested modals.
- **Q2**: How should per-field conflict review appear when `PATCH` returns `409 *.conflict` while saving from the side panel? _Settled visually in `shared-lists-ux-analysis` before grilling._
  - (a) Inline inside the side panel above or beside the conflicting fields with Keep mine / Use theirs choices (recommended) — keeps the user's draft and conflicting values in one surface without nested dialogs.
  - (b) Replace the panel body with a dedicated conflict-review view reusing `FamilyConflictReview`'s layout — mirrors `ConflictReviewDialog` on roadmaps cleanly.
- **Q3**: How should the English and optional Welsh inputs be arranged inside the side panel so the bilingual editing UX is intuitive across Families, Categories (one pair) and Organisations (three bilingual pairs: `Full name`, `Short name`, optional `Abbreviation`, per `DEF-065` D5)? _Settled visually in `shared-lists-ux-analysis` before grilling._
  - (a) Stacked vertically (English name above optional Welsh name) (recommended) — fits a `32rem` side panel and phone viewports without cramping long NHS Wales organisation names.
  - (b) Side by side on desktop, stacked on phone — visually pairs the two languages at wider widths, at the risk of truncating long titles inside a `32rem` panel.

## Decisions

- **D1** (owner, 2026-12-18; expanded 2026-12-21 via `DEF-065` D5): Reference-list entry fields (Families, Categories, and Organisations' `Full name`, `Short name` and optional `Abbreviation`) are short official pairs edited as English + optional Welsh inputs now, distinct from the deferred Welsh roadmap-prose editing experience; Families joins Categories and Organisations in supporting optional Welsh names in API mode so the shared lists page is consistent, with an intuitive bilingual English/Welsh editing UX pattern chosen in `shared-lists-ux-analysis` rather than fixed in advance.
- **D2** (owner, 2026-12-18): Moving `FamiliesSection` from inline forms onto the settled side panel (`STY-078`) is delivered as its own cross-mode story ahead of `STY-245` so Sheets-mode refactors and reusable list-panel primitives stay cleanly separated from API-only Category and Organisation features.
- **D3** (owner, 2026-12-21, [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design)): Resolves Q1(a) (in-panel blast-radius confirmation step when `Change` panel is open and `usage > 0`, backed in API mode by `STY-242`'s `GET /families/{familyId}/usage` for accurate draft + pinned-publication impact), Q2(b) (dedicated conflict-only step inside the side panel reusing `FamilyConflictReview`'s `DismissibleNotice variant="warning"` + `Yours`/`Theirs` cards), and Q3(a) (stacked concept `<fieldset>` English/Welsh pairs with `EN` DHCW Blue `--status-info-*` and `CY` DHCW Plum `--dhcw-nhsw-colour-tag-pink-*` tags, inverted in dark theme). Also introduces top section tabs (`Families | Categories | Organisations`) and right-aligned `+ Add a family` on the section toolbar.

## Starting point

Audited at `803f2b719`:

- `FamiliesSection` (`features/roadmaps/families/families-section.tsx`) writes through `RoadmapRepository.addFamily` and `changeFamily` in **both** Google Sheets and API modes (`ApiRoadmapRepository.addFamily` currently hardcodes `name: { en: input.name, cy: null }` at `api-roadmap-repository.ts:431`, while `POST /families` already accepts `name.cy`).
- Because `RoadmapRepository` is shared with Sheets (`describeRoadmapRepositoryContract`), optional `nameCy` on `FamilyInput` / `FamilyEdit` must preserve Sheets's read-only `Name (cy)` rule (`ADR-013`) — e.g. Sheets ignores/omits `nameCy` and `FamiliesSection` renders the Welsh input only in API mode.
- `ADR-008` (_DEF-041/DEF-042 amendments_) requires **no control-level `lang` attribute** on editable `<input>` controls (so the Welsh/English accessible label language is never overridden); mark displayed Welsh names with `<WrittenText written="cy">`.
- `FamilyEntry` already displays `family.name.cy` or `"No Welsh name"`, and `family.name.cy` in the domain model uses `""` when absent (`api-roadmap-repository.ts` maps `null` ↔ `""`).

## Out of scope

- Retiring and reinstating Product Families (`IDA-004`).
- Assigning or unassigning roadmaps directly from the family editing panel (`IDA-007`).
- Editing Categories ([STY-245](STY-245-editor-api-category-add-and-change-for-tenant-admins.md)) and Organisations ([STY-246](STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md), [STY-247](STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).
- Google Sheets Welsh family name editing (`ADR-013`).
