# STY-245: Add and change categories in API mode as a Tenant Admin

- **Status**: Done — delivered in the PR below; grilled with the owner on 2026-12-23
- **Type**: Feature + Copy + Docs
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [CHO-143](../chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md) (hard, Done — unified replay-allowlist `settleWrite` helper and global mutation `networkMode: "always"`), [STY-242](../EPC-026-roadmaps-lists-and-versioned-api/STY-242-tenant-category-create-and-update-api.md) (hard, Done), [STY-274](STY-274-editor-api-welsh-family-names-and-shared-list-controls.md) (hard — with `STY-248`, the settled side panel, shared bilingual, confirmation and conflict controls and the API-only list administration port), [STY-134](STY-134-editor-api-family-add-change-wiring-tenant-holds-and-admin-e2e.md) (hard, Done); [shared-lists-ux-analysis](../../../analysis/shared-lists-ux-analysis.md#settled-design) settled (2026-12-21)
- **Binding ADRs**: ADR-002, ADR-005, ADR-008, ADR-010, ADR-013, ADR-015, ADR-017 §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

Lets a Tenant Admin in API mode add new categories and update their English and optional Welsh names in the settled side panel (`STY-248`), fetching draft and pinned-publication usage counts to confirm impact before saving so changes go live on the public site's next update. Product Leads and Viewers see categories read-only with a quiet Admin-only note, and Google Sheets stays read-only (`ADR-013`). Retiring lives in `STY-247`; reordering is deferred (`IDA-002`). Lost-answer recovery (`CHO-143`), cross-mode alphabetical category sorting and S1–S4 delivery contracts are settled in D6–D12.

## Scope

Extending `STY-274`'s API-only `TenantListsAdminRepository` port with `getCategoryUsage`, `addCategory` and `changeCategory` on `CHO-143`'s unified replay-allowlist `settleWrite` helper (`domain/`, `infrastructure/roadmaps-api/`, `null` in Sheets mode so `RoadmapRepository` and Sheets stay untouched), pure category input/change validation (applying `CHO-080`'s settled invisible-character rule, untouched-half exemption, a small pure best-effort English duplicate pre-check helper over `{ id, name }` entries and optional Welsh name `""` ↔ `null` mapping) and paired `name` conflict helpers (`domain/`), tenant-scoped category write hooks, `"categories"` `WriteSubject` and `"category"` / `"categories"` write-hold support (`features/roadmaps/`), locale-aware category sorting via `textOrder(language)` across `CategoriesSection` and `useRoadmapChoices` in both API and Sheets modes (`features/roadmaps/`), Admin category Add/Change flows and the bordered Categories table in `CategoriesSection` reusing `STY-248`'s `SidePanel` flow and `PinnedFoot` notice and `STY-274`'s confirmation and conflict-review primitives and backed by `GET /categories/{id}/usage`, bilingual English and Welsh copy reviewed with the `copywriter-slim` skill (`i18n/`), glossary update and `docs/operations/families-and-categories-tabs.md` order-note update (D10), and unit, component, MSW and full-stack Playwright tests. State in the delivery PR (`README.md`, _What the editor writes_) that API mode now creates and renames tenant `categories` rows (`name_en`, `name_cy`) in PostgreSQL via `POST`/`PATCH /categories` — keeping the shared data format unchanged, surfacing renamed categories on the public site on its next read without republishing individual roadmaps — while Google Sheets writes remain unchanged (`ADR-013`).

## Acceptance criteria

### S1: A Tenant Admin in API mode adds a category

**Given** a Tenant Admin (`adminPort !== null && mayEdit`) viewing the shared lists page in API mode
**When** they choose Add a category, enter a valid English name and optional Welsh name (each within 300 code points, applying `CHO-080`'s settled rule; layout per `shared-lists-ux-analysis`, no control-level `lang` per `ADR-008`) in the side panel and submit
**Then** the editor validates locally against blank English input and already-listed names, calls `POST /api/v1/tenants/{tenantSlug}/categories` with a client `UUID7`, `name: { en, cy: nameCy || null }` and a fresh `Idempotency-Key`, refreshes the tenant's categories cache so roadmap add/edit dialogs offer the new category immediately, closes the side panel and announces the addition accessibly (displaying any Welsh name with `<WrittenText written="cy">`)
**And** a `409 category.name_taken` refusal keeps the panel open with a field-level duplicate-name error (including when a retired category holds the name), and a `409 category.limit_reached` refusal (`CHO-082` D6) maps to a typed `{ status: "limit-reached" }` outcome handled by an exhaustive switch keeping the panel open with an English and Welsh notice pointing to Digital Health and Care Wales support

### S2: A Tenant Admin changes a category with usage-backed confirmation and conflict review

**Given** a Tenant Admin viewing the shared lists page in API mode with active categories, some assigned to drafts or pinned active publications
**When** they open Change on a category in the side panel, edit its English and/or optional Welsh name (clearing Welsh maps `""` → `null`) and save
**Then**:

- Opening confirmation fetches `GET /api/v1/tenants/{tenantSlug}/categories/{categoryId}/usage`; if any active draft or pinned active publication uses that category, confirmation names those roadmaps (resolved from `useRoadmaps()`), marks published ones, states that published roadmaps reflect the change on the public site after its next update ([Tenant Admin persona](../../personas/tenant-admin.md) T4) and notes that unsaved private edits aren't counted; cancelling writes nothing
- Confirming calls `PATCH /api/v1/tenants/{tenantSlug}/categories/{categoryId}` with per-field bases (`nameEn`, `nameCy`) and refreshes both categories and roadmaps caches, announcing the outcome accessibly
- A `409 category.conflict` refusal shows per-field Keep mine / Use theirs conflict review before retrying; a `404 request.not_found` refusal announces the category is no longer listed; a `409 category.name_taken` refusal flags the English name field
- A lost network answer settles per Q4 and enters a tenant-scoped write hold if unconfirmed, never writing to or holding another tenant

### S3: Role, data-source, session and tenant-isolation gating hold

**Given** API-mode `Product Lead`s, `Viewer`s, `Admin`s whose session expires or whose role drops mid-session, multi-tenant navigation, and Google Sheets mode
**When** they view or interact with `CategoriesSection`
**Then**:

- Write controls are gated strictly on `adminPort !== null && mayEdit` (never `mayEdit` alone, because `useTenantPermission` returns `true` for every permission in Sheets mode)
- API `Product Lead`s and `Viewer`s see no Add or Change controls and see a quiet muted note under Categories stating in English and Welsh that only admins can add or change categories
- Google Sheets mode stays read-only with its existing `"Categories can't be changed here yet."` note and **zero** Add or Change controls for every user (`ADR-013`), held by a standing Sheets-mode page test
- An open side panel survives a mid-session `lists:edit` drop and surfaces `403` cleanly on submit; submitting after session expiry runs the reconnect flow first; moving to another tenant resets open panels and notices and never locks or holds the other tenant (`useWriteStamp` + start-bound scope)

### S4: Accessibility, Welsh copy, glossary and parallel-safe full-stack E2E hold

**Given** desktop and phone viewports, light and dark themes, English and Welsh locales, and the real API + PostgreSQL full-stack suite
**When** component, accessibility and full-stack Playwright tests run
**Then**:

- Keyboard focus returns to the trigger button, outcome notice or section heading cleanly with zero axe violations across active, side-panel, confirmation and conflict states
- Every new English and Welsh string follows the `copywriter` skill with `<ContentText>` / `<WrittenText>` language marking (`ADR-008`), and [GLOSSARY.md](../../../GLOSSARY.md)'s **Category** entry reflects tenant-managed categories in API mode while noting Sheets stays fixed
- A parallel-safe, retry-safe full-stack Playwright spec in `cwm-aur` (signed in as `Iwan Roberts`) adds a retry-unique category with a Welsh name, verifies persistence across reload and availability in roadmap editing, updates and clears the Welsh name on **that newly created category** (never mutating seeded categories used by parallel specs), verifies persistence, confirms a duplicate-name refusal, and captures before/after UI screenshots

## Tests

Follow `apps/editor/AGENTS.md` seams:

- **Pure domain & sorting tests**: category input validation (`<= 300` code points, `CHO-080` `VISIBLE_TEXT` and untouched-half exemption on both `en` and `cy`, `"Môn"` beside `"Mon"` and `"A & B"` beside `"A - B"` allowed by the shared `{ id, name }` duplicate pre-check helper, Welsh-only edit skipping English duplicate check, `""` ↔ `null` mapping), paired `name` conflict mapping and untouched-half overlay on `Keep mine`, and `sortCategories` (`textOrder(language)` with `id` tiebreak across `en` and Welsh `cy` digraphs).
- **Stateless MSW tests**: `TenantListsAdminRepository` (`getCategoryUsage`, `addCategory`, `changeCategory`), including paired `name` `PATCH` payload, untouched-half byte preservation, `409 category.name_taken`, `409 category.limit_reached`, `409 category.conflict` (and malformed conflict params rethrowing `invalid-response` on both first send and replay), and every row of `CHO-143`'s replay-allowlist table for both `POST` and `PATCH` (replayed `201`/`200` returning another Admin's later rename, replayed typed `409`s mapping normally, replayed `401` rethrowing, and replayed `403`, coded/codeless `404` on both `POST` and `PATCH`, `422`, `429`, `request.idempotency_conflict` and second non-`ApiError` `invalid-response` settling as `unconfirmed`, leaving the replay loop itself tested once on `sendReplayingOnce`).
- **Hook & write-hold tests**: `useAddCategory` (`reads: ["categories"]`) and `useChangeCategory` (`reads: ["categories", "roadmaps"]`, plus marking the tenant's inactive `"snapshots"` prefix stale in `onSettled`) via `renderHookWithProviders`'s `scope` for tenant-scoped holds, start-bound scope and `useWriteStamp()`, plus `read-back.test.ts` / `write-hold-store.test.ts` for `"category"` and `"categories"`.
- **Component & page jsdom tests**: `families-page.test.tsx` covering Admin Add/Change, Lead/Viewer read-only 1-column table and quiet note, standing Sheets-mode zero-write-controls assertion (with `categories === null` and a non-alphabetical Sheets fixture proving UI alphabetical sorting while repository contract stays in source order), Welsh `5W1D` primary/subline row display and alphabetical sorting, `GET …/usage` abort/403/404/consequence-partitioned `ListChangeConfirmation` (matching `Roadmap.itemsLocation`, totals + timing/private-edits note above lists, `Published roadmaps` + `"no longer in its shared draft"` + `In shared drafts only`) and `changedPublic` / zero-published-usage copy, offline `Change` usage read failing immediately (`networkMode: "always"`, `retry: false`) while retaining inputs and sending no `PATCH` when connectivity returns, paired `name` conflict review (with untouched-half preservation), `CHO-082` `limit-reached`, `PinnedFoot` `useFocusNoticeOnClose` focus, expired session (including replayed `401` post-reconnect `name_taken` retry), offline `Add` settling immediately to `WriteHold`, mid-session role drop (`403` naming `"change categories"`), tenant switch reset, and `roadmap-detail-page-choices.test.tsx` updated for alphabetical category dropdown sorting in both modes.
- **Playwright E2E**: update `tests/e2e/full-stack/families.spec.ts` (Product Lead read-only Categories table) and add a parallel-safe, retry-safe full-stack spec in `cwm-aur` (`Iwan Roberts`) adding a retry-unique category with a Welsh name, verifying persistence across reload and availability in roadmap editing, updating and clearing its Welsh name, confirming a duplicate-name refusal, and capturing before/after UI screenshots.

## Decisions

- **D1** (owner, 2026-12-18): Use the settled side panel and reusable list-panel, confirmation and conflict-review primitives extracted by `STY-274`, guided by the `shared-lists-ux-analysis` prototype pass completed before grilling. Resolves former Q1.
- **D2** (owner, 2026-12-18): Include optional Welsh name editing (`name.cy`) on Add and Change now (layout chosen in `shared-lists-ux-analysis`, no control-level `lang` per `ADR-008`, `<WrittenText written="cy">` on display); reference-list names are edited as English + optional Welsh pairs distinct from deferred Welsh roadmap-prose editing. Resolves former Q2.
- **D3** (owner, 2026-12-18): Back blast-radius confirmation with `GET /categories/{categoryId}/usage` (`STY-242` S4) so both active drafts and pinned active publications are reported, noting that unsaved private edits aren't counted.
- **D4** (agent, 2026-12-18, Opus review): Gate all Categories write controls on `adminPort !== null && mayEdit` and hold that gate with a standing Sheets-mode page test, because `useTenantPermission` returns `true` for every permission in Sheets mode.
- **D5** (owner, 2026-12-19, `CHO-082` grilling D4 & D6): Map `409 category.limit_reached` to a typed `{ status: "limit-reached" }` outcome handled by an exhaustive switch in the Add category form, keeping typed inputs and showing an English and Welsh notice pointing to Digital Health and Care Wales support (never proactively disabling Add).
- **D6** (owner, 2026-12-21, [shared-lists-ux-analysis](../../../analysis/shared-lists-ux-analysis.md#settled-design)): Resolves Q3(a) (keep rename confirmation focused on affected roadmaps and public-site update timing without routine built-in icon/description copy). Adopts the settled page layout (top tabs, 2-column Categories table, right-aligned `+ Add a category`), client locale-aware alphabetical sorting in English and Welsh, and `GET …/usage` cache-miss refetch + plain-count fallback (`"+ 1 other roadmap"`, never a raw UUID).
- **D7** (owner, 2026-12-21, `STY-243` grilling R2 #1a, with Opus): Adopts `STY-242` D9 — `PATCH /categories/{categoryId}` sends paired `name: { base: { en, cy }, value: { en, cy } }` rather than split `nameEn`/`nameCy`, and `409 category.conflict` reports `{ field: "name", current: { en, cy } }` (one paired Name card in the dedicated conflict review step). Changes: S2.
- **D8** (owner, 2026-12-22, `STY-248` D8 & D10): Extends the API-only `TenantListsAdminRepository` port introduced by `STY-274` (rather than introducing a new port here) and renders `CategoriesSection` outcome notices in `PinnedFoot` focused via `useFocusNoticeOnClose` following `STY-248` D8. Changes: Scope, S4.
- **D9** (owner, 2026-12-23, grilling R1 #1a & R2 #1a, with Opus): Resolves Q4(a) — settle lost category write answers through [CHO-143](../chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md)'s unified single-replay allowlist helper (`settleWrite` over `sendReplayingOnce`), falling back to a tenant-scoped `WriteHold` (`write: "category"`, `reads: ["categories"]` on Add and `["categories", "roadmaps"]` on Change). On replay (`replayed: true`), `201`/`200` settles as `saved` using the returned row (building the `PinnedFoot` notice from the returned name in case another Admin renamed it), typed `409`s checked after exact replay (`category.name_taken`, `category.limit_reached`, `category.conflict`) map as on a first send, `unauthenticated` rethrows (accepting the residual that a `POST` retry after reconnecting uses a fresh UUID/key and may hit `name_taken` against its own landed row), and **everything else** — including coded or codeless `404` on both `POST` and `PATCH` (protecting against concurrent retirement after send 1 landed, `STY-242` S1 / `STY-244` D8, and preventing `gone` from falsely claiming _"your change wasn't saved"_), `403`, `422`, `429`, `request.idempotency_conflict`, `5xx`, second network drop and second `invalid-response` — settles as `{ status: "unconfirmed" }`. Shared with `STY-246` and `STY-247`. Changes: S2.
- **D10** (owner, 2026-12-23, grilling R1 #2b & R2 #2a, with Opus): Apply client locale-aware alphabetical category sorting (`textOrder(language)` from `features/roadmaps/title-order.ts`, with `id` tiebreak) in `CategoriesSection` and roadmap Add/Edit category dropdowns (`useRoadmapChoices`) across **both** API and Google Sheets modes (leaving repository reads in source order so `describeRoadmapRepositoryContract` stays intact). Update `docs/operations/families-and-categories-tabs.md` in the same PR to drop `"the editor offers categories in tab order"` while keeping its note that tab order sets the public site's order. Changes: Scope, S1.
- **D11** (agent, 2026-12-23, grilling R1–R2 audit with Opus & review): Pins validation, copy, table and infrastructure details — (1) introduce a small pure shared English duplicate pre-check helper over `readonly { id: string; name: LocalisedText }[]` (optional `ownId`, shared with `STY-246` and extracted by whichever lands first; `family-changes.ts`'s private `apiNameTaken` is deleted by `CHO-143` S2) performing a best-effort pre-check that collapses whitespace in typed `name.en`, trims stored `name.en`, case-folds and is skipped when English is unchanged (allowing `"Môn"` beside `"Mon"` and `"A & B"` beside `"A - B"`, leaving Welsh duplicate checks to `CHO-141`); (2) use one neutral, always-true field error on `409 category.name_taken` (e.g. _"This name is already in use. Choose another."_ / Welsh, reviewed via `copywriter-slim`) until `STY-276` adds retired-match guidance; (3) render the bordered Categories table across all views (2 columns `Category | Actions` when `adminPort !== null && mayEdit`; 1 column `Category` for API Leads/Viewers with `"Only admins can add or change categories."` and Sheets with `"Categories can't be changed here yet."` + `categories === null` preserved), displaying `<ContentText value={category.name} />` as the primary line (`5W1D`, matching Welsh alphabetical order), the other language on the subline (`Welsh: <WrittenText written="cy" … />` in `en`, `Saesneg: <WrittenText written="en" … />` in `cy`, or `No Welsh name` / `Dim enw Cymraeg`), and `localise(category.name, language)` in `Change`'s accessible name; (4) extend `TenantListsAdminRepository` with `getCategoryUsage`, `addCategory` and `changeCategory` (sharing backing state between the in-memory admin double and `InMemoryRoadmapRepository` so added/changed categories appear on `listCategories` refetch), run `getCategoryUsage` via `queryClient.query` with `staleTime: 0`, `networkMode: "always"` and `retry: false` (so an offline `Change` fails immediately keeping inputs and never queues an automatic zero-usage `PATCH` for reconnect), add `"categories"` to `WriteSubject` (`failure-messages.ts`, so `403` names `"change categories"`), add `"category"` to `HeldWrite` and `"categories"` to `HoldRead` / `read-back.ts`, and render `PinnedFoot` outcome notices with `LocalisedText` + `<ContentText>` via `useFocusNoticeOnClose`. Changes: Scope, S1–S4.
- **D12** (owner, 2026-12-23, `STY-246` grilling R1 #1c, with Opus): Adopts `STY-246` D11 / `STY-248` D12 — `ListChangeConfirmation` partitions roadmaps by consequence (changed-fields old → new summary, short non-zero `Published versions` / `Shared drafts` totals and timing/private-edits copy above the lists, then each roadmap once under `Published roadmaps` — marking published-only entries `"no longer in its shared draft"` — and `In shared drafts only`, replacing per-row `"Published"` badges and matching usage UUIDs against `Roadmap.itemsLocation` rather than slug `Roadmap.id`), and `useChangeCategory` marks the tenant's inactive `"snapshots"` prefix stale in `onSettled` (zero requests on `/families`, not a `HoldRead`) so cached `RoadmapSnapshotDetail` category labels stay fresh. Changes: S2.
- **D13** (owner, 2026-12-24, refine-sizing 4a): keep this story whole. If delivery outgrows one reviewable diff, land the table, sorting and Add (S1) first, then Change (S2), with S3 and S4 split by flow as `STY-246` and `STY-275` are. `STY-248`'s size split moves the shared controls and the port to [STY-274](STY-274-editor-api-welsh-family-names-and-shared-list-controls.md); its decision numbers cited here stay valid.

## Starting point

Audited at `fd50a82f8`:

- **Read D7 & D9 alongside S2**: S2's Acceptance criteria still mention `nameEn`, `nameCy` and Q4 (kept unedited per `docs/AGENTS.md`); D7 replaces those with paired `name: { base: { en, cy }, value: { en, cy } }` (`409 category.conflict` `{ field: "name", current: { en, cy } }`, with `STY-248` D9's untouched-half overlay on `Keep mine` and `CHO-080` untouched-half exemption on both `en` and `cy`), and D9 settles Q4 through `CHO-143`'s unified `settleWrite` helper (inheriting global `mutations: { networkMode: "always" }` from `createQueryClient()`).
- **Port & test-double trap (D8, D11)**: Keep `RoadmapRepository` and Sheets mode untouched: extend `TenantListsAdminRepository` (`listsAdminRepositoryFor`, returning `null` in Sheets mode) with `getCategoryUsage`, `addCategory` and `changeCategory`. Because reads stay on `RoadmapRepository.listCategories` while writes go through `TenantListsAdminRepository`, the in-memory admin double wired into `renderWithProviders` must share the same backing category array as `InMemoryRoadmapRepository` or added/renamed categories vanish on refetch.
- **`useTenantPermission` pitfall (D4)**: `apps/editor/src/features/auth/use-tenant-permission.ts:19` returns `true` for every permission when `mode === "sheets"`. Always gate write controls and the `Actions` column on `adminPort !== null && mayEdit` (never `mayEdit` alone).
- **`GET /categories/{categoryId}/usage`, `PinnedFoot` & snapshot cache (D8, D11, D12)**: Follow `STY-248` D7–D8 & D12 — run `getCategoryUsage` through `queryClient.query({ queryKey: [...keys.categories(), "usage", category.id], ..., staleTime: 0, networkMode: "always", retry: false })` so `401` expires the session through `QueryCache.onError` and an offline `Change` fails immediately keeping typed inputs instead of pausing in TanStack Query's `"online"` queue and auto-submitting on reconnect, abort on Cancel/`Escape`/`×`/tenant switch, refetch categories on `404` before `gone`, surface `403` in-panel, resolve usage UUIDs against `Roadmap.itemsLocation` (not slug `Roadmap.id`) into the consequence-partitioned `ListChangeConfirmation` driven strictly by `publishedRoadmapIds` (including `changedPublic` and zero-published-usage copy), render outcomes in `PinnedFoot` via `useFocusNoticeOnClose` (keeping `CategoriesSection` keyed on `tenantSlug` in `FamiliesPage`), and mark the tenant's inactive `"snapshots"` prefix stale in `onSettled`.
- **Sorting, table & affected suites (D10, D11)**: Reuse `textOrder(language)` from `apps/editor/src/features/roadmaps/title-order.ts` (cached `Intl.Collator`) in `CategoriesSection` and `useRoadmapChoices` (`editing/use-roadmap-choices.tsx:78-81`), leaving repository reads in source order. Moving Categories from `<ul>/<li>` to `<table>` and sorting dropdowns affects `families-page.test.tsx:157-160`, `tests/e2e/full-stack/families.spec.ts:96-103`, `roadmap-detail-page-choices.test.tsx:224-233`, and `docs/operations/families-and-categories-tabs.md:33-34`.
- **Write holds & `WriteSubject` (D9, D11)**: Add `"category"` to `HeldWrite` and `"categories"` to `HoldRead` (`write-hold-store.ts`), handle `"categories"` in `read-back.ts` (`keyOf` and `fetchRead`), add en/cy `roadmaps.hold.title.{landed,lost}.category`, and add `"categories"` to `WriteSubject` (`failure-messages.ts`) with en/cy `roadmaps.writeFailure.action.categories` so `403` never says `"change families"`.
- **`ADR-008` rule**: Keep editable `<input>` controls without a control-level `lang` attribute; mark displayed names with `<ContentText>` / `<WrittenText>`.

## Out of scope

- Google Sheets category editing (`ADR-013`).
- Retiring and reinstating categories ([STY-247](../../EPC-027-editor-roadmap-editing-on-the-api/STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).
- Category reordering (`IDA-002`) and custom category descriptions, colours or icons (`IDA-003`).

## Delivery

**What the editor writes** (`README.md`, _What the editor writes_): API mode now creates and
renames a tenant's `categories` rows (`name_en`, `name_cy`) in PostgreSQL through `POST` and
`PATCH /categories`. The shared data format is unchanged. The public site shows a renamed
category on its next read, with no roadmap republished. Google Sheets writes are unchanged
(`ADR-013`), and so are the API and its migrations.

### Departures

- **S2's `nameEn` and `nameCy` are one paired `name`** (D7), so a conflict in either language
  shows one card with both.
- **A `404` on the usage read closes the panel only once the categories, read again, no longer
  list the category**, as `STY-274` settled for families.
- **A row's second line is `OtherEntryName`, not `EntryNames`**: `EntryNames` labels both
  languages, for the confirmation, while a row shows the name in the reader's language and
  only the other language labelled. Both are in `entry-name.tsx`.
- **`category.limit_reached` is mapped on Add alone**: a rename adds nothing, so the API never
  refuses one for it.
- **The family forms, notices and write hooks moved onto the shared pieces too**, so there is
  one of each. What they show and write is unchanged, but for the panel's title below.
- **Categories have a page suite of their own** (`families-page-categories.test.tsx`), and
  what they share with families is tested once, lower than _Tests_ says: the name rules in
  `list-entry-name.test.ts`, a write made offline or let go of in `use-list-write.test.tsx`,
  and the usage read offline in `use-usage-impact.test.ts`.
- **After a conflict is decided, the panel names the entry as it is now**, no longer as the
  page first read it, for families too.
- **A lost answer still holds the whole app, whichever tenant the tab has moved to**, as
  `STY-129` D4 settled: there is one hold dialog, above the router. S3's "never locks or
  holds the other tenant" is met by what the hold names and reads, which is only the tenant
  the write was made in, and by the other tenant's controls, which a write under way never
  disables. Once the answer is known to be lost, the dialog covers the page until a Refresh.
- **The full-stack spec keeps to the category it adds.** The usage confirmation and conflicts
  run in the API-mode axe journey and the page tests, with answers served by the test.

### Contract for dependents

Paths are from `apps/editor/src/`.

- **`list-entry-name.ts`** (`domain/roadmap/`) holds the rules every list's bilingual name
  shares: `checkListName`, the English duplicate check `englishNameListed`, and `nameOver`
  for `Keep mine`.
- **`features/roadmaps/shared-lists/`** has what a section is built from: `useListPanel` (the
  panel, its notice and where focus goes), `useChangeSteps` (form, confirmation, conflicts),
  `ListChangeHeader` (the panel's title at each step), `useInputCheck`, `ListEntryForm`, and
  `list-notices.tsx` for the outcomes. A list gives its own words; words common to every list
  are under `roadmaps.sharedLists`.
- **`useListWriteOptions`** (`features/roadmaps/hooks/use-list-write.ts`) gives a write its
  tenant-bound read-back, hold and stale snapshots. A new list adds its kind there, to
  `HeldWrite` and `HoldRead`, and to `WriteSubject`.
- **`InMemoryRoadmapRepository.listsAdmin`** is the admin port over the same categories the
  repository lists. Give it to `renderWithProviders` as `listsAdminRepositoryFor`.
- **`sortCategories`** (`features/roadmaps/sort-categories.ts`) orders categories to show;
  `listCategories` keeps the source's order.
- **A name a retired category holds is refused in neutral words** until `STY-276` says more.

### Scenario evidence

Paths are from `apps/editor/`.

| Scenario | Held by                                                                                                                                                                                                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1 ✅    | `src/domain/roadmap/list-entry-name.test.ts` and `category-changes.test.ts`; `src/infrastructure/roadmaps-api/category-writes.test.ts`; `src/features/roadmaps/pages/families-page-categories.test.tsx`; `tests/e2e/full-stack/categories-admin.spec.ts`                             |
| S2 ✅    | `category-changes.test.ts`; `category-writes.test.ts`; `src/infrastructure/roadmaps-api/api-tenant-lists-admin-repository.test.ts`; `families-page-categories.test.tsx`; `src/features/roadmaps/hooks/use-list-write.test.tsx`; `src/features/roadmaps/write-hold/read-back.test.ts` |
| S3 ✅    | `families-page-categories.test.tsx`, Google Sheets mode included; `src/features/roadmaps/failure-messages.test.ts`; `tests/e2e/full-stack/families.spec.ts`                                                                                                                          |
| S4 ✅    | `tests/e2e/api/accessibility.spec.ts`; `src/features/roadmaps/sort-categories.test.ts`; `src/features/roadmaps/editing/use-roadmap-choices.test.tsx`; `categories-admin.spec.ts`; `docs/GLOSSARY.md` _Category_; before/after screenshots in the PR                                  |
