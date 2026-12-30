# EPC-026: Roadmaps, lists and versioned API — the full data model behind the API

- **Status**: Active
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

- Story split and order for the scope no record holds yet: scratch deletion on roadmap
  retirement, tag management, family retire/reinstate, roadmap retire/reinstate, and audited
  redaction. Tag management's design is settled
  ([analysis](../../analysis/tag-management-ux-analysis.md)) and is to have its own epic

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

_Sheets-mode parity backend scope agreed with owner (2026-12-05, after consulting Opus):_

1. **Lists parity (`STY-130`–`STY-132`, `CHO-076`)**: `organisations` and `tags` schema
   under forced RLS, consistent DB `char_length` bounds across all four list tables with
   a standing unbounded-`text` guard (`CHO-076` bounds the 35 pre-existing non-list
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
2026-12-10, `STY-167` proposed 2026-12-11):_

- **`STY-166` (cross-person scratch deletion, D2–D7)**: dedicated
  no-login `roadmaps_scratch_definer` role (ten no-login roles in `bootstrap.sql`,
  `ADR-017` _STY-166 amendments_) with tenant-scoped (`TENANT_POLICY`) paired `SELECT` +
  `DELETE` RLS on `roadmap_scratches` and column-scoped `SELECT` excluding `payload`
  (`ADR-015` _STY-166 amendments_, `docs/analysis/identity-threat-model.md` `TM-55`), two
  state-checked deletion routines (`delete_person_uneditable_scratches` for membership end
  and all role demotions off edit rights in `STY-111`, and `delete_person_roadmap_scratch`
  for unassignment in `STY-167`).
- **`STY-175` (roadmap write guards)**: `role_id`-checked `FOR SHARE` locking on active
  `memberships`/`roadmap_assignments` in all five roadmap edit/publish write paths plus
  `POST /roadmaps` (`CHO-101` guards the `'lists'` writes).
- **`STY-177` (assignment reads)**: tenant-wide active
  assignments read (`GET /api/v1/tenants/{tenantSlug}/roadmap-assignments` in one
  snapshot, leaving `GET /roadmaps` unchanged) returning flat `assignments` and
  required-nullable `assignableMembers` (`roadmaps:edit`, ignoring `disabled_at`).
- **`STY-167` (assignment writes)**:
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
- **Deferred**: `STY-190` (forward `POST …/restore` across snapshot schema versions,
  flagging retired list entries and remapping live item-ID collisions per `ADR-015`
  _STY-147 amendments_), `STY-193` (`POST …/discard` shared draft back to published version)
  and `STY-194` (30-day scratch expiry scheduled CLI job and 23-day warning).

_Post-parity `EPC-026` Tenant Admin category and organisation stories opened (2026-12-18; `STY-272` and `STY-273` split by size 2026-12-24):_

- **`STY-272` (bilingual organisation short names and abbreviations)**: split from
  `DEF-065`, which added the immutable `organisations.key`. Replaced `code` with an
  optional bilingual `abbreviation` (`en`/`cy` displayed uniqueness) and made `short_name`
  bilingual across the database, API, editor and public site, ahead of `CHO-134`.
- **`STY-273` (paired Welsh family names, family usage & shared list helpers)**:
  split from `STY-242`. Paired bilingual `name: { base: { en, cy }, value: { en, cy } }` on
  `PATCH /families` (replacing flat `nameEn`), `GET /families/{id}/usage` (drafts and pinned
  active publications) and the shared generic `ListFieldChange[T]` conflict and usage helpers.
- **`STY-242` (category writes)**: Admin-only `POST`/`PATCH /categories`
  (paired bilingual `name` per D9 and shared accent-folding key derivation per D7) and
  `GET /categories/{id}/usage` (D6/D8) on `STY-273`'s helpers, guarded by `lists:edit`,
  `FOR SHARE` `hold_caller_membership`, `CHO-080`, `CHO-134` (`schema_version = 4`
  snapshots) and `CHO-082` (`200` cap).
- **`STY-243` (organisation writes)**: Admin-only
  `POST`/`PATCH /organisations` (deriving immutable `organisations.key` per `STY-243` D8 /
  `STY-242` D7, paired bilingual `name`, `shortName` and optional `abbreviation` with
  `COLLAPSED_TEXT` + `VISIBLE_TEXT` per D9, `StrictBool` `national`, `STY-272`'s `en`/`cy`
  displayed uniqueness with `params.language`, per-field conflicts, `CHO-082`'s `200` cap
  and `hold_caller_membership` guard) and `GET /organisations/{id}/usage` (draft and
  pinned-publication roadmaps and aggregate item counts, D10).
- **`STY-244` (category & organisation retire/reinstate)**: bodyless Admin-only
  `POST …/retire` and `…/reinstate` for categories and organisations (keeping names, keys
  and displayed abbreviations reserved, proving concurrent roadmap-save locking without
  deadlock), plus `?includeRetired=true` (`tenant_member()`, default `false`) and
  `retiredAt: datetime | null` on `RoadmapCategoryResponse`/`RoadmapOrganisationResponse`
  (D7–D8) so existing items, private scratches and conflict review keep showing retired
  entries and Admins can reinstate them.

_Post-parity `EPC-026` tenant-wide tags story opened (2026-12-19):_

- **`STY-252` (tenant tags read API)**: `tenant_member()`-gated `GET /tags`
  returning active tags referenced by at least one item on a non-retired shared draft as
  `RoadmapTagResponse { id, name }`, ordered by distinct non-retired roadmap count
  descending then `lower(btrim(name_en)), id`, active-only with no query parameters
  (ordinary API growth bounded by `CHO-082`'s `10,000`-tag ceiling), so `EPC-027`'s
  `STY-253` suggests widely shared tags across all roadmaps in the organisation and lays
  groundwork for future tenant-wide tag search (`IDA-010`).

_Reserved for later `EPC-026` stories:_

- Deleting scratches when a roadmap is retired (reusing `STY-166`'s
  `roadmaps_scratch_definer`).
- Family retire/reinstate (`lists:edit`), and roadmap retire/reinstate (`POST /retire`,
  `POST /reinstate`, `STY-048`).
- Until the tag management epic takes them: reading every tag with its usage, tag rename,
  retire/reinstate and combining, and old names that lead to the current tag. The last two
  need an ADR-015 amendment, and no rename ships before old names lead on.
- Batched cross-roadmap `batch_ref` support (paired with `STY-195`). `EPC-032` holds the
  change-summary history reads.
- Audited `content:redact` procedure (`roadmaps_redaction_definer`; covering
  `change_sets.note` across every change-set kind alongside snapshots, summaries, draft,
  scratch and publication per `STY-185` D7); must land before `EPC-028` production
  cut-over unless the owner accepts the manual procedure — a `'migration'` change set for
  snapshots and an owner-level database fix for `change_sets.note` and the
  `change_summaries` of an item or the product details (`ADR-015` _STY-184_,
  _STY-224_, _STY-281_ and _STY-288 amendments_).

## Shared assumptions and contracts

Inherits the API conventions from
[EPC-022](../_archive/EPC-022-monorepo-and-backend-foundation/README.md) and the tenancy,
authorisation and error-envelope contracts of
[EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md).

- **`Last updated` date contract** (`CHO-005` D1, `ADR-015` _CHO-005 amendments_):
  `last_updated` stays a timezone-less calendar `date` (`YYYY-MM-DD`, no UTC conversion);
  roadmap write validation bounds future dates to
  `date <= (datetime.now(UTC) + timedelta(hours=14)).date()`.

## Sequencing

`STY-115` and `STY-116` depend only on `EPC-024` prerequisites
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
`EPC-027`'s `STY-187` deploys. Follow-on stories `STY-190` (restore to draft), `STY-193` (discard shared draft)
and `STY-194` (scratch expiry) follow the core drafting and publishing stories.
For Tenant Admin category and organisation endpoints, sequence `CHO-101` → `CHO-080` →
[DEF-065](../_archive/defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)
→ `STY-272` → `CHO-134` → `CHO-082` → `STY-273` ahead of `STY-242` and `STY-243` so all list writes share the
`FOR SHARE` membership guard, `CHO-080`'s `wire.VISIBLE_TEXT` rule, `DEF-065`'s immutable
`organisations.key`, `STY-272`'s optional bilingual `abbreviation` and bilingual `short_name` (frozen
once in `CHO-134`'s `schema_version = 4` snapshots with tag history in `change_summaries`)
and `CHO-082`'s list caps (`10,000` tags; `200` each for families, categories and
organisations). `STY-273` paired family names and supplies the generic `ListFieldChange[T]` and
usage-query helpers `STY-242` and `STY-243` reuse, and `STY-242` the key-derivation helper `STY-243` reuses. `STY-244` (category and organisation
retire/reinstate and retired-entry reads) follows them, and
`STY-252` (`GET /tags`, active-only) exposes active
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
  contract and full-stack E2E suites green; multi-layer stories `STY-190`,
  `STY-193` and `STY-194` split into separate `EPC-026` API and `EPC-027` editor stories
  when promoted).
- Public read endpoints (no auth, open CORS), Sheets import and switch-over:
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md).
- Hosting, Cloud SQL and Cloud Scheduler provisioning:
  [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md).

## Related

- [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md)
- [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md),
  [EPC-025](../EPC-025-tenant-members-and-invitations/README.md),
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md),
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)
- [CHO-005](../_archive/chores/CHO-005-send-last-updated-to-the-api-in-utc.md)
- `STY-048`
- [Shared lists administration UX analysis](../../analysis/shared-lists-ux-analysis.md)
