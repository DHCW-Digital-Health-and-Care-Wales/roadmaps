# STY-129: Editor API-mode family/category reads, add-a-roadmap wiring, tenant store scoping and full-stack journey

- **Status**: Proposed — grilled with the owner on 2026-12-04 (`R1 #5a–#8a, #10a`, `R2 #4a–#5a`)
- **Type**: Feature + Refactor
- **Area**: Infrastructure + Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-128](../EPC-026-roadmaps-lists-and-versioned-api/STY-128-families-categories-and-create-roadmap-api.md) (hard, must be on the default branch), [STY-117](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-117-editor-api-roadmaps-list-wiring-and-full-stack-journey.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-009, ADR-012, ADR-013, ADR-017 §Errors, §The contract with the editor, §STY-116 amendments, §STY-128 amendments; ADR-018 §Sessions; ADR-019 §The catalogue and the shipped roles, §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Opus — wires the first API write with lost-answer settlement, refactors `WriteHoldStore` and `PendingChangesStore` across tenants without breaking Sheets mode, gates creation on `roadmaps:create`, and adds parallel-safe full-stack E2E

## Summary

Lets a signed-in Admin or Product Lead in API mode add a new unpublished roadmap from the tenant's roadmaps page, choosing from the tenant's live product families and categories, and land on the new roadmap's page while seeing it listed in the workspace and sidebar. Scopes write holds, pending edits and cached item lookups by tenant so slugs in different tenants never collide, hides the "Add a roadmap" buttons from Viewers who lack `roadmaps:create`, updates the API E2E fake, and proves the full round trip against PostgreSQL in the full-stack Playwright suite.

## Scope

Editor API HTTP client (`Idempotency-Key` header option) and `ApiRoadmapRepository` (`listFamilies`, `listCategories`, `addRoadmap` + client UUIDv7 generation), `AddRoadmapForm` input `maxLength` attributes, `WriteHoldStore` / `WriteHoldProvider` tenant binding, per-tenant `PendingChangesStore` registry and `cachedRoadmapItems` scoping (`features/roadmaps/`, `app/`), shared tenant-permission hook in `features/auth/` gating `RoadmapsPage`'s "Add a roadmap" buttons, `FakeApi` parity, and unit, component, API E2E and full-stack Playwright tests. No copy catalogue changes, and no changes to `RoadmapDetailPage` or `FamiliesPage` stub behaviour.

## Acceptance criteria

### S1: `ApiRoadmapRepository` serves `listFamilies`, `listCategories` and `addRoadmap` with lost-answer settlement (R1 #5a, #9a, #10a, R2 #4a)

**Given** an `ApiRoadmapRepository({ http, tenantSlug })` and `createApiHttpClient`
**When** `listFamilies`, `listCategories` or `addRoadmap` is called
**Then**:

- `listFamilies({ signal })` and `listCategories({ signal })` `GET` `/tenants/{encodedSlug}/families` and `/categories`, parse with the generated `@roadmaps/api-types` `zod/mini` schemas, and map to `Family[]` (validating `#rrggbb` via `isHexColour`) and `Category[]` in the API's order
- `addRoadmap(input, { signal })` checks `input` via `checkNewRoadmapInput` (throwing `AppError("unknown")` on unchecked invalid input, matching the repository contract, and respecting pre-aborted `signal`), generates one fresh UUIDv7 `id` and one fresh UUID `idempotencyKey` per call, and `POST`s `{ id, shortName, title: { en: title, cy: null }, familyId, categoryId, productLead: productLead === "" ? null : productLead }` with header `Idempotency-Key: idempotencyKey` (plus `X-Roadmaps-Person-Id` from `createApiHttpClient`, and without passing `signal` to the write once sent, matching `STY-040` S7)
- `201` parses through `zRoadmapResponse` and resolves `{ status: "added", roadmap }` (`roadmap.id` = `slug`, `roadmap.itemsLocation` = `id`); `409 roadmap.short_name_taken` resolves `{ status: "short-name-taken" }`; `409 roadmap.choice_not_listed` validates `params.fields` (`"familyId" | "categoryId"`) and resolves `{ status: "choice-not-listed", fields }`; other non-2xx responses reject with `toApiError`'s `AppError`
- When `POST /roadmaps` rejects with `AppError("network")` (lost HTTP answer), `addRoadmap` performs one `listRoadmaps()` re-read (never replaying `POST`) and settles via `settleLostNewRoadmap` matching `roadmap.itemsLocation === id`: `{ status: "added", roadmap }` if `id` is present, `{ status: "short-name-taken" }` if another roadmap holds the address, rejects with `AppError("network")` if neither is present, or resolves `{ status: "unconfirmed" }` if the re-read also fails
- The remaining 7 unimplemented repository methods continue rejecting with `not-implemented`

### S2: `AddRoadmapForm` bounds text inputs and offers live tenant families and categories, while post-add navigation and stubs stay consistent (R1 #5a, #6a, R2 #4a)

**Given** a signed-in user with `roadmaps:create` opening "Add a roadmap" on `/#/$tenantSlug/`
**When** the dialog opens and submits
**Then** the Family and Category `ChoiceField`s list `{tenantSlug}`'s active families (with colour swatches) and categories (in English or Welsh with `lang="en"` fallback per `ADR-008`), `title` carries `maxLength={300}` and `productLead` carries `maxLength={200}` (while `shortName` keeps `checkShortName`'s `"Use 100 characters or fewer"` field error)
**And** on `{ status: "added" }`, the new roadmap joins the cached list and sidebar immediately and the app navigates to `/#/$tenantSlug/roadmaps/$slug` showing the added notice, product details, "Not published" banner (`"Edit"` and `"Publish roadmap"` remaining on their `STY-117` stub behaviour) and `"Not available yet"` in `RoadmapItemsArea`
**And** `/#/$tenantSlug/families` continues showing the calm `"Not available yet"` panel while `listOrganisations` remains stubbed, and field-level refusals (`short-name-taken` — including against a retired roadmap's reserved slug — and `choice-not-listed`), `403 forbidden`, `network`, session-expired reconnect/sign-in-again and `unconfirmed` write holds all work in English and Welsh

### S3: `WriteHoldStore`, `PendingChangesStore` and `cachedRoadmapItems` isolate state per tenant without breaking Sheets or sign-out (R1 #8a)

**Given** `composeApp`, `HeldState`, `WriteHoldProvider` and `PendingChangesProvider`
**When** writes, pending edits, write holds, sign-out prompts or `tenant-removed` discards run
**Then**:

- `WriteHoldStore` stays a single modal store above the router, carrying `tenantSlug: string | null` on held requests/reads (`null` in Sheets mode) so `WriteHoldContent`'s Refresh resolves `roadmapRepositoryFor(tenantSlug)` and `roadmapKeysFor(tenantSlug)` for each held tenant read rather than `null`
- `PendingChangesProvider` exposes a `PendingChangesStore` per tenant via a registry (`null` key in Sheets mode), keeping `createPendingChangesStore`'s internal maps unchanged while `usePendingChanges()` / `usePendingChangesStore()` inside `/#/$tenantSlug/*` read and mutate only that tenant's store, and `cachedRoadmapItems` scopes item lookups to the same tenant (`null` in Sheets mode) so two tenants sharing a roadmap slug never share pending edits, `removed` flags, publish notices or cached items
- `DisconnectQuestion` (`Sign out?`) and `AccountPage` (`Sign out everywhere?`) count unsaved changes across **all** held tenant stores in the tab (listing roadmap links for the active tenant when in a tenant workspace), `sign-out` / `person-mismatch` clears all stores and holds, and `HeldState.discard("tenant-removed", tenantSlug)` discards only `tenantSlug`'s `PendingChangesStore`, cached queries and held writes/reads while preserving any other held tenant's state

### S4: "Add a roadmap" is gated on `roadmaps:create`, and API + full-stack E2E suites prove the journey (R1 #7a, R2 #5a)

**Given** a shared tenant-permission hook in `features/auth/` (returning `true` in Sheets mode, and checking whether `heldApiSessionOf(state)`'s membership for `{tenantSlug}` includes the requested `Permission` in API mode, so buttons stay stable across `expired` as well as `connected`)
**When** `RoadmapsPage` renders in API mode
**Then** both the toolbar "Add a roadmap" button and `RoadmapsEmptyState`'s action button render when the member holds `"roadmaps:create"` (`Admin` and `Product Lead`, including when a tenant has zero roadmaps) and are omitted when the member lacks `"roadmaps:create"` (`Viewer`, such as `Huw Thomas`), while `AddRoadmapForm` still surfaces `forbidden` cleanly if a user's role loses `roadmaps:create` mid-session before submit
**And** `FakeApi` (`apps/editor/tests/e2e/api/fixtures/fake-api.ts`) updates `DHCW_MEMBERSHIP.permissions` to the full `Product Lead` set (`"roadmaps:create"`, `"roadmaps:edit"`, `"roadmaps:publish"`, `"tags:edit"`) and serves `GET /families`, `GET /categories` and `POST /roadmaps` validated against `@roadmaps/api-types`
**And** `pnpm editor:test:e2e:full-stack` adds a parallel-safe, CI-retry-safe spec: signing in as `cwm_aur_product_lead` on `./#/cwm-aur/` to add a roadmap (with a retry-unique short name, choosing a seeded Cwm Aur family and category), verifying navigation to `./#/cwm-aur/roadmaps/<slug>` with the added notice, product details and sidebar link plus grouping on `./#/cwm-aur/`, verifying a short name that derives a retired roadmap's reserved slug (`"Paper Referrals"` -> `paper-referrals`) is refused in the dialog as already in use, and signing in as `Huw Thomas` (`Viewer`) on `./#/dhcw/` to verify "Add a roadmap" is absent, while `not-available.spec.ts` (including `./#/dhcw/families`) and `seeded-roadmaps.spec.ts` stay green in parallel

## Tests

- Unit/MSW tests in `api-roadmap-repository.test.ts` and `api-http-client.test.ts` covering `Idempotency-Key` header forwarding, `listFamilies` and `listCategories` mapping/colour filtering/errors/abort, `addRoadmap` (`201`, `short-name-taken`, `choice-not-listed` with `fields`, `403`/`500`, unchecked input throw, pre-abort, and all four `settleLostNewRoadmap` branches on `network` drop), and the 7 remaining `not-implemented` stubs.
- Store/component/app wiring tests for per-tenant `PendingChangesStore` isolation, cross-tenant sign-out counts, `tenant-removed` targeted discard, `WriteHoldProvider` Refresh in API mode after a lost `addRoadmap` answer or failed read-back, `AddRoadmapForm` `maxLength` bounds, and `roadmaps:create` button gating (toolbar and empty state, `connected` and `expired`).
- `pnpm editor:test:e2e:full-stack`, `pnpm editor:test:e2e:api` and `pnpm editor:test:e2e` (Sheets regression). No new visual layout is introduced (existing dialog, notice and empty-state components); capture before/after screenshots per `screenshots.md` for the newly reachable API-mode "Add a roadmap" dialog and Viewer buttonless roadmaps header.

## Decisions

- **D1** (owner, 2026-12-04, grilling R1 #5a, with Opus consultation): Wire `listFamilies` and `listCategories` so `AddRoadmapForm` (and `EditRoadmapForm` dropdowns) offer real tenant choices, while keeping `/#/$tenantSlug/families` on `"Not available yet"` (`not-available.spec.ts` unchanged) until `listOrganisations` and `lists:edit` UI land.
- **D2** (owner, 2026-12-04, grilling R1 #6a, with Opus consultation): Keep `STY-041`'s post-add navigation to `/#/$tenantSlug/roadmaps/$slug` and leave `RoadmapDetailPage`'s `"Edit"` and `"Publish roadmap"` controls on their `STY-117` stub behaviour rather than adding temporary `mode === "api"` branches.
- **D3** (owner, 2026-12-04, grilling R1 #7a, with Opus consultation): Gate both `RoadmapsPage` "Add a roadmap" buttons on `"roadmaps:create"` now via a reusable permission hook in `features/auth/`, leaving `RoadmapDetailPage` and `FamiliesPage` read-only gating to `EPC-027`'s Viewer story.
- **D4** (owner, 2026-12-04, grilling R1 #8a, with Opus consultation): Keep `WriteHoldStore` as one modal store above the router carrying `tenantSlug` on held requests/reads, and manage `PendingChangesStore` via a per-tenant store registry (`null` in Sheets mode) alongside tenant-scoped `cachedRoadmapItems`, summing across stores on sign-out and dropping only the removed tenant's store/reads on `tenant-removed`.
- **D5** (owner, 2026-12-04, grilling R1 #10a & R2 #4a–#5a, with Opus consultation): Generate UUIDv7 `id` and UUID `Idempotency-Key` per `addRoadmap` call (`useAddRoadmap` runs with `retry: false` and settles `network` drops via one `listRoadmaps` re-read matching `itemsLocation === id`); add HTML `maxLength={300}` (`title`) and `maxLength={200}` (`productLead`) on `AddRoadmapForm`; and run the full-stack write spec in `cwm-aur` as `cwm_aur_product_lead` with a retry-safe short name (`"Paper Referrals"` -> `paper-referrals` for the retired-slug refusal check) so parallel `dhcw` specs never race.

## Starting point

- Audited at `74f0d773`: `STY-128` S4 extends `ApiError` (`apps/editor/src/infrastructure/roadmaps-api/api-error.ts`) with `readonly params: Readonly<Record<string, unknown>> | undefined`: `ApiRoadmapRepository.addRoadmap` `zod/mini`-validates `error.params?.fields` on `roadmap.choice_not_listed` inside `infrastructure/` without leaking API codes or shapes into `domain/` or `features/`. Also check `settleLostNewRoadmap` (`apps/editor/src/domain/roadmap/new-roadmap.ts`): in Sheets mode `roadmap.itemsLocation` holds the short name, whereas in API mode `roadmap.itemsLocation` holds the UUIDv7 `id` and `roadmap.id` holds `slug`, so pass the candidate short name / `slug` rather than a UUID to `shortNameInUse` when settling the `"short-name-taken"` branch.
- For UUIDv7 generation in browser/jsdom without adding a runtime dependency (`CHO-031`), build an RFC 9562 §5.7 UUIDv7 helper in `lib/` or `infrastructure/roadmaps-api/` over `Date.now()` and `crypto.getRandomValues` (tested against RFC 9562 version `7` and variant `10xx` bit layout, matching `pydantic.UUID7`).
- `WriteHoldStore.hold` (`write-hold-store.ts:79-99`) merges concurrent `reads` into one `WriteHold`: carry `tenantSlug: string | null` on each queued read (or group reads by `tenantSlug`) so `sameRead`, `readNow` in `WriteHoldContent`, and `HeldState.discard("tenant-removed", tenantSlug)` never conflate `"roadmaps"` of `dhcw` with `"roadmaps"` of `cwm-aur`.

## Out of scope

- `listOrganisations`, `listRoadmapItems`, `publishRoadmapChanges`, `addFamily`, `changeFamily`, `matchRoadmapToLists` and `setRoadmapPublished` on `ApiRoadmapRepository` (later `EPC-027` stories).
- Viewer read-only mode on `RoadmapDetailPage` and `lists:edit` read-only/admin mode on `FamiliesPage` (later `EPC-027` stories).
- Multi-tenant switcher UX ([EPC-030](../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)).
