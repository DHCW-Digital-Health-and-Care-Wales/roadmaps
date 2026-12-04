# EPC-026: Roadmaps, lists and versioned API — the full data model behind the API

- **Status**: Needs grilling — `STY-115` and `STY-116` done (2026-12-01); `STY-127` and
  `STY-128` done (2026-12-04); the split and order of the remaining list, item, editing
  and history stories wait on the owner (Owner decisions waiting)
- **Progress**: 4 of 4 terminal; next selectable: none until the remaining stories are
  grilled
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

- Story split and delivery order for remaining `EPC-026` scope beyond `STY-127`–`STY-128`
  (`tags`, `organisations` and list write HTTP routes; `publications` replacing `STY-116`'s
  interim `roadmaps.published` column; items and co-lead assignment endpoints;
  scratch/draft/save/publish; history/restore/retire/redaction)
- Exact payload shapes and conflict-response contract for three-way merges (ADR-015 Option 25)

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

_Candidate scope for the remaining stories to be grilled (`STY-115`, `STY-116`, `STY-127`
and `STY-128` cover `families`, `categories`, `roadmaps`, `snapshots`, `roadmap_assignments`,
`'lists'`/`'roadmap'`/`'access'` change sets and snapshots, seeding, and `GET /families`,
`GET /categories`, `GET /roadmaps` and `POST /roadmaps`):_

1. **Tenant lists schema and API**: families, categories, tags and organisations (bilingual
   names, colours, national flag, retire/reinstate, reserved names, `lists:edit` and
   `tags:edit` policies, list-scope change sets and snapshots, seeder factories).
2. **Roadmaps, items and assignments schema and read API**: normalised roadmaps, items,
   item-tag and item-organisation join tables, assignments (`assignments:manage` and
   co-lead rules from ADR-019), current published/draft read endpoints, retired roadmaps
   visibility, seeder factories.
3. **Private scratch, shared draft, save and publish API**: per-person JSONB scratch
   (owner-only RLS, optimistic version check), three-way field merge and placement order
   versions, save, "save and publish" (two change sets in one transaction), publish,
   unpublish, discard draft, retire/reinstate roadmap, idempotency keys, commit-built
   snapshots and change summaries, plus ADR-015's full database enforcement proofs.
4. **History, restore, redaction and scratch expiry**: reading change sets and snapshots
   (with list names resolved at the snapshot's list revision), restoring past snapshots
   across schema versions (flagging retired list entries), audited `content:redact`
   procedure, and the scratch-expiry scheduled CLI job (30 days, warned at 23).

## Shared assumptions and contracts

Inherits the API conventions from
[EPC-022](../_archive/EPC-022-monorepo-and-backend-foundation/README.md) and the tenancy,
authorisation and error-envelope contracts of
[EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md).

- **`Last updated` date contract** (`CHO-005` D1, `ADR-015` _CHO-005 amendments_):
  `last_updated` stays a timezone-less calendar `date` (`YYYY-MM-DD`, no UTC conversion);
  roadmap write validation bounds future dates to
  `date <= (datetime.now(UTC) + timedelta(hours=14)).date()`.

## Stories

| ID                                                                                                                                            | Story                                                                                  | Area                 | Depends on                      | State |
| --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------- | ------------------------------- | ----- |
| [STY-115](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-115-tenant-families-and-categories-schema-lists-change-sets-and-seeder.md) | Tenant families and categories schema, lists change sets and deterministic seeder      | API                  | `STY-103`, `STY-093`            | ✅    |
| [STY-116](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-116-roadmaps-schema-roadmap-change-sets-seeder-and-roadmaps-list-api.md)   | Roadmaps schema, roadmap change sets, seeded roadmaps and roadmaps list API            | API                  | `STY-115`, `STY-105`, `STY-106` | ✅    |
| [STY-127](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-127-snapshots-create-kind-roadmap-assignments-and-seeder.md)               | Immutable snapshots, roadmap creation kind, roadmap assignments schema and seeded data | API                  | `STY-115`, `STY-116`            | ✅    |
| [STY-128](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-128-families-categories-and-create-roadmap-api.md)                         | Tenant families and categories read API and roadmap creation API                       | API + Infrastructure | `STY-127`                       | ✅    |

## Sequencing

`STY-115` and `STY-116` depend only on already-delivered `EPC-024` prerequisites
(`STY-093`, `STY-103`, `STY-105`, `STY-106`), with `STY-115` landing `families` and
`categories` before `STY-116` adds `roadmaps` with composite tenant foreign keys and
`GET /api/v1/tenants/{tenantSlug}/roadmaps`. Under the bound confirmed in `ADR-015`
(_STY-115 and STY-116 amendments_, 2026-11-30), `STY-127` lands `snapshots`, commit-built
`'lists'` and `'roadmap'` snapshots, the `'create'` kind and `roadmap_assignments` before
`STY-128` adds `GET /families`, `GET /categories` and `POST /roadmaps` (and before any
other list/roadmap write route or Sheets import). Remaining `EPC-026` stories follow
[EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) and
[EPC-025](../EPC-025-tenant-members-and-invitations/README.md) unless explicitly sequenced
ahead, landing incrementally alongside
[EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) as each API capability
replaces its editor stub.

## Out of scope

- Editor UI and `ApiRoadmapRepository` wiring:
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md).
- Public read endpoints (no auth, open CORS), Sheets import and switch-over:
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md).
- Hosting, Cloud SQL and Cloud Scheduler provisioning:
  [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md).

## Defects

| ID                                                                               | Defect                                          | Status       |
| -------------------------------------------------------------------------------- | ----------------------------------------------- | ------------ |
| [DEF-045](../defects/DEF-045-most-check-constraints-carry-their-prefix-twice.md) | Most CHECK constraints carry their prefix twice | Needs triage |

## Related

- [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md)
- [EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md),
  [EPC-025](../EPC-025-tenant-members-and-invitations/README.md),
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md),
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)
- [CHO-005](../_archive/chores/CHO-005-send-last-updated-to-the-api-in-utc.md)
- [STY-048](../EPC-011-adding-roadmaps-and-items/STY-048-remove-a-roadmap.md)
