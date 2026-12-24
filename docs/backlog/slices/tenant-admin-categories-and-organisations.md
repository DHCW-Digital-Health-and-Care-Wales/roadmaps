# Tenant Admin category and organisation management

- **Goal**: In API mode, a Tenant Admin (`lists:edit`) can add, update, retire and
  reinstate their tenant's categories and organisations (and edit Product Families with
  optional Welsh names) using the settled right-hand side panel and clear draft-plus-published
  impact confirmation, while tag history moves out of `'lists'` snapshots into
  `change_summaries`, all four tenant lists carry bounded entry caps, and Product Leads
  get organisation-wide tag suggestions when editing items — keeping Product Leads,
  Viewers and Google Sheets mode read-only for categories and organisations while existing
  roadmaps, items and the public site display active and retired entries cleanly.
- **Status**: Active — scope, 22-step API-first path (expanded 2026-12-19 with `CHO-134`
  tag-history decoupling and `STY-252`/`STY-253` tenant-wide tags, sequenced 2026-12-21
  with `DEF-065` ahead of `CHO-134`, updated 2026-12-23 with `CHO-143` unified
  lost-answer replay ahead of `STY-248` and `STY-271` retired-reference handling split
  ahead of `STY-247`, and split by size 2026-12-24 into `STY-272`–`STY-276`), UX prototype
  gate settled (2026-12-21,
  [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md)) and epic-order
  bypasses agreed; steps 1–10 (`CHO-101`, `CHO-080`, `DEF-065`, `STY-272`,
  `CHO-134`, `CHO-082`, `STY-273`, `STY-242`, `STY-243` and `STY-244`) are done, the other 12
  are `Proposed`
- **Spans**:
  [EPC-019](../EPC-019-edit-panels-that-keep-their-buttons-in-view/README.md),
  [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md),
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) (plus standalone
  prerequisite
  [DEF-065](../_archive/defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md))
- **Binding ADRs**:
  [ADR-002](../../adr/ADR-002-layered-architecture-and-repository-boundary.md),
  [ADR-005](../../adr/ADR-005-ui-stack-shadcn-base-ui-tailwind-v4.md),
  [ADR-008](../../adr/ADR-008-internationalisation-english-and-welsh.md),
  [ADR-010](../../adr/ADR-010-align-the-ui-with-the-dhcw-design-system.md),
  [ADR-013](../../adr/ADR-013-families-and-categories-defined-once.md),
  [ADR-014](../../adr/ADR-014-item-placement-and-organisations-are-edited.md),
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-018](../../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
  [ADR-020](../../adr/ADR-020-the-editor-and-the-api-share-one-origin.md)

## Already in place

- Tenant-owned `categories` (with immutable `key` and display `position`) and
  `organisations` tables under forced RLS, `roadmaps_app` `INSERT` and mutable-column
  `UPDATE` grants, `'lists'` change-set guards/summaries and `schema_version = 4` lists
  snapshots without tags (`CHO-134`)
  ([STY-115](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-115-tenant-families-and-categories-schema-lists-change-sets-and-seeder.md),
  [STY-127](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-127-snapshots-create-kind-roadmap-assignments-and-seeder.md),
  [STY-130](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-130-organisations-and-tags-schema-lists-snapshot-v2-and-seeder.md),
  [STY-157](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-157-unauthenticated-public-read-api-for-published-roadmaps.md))
- Active list reads (`GET /categories`, `GET /organisations`), Admin-only family write
  precedent (`POST`/`PATCH /families`), shared `wire.ListNameRequest` whitespace
  collapsing and `FOR SHARE` `hold_caller_membership` write guard
  ([STY-128](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-128-families-categories-and-create-roadmap-api.md),
  [STY-131](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-131-tenant-organisations-read-api.md),
  [STY-132](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-132-tenant-family-create-and-update-api.md),
  [STY-175](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-175-guard-roadmap-writes-against-access-changes.md),
  [CHO-077](../_archive/chores/CHO-077-collapse-internal-whitespace-on-family-and-list-names.md))
- Three-part pinned dialogs and right-hand side-panel trial (side panel already default)
  ([STY-076](../_archive/EPC-019-edit-panels-that-keep-their-buttons-in-view/STY-076-a-dialogs-title-and-buttons-stay-in-view.md),
  [STY-077](../_archive/EPC-019-edit-panels-that-keep-their-buttons-in-view/STY-077-edit-in-a-side-panel.md),
  [STY-083](../_archive/EPC-019-edit-panels-that-keep-their-buttons-in-view/STY-083-edit-in-a-side-panel-by-default.md))
- Editor `/$tenantSlug/families` read-only `lists:edit` gating, Admin family add/change
  precedent and public-site handling of custom category keys (neutral look) and custom
  organisations (All Wales / Other NHS Wales bodies)
  ([STY-133](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-133-editor-api-organisations-read-admin-only-families-gating-and-e2e.md),
  [STY-134](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-134-editor-api-family-add-change-wiring-tenant-holds-and-admin-e2e.md),
  [STY-160](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-160-canonical-public-site-data-model-outlines-and-ogl-attribution.md),
  [STY-161](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-161-bulk-public-read-api-headers-split-openapi-and-local-startup.md))

## Path

Deliver the eleven backend records first (hardening prerequisites — membership guard,
invisible-character rule, organisation identity and bilingual fields, tag-history
decoupling off `'lists'` snapshots and bounded list caps — then the family usage,
category, organisation, retire/reinstate and tenant-tags read APIs), followed by the
eleven editor records (unifying API write lost-answer replay and mutation `networkMode`,
settling the side panel, moving Families onto it, Welsh family names with the shared list
controls, then Categories, adding and changing Organisations, Retired-reference handling,
Retire/Reinstate, retired-match guidance and organisation-wide tag suggestions; `CHO-143` has no API dependency, so it can land at any
time before `STY-248`).
Google Sheets mode stays read-only for categories and organisations throughout (`ADR-013`,
`ADR-014`).

Slice rules agreed on 2026-12-18, 2026-12-19 and 2026-12-21 (with independent Opus
review):

- **UX prototype gate before Step 7 (settled 2026-12-21)**:
  [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md) settled the
  shared-lists page layout, retired-entry filter and standalone `AlertDialog`
  confirmations, stacked bilingual `<fieldset>` editing with `EN`/`CY` tags and
  `Display preview`, in-panel `Change` confirmation (including adding
  `GET /families/{id}/usage`, now in `STY-273`), dedicated conflict-only panel review and
  calm browsing cards. `STY-242`–`STY-244` were grilled with it in hand.
  `CHO-101`, `CHO-080`, `DEF-065`, `STY-272`, `CHO-134`, `CHO-082`, `STY-273`, `STY-242`, `STY-243` and `STY-244` are done; the other 12 steps (`STY-252`, `CHO-143`, `STY-078`, `STY-248`, `STY-274`, `STY-245`, `STY-246`, `STY-275`, `STY-271`, `STY-247`, `STY-276`, `STY-253`) are `Proposed`
  (`CHO-143` has zero API dependency), and Step 22 (`STY-253`, once `STY-252` lands) can run
  independently of the shared-lists UI stories.
- **Split by size (owner, 2026-12-24, refine-sizing Q1–Q4)**: `STY-272` takes `DEF-065`'s
  bilingual abbreviation and short name, `STY-273` takes `STY-242`'s family usage and paired
  Welsh family names, `STY-274` takes `STY-248`'s Welsh field, usage confirmation and shared
  controls, `STY-275` takes `STY-246`'s organisation `Change`, and `STY-276` takes
  `STY-247`'s retired-match guidance. `STY-243`, `STY-244`, `STY-245`, `STY-271` and
  `CHO-143` stay whole, each naming where to split if delivery outgrows one reviewable
  diff. Entries below that cite a split record's decision numbers stay valid.
- **Organisation identity refactor before tag-history decoupling and list caps (`DEF-065`
  → `STY-272` → `CHO-134` → `CHO-082`)**: `DEF-065` adds immutable `organisations.key`, then
  `STY-272` replaces `code` with optional bilingual `abbreviation` and promotes `short_name` to
  bilingual (each updating `sign_off_lists_change_set_internal` at `schema_version = 3`
  without rewriting stored snapshots, `STY-272` under an owner-accepted pre-launch `ADR-017`
  migration waiver); `CHO-134` then moved `tags` out of `'lists'` snapshots
  (`schema_version = 4` freezing families, categories and `STY-272`'s final organisation
  shape once, with tag history in `change_summaries`) ahead of `CHO-082` so `CHO-082`'s
  `10,000`-tag ceiling carries no `O(N²)` snapshot growth and `STY-242`–`STY-244` build
  directly against `schema_version = 4`.
- **Welsh reference-list fields**: Families, Categories and Organisations edit short
  official English + optional Welsh pairs now (including Organisations' `Full name`,
  `Short name` and optional `Abbreviation` per `DEF-065` D2–D3; layout and intuitive
  bilingual editing pattern decided in the UX prototype, recorded as an `ADR-008`
  amendment in `STY-274`), distinct from the later Welsh roadmap-prose editing pass;
  Google Sheets keeps family `Name (cy)` read-only (`ADR-013`).
- **Retire-route safety**: `STY-244`'s retire endpoints landed ahead of `STY-247` under
  API-first order; `STY-271` ships unified `?includeRetired=true` reads and retired-reference
  display, edit forms, conflict review and item-named `not-listed` notices before `STY-247`
  exposes any Retire button.
- **Sheets-mode guard**: `CategoriesSection` and `OrganisationsSection` gate every write
  control on `adminPort !== null && mayEdit` (with standing Sheets-mode page tests),
  because `useTenantPermission` returns `true` in Sheets mode.
- **Settled in `shared-lists-ux-analysis` & `STY-242`–`STY-244` grilling (owner, 2026-12-21)**:
  organisation `abbreviation` is editable on `PATCH` (`STY-243` D7, now that immutable
  `key` protects `?org=` bookmarks and `BUILT_IN_GROUPS` per `DEF-065` D1–D2), immutable
  category/organisation `key` derivation is settled (`STY-242` D7 / `STY-243` D8: shared
  accent-folding slugger, `-2`/`-3` suffixes, no built-in key reservation in `apps/api`),
  every bilingual list `PATCH` field (`name`, `shortName`, `abbreviation`) is unified onto
  `{ en, cy }` pairs (`STY-242` D9 / `STY-243` D9), `abbreviation` collapses internal
  whitespace (`COLLAPSED_TEXT` + `VISIBLE_TEXT`, `CHO-080` D8), and retired categories and
  organisations are read via `?includeRetired=true` (`tenant_member()`, default `false`)
  with required-nullable `retiredAt` on `RoadmapCategoryResponse`/`RoadmapOrganisationResponse`
  (`STY-244` D7–D8), and `GET /tags` returns active tags on at least one non-retired
  shared draft as `{ id, name }`, active-only with no query params, ordered by distinct
  non-retired roadmap count descending then `lower(btrim(name_en)), id` (`STY-252`
  D2–D6).
- **Settled in `STY-253` grilling (owner, 2026-12-23)**: wire `GET /tags` via required
  `RoadmapRepository.listTags()` (`null` in Sheets mode with zero calls), fetched lazily
  when `useItemDialog` opens (`canEdit`) and invalidated fire-and-forget (cancelling any
  overlapping in-flight read first) on Save, `More → Refresh` and
  `consumedUncertainSaves`; render two labelled groups in API-mode `TagsField` (**"Used
  elsewhere in this roadmap"** uncapped, then **"Other tags in use"** capped at `10`
  empty and filtered, prefix-first via `searchKey`, tenant canonical spelling winning
  with one source-neutral respelt note, keeping Sheets mode unchanged); and collapse
  internal whitespace on imported English and Welsh tag names in `roadmaps-import-sheets`
  (`items.py`, after raw separator/storability checks) so tag picking stays purely
  name-based through `POST /tags` (`STY-253` D3–D6).
- **Settled in `STY-247` grilling (owner, 2026-12-23)**: split retired-reference handling
  into prerequisite `STY-271` ahead of `STY-247` — `ApiRoadmapRepository.listCategories()` /
  `listOrganisations()` fetch `?includeRetired=true` on the existing single cache keys with
  required `retiredAt: string | null` (`null` in Sheets mode) and one pure `activeEntries()`
  helper, edit forms distinguish draft-held retired choices from scratch/new-item choices
  that must be removed to save, `ConflictReviewDialog` renders structured `<ContentText>` +
  `"Retired"` entries, and `not-listed` notices name affected items while invalidating
  `categories`/`families`; `STY-247` delivers the `Active (N) | Retired (N)`
  `SegmentedSwitch` visible read-only to all API members when `> 0` (render-time reset at 0,
  `PinnedFoot` focus via `useFocusNoticeOnClose`), section-mounted pinned scrollable Retire
  (always confirming, `useQuery` `GET …/usage`, `variant="default"`, `Cancel` first) and
  Reinstate dialogs, `Retired <date>` rows, list-only read-back (`["categories"]` /
  `["organisations"]`) with post-`settleWrite` `retiredAt` verification, and `onSettled`
  cache-backed `409` Add/Change retired-match & concurrent-retire `404` guidance, now in
  `STY-276` (`STY-271` D1–D4, `STY-247` D9–D12).
- **Settled in `STY-246` grilling (owner, 2026-12-23)**: align `ListChangeConfirmation`
  across `STY-248`, `STY-245`, `STY-246` and `STY-247` to partition affected roadmaps by
  consequence (changed-fields old → new summary, short non-zero `Published versions` /
  `Shared drafts` totals and timing/private-edits copy above the lists, then each roadmap
  once under `Published roadmaps` — marking published-only entries `"no longer in its
shared draft"` — and `In shared drafts only`, matching usage UUIDs against
  `Roadmap.itemsLocation` rather than slug `Roadmap.id`), align `FamilyEntry` (`STY-248`)
  to interface-language-first alongside `CategoriesSection` and `OrganisationsSection`
  (quiet omission of blank `shortName.cy`/`abbreviation.cy` sublines, `—` + `sr-only`
  `"None"` for `abbreviation: null` in desktop cells, full phone-card reflow parity via
  `useMediaQuery(TABLET_WIDTH)`, simplified `EN`/`CY` picker `Display preview`, explicit
  `"None"`/`"Dim"` in conflict review), show a non-blocking hint on duplicate organisation
  short names, treat unreachable `national` conflicts as `invalid-response` (3-field
  conflict review with nullable `abbreviation` `Keep mine` guards), and mark the tenant's
  inactive `"snapshots"` prefix stale on list-change `onSettled` (`STY-246` D11–D14,
  `STY-248` D12, `STY-245` D12, `STY-247` D8).
- **Settled in `STY-245` grilling (owner, 2026-12-23)**: unify every idempotent
  change-set API write in `apps/editor/` onto one replay-allowlist `settleWrite` helper
  (over `sendReplayingOnce`, including truncated-2xx single replay and replayed `404` →
  `unconfirmed` on creates and list `PATCH`es while preserving `STY-113` D8/D20 member
  session recheck) and set `defaultOptions.mutations = { networkMode: "always" }` once in
  `createQueryClient()` via prerequisite `CHO-143` ahead of `STY-248` (deleting API-only
  `settleLostNewFamily` / `settleLostFamilyChange`; `PUT`/`DELETE …/scratch` and
  `POST /tags` remain the only two justified tenant-write exceptions), and sort categories
  locale-alphabetically (`textOrder(language)`) in `CategoriesSection` and roadmap category
  dropdowns across both API and Google Sheets modes while leaving repository reads in
  source order (`STY-245` D9–D11, `CHO-143` D1).
- **Settled in `STY-078` grilling (owner, 2026-12-22)**: extract one shared `SidePanel`
  shell (`components/layout/side-panel.tsx`, composing `DialogContent position="right"`
  with uniform `disablePointerDismissal` including Version history and required
  `finalFocus`), migrate all six existing side panels onto it, delete `FormDialog`, and
  remove `roadmaps.edit.surface` from production code and tests while leaving any
  previously stored browser value unread (`STY-078` D3–D5).
- **Settled in `STY-248` grilling (owner, 2026-12-22)**: ship Base UI top section tabs
  (`Families (N) | Categories (N) | Organisations (N)`, keeping the `"Families, categories
and organisations"` sidebar link) and right-aligned `+ Add a family` across Sheets and
  API modes (`STY-248` D6), derive Sheets blast-radius confirmation from cached `roadmaps`
  while API mode calls `GET /families/{familyId}/usage` through a new API-only
  `TenantListsAdminRepository` port, now in `STY-274` (`publishedRoadmapIds` drives the `Published roadmaps`
  / `In shared drafts only` partition and `changedPublic`, `STY-248` D7/D10/D12), render shared-lists outcome notices in `PinnedFoot`
  focused via `useFocusNoticeOnClose` (adding optional `onOpenChangeComplete` to
  `SidePanel`, amending `ADR-005` and the copywriter's `Page notice` pattern, with
  cross-app footer-notice refactoring encouraged where needed for consistency, `STY-248`
  D8), close the whole `SidePanel` on `Escape`/`×` across every step with `Back to edit`
  on confirmation, and apply immediate conflict choices returning to `edit` while
  preserving concurrent edits in the untouched language half (`STY-248` D9).

API records follow
[EPC-024's](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) and
[EPC-026's delivery notes](../EPC-026-roadmaps-lists-and-versioned-api/delivery-notes.md);
editor records follow
[EPC-027's delivery notes](../EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md)
and [Replacing Google Sheets](../../operations/replacing-google-sheets.md).

| Step | Epic                                                                        | Record                                                                                                                                 | Scope to cover                                                                                                                                                                                                                                                                                                                                       |
| ---- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)            | [CHO-101](../_archive/chores/CHO-101-guard-lists-writes-against-concurrent-access-changes.md)                                          | Add `STY-175`'s `FOR SHARE` `hold_caller_membership` guard to existing `'lists'` write routes (✅ Done).                                                                                                                                                                                                                                             |
| 2    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)            | [CHO-080](../_archive/chores/CHO-080-tenant-list-names-hold-no-invisible-characters.md)                                                | Apply `CHO-080`'s rule (refuse `Cc`, non-emoji `Cf` & non-visible names; allow RGI emojis) via `wire.VISIBLE_TEXT`, editor & importer (✅ Done).                                                                                                                                                                                                     |
| 3    | Standalone                                                                  | [DEF-065](../_archive/defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)                             | Add immutable `organisations.key` and move `apps/public-site` onto `org.key`, ahead of `STY-272` (✅ Done).                                                                                                                                                                                                                                          |
| 4    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)            | [STY-272](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-272-organisations-carry-bilingual-short-names-and-abbreviations.md) | Replace `code` with an optional bilingual `abbreviation` (`en`/`cy` displayed uniqueness) and promote `short_name` to bilingual across the database, API, editor and public site, ahead of `CHO-134` (✅ Done).                                                                                                                                      |
| 5    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)            | [CHO-134](../_archive/chores/CHO-134-keep-tag-history-in-change-summaries-not-lists-snapshots.md)                                      | Move `tags` out of `'lists'` snapshots (`schema_version = 4` freezing `STY-272`'s organisation shape once, `entity_type <> 'tag'` check, tag history in `change_summaries`, revoke definer `tags` `SELECT`/policy, v4-only `ADR-015` amendment) ahead of `CHO-082` (✅ Done).                                                                        |
| 6    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)            | [CHO-082](../_archive/chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md)                                              | Cap all four lists (`10,000` tags; `200` each for families, categories, orgs; active + retired) under `'lists'` lock, with per-list `409`s, editor outcomes & importer warnings (✅ Done).                                                                                                                                                           |
| 7    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)            | [STY-273](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-273-family-usage-read-and-paired-welsh-family-names-api.md)         | Paired bilingual `name` on `PATCH /families`, `GET /families/{id}/usage` and the shared `ListFieldChange[T]` conflict and usage helpers (✅ Done).                                                                                                                                                                                                   |
| 8    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)            | [STY-242](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-242-tenant-category-create-and-update-api.md)                       | `POST`/`PATCH /categories` (shared accent-folding key derivation per D7, paired bilingual `name`) and `GET /categories/{id}/usage` on `STY-273`'s helpers (✅ Done).                                                                                                                                                                                 |
| 9    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)            | [STY-243](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-243-tenant-organisation-create-and-update-api.md)                   | `POST`/`PATCH /organisations` (immutable `key` per `STY-243` D8 / `STY-242` D7, paired bilingual `name`, `shortName` & optional `abbreviation` with `COLLAPSED_TEXT`, `StrictBool` `national`, per-field conflicts) and `GET /organisations/{id}/usage` (✅ Done).                                                                                   |
| 10   | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)            | [STY-244](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-244-tenant-category-and-organisation-retire-reinstate-api.md)       | Bodyless `POST …/retire` and `…/reinstate` for categories and organisations, save/retire concurrency proofs, `retiredAt` and `?includeRetired=true` (`tenant_member()`) (✅ Done).                                                                                                                                                                   |
| 11   | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)            | [STY-252](../EPC-026-roadmaps-lists-and-versioned-api/STY-252-tenant-tags-read-api.md)                                                 | Add `GET /tags` returning active tags on non-retired shared drafts as `{ id, name }`, ordered by distinct roadmap count then name (`tenant_member()`, active-only, bounded by `CHO-082`) ahead of `STY-253` and `IDA-010` (`Proposed`).                                                                                                              |
| 12   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)           | [CHO-143](../chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md)                                           | Unify all idempotent API writes onto one replay-allowlist `settleWrite` helper (deleting `settleLostNewFamily`/`settleLostFamilyChange`), set global `mutations: { networkMode: "always" }` in `createQueryClient()` and update `EPC-027` delivery notes (`Proposed`; zero API dependency — may land ahead of `CHO-082`, required before `STY-248`). |
| 13   | [EPC-019](../EPC-019-edit-panels-that-keep-their-buttons-in-view/README.md) | [STY-078](../EPC-019-edit-panels-that-keep-their-buttons-in-view/STY-078-settle-on-one-way-to-edit-after-the-trial.md)                 | Extract the shared `SidePanel` shell (`DialogContent position="right"`, uniform `disablePointerDismissal`), migrate all six side panels onto it, delete `FormDialog` and remove the `"Edit in a dialog"` account-menu preference and storage key (`Proposed`).                                                                                       |
| 14   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)           | [STY-248](../EPC-027-editor-roadmap-editing-on-the-api/STY-248-move-families-editing-to-side-panel-and-extract-shared-list-panel.md)   | Ship top section tabs and `PinnedFoot` outcome notices, and move `FamiliesSection` onto `SidePanel` across Sheets and API modes, with today's English names and cached-roadmaps confirmation (`Proposed`).                                                                                                                                           |
| 15   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)           | [STY-274](../EPC-027-editor-roadmap-editing-on-the-api/STY-274-editor-api-welsh-family-names-and-shared-list-controls.md)              | Add `TenantListsAdminRepository` (`getFamilyUsage`), API-mode Welsh family names and usage-backed confirmation, and extract the shared bilingual, confirmation and conflict-review controls (`Proposed`).                                                                                                                                            |
| 16   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)           | [STY-245](../EPC-027-editor-roadmap-editing-on-the-api/STY-245-editor-api-category-add-and-change-for-tenant-admins.md)                | Extend `TenantListsAdminRepository` (`adminPort !== null && mayEdit`) on `CHO-143`'s `settleWrite`, bordered Categories table & cross-mode alphabetical category sorting, Admin category side-panel forms, usage-backed confirmation, write holds and E2E (`Proposed`).                                                                              |
| 17   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)           | [STY-246](../EPC-027-editor-roadmap-editing-on-the-api/STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md)            | Admin organisation rows with full details and the Add side-panel form on the shared port (three bilingual pairs per `shared-lists-ux-analysis`, `STY-272` abbreviation/short-name checks, write holds, `ADR-014` amendment and E2E; `Proposed`).                                                                                                     |
| 18   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)           | [STY-275](../EPC-027-editor-roadmap-editing-on-the-api/STY-275-editor-api-organisation-change-with-usage-confirmation.md)              | Admin organisation `Change` with consequence-partitioned usage confirmation, per-field conflict review and E2E (`Proposed`).                                                                                                                                                                                                                         |
| 19   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)           | [STY-271](../EPC-027-editor-roadmap-editing-on-the-api/STY-271-editor-api-retired-category-and-organisation-references.md)             | Unified `?includeRetired=true` list reads, required `retiredAt`, `activeEntries()`, calm `4A` browsing, draft-held vs scratch/new-item retired options & hints, structured `ConflictReviewDialog` and item-named `not-listed` notices (`Proposed`).                                                                                                  |
| 20   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)           | [STY-247](../EPC-027-editor-roadmap-editing-on-the-api/STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)           | Admin retire/reinstate pinned scrollable dialogs, `Active \| Retired` `SegmentedSwitch` (read-only for API Leads/Viewers when `> 0`), `Retired <date>` rows, glossary update and full-stack E2E (`Proposed`).                                                                                                                                        |
| 21   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)           | [STY-276](../EPC-027-editor-roadmap-editing-on-the-api/STY-276-editor-api-guide-admins-to-reinstate-a-retired-match.md)                | Guide Admins to a retired entry whose name or abbreviation they reuse (local pre-check and `409`), note retired entries in the limit alert and announce a concurrent retirement on `404` (`Proposed`).                                                                                                                                               |
| 22   | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)           | [STY-253](../EPC-027-editor-roadmap-editing-on-the-api/STY-253-editor-api-tenant-wide-tag-suggestions.md)                              | Wire `GET /tags` into API-mode item tag suggestions (two-group UI, 10-item cap, prefix-first `searchKey` and importer tag-whitespace collapsing; `Proposed` — can land any time after Step 11 `STY-252`).                                                                                                                                            |

## Bypassed by this slice

- **Epic-order bypass (accepted by owner, 2026-12-18, slice grilling R1 #7a & R2 #5a–#6a)**:
  - `EPC-024`:
    [STY-104](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md)
    (platform operator CLI — production cut-over prerequisite only).
  - `EPC-025`:
    [STY-094](../EPC-025-tenant-members-and-invitations/STY-094-ask-for-access-to-a-tenant.md)
    (ask for access) and
    [STY-114](../EPC-025-tenant-members-and-invitations/STY-114-six-monthly-member-access-review.md)
    (six-monthly access review).
  - `EPC-026`:
    [CHO-074](../chores/CHO-074-drop-interim-roadmaps-published-column.md) (drop frozen
    `roadmaps.published`),
    [CHO-111](../chores/CHO-111-remove-unused-republish-if-published-from-save-api.md)
    (remove unused `republishIfPublished`) and drafting `Placeholder`s
    ([STY-190](../EPC-026-roadmaps-lists-and-versioned-api/STY-190-restore-shared-draft-to-a-previous-snapshot.md),
    [STY-193](../EPC-026-roadmaps-lists-and-versioned-api/STY-193-discard-shared-draft-back-to-published-version.md),
    [STY-194](../EPC-026-roadmaps-lists-and-versioned-api/STY-194-scratch-expiry-scheduled-job-and-editor-warning.md)).
  - `EPC-027`: remaining drafting and snapshot publishing stories
    ([STY-188](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-188-editor-snapshots-list-read-only-view-and-choosing-published-version.md),
    [STY-218](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-218-choose-the-published-roadmap-version.md),
    [STY-189](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-189-editor-roadmap-list-and-sidebar-draft-and-scratch-cues.md),
    [STY-219](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-219-find-private-edits-and-unpublished-drafts-in-navigation.md)),
    drafting `Placeholder`s
    ([STY-191](../EPC-027-editor-roadmap-editing-on-the-api/STY-191-background-polling-and-live-co-lead-draft-update-awareness.md),
    [STY-192](../EPC-027-editor-roadmap-editing-on-the-api/STY-192-side-by-side-snapshot-comparison-and-change-summary-history.md),
    [STY-195](../EPC-027-editor-roadmap-editing-on-the-api/STY-195-cross-roadmap-save-all-with-batch-reference.md))
    and
    [DEF-056](../defects/DEF-056-the-editing-forms-say-a-length-bound-only-once-it-is-passed.md).
    None of these is a technical prerequisite for category or organisation administration.
- **Deliberate scope exclusions (owner, 2026-12-18 & 2026-12-19, slice grilling & `CHO-082` grilling)**:
  - Category reordering on the public landing page:
    [IDA-002](../../ideas/IDA-002-reorder-categories-for-public-landing-page.md).
  - Custom category icons, colours and descriptions:
    [IDA-003](../../ideas/IDA-003-custom-category-icons-colours-and-descriptions.md).
  - Retiring and reinstating Product Families:
    [IDA-004](../../ideas/IDA-004-retire-and-reinstate-product-families.md).
  - Renaming, retiring and reinstating tags:
    [IDA-005](../../ideas/IDA-005-rename-retire-and-reinstate-tags.md).
  - Custom organisation groups on the public site:
    [IDA-006](../../ideas/IDA-006-custom-organisation-groups-on-the-public-site.md).
  - Assigning or unassigning roadmaps when editing a Product Family:
    [IDA-007](../../ideas/IDA-007-assign-roadmaps-when-editing-a-product-family.md).
  - Per-tenant runtime list-limit overrides via a platform operator CLI job:
    [IDA-008](../../ideas/IDA-008-override-tenant-list-limits-for-large-organisations.md).
  - Unified one-click removal of refused (over-limit and retired) tags on Save:
    [IDA-009](../../ideas/IDA-009-one-click-removal-of-tags-a-save-cannot-keep.md).
  - Searching and filtering roadmaps and items by tag across an organisation:
    [IDA-010](../../ideas/IDA-010-search-and-filter-by-tags-across-an-organisation.md).
  - Roadmap retirement and reinstatement:
    [STY-048](../EPC-011-adding-roadmaps-and-items/STY-048-remove-a-roadmap.md).
