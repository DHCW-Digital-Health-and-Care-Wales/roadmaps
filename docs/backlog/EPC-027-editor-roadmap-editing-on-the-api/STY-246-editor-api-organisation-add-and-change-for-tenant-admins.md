# STY-246: Add and change organisations in API mode as a Tenant Admin

- **Status**: Needs grilling — UX, Q3, `STY-243` and lost-answer settlement (`CHO-143`, D7–D10) are settled; Q5–Q6 remain for story grilling before moving to `Proposed`
- **Type**: Feature + Copy + Docs
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [CHO-143](../chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md) (hard — unified replay-allowlist `settleWrite` helper and global mutation `networkMode: "always"`), [STY-243](../EPC-026-roadmaps-lists-and-versioned-api/STY-243-tenant-organisation-create-and-update-api.md) (hard), [STY-248](STY-248-move-families-editing-to-side-panel-and-extract-shared-list-panel.md) (hard — settled side panel and shared list-panel/confirmation/conflict primitives), [STY-245](STY-245-editor-api-category-add-and-change-for-tenant-admins.md) (preferred order — shares the API-only list administration port); [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design) settled (2026-12-21)
- **Binding ADRs**: ADR-002, ADR-005, ADR-008, ADR-010, ADR-014, ADR-015, ADR-017 §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

Lets a Tenant Admin in API mode add new organisations and update their fields (paired bilingual full name, paired bilingual short name, national flag and optional paired bilingual abbreviation per `STY-243` D7/D9) in the settled side panel (`STY-248`) using the English/Welsh editing pattern settled in `shared-lists-ux-analysis`, confirming affected draft and published roadmaps and items before saving. Product Leads and Viewers see organisations read-only with a quiet Admin-only note, and Google Sheets stays read-only (`ADR-014`). Retiring lives in `STY-247`; custom public-site groups are deferred (`IDA-006`). UX, Q3, `STY-243` and lost-answer settlement (`CHO-143`) are settled in D7–D10; ready for final story-grilling audit.

## Scope

API-only organisation write and usage methods extending the tenant list administration port on `CHO-143`'s unified `settleWrite` helper (`domain/`, `infrastructure/roadmaps-api/`), pure organisation input validation (covering `DEF-065`'s bilingual `name`, bilingual `shortName` and optional bilingual `abbreviation` — including `abbreviation.cy` requiring `abbreviation.en` and `""` ↔ `null` mapping — plus `CHO-080`'s `VISIBLE_TEXT` rule and local duplicate checks) and per-field conflict helpers (`domain/`), tenant-scoped organisation write hooks, `"organisations"` `WriteSubject` and `"organisation"` write-hold support (`features/roadmaps/`), Admin organisation rows and side-panel Add/Change (using the bilingual English/Welsh editing UX pattern settled by `shared-lists-ux-analysis`), usage-backed confirmation and conflict review in `OrganisationsSection` reusing `STY-248`'s shared primitives, bilingual copy reviewed with the `copywriter-slim` skill (`i18n/`), glossary update, and unit, component, MSW and full-stack Playwright tests. State in the delivery PR (`README.md`, _What the editor writes_) that API mode now creates and updates tenant `organisations` rows (`name_*`, `short_name_*`, `abbreviation_*`, `national`) in PostgreSQL via `POST`/`PATCH /organisations` — keeping the shared data format unchanged, surfacing updated organisation details on the public site on its next read without republishing individual roadmaps — while Google Sheets writes remain unchanged (`ADR-014`).

## Acceptance criteria

### S1: A Tenant Admin in API mode inspects full organisation details and adds an organisation

**Given** a Tenant Admin (`adminPort !== null && mayEdit`) viewing the shared lists page in API mode
**When** they view `OrganisationsSection` and add a new organisation in the side panel with full English and optional Welsh name (`<= 300`), English and optional Welsh short name (`<= 100`), optional English and optional Welsh abbreviation (`<= 32`, Welsh only beside English), arranged using the bilingual editing pattern settled in `shared-lists-ux-analysis` (no control-level `lang` per `ADR-008`), and national flag
**Then**:

- Each listed organisation shows its full name (with Welsh values marked via `<WrittenText written="cy">` / `<ContentText>`), optional abbreviation when set, short name and national indicator in the compact layout settled by `shared-lists-ux-analysis`, sorted national-first then locale-aware by full name (`ADR-014`)
- Local validation checks non-blank required fields, length bounds, `CHO-080`'s settled `VISIBLE_TEXT` rule across `name`, `shortName` and `abbreviation`, `abbreviation.cy` requiring `abbreviation.en`, and duplicate names or displayed English/Welsh abbreviations before calling `POST /api/v1/tenants/{tenantSlug}/organisations` with a client `UUID7` and fresh `Idempotency-Key`
- On success, the tenant's organisations cache refreshes so item edit forms immediately offer the new organisation, the side panel closes and the outcome is announced accessibly
- `409 organisation.name_taken` and `409 organisation.abbreviation_taken` map to field-level errors on the name and abbreviation inputs respectively (targeting English or Welsh when `params.language` is present, including collisions with retired organisations), and `409 organisation.limit_reached` (`CHO-082` D6) maps to a typed `{ status: "limit-reached" }` outcome handled by an exhaustive switch keeping the panel open with an English and Welsh notice pointing to Digital Health and Care Wales support

### S2: A Tenant Admin changes an organisation with usage-backed confirmation and conflict review

**Given** a Tenant Admin viewing `OrganisationsSection` in API mode
**When** they open Change on an organisation in the side panel, edit one or more fields (`shortNameEn`, `shortNameCy`, `nameEn`, `nameCy`, `national`, plus `abbreviationEn` and `abbreviationCy` if `STY-243` Q1 allows) and save
**Then**:

- Opening confirmation fetches `GET /api/v1/tenants/{tenantSlug}/organisations/{organisationId}/usage`; when any active draft or pinned active publication references the organisation, confirmation shows affected draft and published roadmaps and items ([Tenant Admin persona](../personas/tenant-admin.md) T4), explains that published roadmaps show the change on the public site after its next update and notes that unsaved private edits aren't counted; cancelling writes nothing
- Confirming calls `PATCH /api/v1/tenants/{tenantSlug}/organisations/{organisationId}` with per-field bases, refreshes the organisations cache and announces the outcome accessibly
- A `409 organisation.conflict` refusal shows per-field Keep mine / Use theirs conflict review across the conflicting fields; `404 request.not_found` announces the organisation is no longer listed; `409 organisation.name_taken` / `organisation.abbreviation_taken` flag the offending field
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
- A parallel-safe, retry-safe full-stack Playwright spec in `cwm-aur` (signed in as `Iwan Roberts`) adds a retry-unique organisation with English and Welsh names, short names and abbreviations, verifies persistence across reload and availability on a roadmap item's organisation checkboxes, updates **that newly created organisation** (never mutating any of the 14 seeded NHS Wales bodies used by parallel specs), verifies persistence, confirms duplicate name and displayed-abbreviation refusals, and captures before/after UI screenshots

## Tests

Follow `apps/editor/AGENTS.md` seams: pure domain tests for organisation validation (bilingual `name`, `shortName`, optional `abbreviation`, `VISIBLE_TEXT` and local duplicate checks) and multi-field conflict mapping, stateless MSW tests for the API list adapter (including `GET …/usage`), hook tests with `renderHookWithProviders`'s `scope` for tenant-scoped holds, jsdom page tests in `families-page.test.tsx` (including a standing Sheets-mode zero-write-controls assertion), and a parallel-safe full-stack Playwright spec in `cwm-aur`.

## Open questions

- **Q5**: How should `ListChangeConfirmation` present `GET /organisations/{id}/usage`'s aggregate `draftItemCount` and `publishedItemCount` totals beside the deduplicated `draftRoadmapIds` and `publishedRoadmapIds` lists (`STY-243` D10) — separate Shared drafts and Active publications blocks each stating its aggregate item count and roadmaps, or one combined summary sentence above a single deduplicated roadmap list with `Published` badges?
- **Q6**: Should `OrganisationsSection`'s 4-column desktop table / phone cards and `Display preview` show explicit `"None"` / `"No Welsh …"` placeholders for blank optional `abbreviation` and Welsh fields, or omit blank optional values quietly?

## Decisions

- **D1** (owner, 2026-12-18): Settle compact row layout and side-panel Add/Change/confirmation/conflict presentation in `shared-lists-ux-analysis`, reusing `STY-248`'s shared primitives. Resolves former Q1.
- **D2** (owner, 2026-12-18): Include optional Welsh full-name input (`name.cy`) on Add and Change (`shortName` initially stayed English-only, later expanded in D6; layout chosen in `shared-lists-ux-analysis`, no control-level `lang` per `ADR-008`, `<WrittenText written="cy">` on display). Resolves former Q2.
- **D3** (owner, 2026-12-18): Back blast-radius confirmation with `GET /organisations/{organisationId}/usage` (`STY-243` S3), noting unsaved private edits aren't counted; defer whether `abbreviation` (formerly `code`, D6) is editable on Change to `STY-243` Q1 story grilling.
- **D4** (agent, 2026-12-18, Opus review): Gate all Organisations write controls on `adminPort !== null && mayEdit` with a standing Sheets-mode page test (`useTenantPermission` returns `true` in Sheets mode).
- **D5** (owner, 2026-12-19, `CHO-082` grilling D4 & D6): Map `409 organisation.limit_reached` to a typed `{ status: "limit-reached" }` outcome handled by an exhaustive switch in the Add organisation form, keeping typed inputs and showing an English and Welsh notice pointing to Digital Health and Care Wales support (never proactively disabling Add).
- **D6** (owner, 2026-12-20 & 2026-12-21, `DEF-065` grilling D1–D5, with Opus): Adopts [DEF-065](../defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)'s organisation model: immutable `organisations.key` drives public-site `?org=` bookmarks and `BUILT_IN_GROUPS`, `code` is renamed to optional bilingual `abbreviation` (refusals via `409 organisation.abbreviation_taken`), and `shortName` is bilingual (`{ en, cy }`). Closes former Q4 (code-change bookmark/regrouping warning) as moot, removes Welsh short names from Out of scope, and expands `shared-lists-ux-analysis` to design an intuitive bilingual English/Welsh editing UX pattern for Organisations' three bilingual field pairs (`Full name`, `Short name`, optional `Abbreviation`).
- **D7** (owner, 2026-12-21, [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design)): Resolves Q3(a) (explain list order and `"All Wales"` public-site filtering, qualified so built-in organisations keep their fixed public groups). Adopts the 4-column desktop Organisations table collapsing to stacked cards on phones, right-aligned `+ Add an organisation`, editable bilingual `abbreviation` (`STY-243` D7) with `params.language` field targeting, `"Display preview"` with `EN` and `CY` on separate lines, and `GET …/usage` cache-miss refetch + plain-count fallback.
- **D8** (owner, 2026-12-21, `STY-243` grilling R1–R2, with Opus): Adopts `STY-243` D9–D10 — `PATCH /organisations/{organisationId}` sends paired bilingual fields (`name`, `shortName`, `abbreviation`) alongside `national`, receiving `409 organisation.conflict` as a 4-variant discriminated union (`name` / `shortName` with non-null `current: { en, cy }`, `abbreviation` with `current: { en, cy } | null`, and `national` with `current: bool` — one conflict card per concept in the dedicated conflict review step, verified across all four variants in adapter parser tests); local validation applies `COLLAPSED_TEXT` + `VISIBLE_TEXT` uniformly across changed `name`, `shortName` and `abbreviation` inputs; on `409 organisation.abbreviation_taken` with `params.language === "cy"` when the Welsh abbreviation input is blank, focus the English abbreviation input (the colliding Welsh displayed value is the English fallback, also keeping focus resilient to any future `REINDEX CONCURRENTLY` OID swap). Changes: S1, S2.
- **D9** (owner, 2026-12-22, `STY-248` D8 & D10): Extends the API-only `TenantListsAdminRepository` port introduced by `STY-248` and extended by `STY-245`, and renders `OrganisationsSection` outcome notices in `PinnedFoot` focused via `useFocusNoticeOnClose` following `STY-248` D8. Changes: S4.
- **D10** (owner, 2026-12-23, `STY-245` D9 & `CHO-143` D1, with Opus): Settles lost organisation write answers through [CHO-143](../chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md)'s unified replay-allowlist `settleWrite` helper (inheriting global `mutations: { networkMode: "always" }` from `createQueryClient()`, and running `GET /organisations/{id}/usage` with `staleTime: 0`, `networkMode: "always"` and `retry: false` so offline `Change` fails immediately without auto-submitting on reconnect), settling replayed `404` (on both `POST` and `PATCH`), `403` and any other unmapped replayed error as `{ status: "unconfirmed" }` into a tenant-scoped `WriteHold`, while typed post-replay `409` refusals (`organisation.name_taken`, `organisation.abbreviation_taken`, `organisation.limit_reached`, `organisation.conflict`) map as on a first send and `unauthenticated` rethrows. Changes: S2.

## Starting point

Audited at `803f2b719` (updated for `DEF-065` `Proposed` at `263eb5cc2`):

- `OrganisationsSection` renders full name (plus optional parenthesised abbreviation after `DEF-065`) as a plain `<ul>` and does not show `shortName` or `national`; keep `ADR-014`'s display ordering (national first, then locale-aware alphabetical by full name in the interface language here, and by short name in the interface language on item cards and forms after `DEF-065`).
- Extend the API-only `TenantListsAdminRepository` port introduced by `STY-248` D10 and extended by `STY-245` (`null` in Sheets mode), leaving `RoadmapRepository` and Sheets mode untouched; gate every write button on `adminPort !== null && mayEdit`, and follow `STY-248` D8 for `PinnedFoot` outcome notices and focus management.
- `HoldRead` in `write-hold-store.ts` and `read-back.ts` already supports `"organisations"`, while `HeldWrite` needs a new `"organisation"` kind with en/cy hold titles.
- Key `OrganisationsSection` on `tenantSlug` in `FamiliesPage` so open side panels and notices never cross tenant switches.
- **`POST` create replay after concurrent retirement** (`STY-243` S1, `STY-244` D8): an exact replay of `POST /organisations` answers `404 request.not_found` if another Admin retired the newly created organisation before the retry arrives, so lost-answer settlement must not interpret that `404` as "never created".

## Out of scope

- Google Sheets organisation editing (`ADR-014`).
- Retiring and reinstating organisations ([STY-247](STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).
- Custom public-site organisation filter groups (`IDA-006`).
