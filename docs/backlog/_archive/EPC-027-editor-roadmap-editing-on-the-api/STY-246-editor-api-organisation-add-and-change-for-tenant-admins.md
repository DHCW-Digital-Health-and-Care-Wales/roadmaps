# STY-246: See full organisation details and add an organisation in API mode as a Tenant Admin

- **Status**: Done — delivered in the PR below; grilled with the owner on 2026-12-23 and split by size on 2026-12-24 (D15), with changing an organisation moved to `STY-275`
- **Type**: Feature + Copy + Docs
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [CHO-143](../chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md) (hard, Done — unified replay-allowlist `settleWrite` helper and global mutation `networkMode: "always"`), [STY-243](../EPC-026-roadmaps-lists-and-versioned-api/STY-243-tenant-organisation-create-and-update-api.md) (hard, Done), [STY-274](STY-274-editor-api-welsh-family-names-and-shared-list-controls.md) (hard — with `STY-248`, the settled side panel, shared bilingual controls and the API-only list administration port), [STY-245](STY-245-editor-api-category-add-and-change-for-tenant-admins.md) (preferred order, Done — shares the port and the English duplicate-name check); [shared-lists-ux-analysis](../../../analysis/shared-lists-ux-analysis.md#settled-design) settled (2026-12-21)
- **Binding ADRs**: ADR-002, ADR-005, ADR-008, ADR-010, ADR-014, ADR-015, ADR-017 §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

Lets a Tenant Admin in API mode see every organisation's full details and add a new one in the settled side panel (`STY-248`): English and optional Welsh full name and short name, an optional English and Welsh abbreviation, and the national flag. The list becomes a table on desktop and cards on phones, with a preview of how the organisation will show. Product Leads and Viewers see organisations read-only with a quiet Admin-only note, and Google Sheets stays read-only (`ADR-014`). Changing an organisation follows in `STY-275` and retiring in `STY-247`; custom public-site groups are deferred (`IDA-006`).

## Scope

Extending the API-only `TenantListsAdminRepository` port (`STY-274`, `STY-245`) with `addOrganisation` on `CHO-143`'s unified replay-allowlist `settleWrite` helper (`domain/`, `infrastructure/roadmaps-api/`, `null` in Sheets mode so `RoadmapRepository` and Sheets stay untouched), pure organisation input validation (covering `STY-272`'s bilingual `name`, bilingual `shortName` and optional bilingual `abbreviation` — including `abbreviation.cy` requiring `abbreviation.en`, `""` ↔ `null` mapping, `CHO-080`'s `COLLAPSED_TEXT` + `VISIBLE_TEXT`, shared name rules and English `name` duplicate pre-check reused from `STY-245` (`checkListName` and `englishNameListed` in `domain/roadmap/list-entry-name.ts`), exact displayed `abbreviation` pre-check allowing `P&I` beside `PI`, and a non-blocking duplicate short-name hint; `domain/`), a tenant-scoped add hook (`reads: ["organisations"]` plus marking the tenant's inactive `"snapshots"` prefix stale on `onSettled`), `"organisations"` `WriteSubject` and `"organisation"` write-hold support (`features/roadmaps/`), refactoring `sortOrganisations` onto cached `textOrder(language)` with `id` tiebreak, responsive Admin/read-only `OrganisationsSection` table and phone cards (`useMediaQuery(TABLET_WIDTH)`), side-panel Add with `Display preview` sharing `STY-272` S4's checkbox-label helper and `PinnedFoot` outcome notices, bilingual copy reviewed with the `copywriter-slim` skill (`i18n/`), glossary update and `ADR-014` amendment (organisations now Tenant Admin-managed in API mode while Sheets stays read-only), and unit, component, MSW and full-stack Playwright tests. State in the delivery PR (`README.md`, _What the editor writes_) that API mode now creates tenant `organisations` rows (`name_*`, `short_name_*`, `abbreviation_*`, `national`) in PostgreSQL via `POST /organisations` — keeping the shared data format unchanged — while Google Sheets writes remain unchanged (`ADR-014`).

## Acceptance criteria

### S1: A Tenant Admin in API mode inspects full organisation details and adds an organisation

**Given** a Tenant Admin (`adminPort !== null && mayEdit`) viewing the shared lists page in API mode
**When** they view `OrganisationsSection` and add a new organisation in the side panel with full English and optional Welsh name (`<= 300`), English and optional Welsh short name (`<= 100`), optional English and optional Welsh abbreviation (`<= 32`, Welsh only beside English), arranged using the bilingual editing pattern settled in `shared-lists-ux-analysis` (no control-level `lang` per `ADR-008`), and national flag
**Then**:

- Each listed organisation shows its full name (with Welsh values marked via `<WrittenText written="cy">` / `<ContentText>`), optional abbreviation when set, short name and national indicator in the compact layout settled by `shared-lists-ux-analysis`, sorted national-first then locale-aware by full name (`ADR-014`)
- Local validation checks non-blank required fields, length bounds, `CHO-080`'s settled `VISIBLE_TEXT` rule across `name`, `shortName` and `abbreviation`, `abbreviation.cy` requiring `abbreviation.en`, and duplicate names or displayed English/Welsh abbreviations before calling `POST /api/v1/tenants/{tenantSlug}/organisations` with a client `UUID7` and fresh `Idempotency-Key`
- On success, the tenant's organisations cache refreshes so item edit forms immediately offer the new organisation, the side panel closes and the outcome is announced accessibly
- `409 organisation.name_taken` and `409 organisation.abbreviation_taken` map to field-level errors on the name and abbreviation inputs respectively (targeting English or Welsh when `params.language` is present, including collisions with retired organisations), and `409 organisation.limit_reached` (`CHO-082` D6) maps to a typed `{ status: "limit-reached" }` outcome handled by an exhaustive switch keeping the panel open with an English and Welsh notice pointing to Digital Health and Care Wales support

### S3: Role, data-source, session and tenant-isolation gating hold

**Given** API-mode `Product Lead`s, `Viewer`s, `Admin`s whose session expires or whose role drops mid-session, multi-tenant navigation, and Google Sheets mode
**When** they view or interact with `OrganisationsSection`
**Then**:

- Write controls are gated strictly on `adminPort !== null && mayEdit` (never `mayEdit` alone, because `useTenantPermission` returns `true` for every permission in Sheets mode)
- API `Product Lead`s and `Viewer`s see no Add or Change controls and see a quiet muted note under Organisations stating in English and Welsh that only admins can add or change organisations
- Google Sheets mode stays read-only with its existing `"Organisations can't be changed here yet."` note and **zero** Add or Change controls (`ADR-014`), held by a standing Sheets-mode page test
- An open side panel survives a mid-session `lists:edit` drop and surfaces `403` cleanly on submit; submitting after session expiry reconnects first; switching tenants resets open panels/notices and never leaks holds or locks across tenants

### S4: Accessibility, Welsh copy, glossary and parallel-safe full-stack E2E hold

_(Split by D15: updating the newly created organisation, and its refusals on Change, are held in `STY-275` S4.)_

**Given** desktop and phone viewports, light and dark themes, English and Welsh locales, and the real API + PostgreSQL full-stack suite
**When** component, accessibility and full-stack Playwright tests run
**Then**:

- Keyboard focus returns to the trigger button, outcome notice or section heading cleanly with zero axe violations
- Every new English and Welsh string follows the `copywriter` skill with `<ContentText>` / `<WrittenText>` marking (`ADR-008`), and [GLOSSARY.md](../../../GLOSSARY.md)'s **Organisation** entry reflects tenant-managed organisations in API mode while noting Sheets uses the built-in list
- A parallel-safe, retry-safe full-stack Playwright spec in `cwm-aur` (signed in as `Iwan Roberts`) adds a retry-unique organisation with English and Welsh names, short names and abbreviations, verifies persistence across reload and availability on a roadmap item's organisation checkboxes, updates **that newly created organisation** (never mutating any of the 14 seeded NHS Wales bodies used by parallel specs), verifies persistence, confirms duplicate name and displayed-abbreviation refusals, and captures before/after UI screenshots

## Tests

Follow `apps/editor/AGENTS.md` seams:

- **Pure domain & sorting tests**: organisation input validation (length bounds `<= 300`/`<= 100`/`<= 32`, `CHO-080` `COLLAPSED_TEXT` + `VISIBLE_TEXT` across `name`, `shortName` and `abbreviation`, `""` ↔ `null` mapping, `abbreviation.cy` requiring `abbreviation.en` focusing `abbreviation.en`, shared `{ id, name }` English name pre-check, exact displayed-abbreviation pre-check allowing `P&I` beside `PI`, blank-Welsh `cy` collision routing to `abbreviation.en`, and non-blocking duplicate short-name hint check), shared checkbox-label helper (`STY-272` S4 `HEIW`/`AaGIC` suppression), and `sortOrganisations` (`textOrder(language)` with `id` tiebreak across `en` and Welsh `cy` digraphs).
- **Stateless MSW tests**: `TenantListsAdminRepository.addOrganisation`, including `409 organisation.name_taken`, `409 organisation.abbreviation_taken` (strict `params: { language: "en" | "cy" }` parse; malformed params rethrowing `invalid-response`), `409 organisation.limit_reached`, and every row of `CHO-143`'s replay-allowlist table for `POST` (replayed `201` returning another Admin's later edit, replayed typed `409`s mapping normally, replayed `401` rethrowing, and replayed `403`, coded/codeless `404`, `422`, `429`, `request.idempotency_conflict` and second non-`ApiError` `invalid-response` settling as `unconfirmed`).
- **Hook & write-hold tests**: `useAddOrganisation` (`reads: ["organisations"]`) via `renderHookWithProviders`'s `scope` for tenant-scoped holds, start-bound scope and `useWriteStamp()`, plus `write-hold-store.test.ts` / hold title coverage for `"organisation"`.
- **Component & page jsdom tests**: `families-page.test.tsx` covering the desktop table (`<th scope="row">` on `Full name`, labelled `Welsh:`/`Saesneg:` sublines, `"No Welsh name"`, quiet omission of blank `shortName.cy`/`abbreviation.cy`, `—` + `sr-only` `"None"` for `abbreviation: null`, in both `en` and `cy`) and phone-card reflow parity (`useMediaQuery(TABLET_WIDTH)`), Lead/Viewer read-only table and quiet Admin-only note, standing Sheets-mode table + zero-write-controls assertion, `Display preview` (empty prompt on blank `shortName.en`, separate `lang` on short name and abbreviation, quiet fallback cue on `CY`), non-blocking duplicate short-name hint, `CHO-082` `limit-reached`, `PinnedFoot` `useFocusNoticeOnClose`, expired session, offline `Add` settling immediately to `WriteHold`, mid-session role drop (`403` naming `"change organisations"`), and tenant switch reset.
- **Playwright E2E**: update `tests/e2e/full-stack/families.spec.ts` (Product Lead read-only 3-column Organisations table) and add a parallel-safe, retry-safe full-stack spec in `cwm-aur` (`Iwan Roberts`) adding a retry-unique organisation with bilingual full names, short names and abbreviations, verifying persistence across reload and availability on a roadmap item's organisation checkboxes, confirming duplicate name and displayed-abbreviation refusals, and capturing before/after UI screenshots.

## Decisions

- **D1** (owner, 2026-12-18): Settle compact row layout and side-panel Add/Change/confirmation/conflict presentation in `shared-lists-ux-analysis`, reusing `STY-274`'s shared primitives. Resolves former Q1.
- **D2** (owner, 2026-12-18): Include optional Welsh full-name input (`name.cy`) on Add and Change (`shortName` initially stayed English-only, later expanded in D6; layout chosen in `shared-lists-ux-analysis`, no control-level `lang` per `ADR-008`, `<WrittenText written="cy">` on display). Resolves former Q2.
- **D3** (owner, 2026-12-18): Back blast-radius confirmation with `GET /organisations/{organisationId}/usage` (`STY-243` S3), noting unsaved private edits aren't counted; defer whether `abbreviation` (formerly `code`, D6) is editable on Change to `STY-243` Q1 story grilling.
- **D4** (agent, 2026-12-18, Opus review): Gate all Organisations write controls on `adminPort !== null && mayEdit` with a standing Sheets-mode page test (`useTenantPermission` returns `true` in Sheets mode).
- **D5** (owner, 2026-12-19, `CHO-082` grilling D4 & D6): Map `409 organisation.limit_reached` to a typed `{ status: "limit-reached" }` outcome handled by an exhaustive switch in the Add organisation form, keeping typed inputs and showing an English and Welsh notice pointing to Digital Health and Care Wales support (never proactively disabling Add).
- **D6** (owner, 2026-12-20 & 2026-12-21, `DEF-065` grilling D1–D5, with Opus): Adopts [DEF-065](../defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)'s organisation model: immutable `organisations.key` drives public-site `?org=` bookmarks and `BUILT_IN_GROUPS`, `code` is renamed to optional bilingual `abbreviation` (refusals via `409 organisation.abbreviation_taken`), and `shortName` is bilingual (`{ en, cy }`). Closes former Q4 (code-change bookmark/regrouping warning) as moot, removes Welsh short names from Out of scope, and expands `shared-lists-ux-analysis` to design an intuitive bilingual English/Welsh editing UX pattern for Organisations' three bilingual field pairs (`Full name`, `Short name`, optional `Abbreviation`).
- **D7** (owner, 2026-12-21, [shared-lists-ux-analysis](../../../analysis/shared-lists-ux-analysis.md#settled-design)): Resolves Q3(a) (explain list order and `"All Wales"` public-site filtering, qualified so built-in organisations keep their fixed public groups). Adopts the 4-column desktop Organisations table collapsing to stacked cards on phones, right-aligned `+ Add an organisation`, editable bilingual `abbreviation` (`STY-243` D7) with `params.language` field targeting, `"Display preview"` with `EN` and `CY` on separate lines, and `GET …/usage` cache-miss refetch + plain-count fallback.
- **D8** (owner, 2026-12-21, `STY-243` grilling R1–R2, with Opus): Adopts `STY-243` D9–D10 — `PATCH /organisations/{organisationId}` sends paired bilingual fields (`name`, `shortName`, `abbreviation`) alongside `national`, receiving `409 organisation.conflict` as a 4-variant discriminated union (`name` / `shortName` with non-null `current: { en, cy }`, `abbreviation` with `current: { en, cy } | null`, and `national` with `current: bool` — one conflict card per concept in the dedicated conflict review step, verified across all four variants in adapter parser tests); local validation applies `COLLAPSED_TEXT` + `VISIBLE_TEXT` uniformly across changed `name`, `shortName` and `abbreviation` inputs; on `409 organisation.abbreviation_taken` with `params.language === "cy"` when the Welsh abbreviation input is blank, focus the English abbreviation input (the colliding Welsh displayed value is the English fallback, also keeping focus resilient to any future `REINDEX CONCURRENTLY` OID swap). Changes: S1, S2.
- **D9** (owner, 2026-12-22, `STY-248` D8 & D10): Extends the API-only `TenantListsAdminRepository` port introduced by `STY-274` and extended by `STY-245`, and renders `OrganisationsSection` outcome notices in `PinnedFoot` focused via `useFocusNoticeOnClose` following `STY-248` D8. Changes: S4.
- **D10** (owner, 2026-12-23, `STY-245` D9 & `CHO-143` D1, with Opus): Settles lost organisation write answers through [CHO-143](../chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md)'s unified replay-allowlist `settleWrite` helper (inheriting global `mutations: { networkMode: "always" }` from `createQueryClient()`, and running `GET /organisations/{id}/usage` with `staleTime: 0`, `networkMode: "always"` and `retry: false` so offline `Change` fails immediately without auto-submitting on reconnect), settling replayed `404` (on both `POST` and `PATCH`), `403` and any other unmapped replayed error as `{ status: "unconfirmed" }` into a tenant-scoped `WriteHold`, while typed post-replay `409` refusals (`organisation.name_taken`, `organisation.abbreviation_taken`, `organisation.limit_reached`, `organisation.conflict`) map as on a first send and `unauthenticated` rethrows. Changes: S2.
- **D11** (owner, 2026-12-23, grilling R1 #1c, with Opus): Resolves Q5(c) — `ListChangeConfirmation` partitions affected roadmaps by consequence across all shared-list confirmations (`STY-274`, `STY-245`, `STY-275`, `STY-247`): shows changed fields (old → new, `Yes`/`No` for `national`), two short non-zero totals (`Published versions: N items on M roadmaps` — wording `"items in published versions"`, never `"on the public site"`, because the count reflects pinned active publications in the API which the public site shows only after its next update — and `Shared drafts: N items on M roadmaps`), the public-site timing & private-edits note **above** the lists so long lists never push it off-screen, then each roadmap **once** (sorted with `titleOrder`, unlinked so leaving never discards edits, no redundant per-row badges) under `Published roadmaps (M)` (every ID in `publishedRoadmapIds`, with a muted `"no longer in its shared draft"` note when absent from `draftRoadmapIds`) and `In shared drafts only (K)` (`draftRoadmapIds` minus `publishedRoadmapIds`, omitted when empty); raw UUIDs are partitioned before resolving against `Roadmap.itemsLocation` (not slug `Roadmap.id`), with each group ending cleanly in its own `"+ N other roadmaps"` after one cache-miss refetch. Changes: S2.
- **D12** (owner, 2026-12-23, grilling R1 #2a, with Opus): Resolves Q6(a) — `OrganisationsSection` renders one responsive tree via `useMediaQuery(TABLET_WIDTH)` (desktop table with `<th scope="row">` on `Full name` across API Admin 4 columns, API Lead/Viewer 3 columns + `"Only admins can add or change organisations."` and Google Sheets 3 columns + `"Organisations can't be changed here yet."`; phone cards keeping full field parity for WCAG 1.4.10 Reflow): `Full name` shows `<ContentText value={org.name} />` (+ `National` badge) with labelled `Welsh:`/`Saesneg:` subline or explicit `"No Welsh name"`/`"Dim enw Cymraeg"` (aligning `FamilyEntry` in `STY-274` to interface-language-first too), and `Change`'s accessible name uses `localise(org.name, language)` (matching `STY-245` D11 and `STY-248` D12); `Short name` and `Abbreviation` show `<ContentText>` plus a labelled `Welsh:`/`Saesneg:` subline whenever a Welsh value is stored (even if identical to English) and omit blank Welsh sublines quietly; `abbreviation: null` renders `<span aria-hidden="true">—</span><span className="sr-only">None</span>` in desktop cells and omits the abbreviation line on phone cards. `Display preview` reuses `DEF-065` S4's checkbox-label helper to render `EN` and `CY` picker lines (separate `lang` on short name and abbreviation, quiet fallback cue on `CY` when falling back, one caption noting item cards show the short name only, no live region, and a single empty prompt whenever `shortName.en` is blank on Add or Change). `ListConflictReview` shows explicit `"None"`/`"Dim"` for `abbreviation: null` and blank optional Welsh halves. Changes: S1, S4.
- **D13** (owner, 2026-12-23, grilling R1 #3a, with Opus): Resolves Q7(a) — show a non-blocking hint under `Short name` when another listed organisation uses the same English or Welsh displayed short name (e.g. `"Another organisation uses this short name. Item cards show only the short name."`), allowing save when intentional without adding an API uniqueness rule. Changes: S1, S2.
- **D14** (agent, 2026-12-23, grilling R1 audit with Opus): Pins conflict, validation, cache, sorting and doc contracts — (1) amends D8's `409 organisation.conflict` editor handling: because the editor sends only changed fields (`base !== value`), a boolean `national` conflict is mathematically unreachable (API either saves or converges as a no-op), so build conflict cards only for `name`, `shortName` and `abbreviation` (with nullable `abbreviation` `Keep mine` guards: `current === null && pending !== null` keeps full `pending`, `pending === null` keeps `null`, `base === null` keeps full `pending`), and treat an unexpected `national` conflict as `invalid-response` (keeping `Yes`/`No` for confirmation's changed-fields list); (2) local validation reuses `STY-245` D11's `{ id, name }` English name pre-check helper (`englishNameListed`) plus a pure displayed-abbreviation pre-check matching `DEF-065`'s `lower(btrim(en))` and `lower(btrim(coalesce(cy, en)))` (collapsing typed whitespace, never `nameKey()`, so `P&I` beside `PI` is allowed; skipping `cy` check only when displayed `cy || en` is unchanged; routing blank-Welsh `cy` collisions and `abbreviation.cy`-without-`en` focus to `abbreviation.en`, keeping `abbreviation.cy` enabled); (3) parse `409 organisation.abbreviation_taken` `params: { language: "en" | "cy" }` strictly with Zod (`invalid-response` on malformed params), keep neutral always-true error copy on `name_taken` and `abbreviation_taken` until `STY-276`, and drop speculative `CHO-141` `params.language` routing on `name_taken` until `CHO-141` lands; (4) `useAddOrganisation` and `useChangeOrganisation` use `reads: ["organisations"]` (`WriteHold` `write: "organisation"`, `"organisations"` already in `HoldRead`/`read-back.ts`; `"organisations"` added to `WriteSubject` in `failure-messages.ts`), and `onSettled` marks the tenant's inactive `"snapshots"` prefix stale (zero requests on `/families`, not a `HoldRead`, shared with `STY-274`/`STY-245`) so cached `RoadmapSnapshotDetail` labels stay fresh; (5) refactor `sortOrganisations` onto cached `textOrder(language)` with `id` tiebreak; (6) extend `TenantListsAdminRepository` with `getOrganisationUsage`, `addOrganisation` and `changeOrganisation` (sharing backing organisations state with `InMemoryRoadmapRepository` in `renderWithProviders`), amend `ADR-014` on delivery (organisations Tenant Admin-managed in API mode while Sheets stays read-only), and note in S4's E2E that `cwm-aur` has 8 seeded organisations (5 shared, 3 local; never mutate any seeded organisation). Changes: Scope, S1–S4.
- **D15** (owner, 2026-12-24, refine-sizing 2a): split by size. S2 moves verbatim to [STY-275](../../EPC-027-editor-roadmap-editing-on-the-api/STY-275-editor-api-organisation-change-with-usage-confirmation.md), with S3's and S4's parts for Change. It builds D3, D11, D8's `PATCH` contract, D12's `ListConflictReview` and `Change` naming, and D14 (1); D10, D13 and D14 (2)–(4) and (6) apply to each story's own write. S1, S3, S4 and the rest of D7, D12 and D14 stay. The desktop table ships with three columns here: `STY-275` adds the `Actions` column with `Change`, so no empty column ships.

## Starting point

Audited at `552b365e9`:

- **Read D14 alongside S1 and S4** (kept unedited per `docs/AGENTS.md`): S1's optional `params.language` on `name_taken` isn't built until `CHO-141`, and S4's `"14 seeded NHS Wales bodies"` are `cwm-aur`'s 8 seeded organisations (5 shared, 3 local; never mutate any).
- **Port & test-double trap (D9, D14)**: keep `RoadmapRepository` and Sheets mode untouched: extend `TenantListsAdminRepository` (`listsAdminRepositoryFor`, `null` in Sheets mode) with `addOrganisation`. Because reads stay on `RoadmapRepository.listOrganisations` while writes go through `TenantListsAdminRepository`, the in-memory admin double wired into `renderWithProviders` must share the same backing organisations array as `InMemoryRoadmapRepository` or added organisations vanish on refetch.
- **`useTenantPermission` pitfall (D4)**: `apps/editor/src/features/auth/use-tenant-permission.ts:19` returns `true` for every permission when `mode === "sheets"`. Always gate write controls and the `Actions` column on `adminPort !== null && mayEdit` (never `mayEdit` alone).
- **`PinnedFoot` (D9)**: render outcomes in `PinnedFoot` with `LocalisedText` + `<ContentText>` via `useFocusNoticeOnClose` (keeping `OrganisationsSection` keyed on `tenantSlug` in `FamiliesPage`).
- **Sorting, table & affected suites (D12, D14)**: refactor `sortOrganisations` (`features/roadmaps/sort-organisations.ts`) onto cached `textOrder(language)` (`features/roadmaps/title-order.ts`) with `id` tiebreak, keeping `ADR-014` national-first ordering; moving `OrganisationsSection` from `<ul>/<li>` to a responsive table/card tree (`useMediaQuery(TABLET_WIDTH)`) affects `families-page.test.tsx:667` onwards and `tests/e2e/full-stack/families.spec.ts:104-119`.
- **Table styling is already in two places**: `features/members/components/member-list.tsx` and `features/roadmaps/categories/categories-table.tsx` share the same table, header and cell classes. Share those parts before adding a third table.
- **Write holds & `WriteSubject` (D10, D14)**: `HoldRead` in `write-hold-store.ts` and `read-back.ts` already supports `"organisations"`, while `HeldWrite` needs `"organisation"` with en/cy `roadmaps.hold.title.{landed,lost}.organisation` and `WriteSubject` (`failure-messages.ts`) needs `"organisations"` with en/cy `roadmaps.writeFailure.action.organisations` so `403` names `"change organisations"`.
- **`ADR-008` rule**: keep editable `<input>` controls without a control-level `lang` attribute; mark displayed English/Welsh values with `<ContentText>` / `<WrittenText>` (marking short name and abbreviation separately inside `Display preview` since either can fall back alone).

## Out of scope

- Changing an organisation, its usage confirmation and conflict review ([STY-275](../../EPC-027-editor-roadmap-editing-on-the-api/STY-275-editor-api-organisation-change-with-usage-confirmation.md)).
- Google Sheets organisation editing (`ADR-014`).
- Retiring and reinstating organisations ([STY-247](../../EPC-027-editor-roadmap-editing-on-the-api/STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).
- Custom public-site organisation filter groups (`IDA-006`).

## Delivery

**What the editor writes** (`README.md`, _What the editor writes_): API mode now creates a
tenant's `organisations` rows (`name_*`, `short_name_*`, `abbreviation_*` and `national`) in
PostgreSQL through `POST /organisations`. The shared data format is unchanged, and the public
site shows a new organisation once a published item names it. Google Sheets writes are
unchanged (`ADR-014`), and so are the API and its migrations.

### Departures

- **S4's update of the new organisation, with its refusals on Change, is `STY-275`'s** (D15).
- **The hint on `National organisation` says “All of Wales”**, not `"All Wales"` (D7): that is
  what the public site calls the group in its organisation filter.
- **`organisation-writes.test.ts` holds what `POST /organisations` adds alone**: its own
  refusals, the strict `params.language`, a replayed `201`, `401` and `404`. The other rows of
  `CHO-143`'s replay table that _Tests_ lists are the same for every write, and stay in
  `settle-write.test.ts`, as the epic's `delivery-notes.md` says.
- **Organisations have a page suite of their own** (`families-page-organisations.test.tsx`),
  and what every list shares is tested once: a write made offline or let go of in
  `use-list-write.test.tsx`, and a form submitted once the session has ended in the
  families and categories suites. The phone's cards, built from the table's own parts, are
  checked in English alone.
- **The full-stack spec meets one refusal from the API itself**, an abbreviation taken as the
  Welsh screens show it, whose `params` the editor parses. The name in use is then refused by
  the form's own check, since a refused write reads the list again.
- **`useListWriteOptions` calls its snapshot option `marksSnapshots`**, formerly
  `changesEntry`: an added organisation marks them too (D14), though it changes no entry.
- **A list form's failure notice takes focus as it appears**, so it scrolls into view, for
  families and categories too: this form is long enough to be submitted with its top out of sight.
- **Google Sheets mode shows the table too**, with the short names, Welsh and national badge it
  didn't before. It still changes nothing.

### Contract for dependents

Paths are from `apps/editor/src/`.

- **`organisation-changes.ts`** (`domain/roadmap/`) holds the rules: `checkOrganisationInput`
  (every field, which `STY-275` extends for a change that leaves some as they were),
  `abbreviationField` (which input a taken abbreviation points to), `shortNameListed` (the
  hint) and `organisationOf` (a blank abbreviation is `null`).
- **`OrganisationForm`** (`features/roadmaps/organisations/`) is the fields, national flag,
  hint and preview, for Add and Change alike: its caller checks, writes and passes the
  problems back.
- **`ListTable`, `ListRowHeader` and `ListCell`** (`components/layout/list-table.tsx`) are the
  table of members, categories and organisations. `STY-275` adds the `Actions` column to
  `OrganisationList`, and `Change` to its phone cards.
- **`ListSectionHeader`** (`features/roadmaps/shared-lists/`) is each list's heading, with Add
  or the note of who can change it. `BilingualFieldset` takes a `hint`, said politely.
- **`useOrganisationInputCheck`** is the form's check, for Add and Change alike, and a notice
  that an entry has gone carries its own words (`messageKey`), to which `STY-275` adds one.
- **`organisationLabel`** (`domain/roadmap/organisation.ts`) is what an item's form calls an
  organisation, without an abbreviation that repeats the short name.
- **A name or abbreviation a retired organisation holds is refused in neutral words** until
  `STY-276` says more.

### Scenario evidence

Paths are from `apps/editor/`.

| Scenario | Held by                                                                                                                                                                                                                                                                                      |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅    | `src/domain/roadmap/organisation-changes.test.ts`; `src/infrastructure/roadmaps-api/organisation-writes.test.ts`; `src/features/roadmaps/pages/families-page-organisations.test.tsx`; `src/features/roadmaps/sort-organisations.test.ts`; `tests/e2e/full-stack/organisations-admin.spec.ts` |
| S3 ✅    | `families-page-organisations.test.tsx`, Google Sheets mode included; `src/features/roadmaps/hooks/use-list-write.test.tsx`; `src/features/roadmaps/failure-messages.test.ts`; `tests/e2e/full-stack/families.spec.ts`                                                                        |
| S4 ✅    | `tests/e2e/api/accessibility.spec.ts`; `src/domain/roadmap/organisation.test.ts`; `organisations-admin.spec.ts`; `docs/GLOSSARY.md` _Organisation_; before/after screenshots in the PR                                                                                                       |
