# STY-273: Paired Welsh family names and family usage API

- **Status**: Done
- **Type**: Feature + Refactor
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [CHO-101](../chores/CHO-101-guard-lists-writes-against-concurrent-access-changes.md) (hard, Done — `hold_caller_membership` on `PATCH /families`), [CHO-080](../chores/CHO-080-tenant-list-names-hold-no-invisible-characters.md) (hard, Done — `wire.VISIBLE_TEXT` on changed name halves), [STY-132](STY-132-tenant-family-create-and-update-api.md) (hard, Done), [CHO-082](../chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md) (preferred order, Done — both change `services/families.py` and the editor's `lists.ts`)
- **Binding ADRs**: ADR-013, ADR-015 §Model the domain, not the spreadsheet, §History, §STY-130 and STY-132 amendments, §STY-157 amendments; ADR-017 §Layering, §Errors, §The contract with the editor, §STY-116 amendments; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Delivered**: _(PR link in merge history)_

## Summary

Lets a Tenant Admin set, change or clear a Product Family's Welsh name through the API, and read which draft and published roadmaps use a family before renaming it. The same change extracts the shared conflict and usage helpers that category (`STY-242`) and organisation (`STY-243`) writes build on. The editor keeps working with English family names until `STY-274` adds the Welsh field and the usage check to its forms.

## Scope

Paired `name: { base: { en, cy }, value: { en, cy } }` on `PATCH /families/{familyId}` replacing flat `nameEn`, `GET /families/{familyId}/usage` with `ListEntryUsageResponse`, the neutral `ListFieldChange[T]`, conflict-planner and `_listed` helpers extracted from `services/families.py`, regenerated OpenAPI and `@roadmaps/api-types`, and the editor's `api-roadmap/lists.ts` and `family-changes.ts` moved to the paired field in the same PR. State in the PR (`README.md`, _What the editor writes_) that `PATCH /families` can now change `families.name_cy`, which the public site would show on its next read, though the editor offers no Welsh field until `STY-274`. No editor UI and no migration.

## Acceptance criteria

### S3: Validation, access races, authorisation and contracts hold for the family routes (STY-242 S3, for these routes)

**Given** `PATCH /families/{familyId}` and `GET /families/{familyId}/usage` declared with `tenant_permission(Permission.LISTS_EDIT)` on `PolicyAPIRoute`
**When** validation tests, concurrent access-change tests, `test_authorisation.py`, `pnpm api:contract` and editor typecheck/tests run
**Then**:

- `PATCH` rejects invalid requests with `422 request.invalid` without echoing submitted input (extra keys, missing/malformed `Idempotency-Key`, blank/`""` or `> 300`-code-point names or names failing `CHO-080`'s settled rule, non-UUID `familyId`, or an empty body naming no field)
- A concurrent membership end or role change interleaving with `PATCH` on real PostgreSQL connections either lets the list write finish before the access change commits or refuses the list write (`404` / `403`) with zero rows or change sets written
- `CALL_SPECS` covers both routes: `Admin` allowed; `Product Lead` and `Viewer` refused `403 authz.forbidden`; ended member, non-member and unknown tenant `404`; anonymous `401`; and cross-tenant sweeps covering a foreign `familyId` → `404`
- `pnpm api:contract` updates OpenAPI and `@roadmaps/api-types` with zero drift, and the editor sends and parses the paired field with its unit and full-stack family tests green

### S5: Shared generic conflict helpers and optional `nameCy` on `PATCH /families/{familyId}` (owner, 2026-12-18)

**Given** `services/families.py`'s existing `FieldChange` / `FieldConflict` / `_listed` helpers and `PATCH /api/v1/tenants/{tenantSlug}/families/{familyId}`
**When** the shared list-change helpers are extracted and `PATCH /families/{familyId}` is called with optional `nameCy: { base: str | null, value: str | null }`
**Then**:

- Generic `FieldChange[T]` (supporting `str`, `str | None` and `bool` for `STY-243`), conflict planning and listed-or-`404` helpers live in a shared lists module reused by families, categories and organisations rather than duplicated across services
- `PATCH /families/{familyId}` supports setting, changing and clearing `name_cy` (`value: null` clears, `""` refused `422`), checks per-field conflicts on `nameCy`, records `name_cy` in `change_summaries` and signs off the `'lists'` change set, while existing English-only callers stay backward-compatible

### S6: `GET /api/v1/tenants/{tenantSlug}/families/{familyId}/usage` reports draft and pinned-publication blast radius (owner, 2026-12-21)

**Given** a signed-in member holding `Permission.LISTS_EDIT` in `{tenantSlug}`
**When** they call `GET /api/v1/tenants/{tenantSlug}/families/{familyId}/usage`
**Then**:

- The API first verifies `(tenant_id, familyId)` exists in `{tenantSlug}` and returns `404 request.not_found` before counting if missing or belonging to another tenant
- For an existing family (active or retired), one advisory read-only query (taking no lock, returning `Cache-Control: no-store`) returns:
  - the IDs of non-retired roadmaps whose current shared draft references `familyId` (`roadmaps.family_id`)
  - the IDs of non-retired roadmaps whose active publication's pinned snapshot references `familyId` (`publications` where `ended_at IS NULL` joined to `snapshots.content->>'family_id'`)
- Retired roadmaps and private scratches are excluded, and `CALL_SPECS` covers `GET /families/{familyId}/usage` alongside S3

## Tests

Follow `apps/api/AGENTS.md` seams: pure unit tests for generic `ListFieldChange[T]` conflict logic (`str`, `bool`, `LocalisedText | None`, including explicit `{ en, cy }` conflict serialisation) and wire validation (trimmed-only `ListNameBase` matching uncollapsed stored rows, missing `base`/`value` key refused `422`, explicit top-level `"name": null` treated as omitted); real-PostgreSQL 18 integration tests for `PATCH /families` paired `name` (setting, changing, clearing `name.cy` to `NULL`, an English-only rename leaving an untouched stored `name_cy` with uncollapsed spaces or an invisible character byte-identical with no `name_cy` summary row, and `name` conflicts carrying `{ en, cy }`) and `GET /families/{id}/usage` (a published roadmap whose shared draft moved to another family so only its pinned publication still names it, an older unpinned snapshot that must **not** count, roadmaps in both lists, soft-ended predecessor publications, retired roadmaps and private scratches excluded, and `Cache-Control: no-store`); `test_authorisation.py`; and `lists.ts` conflict tests in the editor.

## Decisions

- **D1** (owner, 2026-12-24, refine-sizing 3a): move `STY-242` S5 and S6 verbatim into this story so the shared helpers are proven on families, which already have write routes, before categories and organisations reuse them. Scenarios keep their `STY-242` numbers; S3 holds the parts of `STY-242` S3 that apply to these routes.
- **D2** (owner, 2026-12-24, refine-sizing 3a): these `STY-242` decisions are built here: the family halves of D1 and D9, D4's shared helpers, D6's family usage, and D8's usage query and `PATCH` contracts. D9 replaces S5's flat `nameCy` with one paired `name` beside `colour`, so `family.conflict` reports `name` as `{ en, cy }` or `colour` as a string.
- **D3** (agent, 2026-12-24): bind `ListFieldChange[T]` to `str | bool | LocalisedText | None` from the start, although families need no `bool`, so `STY-243`'s `national` reuses the planner unchanged (`STY-242` D9).

## Starting point

Audited at `d609287cf` (moved from `STY-242`):

- `families` already grants `roadmaps_app` `UPDATE (name_cy)` (`0004_families_and_categories.py`) and `record_lists_change_summary` already records it (`0015_site_reader_categories.sql`), so zero Alembic migration is needed.
- `roadmap_merge.py:61` already defines `FieldChange[T: FieldValue]` (which allows neither `bool` nor `LocalisedText`) beside `services/families.py:52`'s `str`-only `FieldChange`; name the shared lists helper `ListFieldChange[T]` bound to `str | bool | LocalisedText | None` so `PATCH /families`, `PATCH /categories` and `PATCH /organisations` share one conflict planner (`S5`, D9) without ambiguous imports.
- `snapshots.content` stores `family_id` as a lowercase hyphenated UUID string (`apps/api/src/roadmaps_api/roadmap_snapshot.py:80-81`), and `PublicReadRepository.pinned_snapshots()` (`repositories/public_read.py:79-82`) shows the canonical pinned-publication join.
- Update `apps/editor/src/infrastructure/roadmaps-api/api-roadmap/lists.ts:58-62,89,220-235` so `changeFamily` sends the paired `name` and parses `family.conflict` as `name` (`{ en, cy }`) or `colour` (`string`), passing the family's existing `family.name.cy || null` until `STY-274` adds Welsh editing.

## Out of scope

- Category routes ([STY-242](../../EPC-026-roadmaps-lists-and-versioned-api/STY-242-tenant-category-create-and-update-api.md)) and organisation routes ([STY-243](../../EPC-026-roadmaps-lists-and-versioned-api/STY-243-tenant-organisation-create-and-update-api.md)).
- The editor's Welsh family field and usage confirmation ([STY-274](../../EPC-027-editor-roadmap-editing-on-the-api/STY-274-editor-api-welsh-family-names-and-shared-list-controls.md)).
- Retiring and reinstating families (`IDA-004`).

## Delivery

### Departures

- **S5's `nameCy` is the paired `name`** (`STY-242` D9, D2 here). There is no English-only
  `PATCH` body any more: a request with `nameEn` answers `422`. Nothing but the editor
  called it.
- **`ListNameBase` is `wire.LocalisedTextRequest`** (agent): that model already trims and
  bounds each language and collapses neither.
- **`_listed` is `list_changes.listed`** (agent), which `POST /tags` uses for a replay too.
- **A name conflicts as a whole** (`STY-243` D9): Welsh changed by someone else since stops a
  change to the English. The editor's form therefore takes both languages of the family's
  current name into its base once a conflict is decided, or "Keep mine" would be refused
  again. Until `STY-274` its conflict card still shows the English names alone, so a
  conflict in the Welsh alone shows "Theirs" as the English name the form began with or,
  where the English already holds the new name, the same name on both sides.

### Shared contract changes

`PATCH /families/{familyId}` can now change `families.name_cy`, in either direction and to
none. The public site shows a family's current names, so it would show a changed Welsh name on
its next read, with no roadmap published again. The editor offers no Welsh field until
`STY-274`: it sends the Welsh name back as it read it, which the API leaves as stored. What the
editor writes to a spreadsheet does not change (`README.md`, _What the editor writes_), and
there is no migration.

- `PATCH /families/{familyId}` takes `name: { base: { en, cy }, value: { en, cy } }` in place
  of `nameEn`. `cy` absent or `null` is none, so a `value` without one clears it.
- `409 family.conflict` names `name`, with `current: { en, cy }`, or `colour`, with a string.
- `GET /families/{familyId}/usage` is new: `{ draftRoadmapIds, publishedRoadmapIds }`.

### Contract for dependents

- **`STY-242`, `STY-243`, changes**: take `wire.ListNameChange` for a name and build each
  field's `ListFieldChange`; hash it with `canonical`, refuse with `refuse_conflicts` (by the
  field's name on the wire), and write what `value_after` gives (`services/list_changes.py`).
  Compare the changed entry with the current one for a change already made. The ORM leaves
  an unchanged column out of the `UPDATE`, so a repository method takes the whole entry.
- **`STY-243`, other bilingual fields**: `ListNameChange` reads a name, of at most 300 code
  points and always there. `shortName` has another bound and `abbreviation` may be `null`, so
  each needs its own change model, whose wrap validator on `value` calls
  `wire.read_changed_languages` with its `base` (`None` for no abbreviation). That keeps a
  language left alone as the base has it, so it is safe only with `refuse_conflicts`, which
  compares the whole pair with the stored one before anything is written. Each field's value
  model must take the placeholder `wire._UNTOUCHED`.
- **`STY-242`, usage**: add `of_category` to `repositories/list_usage.py` with
  `Roadmap.category_id`, and answer with `routes/lists.py`'s `usage_response`.
  **`STY-243`**: organisations hang off items, so `_of` does not fit them; the join from an
  active publication to its snapshot does.
- **`STY-274`**: `FamilyConflict` is a union by `field`, and a name's holds `currentCy`;
  `rebasedOn` gives the base to decide against. The usage ids are roadmap UUIDs
  (`Roadmap.itemsLocation`).

### Scenario evidence

| Scenario             | Held by                                                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S3 ✅, validation    | `test_family_request.py`; `test_family_writes.py` (nothing echoed or written)                                                                                                  |
| S3 ✅, access races  | `test_access_change_races.py` (a change to a family, in both orders)                                                                                                           |
| S3 ✅, authorisation | `test_authorisation.py` (both routes in `CALL_SPECS`; another tenant's family under the caller's own path)                                                                     |
| S3 ✅, contract      | `pnpm api:contract:check`; `api-roadmap-repository-lists.test.ts`, `family-changes.test.ts`; `families-admin.spec.ts` (full stack)                                             |
| S5 ✅                | `test_list_changes.py` (text, flags and pairs); `test_family_writes.py` (Welsh set, changed and cleared; the other language as stored, with no summary row; pairs in conflict) |
| S6 ✅                | `test_family_usage.py`                                                                                                                                                         |
