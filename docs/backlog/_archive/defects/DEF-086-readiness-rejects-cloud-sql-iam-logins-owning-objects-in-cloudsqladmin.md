# DEF-086: `/ready` rejects Cloud SQL IAM logins because `cloudsqliamserviceaccount` owns an internal object in `cloudsqladmin`

- **Status**: Done — 2026-12-29; found during `STY-258` Stage 4 live `pre-prod` apply and
  triaged by owner (D1) to fix immediately
- **Severity**: High — both Cloud Run services (`roadmaps` and `roadmaps-public`) fail
  their `/ready` startup probe on Cloud SQL for PostgreSQL 18 and never serve traffic
- **Area**: API + Infrastructure
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: none
- **Binding ADRs**: ADR-015, ADR-017 §STY-091 amendments, ADR-017 §STY-120 amendments
- **Delivered**: _(PR link in merge history)_

## Summary

On Cloud SQL for PostgreSQL 18, both the editor and public-read Cloud Run services fail
their `/ready` startup probe with an unsafe-login refusal even when their IAM service
account logins hold only the expected caller role and Cloud SQL's built-in
`cloudsqliamserviceaccount` role. Google's built-in `cloudsqliamserviceaccount` role owns
an internal relation in Google's separate `cloudsqladmin` database, and the readiness
check queries cluster-wide object ownership without filtering by database. Every Cloud SQL
IAM service account login on PostgreSQL 18 is affected, with no workaround other than
fixing the check.

## Reproduce

At commit `c418b879b` on the default branch:

1. Deploy `roadmaps` and `roadmaps-public` to Cloud Run connecting to Cloud SQL for
   PostgreSQL 18 as IAM service account logins holding `cloudsqliamserviceaccount` and
   their single caller role (`roadmaps_app` or `roadmaps_site_reader`), or locally create
   a throwaway database alongside the worker database and transfer ownership of a table
   in that unrelated database to the admitted stand-in IAM role held by the serving login.
2. Call `GET /ready`.

**Expected**: `/ready` returns `200 {"status": "ok"}` with no warning logged.

**Actual**: `/ready` returns `503 {"detail": "The service is not ready.", "code":
"service.not_ready", "params": {}}` and logs `readiness.failed` with
`cause: "readiness.login_unsafe"`. Live read-only diagnostic on `pre-prod` confirmed all
five other safety clauses passed (`held_roles`: `["cloudsqliamserviceaccount",
"roadmaps_site_reader"]`, `unexpected_roles: null`, `bad_attrs: null`,
`db_priv_roles: null`, `schema_create: null`), and solely the `pg_shdepend` ownership
clause matched one row (`rolname = 'cloudsqliamserviceaccount'`,
`datname = 'cloudsqladmin'`, `class_name = 'pg_class'`, `deptype = 'o'`).

## Cause

Verified: `LOGIN_IS_SAFE` in `apps/api/src/roadmaps_api/repositories/readiness.py`
queried cluster-wide `pg_shdepend` with `WHERE refclassid = 'pg_authid'::regclass AND
deptype = 'o'` and no `dbid` filter. Any database-local object owned in an unrelated
database on the same PostgreSQL cluster (such as Cloud SQL's `cloudsqladmin`) matched and
caused `/ready` to refuse the login.

Search across `apps/api/` for `pg_shdepend`:

- `rg -n 'pg_shdepend' apps/api/` — 2 sites:
  `apps/api/src/roadmaps_api/repositories/readiness.py:48` (missing `dbid` filter; fixed
  here) and `apps/api/tests/integration/test_schema_and_privileges.py:1050` (already
  scoped with
  `AND dbid IN (0, (SELECT oid FROM pg_database WHERE datname = current_database()))`).

## Acceptance criteria

### S1: `/ready` ignores objects owned in unrelated databases while still refusing cluster-wide and current-database ownership

**Given** a serving login holding its caller role and an admitted Cloud SQL IAM role
**When** the held IAM role owns an object in a different database on the same PostgreSQL
cluster
**Then** `GET /ready` returns `200 {"status": "ok"}` with no warning logged
**And** when the login, its caller role or a held IAM role owns an object in
`current_database()` or owns a cluster-wide shared object (`dbid = 0`, such as a
database), `GET /ready` returns `503 service.not_ready` and logs `readiness.failed` with
`cause: "readiness.login_unsafe"`.

## Decisions

- **D1** (owner, 2026-12-29, triage during `STY-258` Stage 4 live `pre-prod` apply): fix
  immediately — scope `LOGIN_IS_SAFE`'s `pg_shdepend` ownership check to cluster-wide
  shared objects (`dbid = 0`) and `current_database()`, rather than hardcoding
  `cloudsqladmin` or weakening the role-membership or attribute checks.
- **D2** (agent, 2026-12-29): apply
  `dbid IN (0, (SELECT oid FROM pg_database WHERE datname = current_database()))`
  uniformly across all `roles` (`login` and transitively held roles) rather than
  special-casing `also_admitted` roles alone. Database-local objects in another database
  confer zero privileges, zero RLS bypass and zero DDL authority in `current_database()`,
  while owning any cluster-wide shared object (`dbid = 0`, including any database or
  tablespace) or any object in `current_database()` remains refused for every role. This
  matches the `current_database()` scope of `LOGIN_IS_SAFE`'s `has_database_privilege`
  and `pg_namespace` clauses and `test_schema_and_privileges.py`.

## Delivery

Scoped `LOGIN_IS_SAFE`'s `pg_shdepend` clause in
`apps/api/src/roadmaps_api/repositories/readiness.py` with
`AND dbid IN (0, (SELECT oid FROM pg_database WHERE datname = current_database()))`,
updated the comments in `readiness.py` and `apps/api/src/roadmaps_api/roles.py`, amended
`ADR-017` (_DEF-086 amendments_), and updated `docs/analysis/identity-threat-model.md` to
match. Reproduced the failure red against PostgreSQL 18 at `c418b879b` before applying the
fix (`test_ready_ignores_an_object_owned_by_a_held_role_in_another_database` returned `503`
with `readiness.login_unsafe`), then verified all readiness tests pass green.

### Departures

None.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `apps/api/tests/integration/test_readiness.py` (`test_ready_ignores_an_object_owned_by_a_held_role_in_another_database`, `test_ready_refuses_a_login_that_holds_more_than_the_application_s_role`, `test_ready_refuses_a_login_when_a_held_role_owns_a_cluster_wide_object`) |
