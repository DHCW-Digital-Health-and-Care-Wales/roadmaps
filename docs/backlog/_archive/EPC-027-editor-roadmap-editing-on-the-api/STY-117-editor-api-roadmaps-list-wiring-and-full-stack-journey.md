# STY-117: Editor API-mode roadmaps list wiring and full-stack seeded journey

- **Status**: Done — `roadmapRepositoryFor(tenantSlug)` scoping, the API's
  `listRoadmaps` and the seeded-roadmaps journey in both API E2E suites
- **Type**: Feature + Refactor
- **Area**: Infrastructure + Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-116 (hard, must be on the default branch), STY-107 (hard, Done), STY-109 (hard, Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-009, ADR-017 §The contract with the editor, §STY-092 amendments, §STY-116 amendments; ADR-019 §Enforcement; ADR-020
- **Suggested model**: Opus — refactors repository scoping across `composeApp` and `RoadmapRepositoryProvider` without leaking tenancy into `domain/`, wires the first real `ApiRoadmapRepository` read and updates both API E2E suites
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/374

## Summary

Wires `ApiRoadmapRepository.listRoadmaps` against `GET /api/v1/tenants/{tenantSlug}/roadmaps` so a signed-in editor user in API mode sees their tenant's seeded roadmaps grouped by product family on `/$tenantSlug/` and in the workspace sidebar, parsed through `@roadmaps/api-types`'s generated `zod/mini` schema. Replaces the flat singleton repository provider with a `roadmapRepositoryFor(tenantSlug)` resolver reading `RoadmapScopeContext`, keeping the `RoadmapRepository` domain port unchanged and disabling roadmap queries when no tenant is in scope. All other repository methods stay stubbed (`not-implemented`); the full-stack E2E suite replaces its roadmaps-list stub check with a real seeded-roadmaps journey.

## Scope

Editor composition (`app/`), API roadmap adapter (`infrastructure/roadmaps-api/`), repository context and connection-gating hooks (`features/roadmaps/`), and both API-mode Playwright E2E suites (faked `FakeApi` parity and full-stack seeded-roadmaps journey). No changes to `domain/roadmap/roadmap-repository.ts`, Google Sheets mode, or `RoadmapsPage`/`RoadmapDetailPage` UI gating.

## Acceptance criteria

### S1: Tenant-bound repository resolution keeps repository and query keys lock-stepped without changing the domain port

**Given** `composeApp` and the single `RoadmapRepositoryProvider` above the router
**When** `useRoadmapRepository()` runs in Sheets mode or API mode
**Then** `AppServices` provides `roadmapRepositoryFor(tenantSlug: string | null)` (Sheets ignores the slug and returns its single `GoogleSheetsRoadmapRepository`; API caches one immutable `ApiRoadmapRepository({ http, tenantSlug })` per slug in a `Map` and returns `null` when `tenantSlug === null`)
**And** `useRoadmapRepository()` reads `RoadmapScopeContext` directly so the repository and `useRoadmapKeys()` always match the same tenant (preventing cross-tenant cache contamination on navigation, `ADR-019` Option 14)
**And** `useEnabledWhileConnected` disables roadmap queries whenever no repository is in scope (fixing the 0-membership `DisconnectQuestion` fetch on `/` without a `mode` check in hooks, and without throwing on render when disabled)
**And** `apps/editor/src/domain/roadmap/roadmap-repository.ts` stays unchanged, and Sheets mode (including `WriteHoldProvider`) is unaffected

### S2: `ApiRoadmapRepository.listRoadmaps` calls the tenant endpoint, parses with generated `zod/mini` and maps cleanly

**Given** an `ApiRoadmapRepository({ http, tenantSlug })`
**When** `listRoadmaps({ signal })` is called
**Then** it calls `http.get('/tenants/' + encodeURIComponent(tenantSlug) + '/roadmaps', zRoadmapsListResponse, { signal })` (exact generated schema name from `STY-116`)
**And** each returned roadmap maps cleanly to the domain `Roadmap`:

- `id`: `roadmap.slug`
- `itemsLocation`: `roadmap.id` (UUID, never shown in UI)
- `title`: `{ en: roadmap.title.en, cy: roadmap.title.cy ?? "" }`
- `published`: `roadmap.published`
- `familyId`: `roadmap.family?.id ?? null`, `family`: mapped `LocalisedText | null`, `colour`: `roadmap.family?.colour ?? null`
- `categoryId`: `roadmap.category?.id ?? null`, `category`: mapped `LocalisedText | null`
- `statusLabel`, `vision`, `serviceDescription`: mapped `LocalisedText | null` (`cy ?? ""`)
- `productLead`: `roadmap.productLead`, `lastUpdated`: `roadmap.lastUpdated`
- `outOfStep: false`, `familyNotListed: false`, `copied`: derived from the linked `family` and `category`

**And** non-2xx responses route through `toApiError`, malformed 2xx payloads reject with `invalid-response`, network failures reject with retryable `network`, aborted signals reject with the abort reason, and the other 10 repository methods still reject with `not-implemented` (preserving abort handling)

### S3: Seeded roadmaps render on `/$tenantSlug/` and in the sidebar, while remaining stubs fail cleanly

**Given** a signed-in user in API mode (`VITE_DATA_SOURCE=api`) visiting `/#/$tenantSlug/`
**When** `GET /api/v1/tenants/{tenantSlug}/roadmaps` returns the tenant's seeded roadmaps
**Then** `RoadmapsPage` renders the roadmaps grouped by product family (families in localised name order, ungrouped roadmaps last with neutral swatch), shows the total and unpublished counts and "Not published" badges, renders Welsh content with English fallback in Welsh mode, and keeps "Add a roadmap" visible (hitting stub errors if submitted, D2)
**And** the workspace sidebar automatically lists the roadmaps grouped by family with search and collapse controls
**And** opening a seeded roadmap (`/#/$tenantSlug/roadmaps/$slug`) renders its header and product details naturally while `RoadmapItemsArea` shows the calm "Not available yet" panel, and opening an unknown slug shows "Roadmap not found" (D3)
**And** `/#/$tenantSlug/families` continues to show the calm "Not available yet" panel

### S4: Full-stack E2E proves the seeded roadmaps journey against the real API, and faked API E2E stays green

**Given** the real PostgreSQL, seeded `roadmaps_e2e` database, mock OIDC provider and API running under `pnpm editor:test:e2e:full-stack`
**When** the full-stack Playwright suite runs
**Then** the roadmaps-list row of `apps/editor/tests/e2e/full-stack/not-available.spec.ts` is replaced by a seeded-roadmaps spec signing in as a seeded DHCW persona (`LOWRI`) and verifying:

- seeded DHCW roadmaps render on `/#/dhcw/` grouped by family (including an ungrouped roadmap and a "Not published" badge), no retired or `cwm-aur` roadmaps appear, and the sidebar lists them
- clicking a seeded roadmap card opens its detail header and shows "Not available yet" in the items area

**And** `not-available.spec.ts` keeps the product families page check and updates its roadmap-detail check to open a seeded roadmap and assert "Not available yet" in the items area (D3)
**And** `FakeApi` in `apps/editor/tests/e2e/api/fixtures/fake-api.ts` answers `GET /api/v1/tenants/{tenantSlug}/roadmaps` against the generated `zod/mini` schema so `pnpm editor:test:e2e:api` passes with zero violations

## Tests

- Unit/MSW tests in `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.test.ts` covering `listRoadmaps` mapping (grouped, ungrouped, Welsh/English-only, optional nulls, empty list), URL encoding of `tenantSlug`, `toApiError`, `invalid-response`, `network`, abort cancellation, and the 10 remaining `not-implemented` stubs. Because 10 methods stay stubbed here, running the full `describeRoadmapRepositoryContract` from `docs/operations/replacing-google-sheets.md` step 2 is deferred until those methods land in `EPC-027`.
- Wiring tests in `apps/editor/src/app/composition.test.ts`, `apps/editor/src/app/api-mode.test.tsx` and repository-scope tests proving per-tenant caching, lock-stepped `RoadmapScopeContext` binding, and disabled queries for 0-membership users (`tenantSlug === null`).
- Full-stack Playwright (`pnpm editor:test:e2e:full-stack`) for the real browser → Vite proxy → FastAPI → PostgreSQL round trip, plus `pnpm editor:test:e2e:api` and `pnpm editor:test:e2e` (Sheets regression).

## Decisions

- **D1** (owner, 2026-11-30, grilling R2 #6a, refined via `consult-opus`): Pass `roadmapRepositoryFor(tenantSlug: string | null)` from `composeApp` into the single `RoadmapRepositoryProvider` above the router (caching one immutable `ApiRoadmapRepository({ http, tenantSlug })` per slug in a `Map` in API mode, encoding `tenantSlug` with `encodeURIComponent`, returning `null` when `tenantSlug === null`), have `useRoadmapRepository()` read `RoadmapScopeContext`, and disable queries in `useEnabledWhileConnected` when no repository is in scope — over adding a second provider in `RootLayout`, adding `tenantSlug` to `RepositoryReadOptions`, or using a mutable getter.
- **D2** (owner, 2026-11-30, grilling R2 #7a, confirmed via `consult-opus`): Keep "Add a roadmap" visible on `/$tenantSlug/` (hitting the stub's calm `not-implemented` copy on submit), over hiding it behind a temporary `mode === "api"` check; real visibility gating belongs to Viewer read-only UI via `roadmaps:create` later in `EPC-027`.
- **D3** (owner, 2026-11-30, grilling R1 #8a): Let `RoadmapDetailPage` carry on naturally once `listRoadmaps` works (seeded roadmap shows header + product details with "Not available yet" in `RoadmapItemsArea`; unknown slug shows "Roadmap not found") and update `not-available.spec.ts` row 3 accordingly, over gating the whole detail page behind "Not available yet".
- **D4** (agent, 2026-12-01, `STY-116` delivery): The generated schema S1 calls
  `zRoadmapsListResponse` is `zRoadmapsResponse` (`@roadmaps/api-types`), answering
  `{ roadmaps: RoadmapResponse[] }` with bilingual fields as `zLocalisedTextResponse`
  (`STY-116` _Contract for dependents_).

## Starting point

- Audited at `44467dcb`: `WriteHoldContent` (`apps/editor/src/features/roadmaps/write-hold/write-hold-provider.tsx:80-84`) sits above the router and calls `useRoadmapRepository()`; with `roadmapRepositoryFor` held above the router, Sheets mode continues working unchanged and later API write stories simply store `tenantSlug` on the hold and call `roadmapRepositoryFor(held.tenantSlug)`.
- `DisconnectQuestion` (`apps/editor/src/features/roadmaps/editing/disconnect-question.tsx:43`) mounts unconditionally in `RootLayout` and calls `useRoadmaps()` whenever `connected`; make sure `useRoadmapRepository()` / `useEnabledWhileConnected` handle `tenantSlug === null` cleanly without throwing during render or firing a request.
- Existing tests that assert `listRoadmaps` rejects with `not-implemented` (`apps/editor/src/app/composition.test.ts`, `apps/editor/src/app/api-mode.test.tsx`, `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.test.ts`) will update to reflect the wired read.
- Follow [EPC-024's delivery notes](../../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) (`createApiHttpClient` path encoding, `FakeApi` schema parity) and [Replacing Google Sheets](../../../operations/replacing-google-sheets.md).

## Out of scope

- Wiring `listFamilies`, `listCategories`, `listOrganisations`, `listRoadmapItems`, or any write method on `ApiRoadmapRepository` (later `EPC-027` stories once `EPC-026` adds their endpoints).
- Viewer read-only UI gating (`roadmaps:create` permission check on "Add a roadmap") and hiding/disabling edit controls on `RoadmapDetailPage` (later `EPC-027` stories).
- Multi-tenant switcher UX ([EPC-030](../../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)).

## Delivery

### Departures

- **Test order** (agent): `ApiRoadmapRepository.listRoadmaps`'s tests and the
  composition's per-tenant wiring tests were written first and observed failing. The
  scope-reading `useRoadmapRepository()` was drafted with its tests, which were then shown
  failing against the previous module. The app-level wiring tests
  (`apps/editor/src/app/api-mode.test.tsx`) and the colour case followed the code, each
  shown failing by breaking the condition it holds.
- **Where the scope has no repository** (agent): `useRoadmapRepository()` returns
  `RoadmapRepository | null`, so a hook above the router or outside a tenant (the
  disconnect question, the write hold) renders without throwing. The query option builders
  and the write hooks take the nullable repository and resolve it inside the call through
  `repositoryInScope`, which fails that call, never the render; `useEnabledWhileConnected`
  keeps reads disabled, so no read reaches it.
- **A family colour outside the domain's format** (agent): S2 maps
  `roadmap.family?.colour ?? null`; the adapter also maps a colour that is not lower-case
  `#rrggbb` to `null`, as `Roadmap.colour` promises, though the API's families hold only
  that format. The format check is the domain's `isHexColour`
  (`apps/editor/src/domain/roadmap/colour.ts`), which the Sheets parsers, the family
  form's check and the swatch now share in place of four copies of its pattern.
- **The generated schema** (agent, D4): S2's `zRoadmapsListResponse` is
  `zRoadmapsResponse`.
- **The full-stack specs** (agent, routine path drift): the seeded-roadmaps journey is
  its own spec, `apps/editor/tests/e2e/full-stack/seeded-roadmaps.spec.ts`;
  `not-available.spec.ts` keeps the families row and opens a seeded roadmap
  (`welsh-clinical-portal`) for its items row (D3).

### Contract for dependents

- `AppServices.roadmapRepositoryFor(tenantSlug)` (`RoadmapRepositoryFor`,
  `apps/editor/src/features/roadmaps/roadmap-repository-context.tsx`): Sheets mode's one
  repository for every scope; in API mode one `ApiRoadmapRepository` per tenant slug, kept
  for the tab's life, and `null` for no tenant. `useRoadmapRepository()` reads it for
  `RoadmapScopeContext`, the scope `useRoadmapKeys()` keys by, and is `null` outside a
  tenant. Tests pass `repositoryFor` to `renderWithProviders`, or `repository` for every
  scope.
- The write hold sits above the router, outside `RoadmapScopeContext`, so in API mode it
  has no repository: the first write the API serves stores its tenant on the hold and
  reads through that tenant's repository and keys.
- `ApiRoadmapRepository({ http, tenantSlug })` builds each path under
  `/tenants/{encodeURIComponent(tenantSlug)}`. A listed roadmap's `id` is its slug and its
  `itemsLocation` its UUID, so `listRoadmapItems(roadmapId)` and the write methods
  receive the slug.
- `describeRoadmapRepositoryContract` does not run against the API adapter yet: it needs
  the methods that are still stubs (`docs/operations/replacing-google-sheets.md`, step 2).
- Pending edits are keyed by roadmap id alone, and in API mode that id is a slug unique
  only within its tenant: the first API write story keys them by tenant too (STY-109's
  _Contract for dependents_), or two tenants' roadmaps with one slug share them.
- `FakeApi` (`apps/editor/tests/e2e/api/fixtures/fake-api.ts`) answers
  `GET /tenants/{tenantSlug}/roadmaps` from its `roadmaps` map (DHCW's seeded-like
  roadmaps by default) to a person who holds the tenant, and records any other tenant as a violation.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | `apps/editor/src/features/roadmaps/roadmap-repository-context.test.tsx` (the scope's repository, following the scope, `null` without throwing); `apps/editor/src/app/composition.test.ts` (`reads every scope from the one spreadsheet's repository`, `reads each tenant's roadmaps from that tenant's one repository, and none outside a tenant`); `apps/editor/src/app/api-mode.test.tsx` (`reads another tenant's roadmaps from that tenant once the tab moves to it`, observed failing with the scope read pinned to one tenant; `reads no roadmaps for a person with no tenant`, observed failing without the scope check in `useEnabledWhileConnected`); `apps/editor/src/features/roadmaps/repository-in-scope.test.ts` |
| S2       | `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.test.ts` (`ApiRoadmapRepository.listRoadmaps`: the mapping, nulls and English alone, the colour, order and an empty list, the encoded tenant segment, a slug that would leave its path, the refusal, contract and network failures, cancellation; the 10 stubbed methods and their cancellation); `apps/editor/src/domain/roadmap/colour.test.ts` (the colour format)                                                                                                                                                                                                                                                                                      |
| S3       | `apps/editor/src/app/api-mode.test.tsx` (`API mode's roadmaps, read from the tenant`: the page and navigation by family with the unpublished count and badge, a listed roadmap's page with its items not available yet, the families page, over `apiRoadmapRepositoryFor` and the real HTTP client); Welsh with English fallback by `roadmaps-page.test.tsx` (`names each card by its Welsh title in Welsh, else its English one`), `content-text.test.tsx` and the repository test's `cy: null` mapping; an unknown slug by `roadmap-detail-page.test.tsx`; the page's grouping, counts and badges by `roadmaps-page.test.tsx`                                                                                                |
| S4       | `apps/editor/tests/e2e/full-stack/seeded-roadmaps.spec.ts`; `apps/editor/tests/e2e/full-stack/not-available.spec.ts`; `pnpm editor:test:e2e:api` with no violations, observed recording `GET /tenants/dhcw/roadmaps` as one when `FakeApi` did not answer it                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
