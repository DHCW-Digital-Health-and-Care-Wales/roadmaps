# STY-246: Add and change organisations in API mode as a Tenant Admin

- **Status**: Needs grilling — national-flag copy and code-change warnings await owner answers (Q3, Q4) after the shared-lists UX prototype
- **Type**: Feature + Copy + Docs
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-243](../EPC-026-roadmaps-lists-and-versioned-api/STY-243-tenant-organisation-create-and-update-api.md) (hard), [STY-248](STY-248-move-families-editing-to-side-panel-and-extract-shared-list-panel.md) (hard — settled side panel and shared list-panel/confirmation/conflict primitives), [STY-245](STY-245-editor-api-category-add-and-change-for-tenant-admins.md) (preferred order — shares the API-only list administration port); UX prototype pass (`shared-lists-ux-analysis`) completes before grilling
- **Binding ADRs**: ADR-002, ADR-005, ADR-008, ADR-010, ADR-014, ADR-015, ADR-017 §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — multi-field organisation side-panel forms, public-site code validation, usage-backed confirmation, conflict review, bilingual copy and full-stack E2E
- **Delivered**: _(PR link in merge history)_

## Summary

Lets a Tenant Admin in API mode add new organisations and update their fields (short name, full English and optional Welsh name, national flag, and code if `STY-243` allows) in the settled side panel (`STY-248`), confirming affected draft and published roadmaps and items before saving. Product Leads and Viewers see organisations read-only with a quiet Admin-only note, and Google Sheets stays read-only (`ADR-014`). Retiring lives in `STY-247`; custom public-site groups are deferred (`IDA-006`). National-flag copy and code-change warnings await grilling (Q3, Q4) after the shared-lists UX prototype.

## Scope

API-only organisation write and usage methods extending the tenant list administration port (`domain/`, `infrastructure/roadmaps-api/`), pure organisation input validation (including `DEF-065`'s settled code contract — checked against `STY-243`'s shared vector fixture if `DEF-065` keeps code-derived filter IDs — `CHO-080`'s settled invisible-character rule and optional Welsh full-name `""` ↔ `null` mapping) and per-field conflict helpers (`domain/`), tenant-scoped organisation write hooks and `"organisation"` write-hold support (`features/roadmaps/`), Admin organisation rows and side-panel Add/Change, usage-backed confirmation and conflict review in `OrganisationsSection` reusing `STY-248`'s shared primitives, bilingual copy reviewed with the `copywriter` skill (`i18n/`), glossary update, and unit, component, MSW and full-stack Playwright tests.

## Acceptance criteria

### S1: A Tenant Admin in API mode inspects full organisation details and adds an organisation

**Given** a Tenant Admin (`adminPort !== null && mayEdit`) viewing the shared lists page in API mode
**When** they view `OrganisationsSection` and add a new organisation in the side panel with code (`<= 32`), short name (`<= 100`, English-only per `ADR-014`), full English name and optional Welsh full name (`<= 300`, layout per `shared-lists-ux-analysis`, no control-level `lang` per `ADR-008`) and national flag
**Then**:

- Each listed organisation shows its full name (and Welsh full name marked with `<WrittenText written="cy">` when set), code, short name and national indicator in the compact layout settled by `shared-lists-ux-analysis`, sorted national-first then locale-aware by full name (`ADR-014`)
- Local validation checks non-blank required fields, length bounds, `CHO-080`'s settled invisible-character rule, `DEF-065`'s and `STY-243` Q4's settled code rule (sharing `STY-243`'s cross-language vector fixture if `DEF-065` keeps code-derived filter IDs) and duplicate names/codes before calling `POST /api/v1/tenants/{tenantSlug}/organisations` with a client `UUID7` and fresh `Idempotency-Key`
- On success, the tenant's organisations cache refreshes so item edit forms immediately offer the new organisation, the side panel closes and the outcome is announced accessibly
- `409 organisation.name_taken` and `409 organisation.code_taken` map to field-level errors on the name and code inputs respectively (including collisions with retired organisations), and `409 organisation.limit_reached` (`CHO-082` D6) maps to a typed `{ status: "limit-reached" }` outcome handled by an exhaustive switch keeping the panel open with an English and Welsh notice pointing to Digital Health and Care Wales support

### S2: A Tenant Admin changes an organisation with usage-backed confirmation and conflict review

**Given** a Tenant Admin viewing `OrganisationsSection` in API mode
**When** they open Change on an organisation in the side panel, edit one or more fields (`shortName`, `nameEn`, `nameCy`, `national`, plus `code` if `STY-243` Q1 allows) and save
**Then**:

- Opening confirmation fetches `GET /api/v1/tenants/{tenantSlug}/organisations/{organisationId}/usage`; when any active draft or pinned active publication references the organisation (or when `code` changes per Q4), confirmation shows affected draft and published roadmaps and items ([Tenant Admin persona](../personas/tenant-admin.md) T4), explains that published roadmaps show the change on the public site after its next update and notes that unsaved private edits aren't counted; cancelling writes nothing
- Confirming calls `PATCH /api/v1/tenants/{tenantSlug}/organisations/{organisationId}` with per-field bases, refreshes the organisations cache and announces the outcome accessibly
- A `409 organisation.conflict` refusal shows per-field Keep mine / Use theirs conflict review across the conflicting fields; `404 request.not_found` announces the organisation is no longer listed; `409 organisation.name_taken` / `organisation.code_taken` flag the offending field
- A lost network answer settles cleanly (matching `STY-245` Q4) and enters a tenant-scoped write hold if unconfirmed

### S3: Role, data-source, session and tenant-isolation gating hold

**Given** API-mode `Product Lead`s, `Viewer`s, `Admin`s whose session expires or whose role drops mid-session, multi-tenant navigation, and Google Sheets mode
**When** they view or interact with `OrganisationsSection`
**Then**:

- Write controls are gated strictly on `adminPort !== null && mayEdit` (never `mayEdit` alone, because `useTenantPermission` returns `true` for every permission in Sheets mode)
- API `Product Lead`s and `Viewer`s see no Add or Change controls and see a quiet muted note under Organisations stating in English and Welsh that only admins can add or change organisations
- Google Sheets mode stays read-only with its existing `"Organisations can't be changed here yet."` note and **zero** Add or Change controls (`ADR-014`), held by a standing Sheets-mode page test
- An open side panel survives a mid-session `lists:edit` drop and surfaces `403` cleanly on submit; submitting after session expiry reconnects first; switching tenants resets open panels/notices and never leaks holds or locks across tenants

### S4: Accessibility, Welsh copy, glossary and parallel-safe full-stack E2E hold

**Given** desktop and phone viewports, light and dark themes, English and Welsh locales, and the real API + PostgreSQL full-stack suite
**When** component, accessibility and full-stack Playwright tests run
**Then**:

- Keyboard focus returns to the trigger button, outcome notice or section heading cleanly with zero axe violations
- Every new English and Welsh string follows the `copywriter` skill with `<ContentText>` / `<WrittenText>` marking (`ADR-008`), and [GLOSSARY.md](../../GLOSSARY.md)'s **Organisation** entry reflects tenant-managed organisations in API mode while noting Sheets uses the built-in list
- A parallel-safe, retry-safe full-stack Playwright spec in `cwm-aur` (signed in as `Iwan Roberts`) adds a retry-unique organisation with a Welsh full name, verifies persistence across reload and availability on a roadmap item's organisation checkboxes, updates **that newly created organisation** (never mutating any of the 14 seeded NHS Wales bodies used by parallel specs), verifies persistence, confirms duplicate name and code refusals, and captures before/after UI screenshots

## Tests

Follow `apps/editor/AGENTS.md` seams: pure domain tests for organisation validation (using `STY-243`'s shared cross-language vector fixture if `DEF-065` keeps code-derived filter IDs) and multi-field conflict mapping, stateless MSW tests for the API list adapter (including `GET …/usage`), hook tests with `renderHookWithProviders`'s `scope` for tenant-scoped holds, jsdom page tests in `families-page.test.tsx` (including a standing Sheets-mode zero-write-controls assertion), and a parallel-safe full-stack Playwright spec in `cwm-aur`.

## Open questions

- **Q3**: How should the form label and explain the `national` checkbox so Admins understand what it controls? _Example: an Admin adds an all-Wales clinical network and wonders whether to tick National._
  - (a) Label it `"National organisation"` with a short hint explaining that national organisations appear first in lists and under "All Wales" in the public site's filter (recommended) — plain English tied directly to observable user outcomes (`ADR-014`).
  - (b) Show `"National organisation"` without mentioning the public site's filter group — shorter copy, less clear effect.
- **Q4**: If [STY-243](../EPC-026-roadmaps-lists-and-versioned-api/STY-243-tenant-organisation-create-and-update-api.md) Q1 allows changing `code`, should editing an existing organisation's `code` display an extra warning in the confirmation view? _Example: an Admin changes `"CAVUHB"`, which breaks stakeholder `?org=cavuhb` bookmarks **and** moves Cardiff and Vale out of `apps/public-site`'s built-in "Health Boards" filter group._
  - (a) Yes — add a plain-English warning whenever `code` changes explaining both that saved public-site filter links stop matching the old code and that a built-in NHS Wales body may move to a different public-site filter group (recommended if `STY-243` Q1 keeps `code` editable) — prevents silent bookmark breakage and unexpected regrouping.
  - (b) Use the standard impact confirmation without a code-specific warning — simpler copy, higher chance of breaking public links and filter grouping unnoticed.

## Decisions

- **D1** (owner, 2026-12-18): Settle compact row layout and side-panel Add/Change/confirmation/conflict presentation in `shared-lists-ux-analysis`, reusing `STY-248`'s shared primitives. Resolves former Q1.
- **D2** (owner, 2026-12-18): Include optional Welsh full-name input (`name.cy`) on Add and Change (`shortName` stays English-only per `ADR-014`; layout chosen in `shared-lists-ux-analysis`, no control-level `lang` per `ADR-008`, `<WrittenText written="cy">` on display). Resolves former Q2.
- **D3** (owner, 2026-12-18): Back blast-radius confirmation with `GET /organisations/{organisationId}/usage` (`STY-243` S3), noting unsaved private edits aren't counted; defer whether `code` is editable on Change to `STY-243` Q1 story grilling.
- **D4** (agent, 2026-12-18, Opus review): Gate all Organisations write controls on `adminPort !== null && mayEdit` with a standing Sheets-mode page test (`useTenantPermission` returns `true` in Sheets mode).
- **D5** (owner, 2026-12-19, `CHO-082` grilling D4 & D6): Map `409 organisation.limit_reached` to a typed `{ status: "limit-reached" }` outcome handled by an exhaustive switch in the Add organisation form, keeping typed inputs and showing an English and Welsh notice pointing to Digital Health and Care Wales support (never proactively disabling Add).

## Starting point

Audited at `803f2b719`:

- `OrganisationsSection` currently renders only `Full name (CODE)` as a plain `<ul>` and does not show `shortName` or `national`; keep `ADR-014`'s display ordering (national first, then locale-aware alphabetical by full name in the interface language here, and by English short name on item cards and forms).
- Extend the API-only list administration port introduced by `STY-245` (`null` in Sheets mode), leaving `RoadmapRepository` and Sheets mode untouched; gate every write button on `adminPort !== null && mayEdit`.
- `HoldRead` in `write-hold-store.ts` and `read-back.ts` already supports `"organisations"`, while `HeldWrite` needs a new `"organisation"` kind with en/cy hold titles.
- Key `OrganisationsSection` on `tenantSlug` in `FamiliesPage` so open side panels and notices never cross tenant switches.

## Out of scope

- Google Sheets organisation editing (`ADR-014`).
- Retiring and reinstating organisations ([STY-247](STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).
- Welsh short names (`ADR-014`) and custom public-site organisation filter groups (`IDA-006`).
