# STY-133: Editor API-mode organisations read, Admin-only Families page gating and read-only E2E

- **Status**: Proposed — grilled with owner (2026-12-05, Q7a); `STY-131` done, ready once selected
- **Type**: Feature + Copy
- **Area**: Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-131](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-131-tenant-organisations-read-api.md) (hard, Done), [STY-129](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-129-editor-api-add-roadmap-wiring-store-scoping-and-e2e.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-013, ADR-014, ADR-017 §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — wires `listOrganisations`, gates Families write buttons with a quiet read-only note on `lists:edit`, updates `FakeApi` and adds read-only full-stack E2E

## Summary

Brings `/#/$tenantSlug/families` online in API mode for every tenant member by wiring `ApiRoadmapRepository.listOrganisations` against `GET /organisations` and gating "Add a family" and "Change" controls on `lists:edit` (`ADR-019`). Product Leads and Viewers now see their tenant's families, categories and NHS Wales organisations cleanly read-only — with a quiet note under Families matching the Categories and Organisations sections — instead of the "Not available yet" panel, while Sheets mode remains unchanged. Wiring the Admin family write mutations follows in `STY-134`.

## Scope

Editor `ApiRoadmapRepository.listOrganisations` (`infrastructure/roadmaps-api/`), `FamiliesSection` / `FamilyEntry` `lists:edit` gating (`features/roadmaps/families/`), one bilingual read-only note under the Families heading (`i18n/locales/en.ts` and `cy.ts`, reviewed with the `copywriter` skill), `FakeApi` parity (`GET /organisations`), and unit/component/API E2E/full-stack Playwright tests. No `addFamily` or `changeFamily` wiring ([STY-134](STY-134-editor-api-family-add-change-wiring-tenant-holds-and-admin-e2e.md)), and no Sheets-era copy cleanup ([DEF-046](../defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md)).

## Acceptance criteria

### S1: `ApiRoadmapRepository.listOrganisations` serves tenant organisations from the API

**Given** an `ApiRoadmapRepository({ http, tenantSlug })`
**When** `listOrganisations({ signal })` is called
**Then** it calls `GET /tenants/{encodedSlug}/organisations` (sending no `X-Roadmaps-Person-Id` header), parses the response with `@roadmaps/api-types`'s `zOrganisationsResponse`, and returns `Organisation[]` (`id`, `code`, `shortName`, `name: toLocalisedText(name)`, `national`) in the API's order (returning `[]` when the tenant has none)
**And** refusals map through `toApiError`, schema violations reject with `AppError("invalid-response")`, network failures reject with retryable `AppError("network")`, and aborting `signal` rejects with the abort reason
**And** the remaining 6 unimplemented repository methods (`listRoadmapItems`, `publishRoadmapChanges`, `addFamily`, `changeFamily`, `matchRoadmapToLists`, `setRoadmapPublished`) continue rejecting with `not-implemented`

### S2: `FamiliesSection` gates write buttons on `lists:edit` and explains read-only access cleanly (Q7a)

**Given** a user viewing `/families` (Sheets mode) or `/#/$tenantSlug/families` (API mode)
**When** `FamiliesSection` renders
**Then**:

- It checks `useTenantPermission(tenantSlug, "lists:edit")` (returning `true` in Sheets mode, `true` for API `Admin`s including while `expired`, and `false` for API `Product Lead`s and `Viewer`s)
- When `mayEdit` is `false`: neither the `"Add a family"` button nor any family's `"Change"` button renders, and a quiet muted description line renders directly under the `"Families"` heading (matching the typography and placement of `CategoriesSection` and `OrganisationsSection` below it) explaining in English and Welsh that only Admins can add or change families (using the glossary's **Admin** term, reviewed via the `copywriter` skill)
- When `mayEdit` is `true` (Sheets mode or API `Admin`): `"Add a family"` and every family's `"Change"` button render as before and the read-only description line does not render
- Only the buttons are gated: if a form is already open when a mid-session recheck removes `lists:edit`, the open form stays mounted with what was typed (verified in component tests; live `403 authz.forbidden` submission behaviour follows once `addFamily`/`changeFamily` are wired in `STY-134`)

### S3: `RoadmapDetailPage` stays cleanly on `"Not available yet"`, `FakeApi` serves organisations and full-stack E2E proves read-only `/families`

**Given** the API-mode editor build running against `FakeApi` and against the real API + PostgreSQL
**When** API E2E, full-stack E2E and Sheets regression tests run
**Then**:

- `FakeApi` serves `GET /tenants/{tenantSlug}/organisations` validated against `zOrganisationsResponse` (with realistic DHCW organisations so any API E2E test visiting `/families` or `/roadmaps/:slug` passes the hermetic/unlisted-route guard)
- `RoadmapDetailPage` (which also calls `useOrganisations()`) still shows `"Not available yet"` cleanly in `RoadmapItemsArea` while `listRoadmapItems` remains stubbed, and `apps/editor/tests/e2e/full-stack/not-available.spec.ts` drops `the product families page` while keeping `a roadmap's items`
- A full-stack Playwright spec verifies `/#/dhcw/families` for a Product Lead (`Lowri Williams`) and/or Viewer (`Huw Thomas`): renders DHCW's seeded active families (with colours, Welsh names and roadmap links), 6 categories and 14 NHS Wales organisations sorted with All Wales first, shows the quiet read-only note under Families, and renders zero `"Add a family"` or `"Change"` buttons (plus English/Welsh check or component coverage for both languages)
- Sheets-mode `families-page.test.tsx` and `families.spec.ts` stay green with zero regressions

## Tests

- Unit/MSW tests in `api-roadmap-repository.test.ts` for `listOrganisations` (mapping, empty list, errors, invalid-response, network, abort, and the 6 remaining stubs).
- Component tests in `families-page.test.tsx` covering `lists:edit` allowed vs denied (connected & expired, open form surviving role drop, quiet read-only note in English and Welsh, Sheets mode unchanged).
- Full-stack Playwright E2E spec for read-only `/#/dhcw/families` + updated `not-available.spec.ts` + API E2E (`FakeApi`) + Sheets E2E regression; capture before/after screenshots per `screenshots.md` for the read-only `/families` view.

## Decisions

- **D1** (owner, 2026-12-05, parity planning): split read-only `/families` wiring and `lists:edit` gating (`STY-133`) from Admin write wiring (`STY-134`) so each editor PR stays compact.
- **D2** (owner, 2026-12-05, grilling Q7a, with Opus consultation): hide `"Add a family"` and `"Change"` via `useTenantPermission(tenantSlug, "lists:edit")` (keeping already-open forms mounted if a role drops mid-session) and show a quiet muted description line under `"Families"` when `!mayEdit`, using the glossary's **Admin** term and reviewed through the `copywriter` skill.

## Starting point

- Audited at `36f66795`:
  - `apps/editor/src/features/roadmaps/pages/roadmap-detail-page.tsx` calls `useOrganisations()` alongside `useRoadmapItems()`; once `listOrganisations` succeeds, `RoadmapItemsArea` still shows `"Not available yet"` because `itemsRead.error` is `not-implemented`.
  - `ApiRoadmapRepository.listFamilies()` always returns `Family[]` (never `null`), so `FamiliesSection`'s `families === null` spreadsheet-missing warning (`roadmaps.families.unavailable`) is unreachable in API mode.
  - Between `STY-133` and `STY-134`, an Admin visiting `/#/$tenantSlug/families` sees the Add/Change buttons (which still reject with `not-implemented` until `STY-134` lands).

## Out of scope

- Wiring `ApiRoadmapRepository.addFamily` and `changeFamily`, tenant-scoping `useAddFamily`/`useChangeFamily`, `groupRoadmaps` `familyId` keying and Admin Families E2E ([STY-134](STY-134-editor-api-family-add-change-wiring-tenant-holds-and-admin-e2e.md)).
- Rewording Sheets-era messages across API mode ([DEF-046](../defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md), sequenced after `STY-150`).
