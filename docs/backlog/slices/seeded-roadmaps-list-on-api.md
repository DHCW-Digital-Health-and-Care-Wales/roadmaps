# Seeded roadmaps list on the API

- **Goal**: A logged-in editor user in API mode sees their tenant's seeded roadmaps grouped
  by family on `/$tenantSlug/`, loaded from PostgreSQL through the API.
- **Status**: Needs grilling — stories to add below await grilling in their epics.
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

| Step | Epic                                                              | Story  | Scope to cover when grilled                                                                                                                                                                                                                                     |
| ---- | ----------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | To add | Tenant list tables (`families`, `categories` — and optionally `tags`, `organisations`), forced RLS, `lists` change-set commit/triggers, and deterministic seeder factories                                                                                      |
| 2    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | To add | `roadmaps` table with list FKs, forced RLS, `roadmap` change-set commit/triggers, seeded roadmaps per tenant, `GET /api/v1/tenants/{tenantSlug}/roadmaps` (`tenant_member()`), OpenAPI + `@roadmaps/api-types`                                                  |
| 3    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | To add | Pass `http` and `tenantSlug` into `ApiRoadmapRepository`, wire `listRoadmaps` against the generated `zod/mini` schema, leave all other methods stubbed, and replace the roadmaps-list row of the full-stack `not-available` spec with a seeded-roadmaps journey |

## Bypassed by this slice

- **Epic-order bypass (proposed — awaits owner acceptance when grilling this slice)**:
  skips remaining `EPC-024` work
  ([STY-104](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md),
  [CHO-049](../chores/CHO-049-every-routes-database-wait-has-a-deadline.md)) and all of
  [EPC-025](../EPC-025-tenant-members-and-invitations/README.md) (`STY-110`–`STY-114`,
  `STY-094`) ahead of `EPC-026` and `EPC-027`'s stated epic sequencing. None are
  technical prerequisites — the seeder already provides tenants, shipped roles and
  signed-in `local_mock` personas.
- **Later `EPC-026` / `EPC-027` work**: roadmap items, detail page, Families page,
  creating/editing/publishing roadmaps, private scratch and shared drafts, assignments,
  history/restore and Viewer read-only UI remain stubbed (`not-implemented`) or deferred.

## Points to settle when grilling

- Epic-order bypass: confirm owner acceptance of bypassing remaining `EPC-024` items and
  `EPC-025` for this slice (recorded in `## Bypassed by this slice` once accepted).
- Step 1: whether to create only `families` and `categories` (the `roadmaps` FKs) or all
  four tenant lists (and whether to add their `GET` routes in the same story).
- Step 3: how `tenantSlug` crosses into `ApiRoadmapRepository` alongside Sheets mode, and
  whether "Add a roadmap" stays visible (hitting the stub error) or is hidden/disabled in
  API mode until creation lands.
