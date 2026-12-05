# Families and organisations on the API

- **Goal**: Signed-in members in API mode browse their tenant's families, categories and
  NHS Wales organisations on `/$tenantSlug/families`, and Tenant Admins (`lists:edit`) add,
  rename and recolour families while Product Leads and Viewers see the page read-only.
- **Status**: Needs grilling — path and epic-order bypass agreed with owner (2026-12-05);
  `STY-130`–`STY-134` await grilling
- **Spans**: [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md),
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Binding ADRs**:
  [ADR-002](../../adr/ADR-002-layered-architecture-and-repository-boundary.md),
  [ADR-008](../../adr/ADR-008-internationalisation-english-and-welsh.md),
  [ADR-013](../../adr/ADR-013-families-and-categories-defined-once.md),
  [ADR-014](../../adr/ADR-014-item-placement-and-organisations-are-edited.md),
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
  [ADR-020](../../adr/ADR-020-the-editor-and-the-api-share-one-origin.md)

## Already in place

- Tenancy, sign-in, sessions, `PolicyAPIRoute`, deterministic seeder and `/$tenantSlug/`
  shell ([EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md))
- `families`, `categories`, `roadmaps`, `snapshots`, `roadmap_assignments`, `GET /families`,
  `GET /categories`, `GET /roadmaps`, `POST /roadmaps`, and tenant-scoped `WriteHoldStore`
  and `PendingChangesStore`
  ([STY-115](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-115-tenant-families-and-categories-schema-lists-change-sets-and-seeder.md)–[STY-117](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-117-editor-api-roadmaps-list-wiring-and-full-stack-journey.md),
  [STY-127](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-127-snapshots-create-kind-roadmap-assignments-and-seeder.md)–[STY-129](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-129-editor-api-add-roadmap-wiring-store-scoping-and-e2e.md))

## Path

Land both remaining list tables (`organisations` and `tags`) in one migration so the
`'lists'` snapshot only bumps once to `schema_version = 2`, expose `GET /organisations`
(omitting `GET /tags` from parity), separate family writes (`POST`/`PATCH /families`) from
reads, and split the editor wiring into read-only `/families` gating then Admin write wiring.
API stories follow
[EPC-024's](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) and
[EPC-026's delivery notes](../EPC-026-roadmaps-lists-and-versioned-api/delivery-notes.md);
editor wiring follows
[EPC-027's delivery notes](../EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md)
and [Replacing Google Sheets](../../operations/replacing-google-sheets.md).

| Step | Epic                                                              | Story                                                                                                                               | Summary                                                                                                  |
| ---- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 1    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-130](../EPC-026-roadmaps-lists-and-versioned-api/STY-130-organisations-and-tags-schema-lists-snapshot-v2-and-seeder.md)        | `organisations` and `tags` schema, forced RLS, `'lists'` snapshot v2 and deterministic seed factories    |
| 2    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-131](../EPC-026-roadmaps-lists-and-versioned-api/STY-131-tenant-organisations-read-api.md)                                     | `GET /api/v1/tenants/{tenantSlug}/organisations` (`tenant_member()`) and OpenAPI                         |
| 3    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-132](../EPC-026-roadmaps-lists-and-versioned-api/STY-132-tenant-family-create-and-update-api.md)                               | `POST /families` and `PATCH /families/{familyId}` (`lists:edit`, per-field conflicts, `Idempotency-Key`) |
| 4    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-133](../EPC-027-editor-roadmap-editing-on-the-api/STY-133-editor-api-organisations-read-admin-only-families-gating-and-e2e.md) | Wire `listOrganisations`, gate Families page controls on `lists:edit` and add read-only E2E              |
| 5    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-134](../EPC-027-editor-roadmap-editing-on-the-api/STY-134-editor-api-family-add-change-wiring-tenant-holds-and-admin-e2e.md)   | Wire `addFamily` and `changeFamily`, tenant-scope family write holds and add Admin E2E                   |

## Bypassed by this slice

- **Epic-order bypass (accepted by owner, 2026-12-05, parity planning)**: skips remaining
  `EPC-024` work
  ([STY-104](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md))
  and all of [EPC-025](../EPC-025-tenant-members-and-invitations/README.md) (`STY-094`,
  `STY-110`–`STY-114`) ahead of `EPC-026` and `EPC-027`'s stated epic sequencing. None are
  technical prerequisites because the seeder already supplies tenants, shipped roles and
  `local_mock` personas.
- **Later `EPC-026` / `EPC-027` work**: creating or editing categories and organisations,
  retiring or reinstating any list entry, renaming tags, and `GET /tags` remain beyond
  Sheets-mode parity. (`STY-132` and `STY-134` block nothing in the roadmap-items,
  publications or editing slices and may slide later if needed.)

## Points to settle when grilling

- Column length bounds, folded-code/folded-name uniqueness constraints, minimal
  `roadmaps_app` grants (including whether column-scoped `UPDATE` is needed for `STY-147`'s
  `FOR SHARE` row locks) and exact seeded NHS Wales organisation and tag fixtures
  (`STY-130`).
- Exact `409` conflict envelope and `ErrorCode` names for `PATCH /families/{familyId}`
  (`STY-132`), and read-only affordances on `FamiliesPage` for Product Leads and Viewers
  (`STY-133`).
