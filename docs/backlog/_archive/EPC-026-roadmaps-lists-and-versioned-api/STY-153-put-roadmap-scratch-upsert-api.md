# STY-153: PUT roadmap scratch upsert API, bounded wire model and authz

- **Status**: Done — `PUT /roadmaps/{roadmapId}/scratch` over a bounded, normalised scratch wire model refusing as `422` what `roadmap_scratches` would refuse as `500`, with its authorisation matrix, cross-tenant sweep and regenerated contract
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-143](STY-143-roadmap-scratches-schema-owner-rls-and-put-scratch-api.md) (hard, Done), [STY-137](STY-137-roadmap-items-read-api-shared-edit-check-and-capability-hints.md) (hard, Done)
- **Binding ADRs**: ADR-015 §Editing, §Tenancy, §CHO-005 amendments, §EPC-026 amendments; ADR-017 §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Opus — bounded scratch payload wire model with per-field bases, `PUT /scratch` route, OpenAPI regeneration and authorisation proofs
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/476

## Summary

Exposes `PUT /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch` (unconditional upsert for parity, carrying per-field, placement-order and bilingual item-removal bases plus `baseRevision` metadata) over `STY-143`'s `roadmap_scratches` table, returning the scratch's fresh `UUIDv7` `version` so `STY-147`/`STY-154`/`STY-148` enforce `ADR-015`'s scratch-version check across concurrent tabs. `GET`/`DELETE /scratch` and `expectedVersion` wait for post-parity live server-scratch UX.

## Scope

Wire models and service (`services/roadmap_scratches.py` or `services/roadmaps.py`), `PUT /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch` route in `routes/roadmaps.py`, regenerated `apps/api/openapi.json` and `packages/api-types/`, `CALL_SPECS` / `WRITE_COUNTS_SQL` in `tests/integration/test_authorisation.py`, and real-PostgreSQL API integration tests. No schema migration (`STY-143`), no `POST /save` (`STY-147`/`STY-154`), no `GET`/`DELETE /scratch`, and no cross-person cleanup triggers or definer routines yet.

## Acceptance criteria

### S1: Bounded scratch wire model and `PUT /scratch` upsert API (D1, D2, D3, R1 Q1a, R3 Q2a)

**Given** an Admin (`roadmaps:edit-any`) or an actively assigned Product Lead (`roadmaps:edit` + assignment) calling `PUT /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch` with `application/json`
**When** the request body carries `baseRevision` and normalised pending edits (`roadmap`, `items`, `newItems`, `orders`, `removals`)
**Then**:

- The route declares `tenant_member()` (matching `ADR-019` _Enforcement_), checks `RoadmapsRepository.is_active(roadmap_id)` (`404 request.not_found`, uniform for missing and retired roadmaps) and `can_edit_roadmap()` (`403 authz.forbidden` for Viewers and unassigned/ended-assignment Product Leads)
- Does **not** require `expectedVersion` on `PUT /scratch` (D3; added later with `GET /scratch` live multi-tab UX)
- Every request model inherits `ApiRequestModel` (`extra="forbid"`, camelCase) and bounds every collection and string natively per `ADR-020` (concrete builtins `list` with `Field(max_length=…)`, no unbounded `dict` keys, matching PostgreSQL's `char_length` bounds from `models.py` on every roadmap/item text field, bounding `details` length before line-by-line `re.fullmatch(ROADMAP_ITEM_DETAILS_PATTERN, …)` canonicalisation, enforcing `CHO-005`'s `lastUpdated <= (datetime.now(UTC) + timedelta(hours=14)).date()` bound, validating client `UUID7` `id`s on `newItems`, rejecting duplicate item IDs / placements / new-item IDs with `422 request.invalid`):
  - `roadmap`: optional per-field `{ base, value }` changes for `title`, `statusLabel`, `productLead`, `vision`, `serviceDescription`, `familyId`, `categoryId`, and `lastUpdated` (which alone permits `overwrite: bool = False`)
  - `items`: bounded list of `{ itemId: UUID, fields }` carrying per-field `{ base, value }` for `title`, `description`, `expectedOutcome`, `phase`, `placement`, `details`, unordered `tagIds: list[UUID]` (`base` + `value` of tag UUIDs, R3 Q2a), and unordered `organisationIds: list[UUID]`
  - `newItems`: bounded list of `{ id: UUID7, title, placement, description, expectedOutcome, phase, details, tagIds, organisationIds }`
  - `orders`: bounded list of `{ placement, base: list[UUID], items: list[UUID] }`
  - `removals`: bounded list of `{ itemId: UUID, baseline }` where `baseline` holds the loaded item's full bilingual state (`placement`, `title`, `description`, `expectedOutcome`, `phase`, `details` as `{ en, cy }`, plus `tagIds` and `organisationIds`) so `STY-145`/`STY-147` detect Welsh-only co-lead edits on removals (`ADR-012` _STY-070_)
- Upserts `(tenant_id, roadmap_id, person_id)` with `schema_version = 1`, storing the normalised model dump (never raw request JSON), generating a fresh `uuidv7()` `version` on **every** insert and conflict update (so a recreated scratch after save/deletion never repeats an earlier `version`, eliminating ABA races across tabs and making `version` unguessable), resetting `warned_at = NULL`, updating `updated_at = now()`, and returning `200 OK` (`Cache-Control: no-store`) with `RoadmapScratchResponse { version: UUID, updatedAt: datetime }`
- Writes zero `change_sets`, `snapshots` or `change_summaries`

### S2: Authorisation matrix, cross-tenant sweep and OpenAPI contract

**Given** `PUT /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch`
**When** the authorisation suite and `pnpm api:contract` run
**Then**:

- `CALL_SPECS` covers `PUT /scratch`, `roadmap_scratches` joins `WRITE_COUNTS_SQL` for the cross-tenant zero-write proof, and explicit tests prove `Viewer` (`403`), unassigned/ended-assignment `Product Lead` (`403`), missing/retired roadmap (`404` for every caller including Admin and assigned Lead), and cross-tenant (`404`) write nothing
- `apps/api/openapi.json` and `packages/api-types/` are regenerated and committed with zero new `ErrorCode` values; `pnpm api:openapi:check`, `pnpm api-types:check`, and the editor validation gate pass cleanly

## Tests

- Real-PostgreSQL API route tests (`test_roadmap_scratches_api.py`): first upsert and second upsert produce distinct `UUIDv7` `version`s (and delete + re-insert produces a new `version` distinct from prior rows, `warned_at` cleared), near-limit payload (compact JSON near `MAX_BODY_BYTES` that expands under `jsonb::text` succeeds without `500`), payload validation (`422` on over-length strings, over-cap collections, invalid `details` line structure, future `lastUpdated` beyond UTC+14, non-UUID7 `newItems.id`, duplicate item/placement IDs, extra keys), missing/retired `404`, unassigned lead / Viewer `403`.
- `test_authorisation.py`: `CALL_SPECS`, `WRITE_COUNTS_SQL`, role-by-route matrix, same-origin/person-assertion and cross-tenant 404 zero-write sweeps.

## Decisions

- **D1** (owner, 2026-12-06, sizing refinement): split `PUT /scratch` wire model, route, OpenAPI contract and authz sweep (`STY-153`, moving `STY-143`'s original S2 and S3 verbatim) from `STY-143`'s schema/RLS migration so each delivery stays inside the zero-compaction sizing band while preserving all `STY-143` D2–D4 decisions.
- **D2** (owner, 2026-12-05, parity planning, amending `ADR-015`; carried from `STY-143` D2): carry per-field, placement-order and removal bases inside `roadmap_scratches.payload` with `base_revision` kept as metadata.
- **D3** (owner, 2026-12-06, grilling R1 Q1a & Q2a, R3 Q2a, with Opus; carried from `STY-143` D3): omit `expectedVersion` from `PUT /scratch` until `GET /scratch` / live multi-tab UX lands; carry tag IDs (`list[UUID]`) rather than tag names in the scratch payload and full bilingual baselines on `removals`.
- **D4** (agent, 2026-12-06, Round 1 review; carried from `STY-143` D4): generate a fresh `uuidv7()` `version` on every `roadmap_scratches` insert and update so a recreated scratch can never match a stale tab's `scratchVersion`.

## Starting point

- Audited at `1af5178b` (carried from `STY-143`):
  - `RoadmapsRepository.is_active` (`repositories/roadmaps.py`) and `can_edit_roadmap` (`services/edit_rights.py`) already implement the pre-write retired/edit-right checks used by `POST /publish` and `POST /unpublish`.
  - `ROADMAP_ITEM_DETAILS_PATTERN` (`models.py`) must be matched in Python with `re.fullmatch` after checking `len(value) <= _ROADMAP_ITEM_OPTIONAL_BILINGUAL_MAX_LENGTHS["details"]` (`8000`, `models.py:1101`, `EPC-026` delivery notes).
  - `ADR-020` _DEF-043 amendments_ require concrete builtin collections (`list` with `Field(max_length=…)`, `FailFast()` + bounded keys on any `dict`/`set`) in `ApiRequestModel`; using bounded `list` models for `items`, `newItems`, `orders` and `removals` avoids caller-chosen dict keys in 422 `loc` segments.

## Out of scope

- `roadmap_scratches` migration, ORM model, repository and forced owner-only RLS proofs (`STY-143`).
- `GET /scratch`, `DELETE /scratch` and `expectedVersion` optimistic concurrency on `PUT /scratch` (deferred to post-parity live server-scratch UX).
- `POST /save` (`STY-147`, `STY-154`) and atomic `save-and-publish` (`STY-148`).

## Delivery

### Departures

- **The wire model lives in `roadmaps_api/scratch_payload.py`, not `routes/`** (agent):
  `STY-147`'s save service parses a stored payload through the same model, and a service
  imports no route (ADR-017 _Layering_). The service is `services/roadmap_scratches.py`;
  `_refuse_unless_editable` moved from `services/roadmaps.py` to
  `services/edit_rights.refuse_unless_editable` so both write services share it.
- **The payload is `stored_payload()`: the five edit keys, without `baseRevision`**
  (agent): `baseRevision` has its own column, so the stored JSON is
  `{ roadmap, items, newItems, orders, removals }` with every defaulted key written out
  (an unedited field `null`, an absent list `[]`).
- **A `value` is trimmed, a `base` or `baseline` kept as sent** (agent): a base is the
  stored value as the editor read it, so trimming it could turn an untrimmed stored value
  into a false conflict in `STY-145`. Both are bounded by the column's `char_length`,
  non-empty and checked storable (no NUL or unpaired surrogate). A roadmap's and an item's
  bilingual fields carry their English text, as the parity editor edits English alone
  (`STY-147` D4); `null` is none.
- **"Line-by-line `re.fullmatch` canonicalisation" of `details`** (agent): a details
  `value` is bounded at 8000 code points first, then parted into lines at `\r\n`, `\r` or
  `\n` as the editor's `parseDetailLines` parts them, rejoined with `\n`, and each line's
  white space collapsed and trimmed as its `detailText` keeps it (ADR-015 _STY-135 to
  STY-138 amendments_: "internal whitespace collapsing stays in API canonicalisation",
  with `text.collapse_white_space` matching ECMAScript's white space class), then the
  whole value must `re.fullmatch` `ROADMAP_ITEM_DETAILS_PATTERN` or answers
  `details_not_canonical`. A `base` or `baseline` is not canonicalised, only matched.
- **Duplicates are refused in every id list** (agent): beside duplicate `items[].itemId`,
  `newItems[].id` and `orders[].placement`, a duplicate `removals[].itemId`, and a
  duplicate id within any `tagIds`, `organisationIds`, `base` or `items` list, answers
  `duplicate_id` (`duplicate_placement` for orders).
- **Caps** (agent): `items`, `newItems` and `removals` at 500 entries
  (`SCRATCH_MAX_ITEMS`), `orders` at 6 (one per placement), each order's `base` and
  `items` at 500, and each `tagIds` and `organisationIds` at 100 (`SCRATCH_MAX_LINKS`).
  `baseRevision` is at least 1 and at most 2^53 − 1, which both `bigint` and a JSON
  number hold exactly. Every list fails fast (`FailFast()`), stopping at its first
  invalid entry, and the id lists carry `uniqueItems` in the OpenAPI document.
- **The 2 MiB refusal is reachable only past today's body limit** (agent): at the 1 MiB
  limit, the dump of every list at its cap of minimal entries, padded with tag ids to the
  limit, measures about 1.27 MB as `jsonb::text`. The model still measures every dump
  (`jsonb_text_bytes`, which equals PostgreSQL's `octet_length(payload::text)`) and
  answers `payload_too_large`, so a raised limit cannot reach the column's `500`.
- **The wire model's refusal cases are `tests/test_scratch_payload.py`'s, not the route
  tests'** (agent): the root guide tests a rule's cases once at the lowest seam, so the
  route file holds one refusal wiring test (a NUL in a base) beside the near-limit and
  past-the-bound cases only PostgreSQL or the app shows.
- **Test order** (agent): the route tests ran red on the missing route (`404`) before the
  service and route, and the details canonicalisation tests red before it; the wire
  model's other refusal tests followed its code and each of its conditions was shown red
  by breaking it (Scenario evidence).
- **Body validation answers before the edit right** (agent): `tenant_member()` runs before
  the body is validated against the model, as for every route (FastAPI decodes the JSON
  first, so a malformed body answers `422 json_invalid` to any caller), but the roadmap
  and edit-right checks run in the service, so a member's invalid body answers `422`
  before a `403` or `404`; it learns nothing of the roadmap.
- **Every caller against every refused roadmap is `refuse_unless_editable`'s** (agent):
  the root guide tests a rule's cases once at the lowest seam, so `test_edit_rights.py`
  holds every caller against a missing, retired and other tenant's roadmap; the route
  file holds, as one table, the refusals S2 names, each writing nothing.

### Contract for dependents

- `PUT /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch` takes
  `PutRoadmapScratchRequest` and answers `200` `RoadmapScratchResponse
{ version, updatedAt }`; no `Idempotency-Key` and no `expectedVersion` (D3). `404
request.not_found` for a missing, retired or other tenant's roadmap, to every caller,
  before `403 authz.forbidden` for a caller who may not edit it.
- `RoadmapScratchPayload.model_validate(scratch.payload)` re-reads a stored payload
  (`STY-147`), at `SCRATCH_SCHEMA_VERSION` (1); its `stored_payload()` is the dump stored.
  `PutRoadmapScratchRequest` adds `baseRevision` alone.
- Each field change is `{ base, value }`; `roadmap.lastUpdated` alone adds `overwrite`
  (default `false`). `tagIds` and `organisationIds` are unordered id lists (D3), compared
  as sets by `STY-145`. A removal's `baseline` holds `placement`, `title`, `description`,
  `expectedOutcome`, `phase` and `details` as `{ en, cy }` (each but `title` nullable),
  `tagIds` and `organisationIds`.
- The schemas are named `Scratch…` (`ScratchItemChange`, `ScratchPlacementOrder`,
  `ScratchItemRemoval` and the rest), apart from the editor's own types, and a placement
  is the named `RoadmapItemPlacement` (`models.py`, which derives
  `ROADMAP_ITEM_PLACEMENTS` from it). `GET …/items` still types an item's `placement` as a
  string holding one of its values, so the adapter narrows it before writing it back.
- The editor's adapter (`EPC-027`) maps its `FieldChange` strings to this model: `""` to
  `null`, tag names to tag ids, and `OrderedItem`s to item ids.

### Scenario evidence

| Scenario                                                             | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1 route: Admin and assigned lead keep the normalised scratch        | `test_roadmap_scratches_api.py` (`test_an_editor_s_put_keeps_the_normalised_scratch_and_answers_its_version`, both callers: `200`, `Cache-Control: no-store`, `schema_version = 1`, the caller's person, zero change sets, snapshots and change summaries); red before the route                                                                                                                                                                                                                                                           |
| S1 fresh `version` on every write, `warned_at` cleared               | `test_roadmap_scratches_api.py` (`test_every_put_takes_a_fresh_version_and_clears_the_warning`, update and delete then re-insert), `test_each_person_keeps_their_own_scratch`                                                                                                                                                                                                                                                                                                                                                              |
| S1, S2 missing, retired, other tenant `404`; Viewer and leads `403`  | `test_edit_rights.py` (`test_a_roadmap_not_active_here_is_refused_as_not_found_to_every_caller`, Admin, assigned and unassigned lead and Viewer; `test_an_active_roadmap_is_refused_as_forbidden_unless_the_caller_may_edit_it`), 8 red with the two checks swapped; `test_roadmap_scratches_api.py` (`test_a_refused_caller_or_roadmap_writes_nothing`: Viewer, unassigned and ended-assignment lead `403`; missing and retired `404` to Admin and assigned lead; another tenant's roadmap `404`), red with the service's refusal skipped |
| S1 bounds, caps, details, `lastUpdated`, `UUID7`, duplicates, extras | `tests/test_scratch_payload.py` (`test_a_scratch_out_of_bounds_or_shape_is_refused_at_its_location`, 53 cases; `test_a_details_value_is_canonicalised_line_by_line_as_the_editor_keeps_it`, lone carriage returns red when split on `\n` alone; `test_every_list_admits_its_cap`; `test_every_list_stops_at_its_first_invalid_entry`, red without `FailFast()`); red with each of the storable, pattern, date, uniqueness and bound-before-pattern checks broken                                                                           |
| S1 details judged in linear time at their bound                      | `tests/test_scratch_payload.py` (`test_details_at_their_bound_are_judged_promptly`, five adversarial values)                                                                                                                                                                                                                                                                                                                                                                                                                               |
| S1 normalised dump, never the request's JSON                         | `tests/test_scratch_payload.py` (`test_a_scratch_is_stored_normalised_with_every_key_written_out`); red with the dump in snake_case                                                                                                                                                                                                                                                                                                                                                                                                        |
| S1 `jsonb::text` 2 MiB and NUL refused as `422`, not `500`           | `test_roadmap_scratches_api.py` (`test_a_scratch_past_the_payload_bound_answers_422_not_500`, `test_a_refused_body_answers_422_without_its_values_and_keeps_nothing`, `test_the_model_measures_a_payload_as_postgresql_spells_it`); `test_scratch_payload.py` (`…_refused_whole`) red with the measure compact or the check off                                                                                                                                                                                                            |
| S1 near-limit body of minimal entries                                | `test_roadmap_scratches_api.py` (`test_a_body_near_its_limit_of_minimal_entries_is_kept_however_its_dump_grows`)                                                                                                                                                                                                                                                                                                                                                                                                                           |
| S2 `CALL_SPECS`, matrix, same-origin, person and cross-tenant sweeps | `test_authorisation.py` (`PUT …/scratch` with `edits_roadmap`; `roadmap_scratches` count and `max(updated_at)` in `WRITE_COUNTS_SQL`); the matrix red without `edits_roadmap`                                                                                                                                                                                                                                                                                                                                                              |
| S2 contract regenerated, zero new `ErrorCode` values                 | `pnpm api:openapi:check`, `pnpm api-types:check`; `ErrorCode` schema unchanged against the base; the editor's gate                                                                                                                                                                                                                                                                                                                                                                                                                         |
