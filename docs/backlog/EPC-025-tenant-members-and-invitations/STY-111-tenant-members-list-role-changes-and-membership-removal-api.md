# STY-111: Tenant members list, role changes and membership removal API

- **Status**: Proposed — grilled across R1–R2 with Opus (D5–D11); selectable once
  `STY-166` is Done
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-025-tenant-members-and-invitations](README.md)
- **Depends on**: STY-105 (hard, Done), STY-106 (hard, Done), STY-127 (hard, Done),
  STY-166 (hard — cross-person scratch deletion on membership end and on role demotions
  off edit rights; D2, D4)
- **Binding ADRs**: ADR-015 §People, access and permissions, §History, §STY-103, §STY-127
  and STY-128, §STY-166 amendments; ADR-017 §Errors, §The contract with the editor,
  §STY-116, §STY-128, §STY-130 and STY-132 amendments; ADR-019 §The catalogue and the
  shipped roles, §What members and assigned leads may do, §Keeping access current,
  §Enforcement, §STY-111 / STY-167 amendments
- **Suggested model**: Opus — permission-scoped projection, concurrency-safe last-admin
  lock and access change sets
- **Delivered**: _(PR link in merge history)_

## Summary

Adds the tenant member and role management API endpoints: listing the tenant's roles for
`members:manage` pickers, listing active tenant members (returning `personId`,
`displayName` and `role` to every member, plus `management` — emails, last sign-in and
disabled flag — only to `members:manage`, per ADR-019 Option 9), updating a member's role,
and ending a membership. Writes run under the tenant's `'access'` scope lock with a
post-lock caller check, idempotency, the enabled-only last-admin guard (`member.last_admin`),
and atomic cleanup of active roadmap assignments, unexpired pending invitations and
uneditable scratches (`STY-166`). No editor screens yet (`STY-113`).

## Scope

API routes, services and repositories under `apps/api/src/roadmaps_api/`, OpenAPI and
`packages/api-types` regeneration, `api-error.ts` mappings, integration +
role-by-route matrix + cross-tenant sweep + concurrency tests, and updating
`docs/analysis/identity-threat-model.md` (`TM-22`, `TM-45`, `TM-46`, `TM-47` with
delivered test proofs, promoting rows whose controls are complete). No editor screens yet
(`STY-113`).

## Acceptance criteria

### S1: Every member sees member names and roles; only `members:manage` sees emails and last sign-in

**Given** a tenant with Admins, Product Leads and Viewers
**When** a Product Lead or Viewer calls `GET /api/v1/tenants/{tenantSlug}/members`
**Then** the response returns each active member's ID, display name and roles — with no
email address or last sign-in timestamp
**And** when a Tenant Admin holding `members:manage` calls the same endpoint, the
response also includes each member's identity email address(es) and latest sign-in
timestamp (plus last access-review confirmation date once `STY-114` adds it)
**And** non-members receive 404

### S2: Tenant Admins list available roles and update a member's roles as an access change set

**Given** a Tenant Admin holding `members:manage`
**When** they list the tenant's roles and update a member's role(s) (e.g. Viewer →
Product Lead, or Product Lead → Admin)
**Then** the API validates every role belongs to the tenant, writes the change as a
completed access change set under the access scope lock, and the member's permissions
reflect the change on their very next request
**And** a Product Lead or Viewer attempting to change roles receives 403

### S3: Tenant Admins can end a membership, never leaving the tenant with zero Admins

**Given** a Tenant Admin holding `members:manage`
**When** they remove another member (or remove/demote an Admin while at least one other
Admin remains)
**Then** the membership ends immediately as a completed access change set, and that
person's next request to the tenant receives 404
**And** when attempting to remove or demote the tenant's **last** Admin — including two
Admins racing concurrently to remove/demote each other — the access scope lock ensures at
least one Admin survives and the second operation is refused with a dedicated error code
(`member.last_admin`)

## Decisions

- **D1** (owner, 2026-11-26, `STY-103` D3, D8, D9, D11, D13): memberships carry one
  `NOT NULL role_id` and soft-end via `ended_at`. Tenant-keyed `memberships` RLS returns
  ended rows (`SoftEndMixin` filters ORM selects; raw SQL and the last-admin guard filter
  `ended_at IS NULL` explicitly, tested against ended Admin rows). `identities` RLS allows
  active tenant members (`members:manage` in service); Admin is `roles.system_key = 'admin'`.
- **D2** (owner, 2026-12-09, access and assignments planning R1 #5a and R2 #1a, #3a, with
  Opus): extends S3 — ending a membership deletes that person's `roadmap_scratches` in the
  tenant via `STY-166`'s privileged routine in the same `'access'` change set (adding hard
  dependency on `STY-166`; acceptance evidence added when `STY-111` is grilled). If
  `STY-166` Q3(a) is chosen, S2 role demotions that remove edit rights also call
  `STY-166`'s routine in the same `'access'` change set. Working direction for Q4 aligns
  with (a) (soft-end active `roadmap_assignments` alongside scratch cleanup in the same
  change set), to be confirmed alongside Q1–Q3 when `STY-111` is grilled.
- **D3** (owner, 2026-12-10, Prototype 2
  [members-and-assignments-ux-analysis](../../analysis/members-and-assignments-ux-analysis.md)
  Journey 3 grilling R2 #1 & R3 #1a, amending `ADR-019` Option 15): extends S2 — whenever
  a role change leaves `roadmaps:edit` (Product Lead → Viewer or Product Lead → Admin),
  soft-end all of that member's active `roadmap_assignments` in the tenant in the same
  `'access'` change set (eliminating dormant assignment rows). Server scratch cleanup via
  `STY-166` still runs only when the new role lacks `roadmaps:edit-any`: demoting Product
  Lead → Viewer soft-ends assignments and deletes scratch, whereas promoting Product Lead
  → Admin soft-ends assignments while keeping their scratch and unpublished edits intact.
- **D4** (owner, 2026-12-10, `STY-166` grilling R1 #2a, #3a, #6a, with Opus; settles D2's
  `STY-166` Q3 conditional): S2 role demotions off edit rights (`Admin → Product Lead`,
  `Admin → Viewer`, `Product Lead → Viewer`, and any future custom role) and S3 membership
  removals both invoke `STY-166`'s `delete_person_uneditable_scratches(p_person_id)` in
  the same open `'access'` change set (`Product Lead → Admin` deletes zero scratches).
  Binding concurrency rules (`ADR-015` _STY-166 amendments_): (1) update `memberships`
  **before** soft-ending `roadmap_assignments` (matching roadmap write paths' `memberships`
  → `roadmap_assignments` `FOR SHARE` order so concurrent writers never deadlock); (2)
  call `delete_person_uneditable_scratches` as a separate SQL statement **after** those
  `UPDATE`s (never inside one CTE, so under `READ COMMITTED` it sees scratches committed by
  any writer that ran ahead of the `UPDATE`).
- **D5** (owner, 2026-12-11, grilling R1 #1a & R2 #1a, with Opus; settles Q1, refines S1):
  **Single `GET …/members` with required-nullable `management` projection.** Serve one
  unpaginated `GET /api/v1/tenants/{tenantSlug}/members` (`tenant_member()`) ordered by
  `lower(btrim(display_name)), person_id`, returning
  `{ members: [{ personId, displayName, role, management }] }` sharing one role summary
  model (`{ id, name, systemKey }`) with `/me`. `management` is a required nullable key
  (`MemberManagementResponse | None`, following `ADR-017` _STY-116 amendments_): strictly
  `null` for callers without `members:manage` (the service never queries `identities`),
  and `{ emails: list[str], lastSignInAt: datetime | None, disabled: bool }` in one
  aggregated query for `members:manage` holders (`emails` ordered most-recently-signed-in
  identity first as stored, `lastSignInAt = max(identities.last_sign_in_at)`, leaving room
  for `STY-114`'s future review fields). On `PATCH` self-demotion off `members:manage`,
  `management` is computed from the caller's permissions _after_ the change (`null`).
- **D6** (owner, 2026-12-11, grilling R1 #2a, with Opus; refines S2–S3): **Exact routes,
  `{personId}` key, error codes and replay/no-op semantics.**
  - `GET /api/v1/tenants/{tenantSlug}/roles` (`tenant_permission(Permission.MEMBERS_MANAGE)`)
    → `200 { roles: [{ id, name, systemKey, permissions }] }` ordered `admin`,
    `product_lead`, `viewer`, then custom by `lower(btrim(name)), id`, validating every
    role's permissions via `parse_role_permissions` (failing closed `403` on any unknown
    permission per `ADR-019` _STY-105 amendments_).
  - `PATCH /api/v1/tenants/{tenantSlug}/members/{personId}`
    (`tenant_permission(Permission.MEMBERS_MANAGE)`, `Idempotency-Key` UUID, body
    `{ roleId }`) → `200 MemberResponse`; `request_hash` over
    `{ op: "member.change_role", personId, roleId }`; convergent no-op (`200`, rollback,
    no change set) when target already holds `roleId`; parses both old and new roles
    through `parse_role_permissions` before choosing cleanup branches (failing closed
    `403` on unknown permissions per `ADR-019` _STY-105 amendments_); `409
member.role_not_found` on unknown or other-tenant `roleId`; `404 request.not_found`
    when target has no active membership (or on replay if later removed).
  - `DELETE /api/v1/tenants/{tenantSlug}/members/{personId}`
    (`tenant_permission(Permission.MEMBERS_MANAGE)`, `Idempotency-Key` UUID, bodyless) →
    `200 { status: "ok" }` (matching `POST /auth/sign-out`, native to `ApiHttpClient` and
    stateless on exact replay even after a later re-invite); `request_hash` over
    `{ op: "member.remove", personId }`; `404 request.not_found` on a fresh key when
    target has no active membership (unknown, other-tenant or already ended).
  - `api-error.ts` maps `member.last_admin` and `member.role_not_found` to
    `{ kind: "unknown", retryable: false }`; `STY-113` adds bodyless `delete` to
    `ApiHttpClient`.
- **D7** (owner, 2026-12-11, grilling R1 #3a, with Opus; settles Q2): **Self-removal and
  self-demotion.** Allow an Admin to remove (`DELETE`) or demote (`PATCH`) themselves
  whenever at least one other enabled Admin remains, refusing with `409 member.last_admin`
  only for the tenant's last enabled Admin (`ADR-019` Option 10). Ending a membership
  never revokes `sessions` (sessions are cross-tenant per `ADR-018`; the next request to
  that tenant answers `404` while other tenants keep working). (`STY-113` D8 handles
  lost-response retries of self-targeted writes answering `404`/`403` via
  `refreshSession()`.)
- **D8** (owner, 2026-12-11, grilling R1 #4a & R2 #1a, with Opus; settles Q3): **Disabled
  people.** The last-admin guard counts only enabled active Admins (`m.ended_at IS NULL
AND r.system_key = 'admin' AND p.disabled_at IS NULL`, matching D1 and `TM-46`):
  removing or demoting a disabled Admin succeeds while ≥1 enabled Admin remains, while
  removing or demoting the sole enabled Admin answers `409 member.last_admin`. Active
  memberships of disabled people remain listed in `GET …/members` (exposing boolean
  `management.disabled` to `members:manage` callers only — no timestamp or reason) and
  remain mutable (`DELETE`/`PATCH`). Accepted residual: `STY-104`'s `disable-person`
  applies no last-admin guard by design, so disabling the remaining enabled Admin
  simultaneously with another Admin's demotion or removal is recovered via `STY-104`'s
  `invite-admin` (`ADR-019` Option 10).
- **D9** (owner, 2026-12-11, grilling R1 #5a, with Opus; settles Q4 and confirms D2's
  working direction): `DELETE …/members/{personId}` soft-ends all of the removed member's
  active `roadmap_assignments` in the tenant inside the same `'access'` change set
  (ordered `UPDATE memberships` → `UPDATE roadmap_assignments` →
  `delete_person_uneditable_scratches` per D4).
- **D10** (owner, 2026-12-11, grilling R2 #2a, with Opus; settles Q5): every `DELETE`
  (membership end) and every `PATCH` whose new role lacks `members:manage` revokes all of
  the target person's unrevoked, unredeemed, unexpired (`expires_at > now()`)
  person-issued invitations in that tenant inside the same `'access'` change set
  (`revoked_by_kind = 'person'`, `revoked_by_person_id = caller`, using `0002`'s existing
  `invitations` RLS and column grants with zero migration), leaving already-expired 30-day
  rows untouched so Admins can still see and `Re-invite` them (`STY-110` D9).
- **D11** (owner, 2026-12-11, grilling R1 #7a, with Opus; refines D3 and D4): **Shared
  post-lock caller check, unconditional scratch call and full statement order.** Right
  after `open_access_change_set` acquires `tenant_scopes('access') FOR UPDATE` (and before
  `is_replay`), call one shared helper (reused by `STY-110` D15 and `STY-167` D4) running
  a plain `SELECT` on the caller's active `memberships` row (no active `ended_at IS NULL`
  row → rollback & `404 request.not_found`; active row whose `role_id != tenant.role_id` →
  rollback & `403 authz.forbidden`). Full write order: `open_access_change_set` → caller
  re-check → `is_replay` → target & last-admin checks → `UPDATE memberships` → `UPDATE
roadmap_assignments` (on `DELETE` or leaving `roadmaps:edit`) → revoke unexpired
  `invitations` (on `DELETE` or `PATCH` whose new role lacks `members:manage`) →
  `delete_person_uneditable_scratches` as its own SQL statement (called on every
  non-no-op `PATCH` and every `DELETE`, returning `0` when nothing is uneditable per
  `STY-166` D7) → `sign_off_access_change_set`.

## Starting point

- Audited at `69049a3f` (2026-12-11):
  - Zero database migration is needed: `0002_tenancy_and_access_schema.py` already grants
    `roadmaps_app` `UPDATE (role_id, ended_at, updated_at)` on `memberships` and `UPDATE
(revoked_at, revoked_by_kind, revoked_by_person_id, updated_at)` on `invitations`
    (whose `app_update` policy checks `app.tenant_id` and `app.person_id` only, with no
    `memberships` subquery — so self-removal can still revoke the caller's own unexpired
    invitations after soft-ending their membership); `0006_snapshots_and_assignments.py`
    grants `UPDATE (ended_at, updated_at)` on `roadmap_assignments`.
  - `apps/api/tests/integration/test_authorisation.py` requires `CALL_SPECS` entries for
    all four routes and extending `WRITE_COUNTS_SQL` to cover `memberships`,
    `roadmap_assignments` and `invitations` in the cross-tenant sweep.
  - `apps/api/tools/seed/seeder.py` and `personas.py` already seed two enabled DHCW
    Admins, an ended member (`Elen Pritchard`) and a disabled active member (`Owen
Hughes`); default seeder output stays unchanged.

## Out of scope

- Showing "who leads which roadmap" per member and eligible lead candidates (`STY-167` in
  `EPC-026`, `STY-169` in `EPC-027`).
- Six-monthly access review confirmation endpoint (`STY-114`).
