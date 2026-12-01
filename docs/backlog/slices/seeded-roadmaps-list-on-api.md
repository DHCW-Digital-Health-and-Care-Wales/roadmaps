# Seeded roadmaps list on the API

- **Goal**: A logged-in editor user in API mode sees their tenant's seeded roadmaps grouped
  by family on `/$tenantSlug/`, loaded from PostgreSQL through the API.
- **Status**: Active — grilled with the owner (2026-11-30); epic-order bypass accepted,
  `STY-115` done and `STY-116`–`STY-117` ready in sequence
- **Spans**: [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md),
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Binding ADRs**:
  [ADR-002](../../adr/ADR-002-layered-architecture-and-repository-boundary.md),
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
  [ADR-020](../../adr/ADR-020-the-editor-and-the-api-share-one-origin.md)

## Already in place

Delivered by [EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) and
[CHO-061](../_archive/chores/CHO-061-ci-runs-the-api-mode-editor-against-the-real-api.md):

- Tenancy, roles, memberships, `change_sets` and forced RLS
  ([STY-103](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-103-tenancy-people-roles-memberships-and-access-history-schema.md)),
  deterministic local seeder
  ([STY-093](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-093-a-deterministic-seeder.md))
- `tenant_member()` route policy and same-origin guard
  ([STY-105](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-105-route-authorisation-policy-tenant-dependency-and-same-origin-guard.md)),
  OIDC sign-in with local mock provider, sessions and `/api/v1/me`
  ([STY-106](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-106-oidc-sign-in-server-side-sessions-local-mock-provider-and-me.md))
- API-mode editor, `createApiHttpClient`, stub `ApiRoadmapRepository`, `/$tenantSlug/`
  shell and full-stack E2E harness
  ([STY-107](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-107-editor-optional-api-mode-reshaped-auth-client-and-stub-roadmap-repository.md),
  [STY-109](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-109-editor-sign-in-session-expiry-tenant-switcher-and-account-page-on-the-api.md))

## Path

Clean `ADR-015` split in sequence — creating the list tables before `roadmaps` so foreign
keys (`family_id`, `category_id`) land in one pass without a retrofit migration. API
stories follow
[EPC-024's delivery notes](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md);
editor wiring follows [Replacing Google Sheets](../../operations/replacing-google-sheets.md).

| Step | Epic                                                              | Story                                                                                                                                         | Summary                                                                                                                                                                                           |
| ---- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-115](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-115-tenant-families-and-categories-schema-lists-change-sets-and-seeder.md) | `families` and `categories` tables (no HTTP routes, no `position` column), forced RLS, `lists` change-set commit/summary triggers (no `snapshots` yet) and deterministic bilingual seed factories |
| 2    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-116](../EPC-026-roadmaps-lists-and-versioned-api/STY-116-roadmaps-schema-roadmap-change-sets-seeder-and-roadmaps-list-api.md)            | `roadmaps` table (list FKs, families-only colour, interim `published` boolean), forced RLS, `roadmap` change-set triggers, bilingual seeded roadmaps, `GET /api/v1/tenants/{tenantSlug}/roadmaps` |
| 3    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-117](../EPC-027-editor-roadmap-editing-on-the-api/STY-117-editor-api-roadmaps-list-wiring-and-full-stack-journey.md)                     | `roadmapRepositoryFor(tenantSlug)` scoping, `ApiRoadmapRepository.listRoadmaps` against generated `zod/mini` schema, `FakeApi` parity and full-stack seeded-roadmaps E2E journey                  |

## Bypassed by this slice

- **Epic-order bypass (accepted by owner, 2026-11-30, grilling R1 #1a)**:
  skips remaining `EPC-024` work
  ([STY-104](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md),
  [CHO-049](../chores/CHO-049-every-routes-database-wait-has-a-deadline.md)) and all of
  [EPC-025](../EPC-025-tenant-members-and-invitations/README.md) (`STY-110`–`STY-114`,
  `STY-094`) ahead of `EPC-026` and `EPC-027`'s stated epic sequencing. None are
  technical prerequisites — the seeder already provides tenants, shipped roles and
  signed-in `local_mock` personas.
- **Later `EPC-026` / `EPC-027` work**: `tags`, `organisations`, HTTP list routes,
  `snapshots` table, `publications` table (replacing `STY-116`'s interim `published`
  boolean), roadmap items, detail page items, Families page, creating/editing/publishing
  roadmaps, private scratch and shared drafts, assignments, history/restore and Viewer
  read-only UI remain stubbed (`not-implemented`) or deferred.
- **Standalone follow-up**:
  [CHO-063](../chores/CHO-063-align-me-membership-name-to-localised-text-object.md) aligns
  `/api/v1/me`'s earlier flat `nameEn`/`nameCy` to `ADR-017`'s settled `{ en, cy }` wire
  shape.
