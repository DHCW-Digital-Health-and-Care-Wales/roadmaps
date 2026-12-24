# EPC-026: Roadmaps, lists and versioned API — the full data model behind the API

- **Status**: Active — `STY-115`–`STY-116`, `STY-127`–`STY-128`, `STY-130`–`STY-132`,
  `STY-135`–`STY-137`, `STY-140`–`STY-141`, `STY-143`–`STY-148`, `STY-153`, `STY-154`,
  `STY-166`, `STY-167`, `STY-175`, `STY-177`, `STY-183`–`STY-185`, `STY-220`–`STY-224`, `CHO-076` and `CHO-077` done;
  `CHO-141` Needs grilling; `STY-190`, `STY-193` and `STY-194` Placeholder; `STY-242`–`STY-244`, `STY-252`, `STY-272`, `STY-273`, `CHO-080`, `CHO-082`, `CHO-101`, `CHO-111`
  and `CHO-134` Proposed; `CHO-074` Placeholder.
- **Progress**: 32 of 41 terminal. `CHO-101` and `CHO-080` are selectable (`STY-272` waits on standalone `DEF-065`, `CHO-134` waits on `STY-272`, `CHO-082` waits on `CHO-134`, `STY-273` waits on `CHO-101`/`CHO-080`, `STY-242` waits on `STY-273`/`CHO-134`/`CHO-082`, `STY-243` waits on `STY-272`/`CHO-134`/`CHO-082`/`STY-242`, `STY-244` waits on `STY-243`, `STY-252` waits on `CHO-082`, `CHO-111` waits on `STY-187` deploy).
  Drafting API stories are done; `STY-242`–`STY-244`, `STY-252`, `STY-272` and `STY-273` are `Proposed`, while `CHO-141` (Welsh displayed-name uniqueness) awaits grilling (`DEF-065` is `Proposed`).
- **Binding ADRs**: ADR-009, ADR-013, ADR-015, ADR-017, ADR-018, ADR-019, ADR-020

## Summary

EPC-024 and EPC-025 establish tenancy, sign-in, sessions, route authorisation,
invitations and member management across the database, API and editor; in API mode the
editor lists a tenant's roadmaps (`STY-117`) while its other roadmap and family screens
fail cleanly against stub repository calls. This epic
implements the roadmap domain in PostgreSQL and FastAPI (ADR-015): tenant-scoped lists
(families, categories, tags, organisations), roadmaps, items, assignments, private
scratches, shared drafts, three-way field merges, publications, immutable snapshots and
change summaries, restore across schema versions, retire/reinstate, redaction, and the
scratch-expiry scheduled job. Editor screens that consume these endpoints live in
[EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md).

## Owner decisions waiting

- Persistent follow-on `Placeholder`s
  [STY-190](STY-190-restore-shared-draft-to-a-previous-snapshot.md) (`POST …/restore`),
  [STY-193](STY-193-discard-shared-draft-back-to-published-version.md) (`POST …/discard`)
  and [STY-194](STY-194-scratch-expiry-scheduled-job-and-editor-warning.md) (30-day
  scratch expiry job) wait on core drafting and snapshot publishing (through `STY-218`).
- [CHO-141 Q1–Q2](../chores/CHO-141-enforce-welsh-displayed-name-uniqueness-across-tenant-lists.md#open-questions)
  — Welsh displayed-name uniqueness (`coalesce(name_cy, name_en)`) scope across the four
  tenant lists and `409` error shape.
- Story split and order for remaining unrecorded `EPC-026` scope (scratch deletion on
  roadmap retirement, tag rename and family/tag retire/reinstate, roadmap
  retire/reinstate `STY-048`, and audited redaction), plus grilling
  [CHO-074](../chores/CHO-074-drop-interim-roadmaps-published-column.md).

## Findings

Greenfield for the roadmap tables and endpoints; audited against ADR-015, ADR-017 and
ADR-019 on 2026-11-25:

- `EPC-024` establishes `tenants`, `people`, `identities`, `roles`, `memberships`,
  `change_sets` (access scope), the commit function, `platform_audit_log`, the
  authorisation framework and the deterministic seeder (`STY-093`).
- Noted after `STY-105`: a route declares exactly one policy, and `tenant_permission`
  (`apps/api/src/roadmaps_api/authz/policies.py`) names one permission. ADR-019's
  roadmap rules need more: editing takes `roadmaps:edit` with an assignment to the
  roadmap, or `roadmaps:edit-any`, and publishing takes `roadmaps:publish` as well.
  ADR-019 (_Enforcement_) puts the assignment check in a service; the editing stories
  settle which policy the edit and publish routes declare and where the other
  permission is checked.
- ADR-015 already settles the core database rules: normalised working tables with
  `tenant_id` foreign keys and forced RLS, integer positions rewritten per placement,
  details as format-checked bilingual text, private JSONB scratch per person per roadmap,
  one shared draft per roadmap, three-way field-level merge, commit-built snapshots and
  change summaries, retiring instead of deleting with reserved names, audited admin
  redaction, and scratch expiry (30 days, warned at 23).

## Design

_Sheets-mode parity backend scope agreed with owner (2026-12-05, after consulting Opus;
`STY-115`, `STY-116`, `STY-127`, `STY-128` and `STY-130`–`STY-132` are done):_

1. **Lists parity (`STY-130`–`STY-132`, `CHO-076`)**: `organisations` and `tags` schema
   under forced RLS, consistent DB `char_length` bounds across all four list tables with
   a standing unbounded-`text` guard (`CHO-076`, done, bounds the 35 pre-existing non-list
   `text` columns and clears the guard's temporary allow-list), `'lists'` snapshot v2,
   deterministic seed factories, `GET /organisations` (omitting `GET /tags` from parity),
   and Admin-only `POST`/`PATCH /families` (`lists:edit`, per-field optimistic conflicts).
2. **Items read parity (`STY-135`–`STY-137`)**: `roadmap_items` (UUIDv7 PK, no
   `public_id`, canonical hyphen-per-level details, `DEFERRABLE INITIALLY IMMEDIATE`
   positions), unordered-set `item_tags` and `item_organisations` (with UUIDv7 PKs,
   `roadmap_id` and `ON DELETE CASCADE` from `roadmap_items`), dedicated item guard and
   summary triggers, roadmap snapshot v2 (omitting interim `published`), deterministic item
   seeding, `GET /roadmaps/{roadmapId}/items` (with `revision`, raw bilingual `details`,
   alphabetical tags and `ADR-019` retired visibility), one shared roadmap edit-right check,
   and `canEdit`/`canPublish` capability hints.
3. **Publications parity (`STY-140`–`STY-141`, `CHO-074`)**: `publications` table pinning a
   snapshot, `'publish'`/`'unpublish'` change-set routines, freezing `roadmaps.published`
   (seeded cleanly without live-data backfill; dropped in `CHO-074` in a later release),
   and `POST /publish` & `/unpublish` (`roadmaps:publish` + edit-right check).
4. **Scratch-backed editing parity (`STY-143`, `STY-153`, `STY-144`–`STY-147`, `STY-154`,
   `STY-148`)**: `roadmap_scratches` schema and owner-only RLS (`STY-143`) with
   `PUT /scratch` (`STY-153`) carrying per-field/order/removal bases (`ADR-015` _EPC-026
   amendments_) and returning `version` for `POST /save` (`ADR-015` _Editing_),
   `POST /tags` match-or-create (`STY-144`, `tags:edit`, `tag.retired`), pure three-way
   merge engine in two halves (`STY-145` fields/sets/removals, `STY-146` orders/moves/new
   items) with shared cross-language vectors, transactional save service + `TM-40` guard
   (`STY-147`), `POST /save` route + `409` wire contracts (`STY-154`), and dedicated
   `POST /save-and-publish` + lock-checked `republishIfPublished` on `POST /save`
   (`STY-148`).

_Post-parity `EPC-026` stories opened for access and assignments (`STY-166` opened
2026-12-10, `STY-167` proposed 2026-12-11, both done 2026-12-12):_

- **`STY-166` (cross-person scratch deletion; done, D2–D7)**: dedicated
  no-login `roadmaps_scratch_definer` role (ten no-login roles in `bootstrap.sql`,
  `ADR-017` _STY-166 amendments_) with tenant-scoped (`TENANT_POLICY`) paired `SELECT` +
  `DELETE` RLS on `roadmap_scratches` and column-scoped `SELECT` excluding `payload`
  (`ADR-015` _STY-166 amendments_, `docs/analysis/identity-threat-model.md` `TM-55`), two
  state-checked deletion routines (`delete_person_uneditable_scratches` for membership end
  and all role demotions off edit rights in `STY-111`, and `delete_person_roadmap_scratch`
  for unassignment in `STY-167`).
- **`STY-175` (roadmap write guards; done)**: `role_id`-checked `FOR SHARE` locking on active
  `memberships`/`roadmap_assignments` in all five roadmap edit/publish write paths plus
  `POST /roadmaps` (leaving `'lists'` writes to `CHO-101`).
- **`STY-177` (assignment reads, done)**: tenant-wide active
  assignments read (`GET /api/v1/tenants/{tenantSlug}/roadmap-assignments` in one
  snapshot, leaving `GET /roadmaps` unchanged) returning flat `assignments` and
  required-nullable `assignableMembers` (`roadmaps:edit`, ignoring `disabled_at`).
- **`STY-167` (assignment writes, done)**:
  bodyless `PUT`/`DELETE …/roadmaps/{roadmapId}/assignments/{personId}` (`200 { status: "ok" }`,
  `409 assignment.not_eligible`, `roadmaps FOR SHARE` retirement guard, convergent no-ops
  including Product Lead self-`DELETE`, shared post-lock caller check, and `STY-166`
  scratch cleanup on unassign).

_Post-parity `EPC-026` drafting and snapshot stories opened (2026-12-12):_

- **Private edits** (`STY-183` D2–D10): `STY-220` guards PUT and DELETE
  by version and keeps the parity Save path working. `STY-221` adds GET,
  private pending tags and the shared stored reader. `STY-183` exposes
  caller-only `hasScratch` across roadmap responses and in the editor cache.
- **Snapshot reads** (`STY-184` D2–D12): `STY-222` replaces flat `published`
  with `latestSnapshot`, `publication` and `hasUnpublishedChanges`. `STY-223`
  pages all saves or distinct published versions. `STY-184` previews one
  snapshot using current lists and shares v2 validation with the public read.
- **Notes and publication** (`STY-185` D2–D10): `STY-224` handles notes on
  both Save routes and their redaction scope. `STY-185` adds notes and
  required bodies to Publish and Unpublish, validates every publish path
  and pins the reviewed snapshot with a publication precondition.
- **Deferred `Placeholder`s**:
  [STY-190](STY-190-restore-shared-draft-to-a-previous-snapshot.md) (forward
  `POST …/restore` across snapshot schema versions, flagging retired list entries and
  remapping live item-ID collisions per `ADR-015` _STY-147 amendments_),
  [STY-193](STY-193-discard-shared-draft-back-to-published-version.md) (`POST …/discard`
  shared draft back to published version) and
  [STY-194](STY-194-scratch-expiry-scheduled-job-and-editor-warning.md) (30-day scratch
  expiry scheduled CLI job and 23-day warning).

_Post-parity `EPC-026` Tenant Admin category and organisation stories opened (2026-12-18; `STY-272` and `STY-273` split by size 2026-12-24; all `Proposed`):_

- **`STY-272` (bilingual organisation short names and abbreviations; `Proposed`)**: split from
  `DEF-065`, which adds the immutable `organisations.key` first. Replaces `code` with an
  optional bilingual `abbreviation` (`en`/`cy` displayed uniqueness) and makes `short_name`
  bilingual across the database, API, editor and public site, ahead of `CHO-134`.
- **`STY-273` (paired Welsh family names, family usage & shared list helpers; `Proposed`)**:
  split from `STY-242`. Paired bilingual `name: { base: { en, cy }, value: { en, cy } }` on
  `PATCH /families` (replacing flat `nameEn`), `GET /families/{id}/usage` (drafts and pinned
  active publications) and the shared generic `ListFieldChange[T]` conflict and usage helpers.
- **`STY-242` (category writes; `Proposed`)**: Admin-only `POST`/`PATCH /categories`
  (paired bilingual `name` per D9 and shared accent-folding key derivation per D7) and
  `GET /categories/{id}/usage` (D6/D8) on `STY-273`'s helpers, guarded by `lists:edit`,
  `FOR SHARE` `hold_caller_membership`, `CHO-080`, `CHO-134` (`schema_version = 4`
  snapshots) and `CHO-082` (`200` cap).
- **`STY-243` (organisation writes, after `STY-272`; `Proposed`)**: Admin-only
  `POST`/`PATCH /organisations` (deriving immutable `organisations.key` per `STY-243` D8 /
  `STY-242` D7, paired bilingual `name`, `shortName` and optional `abbreviation` with
  `COLLAPSED_TEXT` + `VISIBLE_TEXT` per D9, `StrictBool` `national`, `STY-272`'s `en`/`cy`
  displayed uniqueness with `params.language`, per-field conflicts, `CHO-082`'s `200` cap
  and `hold_caller_membership` guard) and `GET /organisations/{id}/usage` (draft and
  pinned-publication roadmaps and aggregate item counts, D10).
- **`STY-244` (category & organisation retire/reinstate; `Proposed`)**: bodyless Admin-only
  `POST …/retire` and `…/reinstate` for categories and organisations (keeping names, keys
  and displayed abbreviations reserved, proving concurrent roadmap-save locking without
  deadlock), plus `?includeRetired=true` (`tenant_member()`, default `false`) and
  `retiredAt: datetime | null` on `RoadmapCategoryResponse`/`RoadmapOrganisationResponse`
  (D7–D8) so existing items, private scratches and conflict review keep showing retired
  entries and Admins can reinstate them.

_Post-parity `EPC-026` tenant-wide tags story opened (2026-12-19, `Proposed`):_

- **`STY-252` (tenant tags read API; `Proposed`)**: `tenant_member()`-gated `GET /tags`
  returning active tags referenced by at least one item on a non-retired shared draft as
  `RoadmapTagResponse { id, name }`, ordered by distinct non-retired roadmap count
  descending then `lower(btrim(name_en)), id`, active-only with no query parameters
  (ordinary API growth bounded by `CHO-082`'s `10,000`-tag ceiling), so `EPC-027`'s
  `STY-253` suggests widely shared tags across all roadmaps in the organisation and lays
  groundwork for future tenant-wide tag search (`IDA-010`).

_Reserved for later `EPC-026` stories:_

- Deleting scratches when a roadmap is retired (reusing `STY-166`'s
  `roadmaps_scratch_definer`).
- Tag rename, family and tag retire/reinstate (`lists:edit`), and roadmap retire/reinstate
  (`POST /retire`, `POST /reinstate`, `STY-048`).
- Change-summary history reads (paired with `EPC-027`'s `STY-192` `Placeholder`) and
  batched cross-roadmap `batch_ref` support (paired with `STY-195` `Placeholder`).
- Audited `content:redact` procedure (`roadmaps_redaction_definer`; covering
  `change_sets.note` across every change-set kind alongside snapshots, summaries, draft,
  scratch and publication per `STY-185` D7); must land before `EPC-028` production
  cut-over unless the owner accepts the manual procedure — a `'migration'` change set for
  snapshots and an owner-level database fix for `change_sets.note` (`ADR-015` _STY-184_
  and _STY-224 amendments_).

## Shared assumptions and contracts

Inherits the API conventions from
[EPC-022](../_archive/EPC-022-monorepo-and-backend-foundation/README.md) and the tenancy,
authorisation and error-envelope contracts of
[EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md).

- **`Last updated` date contract** (`CHO-005` D1, `ADR-015` _CHO-005 amendments_):
  `last_updated` stays a timezone-less calendar `date` (`YYYY-MM-DD`, no UTC conversion);
  roadmap write validation bounds future dates to
  `date <= (datetime.now(UTC) + timedelta(hours=14)).date()`.

## Stories

| ID                                                                                                                                                        | Story                                                                                       | Area                                                                      | Depends on                                                                               | State |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ----- |
| [STY-115](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-115-tenant-families-and-categories-schema-lists-change-sets-and-seeder.md)             | Tenant families and categories schema, lists change sets and deterministic seeder           | API                                                                       | `STY-103`, `STY-093`                                                                     | ✅    |
| [STY-116](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-116-roadmaps-schema-roadmap-change-sets-seeder-and-roadmaps-list-api.md)               | Roadmaps schema, roadmap change sets, seeded roadmaps and roadmaps list API                 | API                                                                       | `STY-115`, `STY-105`, `STY-106`                                                          | ✅    |
| [STY-127](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-127-snapshots-create-kind-roadmap-assignments-and-seeder.md)                           | Immutable snapshots, roadmap creation kind, roadmap assignments schema and seeded data      | API                                                                       | `STY-115`, `STY-116`                                                                     | ✅    |
| [STY-128](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-128-families-categories-and-create-roadmap-api.md)                                     | Tenant families and categories read API and roadmap creation API                            | API + Infrastructure                                                      | `STY-127`                                                                                | ✅    |
| [STY-130](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-130-organisations-and-tags-schema-lists-snapshot-v2-and-seeder.md)                     | Tenant organisations and tags schema, lists snapshot v2 and deterministic seeder            | API                                                                       | `STY-127`                                                                                | ✅    |
| [STY-131](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-131-tenant-organisations-read-api.md)                                                  | Tenant organisations read API                                                               | API                                                                       | `STY-130`, `STY-128`                                                                     | ✅    |
| [STY-132](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-132-tenant-family-create-and-update-api.md)                                            | Tenant family create and update API                                                         | API + Infrastructure                                                      | `STY-130`, `STY-131`, `STY-128`                                                          | ✅    |
| [STY-135](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-135-roadmap-items-item-tags-and-item-organisations-schema-triggers-and-snapshot-v2.md) | Roadmap items, item tags and item organisations schema, triggers and roadmap snapshot v2    | API                                                                       | `STY-130`                                                                                | ✅    |
| [STY-136](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-136-deterministic-roadmap-item-seed-factories-and-seeded-items.md)                     | Deterministic roadmap item seed factories and seeded items                                  | API                                                                       | `STY-135`                                                                                | ✅    |
| [STY-137](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-137-roadmap-items-read-api-shared-edit-check-and-capability-hints.md)                  | Roadmap items read API, shared edit-right check and caller capability hints                 | API                                                                       | `STY-136`, `STY-131`                                                                     | ✅    |
| [STY-140](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-140-publications-schema-publish-unpublish-routines-seeder-and-read-switch.md)          | Publications schema, publish and unpublish routines, seeder and read switch                 | API                                                                       | `STY-135`                                                                                | ✅    |
| [STY-141](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-141-publish-and-unpublish-roadmap-api.md)                                              | Publish and unpublish roadmap API                                                           | API + Infrastructure                                                      | `STY-140`, `STY-137`                                                                     | ✅    |
| [STY-143](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-143-roadmap-scratches-schema-owner-rls-and-put-scratch-api.md)                         | Roadmap scratches schema, bounds and owner-only forced RLS                                  | API                                                                       | `STY-135`                                                                                | ✅    |
| [STY-153](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-153-put-roadmap-scratch-upsert-api.md)                                                 | PUT roadmap scratch upsert API, bounded wire model and authz                                | API + Infrastructure                                                      | `STY-143`, `STY-137`                                                                     | ✅    |
| [STY-144](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-144-tenant-tags-match-or-create-api.md)                                                | Tenant tags match-or-create API                                                             | API + Infrastructure                                                      | `STY-130`, `STY-128`                                                                     | ✅    |
| [STY-145](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-145-pure-three-way-merge-engine-fields-sets-and-removals.md)                           | Pure three-way merge engine for fields, sets, removals and missing items                    | API                                                                       | `STY-153`                                                                                | ✅    |
| [STY-146](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-146-pure-three-way-merge-engine-placement-orders-moves-and-new-items.md)               | Pure three-way merge engine for placement orders, moves and new-item positions              | API                                                                       | `STY-145`                                                                                | ✅    |
| [STY-147](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-147-scratch-backed-save-api-conflict-contract-and-merge-proofs.md)                     | Transactional roadmap save service, TM-40 item-ID guard and PostgreSQL merge proofs         | API                                                                       | `STY-153`, `STY-144`, `STY-146`                                                          | ✅    |
| [STY-154](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-154-post-roadmap-save-route-conflict-contract-and-authz.md)                            | POST roadmap save HTTP route, conflict wire contract, OpenAPI and authz                     | API + Infrastructure                                                      | `STY-147`                                                                                | ✅    |
| [STY-148](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-148-atomic-save-and-publish-and-republish-if-published-api.md)                         | Atomic save-and-publish and republish-if-published API                                      | API + Infrastructure                                                      | `STY-141`, `STY-154`                                                                     | ✅    |
| [STY-166](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-166-cross-person-scratch-deletion-and-access-change-race-guard.md)                     | Delete scratches only where edit access has ended                                           | API                                                                       | STY-127, STY-143, STY-153                                                                | ✅    |
| [STY-175](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-175-guard-roadmap-writes-against-access-changes.md)                                    | Guard roadmap writes against concurrent access changes                                      | API                                                                       | STY-166                                                                                  | ✅    |
| [STY-177](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-177-roadmap-assignments-and-candidates-read.md)                                        | Read roadmap assignments and eligible leads                                                 | API + Infrastructure                                                      | STY-127, STY-137                                                                         | ✅    |
| [STY-167](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-167-roadmap-assignments-api.md)                                                        | Assign and unassign roadmap leads                                                           | API + Infrastructure                                                      | STY-110, STY-166, STY-175, STY-177                                                       | ✅    |
| [STY-220](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-220-guard-private-scratch-writes-and-discard.md)                                       | Guard private scratch writes and discard against stale versions                             | API + Infrastructure                                                      | STY-143, STY-153, STY-175                                                                | ✅    |
| [STY-221](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-221-read-and-round-trip-private-scratch.md)                                            | Read private edits with their original bases and pending tags                               | API + Infrastructure                                                      | STY-220                                                                                  | ✅    |
| [STY-183](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-183-private-server-scratch-read-discard-version-guard-and-presence-api.md)             | Show the caller's private scratch presence on roadmap reads                                 | API + Domain + Infrastructure                                             | STY-221                                                                                  | ✅    |
| [STY-222](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-222-show-roadmap-draft-and-publication-status.md)                                      | Distinguish the latest draft from the published snapshot                                    | API + Infrastructure                                                      | STY-137, STY-140, STY-141                                                                | ✅    |
| [STY-223](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-223-list-roadmap-snapshots-and-published-versions.md)                                  | List all saved snapshots or distinct published versions                                     | API + Infrastructure                                                      | STY-222                                                                                  | ✅    |
| [STY-184](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-184-roadmap-publication-status-snapshot-list-and-single-snapshot-read-api.md)          | Preview a single saved roadmap snapshot through the API                                     | API + Infrastructure                                                      | STY-223                                                                                  | ✅    |
| [STY-224](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-224-accept-notes-on-roadmap-saves.md)                                                  | Attach an optional note to a shared draft save                                              | API + Infrastructure + Docs                                               | STY-148, STY-154, STY-175, STY-223                                                       | ✅    |
| [STY-185](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-185-snapshot-pinned-publishing-and-optional-save-notes-api.md)                         | Pin the reviewed snapshot when publishing a roadmap                                         | API + Infrastructure + Docs                                               | STY-141, STY-148, STY-154, STY-175, STY-184, STY-224                                     | ✅    |
| [STY-190](STY-190-restore-shared-draft-to-a-previous-snapshot.md)                                                                                         | Restore or revert the working shared draft to a previous snapshot (`Placeholder`)           | API + Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E        | STY-184, STY-185                                                                         |       |
| [STY-193](STY-193-discard-shared-draft-back-to-published-version.md)                                                                                      | Discard shared draft back to the published version (`Placeholder`)                          | API + Infrastructure + Features/UI + i18n (en + cy) + E2E                 | STY-184                                                                                  |       |
| [STY-194](STY-194-scratch-expiry-scheduled-job-and-editor-warning.md)                                                                                     | Scratch expiry scheduled job (30 days) and 23-day editor warning (`Placeholder`)            | API + Features/UI + CI/CD + i18n (en + cy)                                | STY-166, STY-183, STY-186                                                                |       |
| [STY-242](STY-242-tenant-category-create-and-update-api.md)                                                                                               | Tenant category create and update API (`Proposed`)                                          | API + Infrastructure                                                      | CHO-101, CHO-080, CHO-134, CHO-082, STY-273, STY-128, STY-157, STY-175                   |       |
| [STY-243](STY-243-tenant-organisation-create-and-update-api.md)                                                                                           | Tenant organisation create and update API (`Proposed`)                                      | API + Infrastructure                                                      | DEF-065, STY-272, CHO-101, CHO-080, CHO-134, CHO-082, STY-242, STY-273, STY-131, STY-175 |       |
| [STY-244](STY-244-tenant-category-and-organisation-retire-reinstate-api.md)                                                                               | Tenant category and organisation retire, reinstate and retired-entry read API (`Proposed`)  | API + Infrastructure                                                      | DEF-065, STY-272, CHO-101, CHO-134, CHO-082, STY-242, STY-243                            |       |
| [STY-252](STY-252-tenant-tags-read-api.md)                                                                                                                | Tenant tags read API (`Proposed`)                                                           | API + Infrastructure                                                      | STY-144, CHO-082                                                                         |       |
| [STY-272](STY-272-organisations-carry-bilingual-short-names-and-abbreviations.md)                                                                         | Organisations carry bilingual short names and optional bilingual abbreviations (`Proposed`) | API + Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs | DEF-065                                                                                  |       |
| [STY-273](STY-273-family-usage-read-and-paired-welsh-family-names-api.md)                                                                                 | Paired Welsh family names and family usage API (`Proposed`)                                 | API + Infrastructure                                                      | CHO-101, CHO-080, STY-132                                                                |       |

Follow-up chores:

- [CHO-074](../chores/CHO-074-drop-interim-roadmaps-published-column.md) (drop interim
  `roadmaps.published` in a release after `STY-140` deploys).
- [CHO-076](../_archive/chores/CHO-076-bound-remaining-text-columns-in-postgresql.md) (bound
  all 35 pre-existing non-list `text` columns in PostgreSQL and clear `STY-130`'s legacy
  allow-list; ✅ Done).
- [CHO-077](../_archive/chores/CHO-077-collapse-internal-whitespace-on-family-and-list-names.md)
  (collapse runs of internal whitespace on `families` and list names to align with
  `STY-144` tags; ✅ Done).
- [CHO-080](../chores/CHO-080-tenant-list-names-hold-no-invisible-characters.md)
  (refuse remaining `Cc`, non-emoji `Cf` and names lacking an `L`/`N`/`P`/`S` code point
  across all four lists via shared `wire.VISIBLE_TEXT` while allowing RGI emojis, with
  editor checks and non-blocking importer warnings; `Proposed`).
- [CHO-082](../chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md)
  (cap all four tenant lists — `10,000` tags and `200` each for families, categories and
  organisations — counting active and retired entries under the `'lists'` lock after
  `CHO-134`, with per-list `409` codes, typed editor outcomes, support-recourse copy and
  non-blocking importer warnings; `Proposed`, hard-depends on `CHO-134`).
- [CHO-101](../chores/CHO-101-guard-lists-writes-against-concurrent-access-changes.md)
  (reuse `STY-175`'s `memberships` `FOR SHARE` helper on `'lists'` write routes;
  `Proposed`, depends on `STY-175`).
- [CHO-111](../chores/CHO-111-remove-unused-republish-if-published-from-save-api.md)
  (remove unused `republishIfPublished` and `PublishMode.IF_PUBLISHED` from `POST …/save`
  in a release after `STY-187` deploys; `Proposed`, depends on `STY-187`).
- [CHO-134](../chores/CHO-134-keep-tag-history-in-change-summaries-not-lists-snapshots.md)
  (move `tags` out of `'lists'` snapshots to `schema_version = 4` freezing `STY-272`'s
  final organisation shape once, skipping snapshots on tag-only/empty writes via
  `change_summaries` (`entity_type <> 'tag'`), revoking `roadmaps_history_definer`'s
  `tags` `SELECT`/policy, and recording the v4-only `ADR-015` amendment after `STY-272`
  and ahead of `CHO-082`; `Proposed`, hard-depends on `STY-272`).
- [CHO-141](../chores/CHO-141-enforce-welsh-displayed-name-uniqueness-across-tenant-lists.md)
  (enforce Welsh displayed-name uniqueness `coalesce(name_cy, name_en)` across tenant
  lists to match English name uniqueness and `STY-272`'s abbreviation rule; `Needs
grilling`).

## Sequencing

`STY-115` and `STY-116` depend only on already-delivered `EPC-024` prerequisites
(`STY-093`, `STY-103`, `STY-105`, `STY-106`), with `STY-115` landing `families` and
`categories` before `STY-116` adds `roadmaps` with composite tenant foreign keys and
`GET /api/v1/tenants/{tenantSlug}/roadmaps`. Under the bound confirmed in `ADR-015`
(_STY-115 and STY-116 amendments_, 2026-11-30), `STY-127` lands `snapshots`, commit-built
`'lists'` and `'roadmap'` snapshots, the `'create'` kind and `roadmap_assignments` before
`STY-128` adds `GET /families`, `GET /categories` and `POST /roadmaps` (and before any
other list/roadmap write route or Sheets import). `STY-130` (`organisations` and `tags` schema, list DB length bounds and standing
unbounded-`text` guard) precedes `STY-131` (`GET /organisations`), `STY-132`
(`POST`/`PATCH /families`, hard-dependent on `STY-130` for `families.name_*` bounds and
`'lists'` snapshot v2), `STY-144` (`POST /tags`), `CHO-076` (bounding the 35 pre-existing
non-list `text` columns and clearing the guard's temporary allow-list), and `STY-135`
(`roadmap_items`, `item_tags`, `item_organisations` and v2 roadmap snapshots) so composite
tenant foreign keys land in one pass; `STY-135` precedes `STY-136` (item seeding) and
`STY-140` (`publications`, freezing `roadmaps.published`, with `CHO-074` dropping the
column in a later release). `STY-137` establishes the shared roadmap edit-right check
reused by `STY-141` (`publish`/`unpublish`), `STY-153` (`PUT /scratch`) and
`STY-147`/`STY-154`/`STY-148` (`save` and `save-and-publish`); `CHO-077` (collapsing internal
whitespace on `families` and list names, reusing `STY-144`'s normaliser) followed the
parity editing and copy stories (`CHO-077` D1). `STY-166` supplies deletion routines for
`STY-175`’s write-race proofs. `CHO-101` reuses the resulting guard. `STY-111` and
`STY-167` both need `STY-175` and `STY-110`’s caller check, not each other.
`STY-177` provides the assignment read and eligibility rule before `STY-167`.

For drafting, deliver `STY-220` → `STY-221` → `STY-183` first. Prefer that
order before `STY-222` because presence and status both change `RoadmapResponse`.
`STY-222` → `STY-223` supplies the history metadata needed by `STY-184`
and the list proof for `STY-224`. Prefer `STY-184` before `STY-224`.
`STY-185` requires both: change the publish contract and its editor caller
together. Keep generated contracts, client mappings and full-stack journeys
working at every step.

`CHO-111`
removes `republishIfPublished` and `PublishMode.IF_PUBLISHED` in a release after
`EPC-027`'s `STY-187` deploys. Follow-on `Placeholder`s `STY-190` (restore to draft), `STY-193` (discard shared draft)
and `STY-194` (scratch expiry) follow the core drafting and publishing stories.
For Tenant Admin category and organisation endpoints, sequence `CHO-101` → `CHO-080` →
[DEF-065](../defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)
→ `STY-272` → `CHO-134` → `CHO-082` → `STY-273` ahead of `STY-242` and `STY-243` so all list writes share the
`FOR SHARE` membership guard, `CHO-080`'s `wire.VISIBLE_TEXT` rule, `DEF-065`'s immutable
`organisations.key`, `STY-272`'s optional bilingual `abbreviation` and bilingual `short_name` (frozen
once in `CHO-134`'s `schema_version = 4` snapshots with tag history in `change_summaries`)
and `CHO-082`'s list caps (`10,000` tags; `200` each for families, categories and
organisations). `STY-273` pairs family names and supplies the generic `ListFieldChange[T]` and
usage-query helpers `STY-242` and `STY-243` reuse (it needs only `CHO-101` and `CHO-080`, so
following `CHO-082` is a preferred order); `STY-243` also follows `STY-242` for its key-derivation helper. `STY-244` (category and organisation
retire/reinstate and retired-entry reads) follows both `STY-242` and `STY-243`, and
`STY-252` (`GET /tags`, whose sole outstanding hard dependency is `CHO-082`, active-only) exposes active
draft-referenced tenant tags ordered by distinct non-retired roadmap count then name for
`EPC-027`'s `STY-253`.
Remaining `EPC-026` stories follow
[EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) and
[EPC-025](../EPC-025-tenant-members-and-invitations/README.md) unless explicitly sequenced
ahead, landing incrementally alongside
[EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) as each API capability
replaces its editor stub.

## Out of scope

- Editor UI and `ApiRoadmapRepository` wiring:
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) (except minimal
  `ApiRoadmapRepository` mapping and call-site updates in `STY-183`–`STY-185` and `STY-220`–`STY-224` to keep
  contract and full-stack E2E suites green; multi-layer `Placeholder`s `STY-190`,
  `STY-193` and `STY-194` split into separate `EPC-026` API and `EPC-027` editor stories
  when promoted).
- Public read endpoints (no auth, open CORS), Sheets import and switch-over:
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md).
- Hosting, Cloud SQL and Cloud Scheduler provisioning:
  [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md).

## Defects

| ID                                                                                             | Defect                                               | Status |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------ |
| [DEF-045](../_archive/defects/DEF-045-most-check-constraints-carry-their-prefix-twice.md)      | Most CHECK constraints carry their prefix twice      | Done   |
| [DEF-053](../_archive/defects/DEF-053-a-publication-can-start-before-the-one-it-supersedes.md) | A publication can start before the one it supersedes | Done   |

## Related

- [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md)
- [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md),
  [EPC-025](../EPC-025-tenant-members-and-invitations/README.md),
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md),
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)
- [CHO-005](../_archive/chores/CHO-005-send-last-updated-to-the-api-in-utc.md)
- [STY-048](../EPC-011-adding-roadmaps-and-items/STY-048-remove-a-roadmap.md)
- [Shared lists administration UX analysis](../../analysis/shared-lists-ux-analysis.md)
