# STY-221: Read private edits with their original bases and pending tags

- **Status**: Done — `GET …/scratch` returns the caller's scratch and referenced tags read-only, preserves `newTags` and dormant edits, and shares `409 scratch.unreadable` with Save
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: STY-220 (hard, Done)
- **Binding ADRs**: ADR-015 §Editing, §Tenancy, §STY-143 to STY-150 amendments, §STY-166 amendments; ADR-017 §Errors, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020 §Validation
- **Suggested model**: Opus — bounded response models and private tag resolution
- **Delivered**: _(PR link in merge history)_

## Summary

An editor can recover their own private edits, including new tag names
and changes waiting beneath a removal. A read resolves existing tags without
creating any. Save and recovery use the same rules for unreadable data.
This does not yet show which roadmaps have private edits.

## Acceptance criteria

### S1: A member reads their own private scratch of an editable active roadmap

**Given** an active roadmap the signed-in member may edit (Admin holding
`roadmaps:edit-any`, or assigned Product Lead holding `roadmaps:edit`)
**When** they call `GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch`
**Then** in a strictly read-only transaction (`postgresql_readonly`, taking no row lock per
`ADR-015` _STY-166 amendments_), if they hold a scratch, the API returns its `version`,
`baseRevision`, `updatedAt` and normalised `payload` (schema version validated, never
another person's scratch)
**And** if they hold no scratch, the API returns the settled empty response (Q1); an
unknown or retired roadmap answers `404 request.not_found` before a roadmap they may not
edit answers `403 authz.forbidden`

### S4: Newly typed tag names stay private and dormant edits beneath removals survive scratch round-trips

**Given** an editor typing a tag name not yet in the tenant's `tags` list during an edit,
or editing an item before removing it (`ADR-012` preserves edits waiting beneath a removal
until Undo)
**When** `PUT …/scratch` stores that pending tag name or keeps an `items` entry alongside
a `removals` entry for the same `itemId`
**Then** the API validates each pending tag name against the tenant tag rules (collapsed
whitespace, non-blank, max length, no comma/CR/LF, deduplicated, within the scratch's
2 MiB `jsonb::text` bound) without writing to `tags` or opening a `'lists'` change set,
and preserves dormant `items` edits beneath `removals` losslessly
**And** `GET …/scratch` returns both pending tag names and dormant edits to the owner
alone, while `POST …/save` and `POST …/save-and-publish` still ignore `items` edits
beneath an active removal (`roadmap_merge.py`) and refuse unresolved pending tag names
only on non-removed `items` and `newItems` (Q4) so the editor resolves active new tags via
`POST /tags` at Save time

### S6: Owner-only RLS, role-by-route matrix and cross-tenant isolation hold on PostgreSQL

**Given** the generated role-by-route authorisation matrix, cross-tenant sweep and
concurrent access-revocation race tests against real PostgreSQL 18
**When** `GET …/scratch`, `PUT …/scratch` (with `expectedVersion`) and `DELETE …/scratch`
run across Admin, assigned Product Lead, unassigned Product Lead, Viewer, ended member,
non-member and anonymous callers
**Then** every route enforces its declared policy, object-level edit check and owner-only
RLS; write routes (`PUT …/scratch` and `DELETE …/scratch`) hold the caller's edit right
`FOR SHARE`, while `GET …/scratch` stays strictly read-only (`begin_one_snapshot` /
`postgresql_readonly: True` with no row lock, per `ADR-015` _STY-166 amendments_); and
OpenAPI plus `packages/api-types` regenerate cleanly with existing parity editor calls
kept passing

## Decisions

- **D1** (owner, 2026-12-16, sizing approval): take S1 and S4 verbatim from [STY-183](../../EPC-026-roadmaps-lists-and-versioned-api/STY-183-private-server-scratch-read-discard-version-guard-and-presence-api.md).
  Its D2–D3, D6 and D8 settle Q1 and Q4, including the typed response, shared
  stored reader, safe logging, error mapping and ADR-015/017 amendments.
  Keep schema version 1; prove old payloads and private tags round-trip.
- **D2** (owner, 2026-12-16, sizing approval): S6 adds GET and referenced
  tag isolation to STY-220's write coverage. Regenerate the contract and
  keep parity Save working, including both Save routes' removal suppression.

## Delivery

### Departures

- **None.** `GET …/scratch` (strictly read-only `begin_one_snapshot` with
  `refuse_unless_editable`, `200 { "scratch": null }` or typed
  `{ version, baseRevision, updatedAt, payload, tags }` without `schema_version`),
  shared `read_stored_scratch` logging `roadmap_scratch.unreadable` (`tenant_id`,
  `person_id`, `roadmap_id`, `reason`) and answering `409 scratch.unreadable` (`params: {}`,
  mapped in `api-error.ts`), `SCRATCH_SCHEMA_VERSION = 1` with optional `newTags` and
  shared `TagNameRequest` in `wire.py`, dormant-edit preservation and suppression on both
  Save routes, `ADR-015`/`ADR-017` amendments, and S6 PostgreSQL proofs match `STY-221`
  D1–D2 and `STY-183` D2–D3, D6 and D8.

### Contract for dependents

- **`GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch` (`STY-183`, `STY-186`, `STY-225`).**
  Runs in one `REPEATABLE READ READ ONLY` transaction (`begin_one_snapshot`, taking no row
  locks) with `refuse_unless_editable` (unknown, retired or foreign roadmap →
  `404 request.not_found` before uneditable roadmap → `403 authz.forbidden`). Answers
  `200 { "scratch": null }` when absent, and
  `200 { "scratch": { version, baseRevision, updatedAt, payload, tags } }`
  (`GetRoadmapScratchResponse` / `StoredRoadmapScratchResponse` /
  `RoadmapScratchPayloadResponse`) when present. `schema_version` stays internal. `tags` (`list[RoadmapTagResponse]`, ordered by
  `lower(btrim(name_en)), id`) returns all active and retired tenant `tags` rows named by
  `tagIds.base`, `tagIds.value`, `newItems[].tagIds` or `removals[].baseline.tagIds`,
  excluding `payload.newTags` IDs, resolved with an explicit `tenant_id` filter alongside
  tenant RLS (`TenantListsRepository.tags`).
- **Shared stored-scratch reader and `409 scratch.unreadable` (`STY-186`, `STY-225`).**
  `read_stored_scratch` (`apps/api/src/roadmaps_api/services/roadmap_scratches.py`) serves
  `GET …/scratch`, `POST …/save` and `POST …/save-and-publish`. An unsupported
  `schema_version` or invalid `payload` logs `roadmap_scratch.unreadable` (`warning`) with
  `tenant_id`, `person_id`, `roadmap_id` (parsed row UUIDs only; `"roadmap_id"` added to
  `logs.py`'s `ALLOWED_EXTRA_FIELDS`) and `reason` (`"schema_version"` | `"payload"`),
  never payload text, and answers `409 scratch.unreadable` (`params: {}`, mapped to
  `{ kind: "unknown", retryable: false }` in `api-error.ts`). Unconditional
  `DELETE …/scratch` remains the recovery escape hatch.
- **Private pending tags (`newTags`) and dormant edits (`STY-186`, `STY-225`).**
  `SCRATCH_SCHEMA_VERSION` remains `1`. `RoadmapScratchPayload` adds optional
  `newTags: [{ id: UUID7, name: { en: TagNameValue, cy: TagNameValue | null } }]`
  (default `[]`, `max_length=100`, `FailFast()`, unique `id` → `duplicate_id`, coarse
  case-insensitive unique `name.en` via `str.lower()` → `duplicate_name`, included in the
  2 MiB `jsonb::text` bound), using shared `TagNameValue`/`TagNameRequest` extracted into
  `wire.py`. Legacy v1 stored rows lacking `newTags` parse cleanly with `newTags: []`.
  `PUT …/scratch` writes nothing to `tags` and opens no `'lists'` change set; `POST …/save`
  and `POST …/save-and-publish` suppress dormant `items` edits (and any pending tag IDs
  they hold) beneath active `removals` and refuse unresolved pending tag IDs only on
  non-removed `items` and `newItems` with `409 roadmap.choice_not_listed` (UUIDs only).
- **Authorisation matrix (`STY-183`).** `CALL_SPECS` registers `GET …/scratch` on
  `ROADMAP_A_ID` (which has seeded scratches for Admin and assigned Product Lead, sorting
  before `POST …/save` and staying strictly read-only).

### Scenario evidence

| Scenario                                                        | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 `GET …/scratch` read-only snapshot, empty, typed mirror & D8 | `test_scratch_payload.py` (response mirror round-trip against `PutRoadmapScratchRequest`, legacy v1 without `newTags`, `referenced_tag_ids()` exclusion of `newTags` IDs); `test_roadmap_scratches.py` (`TenantListsRepository.tags` active/retired ordering + discriminating explicit `tenant_id` filter proof as `roadmaps_app`); `test_edit_rights.py` (full `refuse_unless_editable` `404`-before-`403` matrix); `test_roadmap_scratches_api.py` (absent `null`, owner-only isolation, active+retired+pending+unknown+foreign tag resolution, `GET`/`PUT`/`DELETE` refusal wiring, `REPEATABLE READ READ ONLY` snapshot with concurrent mutation between reads and zero row locks, clean pool). |
| S1/D3 shared stored reader & `409 scratch.unreadable`           | `test_roadmap_scratches_api.py` (`GET …/scratch` `409`, JSON log proof via `lines` for `roadmap_scratch.unreadable` with `roadmap_id` and no planted text, unconditional `DELETE` recovery); `test_roadmap_save.py` & `test_roadmap_save_api.py` (both `POST …/save` and `POST …/save-and-publish` `409 scratch.unreadable`, safe JSON log proof, nothing written/published); `api-error.test.ts` (`scratch.unreadable` mapping).                                                                                                                                                                                                                                                                   |
| S4 private `newTags` & dormant edits beneath removals           | `test_scratch_payload.py` (`newTags` validation, whitespace collapse, separator/length/duplicate ID & case-insensitive `name.en` refusals, cap & fail-fast, dormant `items` alongside `removals` round-trip); `apps/api/pyproject.toml` (import-linter `forbidden` contract keeping `scratch_payload` off `routes`); `test_roadmap_scratches_api.py` (`PUT`/`GET` round-trip without writing `tags` or `'lists'` history); `test_roadmap_save.py` (`PublishMode.NONE` and `PublishMode.ALWAYS` suppress dormant edits/pending tags beneath removals and refuse unresolved pending tags only on active/new items) & `test_roadmap_save_api.py` (`roadmap.choice_not_listed` wire shape).             |
| S6 role matrix, cross-tenant tag isolation & contract           | `test_authorisation.py` (`GET …/scratch` in `CALL_SPECS` across all 7 principals, cross-tenant sweep, read-only GET write-tracker sweep, and dedicated multi-tenant foreign tag UUID isolation proof); `test_wire_contract.py`; `pnpm api:contract`, `pnpm api:openapi:check`, `pnpm api-types:check`; `api-roadmap-repository-publish.test.ts` (parity Save/Save-and-publish green).                                                                                                                                                                                                                                                                                                               |

Test-first: written in three red-green slices before production edits. Slice 1
(`test_scratch_payload.py`) failed collection on missing `RoadmapScratchPayloadResponse`
and `wire.TagNameRequest` before wire/payload edits, then passed 128/128 (with
`test_tag_request.py` and `test_wire_contract.py`). Slice 2 (`test_roadmap_scratches.py`,
`test_roadmap_scratches_api.py`, `test_roadmap_save.py`, `test_roadmap_save_api.py`,
`test_authorisation.py`) failed 26 tests (405 on missing `GET …/scratch`, missing
`TenantListsRepository.tags`, and old `scratch.version_conflict` on unreadable rows) before
production edits, then passed 340/340 on PostgreSQL 18. Slice 3 (`pnpm editor:typecheck`)
failed TS2741 on unmapped `"scratch.unreadable"` in `api-error.ts` and `api-error.test.ts`
after `pnpm api:contract`, then passed typecheck and 102/102 focused editor tests.
