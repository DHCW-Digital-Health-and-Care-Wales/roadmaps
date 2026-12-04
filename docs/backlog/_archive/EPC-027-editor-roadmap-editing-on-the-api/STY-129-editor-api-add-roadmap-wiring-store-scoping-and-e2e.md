# STY-129: Editor API-mode family/category reads, add-a-roadmap wiring, tenant store scoping and full-stack journey

- **Status**: Done — the API's families, categories and add-a-roadmap wired with
  lost-answer settlement, tenant-scoped pending edits, cached items and write hold,
  `roadmaps:create` gating, and the full-stack add-a-roadmap journey
- **Type**: Feature + Refactor
- **Area**: Infrastructure + Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-128](../EPC-026-roadmaps-lists-and-versioned-api/STY-128-families-categories-and-create-roadmap-api.md) (hard, Done), [STY-117](STY-117-editor-api-roadmaps-list-wiring-and-full-stack-journey.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-009, ADR-012, ADR-013, ADR-017 §Errors, §The contract with the editor, §STY-116 amendments, §STY-128 amendments; ADR-018 §Sessions; ADR-019 §The catalogue and the shipped roles, §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Opus — wires the first API write with lost-answer settlement, refactors `WriteHoldStore` and `PendingChangesStore` across tenants without breaking Sheets mode, gates creation on `roadmaps:create`, and adds parallel-safe full-stack E2E
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/422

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
- Multi-tenant switcher UX ([EPC-030](../../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)).

## Delivery

### Departures

- **Test order** (agent): the HTTP client's `Idempotency-Key`, `createUuid7`,
  `settleLostNewRoadmap`'s new signature, `ApiRoadmapRepository`'s `listFamilies`,
  `listCategories` and `addRoadmap`, the pending-change registry, the write hold's
  tenant binding, `HeldState`'s per-tenant discard, `cachedRoadmapItems` and
  `roadmapKeyScope`, `useTenantPermission`, and the page's gating and `maxLength`
  bounds were written first and observed failing. The app-level wiring tests followed
  the code, each shown failing by breaking what it holds: one store for every scope
  fails the cross-tenant sign-out count, the targeted `tenant-removed` and the
  cross-tenant read; `usePendingChangesStore` pinned to one tenant fails the sign-out
  question's links; a Refresh reading Sheets mode's scope, or a hold made without its
  tenant, fails the API-mode Refresh after a lost add.
- **`settleLostNewRoadmap(written, shortName, current)`** (agent, the _Starting point_
  note): it takes the roadmap this write made as now listed (`null` if not) and the short
  name sent, rather than reading the short name from `itemsLocation`, which in API mode
  is the UUID. The Sheets adapter and the in-memory double pass their `itemsLocation`,
  which is the short name there.
- **A family colour outside the domain's format** (agent): `listFamilies` leaves out a
  family whose colour is not lower-case `#rrggbb`, as the Sheets family list skips one:
  `Family.colour` promises the format and nothing could show the family.
- **`roadmap.choice_not_listed` with unusable params** (agent, the _Starting point_
  question): `fields` that are missing, empty, no list or name a field outside
  `familyId` and `categoryId` reject with `AppError("invalid-response")`, the answer
  outside the contract it is, rather than guessing which choice went.
- **The idempotency key** (agent): `crypto.randomUUID()`, a version 4 UUID new to each
  call; only the roadmap's `id` is a UUIDv7.
- **A lost answer** (agent): only `AppError("network")` from the `POST` is settled by a
  re-read, as S1 says and the Sheets adapter does; a 5xx answer is the API's own
  refusal and rejects.
- **The write hold's count** (agent): `WriteHold.writes` counts the writes held since
  the hold began, so a tenant's writes let go of never make a Refresh's count match a
  later write's.
- **What `tenant-removed` lets go of** (agent): that tenant's changes and notices are
  emptied, as a sign-out empties every tenant's; its store stays in the registry, empty,
  so a component still holding it never follows a stale one. Its `removed` set is kept,
  as a sign-out keeps it.
- **The repository contract** (agent): `ApiRoadmapRepository` runs no part of
  `describeRoadmapRepositoryContract`. The contract's new-roadmap cases need an adapter
  whose writes its own reads return, and its other methods still reject with
  `not-implemented`; the adapter's MSW tests hold S1's outcomes instead, as `STY-117`'s
  hold `listRoadmaps`. The first story that serves the API's whole roadmap surface runs
  the contract against it.
- **An add's tenant** (agent, from review): `useAddRoadmap` binds the keys, read-back and
  hold of the scope a write is made in when it starts (`onMutate`), as TanStack Query
  hands a pending mutation the newest options; an answer that comes once the tab is on
  another tenant patches, reads and holds the tenant it was made in. A lost answer that
  comes once its session ended or its tenant was removed holds nothing: the hold store
  counts each let-go and refuses a hold for a write begun before it (`since`).
- **An open form outlives the permission** (agent, from review): only the two "Add a
  roadmap" buttons are gated on `roadmaps:create`; a form already open when a session
  check finds the role lost it stays, with what was typed, and the write's `forbidden`
  says so, as S4 asks.
- **Gating while expired** (agent, from review): `use-tenant-permission.test.tsx` holds
  the `connected` and `expired` cases, as the lowest seam holding them all; the page test
  wires the hook to both buttons once per role, not again per status.
- **`maxLength` in both data sources** (agent, D5): the product name's 300 and the
  product lead's 200 bound the form in Sheets mode too, where nothing bounded them.
- **API mode's faked suite** (agent): `FakeApi` serves `GET /families`, `GET /categories`
  and `POST /roadmaps` and the full Product Lead permissions, so the faked suite and
  screenshot captures reach the dialog; it gains no spec, as the full-stack spec holds
  the round trip and the page tests the dialog's rules (`apps/editor/tests/e2e/AGENTS.md`,
  _What earns an E2E test_).
- **Sheets wording in API mode** (agent): the empty list and the `forbidden` and
  `not-found` failures of the add name the spreadsheet and Google, as the catalogue has
  one string for each and this story changes no copy;
  [DEF-046](../../defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md).

### Contract for dependents

- `ApiRoadmapRepository` serves `listRoadmaps`, `listFamilies`, `listCategories` and
  `addRoadmap`; `listOrganisations`, `listRoadmapItems`, `publishRoadmapChanges`,
  `addFamily`, `changeFamily`, `matchRoadmapToLists` and `setRoadmapPublished` reject
  with `not-implemented`. A write passes `idempotencyKey` to `ApiHttpClient.post`
  (`ApiPostOptions`), which sends `Idempotency-Key`, and never passes `signal` to the
  write; `createUuid7` (`apps/editor/src/infrastructure/roadmaps-api/uuid7.ts`) makes a
  client id.
- `HeldState.pendingChanges` is a `PendingChangesRegistry`
  (`apps/editor/src/features/roadmaps/editing/pending-changes-registry.ts`): one
  `PendingChangesStore` per scope, `storeFor(tenantSlug)`, `null` in Sheets mode, kept for
  the tab's life. `usePendingChangesStore()` and the hooks over it read the store of
  `RoadmapScopeContext`; `useChangedRoadmapCountInTab()` counts every store, as sign-out
  and leaving the tab ask about. Tests reach a tenant's store with
  `heldState.pendingChanges.storeFor("dhcw")`.
- `WriteHoldRequest.tenantSlug` names the tenant a write was made in; `useWriteHold()`
  adds the tab's scope, so callers pass a `ScopeWriteHoldRequest`. A hold's `reads` are
  `ScopedHoldRead`s, and its Refresh (`readNow(queryClient, repositoryFor, reads)`) reads
  each through `roadmapRepositoryFor(tenantSlug)` under `roadmapKeysFor(tenantSlug)`.
  `useRoadmapRepositoryFor()` gives the per-scope function above the router.
  `WriteHoldStore.discardTenant(tenantSlug)` lets go of that tenant's writes alone, and
  `discardAll()` of every write. A write that can answer after either passes `since`
  (`useWriteStamp()`, taken when it begins, through `WriteToHold`), and its hold is then
  refused.
- `HeldState.discard("tenant-removed", tenantSlug)` takes the slug; a sign-out or
  `person-mismatch` lets go of every tenant's changes, notices and holds.
- `cachedRoadmapItems(queryClient, tenantSlug, roadmapId)` reads one scope's items;
  `roadmapKeyScope(key)` gives a roadmap key's tenant and tail, in place of
  `roadmapKeyTail`.
- `useTenantPermission(tenantSlug, permission)` (`apps/editor/src/features/auth/`) is
  `true` in Sheets mode and, in API mode, whether the held session's membership of the
  tenant, connected or expired, has the permission; `Permission` is exported from
  `apps/editor/src/domain/auth/api-session.ts`. `RoadmapsPage` gates both "Add a roadmap"
  buttons on `roadmaps:create`, and a form already open stays; `RoadmapDetailPage` and
  `FamiliesPage` are ungated.
- `FakeApi` lists `families` and `categories` per tenant (DHCW's by default) and creates
  a roadmap for a member with `roadmaps:create`, refusing in the API's order (`401`,
  person mismatch `409`, `404` for a tenant not held, `403`, then the body's `422`), a
  taken slug and an unlisted choice with the API's `409` codes, and recording a body,
  key, id or tenant outside the contract as a violation.
- The full-stack suite's `CARYS` (Carys Lewis, Cwm Aur's Product Lead) writes in Cwm Aur
  under a short name new to each attempt; no other spec reads Cwm Aur's roadmaps. `HUW`
  (Huw Thomas) is DHCW's Viewer.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.test.ts` (`listFamilies and listCategories`: mapping, order, colour left out, none, refusal, contract and network failures, cancellation; `addRoadmap`: the body, UUIDv7 id, key and person header, a new id and key per call, `added` as answered, `short-name-taken`, `choice-not-listed` per field set, unusable params, 403, 500, a key conflict and an answer outside the contract each sent once, unchecked input and a pre-aborted signal sending nothing, cancellation after sending; the four lost-answer branches, each re-reading once and never sending again; the 7 stubs); `api-http-client.test.ts` (`Idempotency-Key`); `uuid7.test.ts` (time, version and variant bits); `apps/editor/src/domain/roadmap/new-roadmap.test.ts` (`settleLostNewRoadmap`, the short name checked rather than an id) |
| S2       | `apps/editor/src/features/roadmaps/pages/roadmaps-page-adding.test.tsx` (`adding a roadmap in API mode`: the `maxLength` bounds, the short name's none, the new roadmap's page under `/dhcw/roadmaps/community-nursing` with its notice); the dialog's other rules, refusals, failures, holds and Welsh by the same file's STY-041 tests over the shared form; `apps/editor/tests/e2e/full-stack/adding-a-roadmap.spec.ts` (live Cwm Aur family and category, the page, notice, facts, "Not available yet" items, navigation link and group; the retired slug refused at the short name); `not-available.spec.ts` (the families page)                                                                                                                                                                                                                                                 |
| S3       | `pending-changes-registry.test.ts`; `write-hold-store.test.ts`; `held-state.test.ts` (every tenant on sign-out and `person-mismatch`, the removed tenant alone); `roadmap-queries.test.ts` (`cachedRoadmapItems`, `roadmapKeyScope`); `sign-out-question.test.tsx` (every tenant counted, the open workspace's roadmaps linked); `apps/editor/src/app/api-routing.test.tsx` (a removed tenant's changes alone let go, another tenant's list leaving a tenant's changes); `roadmaps-page-adding.test.tsx` (a lost add held, and its Refresh reading the tenant's roadmaps; an add answered once the tab is on another tenant listed, read and held in the tenant it was made in); the Sheets-mode hold, disconnect and pending-edit suites unchanged and green                                                                                                                         |
| S4       | `apps/editor/src/features/auth/use-tenant-permission.test.tsx`; `roadmaps-page-adding.test.tsx` (both buttons for a member with `roadmaps:create`, with roadmaps and none; neither for one without; a form open when the role loses it kept, and `forbidden` from the write said in the footer, keeping what was typed); `adding-a-roadmap.spec.ts` (Huw Thomas offered no "Add a roadmap"); `pnpm editor:test:e2e:full-stack` 7 passed with `not-available.spec.ts` and `seeded-roadmaps.spec.ts` in parallel                                                                                                                                                                                                                                                                                                                                                                        |
