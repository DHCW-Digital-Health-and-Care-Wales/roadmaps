# STY-133: Editor API-mode organisations read, Admin-only Families page gating and read-only E2E

- **Status**: Done — the API's organisations wired, the Families page's Add and Change
  gated on `lists:edit` with a read-only note, and the full-stack read-only journey
- **Type**: Feature + Copy
- **Area**: Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-131](../EPC-026-roadmaps-lists-and-versioned-api/STY-131-tenant-organisations-read-api.md) (hard, Done), [STY-129](STY-129-editor-api-add-roadmap-wiring-store-scoping-and-e2e.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-013, ADR-014, ADR-017 §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — wires `listOrganisations`, gates Families write buttons with a quiet read-only note on `lists:edit`, updates `FakeApi` and adds read-only full-stack E2E
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/449

## Summary

Brings `/#/$tenantSlug/families` online in API mode for every tenant member by wiring `ApiRoadmapRepository.listOrganisations` against `GET /organisations` and gating "Add a family" and "Change" controls on `lists:edit` (`ADR-019`). Product Leads and Viewers now see their tenant's families, categories and NHS Wales organisations cleanly read-only — with a quiet note under Families matching the Categories and Organisations sections — instead of the "Not available yet" panel, while Sheets mode remains unchanged. Wiring the Admin family write mutations follows in `STY-134`.

## Scope

Editor `ApiRoadmapRepository.listOrganisations` (`infrastructure/roadmaps-api/`), `FamiliesSection` / `FamilyEntry` `lists:edit` gating (`features/roadmaps/families/`), one bilingual read-only note under the Families heading (`i18n/locales/en.ts` and `cy.ts`, reviewed with the `copywriter` skill), `FakeApi` parity (`GET /organisations`), and unit/component/API E2E/full-stack Playwright tests. No `addFamily` or `changeFamily` wiring ([STY-134](../../EPC-027-editor-roadmap-editing-on-the-api/STY-134-editor-api-family-add-change-wiring-tenant-holds-and-admin-e2e.md)), and no Sheets-era copy cleanup ([DEF-046](../../defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md)).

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

- Wiring `ApiRoadmapRepository.addFamily` and `changeFamily`, tenant-scoping `useAddFamily`/`useChangeFamily`, `groupRoadmaps` `familyId` keying and Admin Families E2E ([STY-134](../../EPC-027-editor-roadmap-editing-on-the-api/STY-134-editor-api-family-add-change-wiring-tenant-holds-and-admin-e2e.md)).
- Rewording Sheets-era messages across API mode ([DEF-046](../../defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md), sequenced after `STY-150`).

## Delivery

### Departures

- **Test order** (agent): `listOrganisations`'s MSW tests (mapping, order, no person
  header, none, refusal, contract and network failures, cancellation) were written first
  and observed failing (6 failed) against the stub. The page tests followed the code,
  each shown failing by breaking what it holds: `mayEdit` forced `true` fails the Product
  Lead, Viewer, Welsh and role-drop cases; the note shown whatever the role fails Sheets
  mode's, the Admin's and the expired Admin's; Add or Change left ungated fails the
  read-only cases; a form unmounted with the role fails both role-drop cases; no heading
  fallback fails the focus case.
- **An expired Admin in the page test** (agent): `use-tenant-permission.test.tsx` holds
  the `connected` and `expired` rule; the page test keeps one expired-Admin case because
  this record's Tests ask for it, asserting only that the buttons stay.
- **Focus once a form's button has gone** (agent): a form closed after a session check
  took `lists:edit` returns focus to the Families heading (`tabIndex={-1}`), since the
  Change or Add button it opened from no longer renders.
- **One full-stack journey** (agent): run once, as Lowri Williams (Product Lead); Huw
  Thomas (Viewer) meets the same gate and the page test holds both roles. Welsh is held
  by the page test (the note in Welsh) and STY-033's (Welsh organisation names and order),
  as the Welsh note changes no structure a spec snapshots (`apps/editor/tests/e2e/AGENTS.md`,
  _What earns an E2E test_).
- **API mode's faked suite** (agent): `FakeApi` lists five of DHCW's organisations, All
  Wales first, enough for any spec reaching `/families` or a roadmap's page; the suite
  gains its first axe scan of the families page in API mode, read-only through
  `FakeApi`'s organisations, in both themes as the suite's other scans run, in place of
  a journey spec the full-stack suite holds.
- **The note's casing** (agent, from review): "Only admins can add or change families."
  writes the glossary's **Admin** in sentence case, as the catalogue's prose does ("an
  admin at your organisation", `roles.*.name` "Product lead"), per the `copywriter`
  skill; the Welsh follows ("gweinyddwyr").
- **A form belongs to its tenant** (agent, from review): `FamiliesPage` keys
  `FamiliesSection` on the tenant scope, so an open form or outcome notice never follows
  the tab to another tenant's Families page, where the role may not edit the lists; a
  role lost in the same tenant keeps the form, as S2 asks. Written first and observed
  failing.

### Contract for dependents

- `ApiRoadmapRepository` serves `listRoadmaps`, `listFamilies`, `listCategories`,
  `listOrganisations` and `addRoadmap`; `listRoadmapItems`, `publishRoadmapChanges`,
  `addFamily`, `changeFamily`, `matchRoadmapToLists` and `setRoadmapPublished` reject with
  `not-implemented`.
- `FamiliesSection` reads `useTenantPermission(use(RoadmapScopeContext), "lists:edit")`:
  without it, no "Add a family" or Change renders and `roadmaps.families.readOnly` shows
  under the heading; a form already open stays. `FamilyEntry` takes
  `change: { id, disabled, onClick } | null` in place of `changeId`, `disabled` and
  `onChange`. `FamiliesPage` keys `FamiliesSection` on the tenant scope.
- `FakeApi.organisations` lists each tenant's organisations by slug (DHCW's by default),
  served to any member as a signed-in GET asserting no person.
- `RoadmapDetailPage` reads its organisations from the API and still shows "Not
  available yet" for its items until `listRoadmapItems` is served.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.test.ts` (`listOrganisations`: mapping with a missing Welsh name, the API's order, no `X-Roadmaps-Person-Id`, none, `403`, an answer outside the contract, a request that did not complete, cancellation; the 6 remaining stubs)                                                                                                                                                                                                                                                                                                                                                                                                                    |
| S2       | `apps/editor/src/features/roadmaps/pages/families-page.test.tsx` (`FamiliesPage in API mode, by the member's role`: an Admin's buttons and no note, kept once expired; a Product Lead's and a Viewer's none, with the note; the note in Welsh; an open Change and Add form keeping what was typed when the role is lost; focus to the heading as it closes; an open form closed when the tab moves to another tenant's families; Sheets mode's buttons with no note); the STY-029 and STY-033 tests unchanged and green; `apps/editor/src/app/api-mode.test.tsx` (the composed API repository: the families, categories and organisations read, with the note, in place of STY-117's "Not available yet" families case) |
| S3       | `api-mode.test.tsx` (a roadmap's page still "Not available yet" for its items, with the lists served); `apps/editor/tests/e2e/full-stack/families.spec.ts` (Lowri Williams: DHCW's three families with Welsh names, colours and roadmap links, no retired roadmap, the 6 categories, the 14 organisations All Wales first, the note, no Add or Change); `not-available.spec.ts` (a roadmap's items alone); `seeded-roadmaps.spec.ts` (a roadmap's page still "Not available yet"); `apps/editor/tests/e2e/api/accessibility.spec.ts` (the read-only page through `FakeApi`, both themes); `apps/editor/tests/e2e/families.spec.ts` (Sheets mode)                                                                        |
