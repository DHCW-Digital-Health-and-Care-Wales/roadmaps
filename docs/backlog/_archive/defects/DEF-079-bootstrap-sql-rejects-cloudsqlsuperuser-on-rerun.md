# DEF-079: `bootstrap.sql` rejects `cloudsqlsuperuser` on any second run in Cloud SQL PG18

- **Status**: Done — 2026-12-24; found during `STY-264` live `pre-prod` database setup and
  triaged by owner (D1) to fix ahead of `STY-264` Stage 2
- **Severity**: High — blocks `STY-264`'s double-run `bootstrap.sql` session (`STY-264` D5)
  and every later idempotent re-run of `bootstrap.sql` on Cloud SQL PostgreSQL 18
- **Area**: API + Infrastructure
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: none
- **Binding ADRs**: ADR-015, ADR-021 §STY-120 amendments
- **Delivered**: _(PR link in merge history)_

## Summary

Running `bootstrap.sql` a second time as `cloudsqlsuperuser` on Cloud SQL for PostgreSQL 18
fails with `bootstrap: roadmaps_owner exists and cloudsqlsuperuser cannot administer it`,
even though `cloudsqlsuperuser` created the role in the same transaction and holds
`CREATEROLE`, `CREATEDB` and full role-administration rights over it. Cloud SQL's
`cloudsqlsuperuser` administers user-created roles implicitly without writing a direct
`admin_option = true` row into `pg_auth_members`, so `bootstrap.sql`'s explicit
`pg_auth_members` pre-check falsely refuses it on any re-run.

## Reproduce

At commit `1586646e7` on `main`:

1. On Cloud SQL for PostgreSQL 18 (or locally via an inherited `ADMIN` group so the
   non-superuser runner administers an existing role without a direct
   `(roleid, runner, admin_option = true)` row in `pg_auth_members`), run `bootstrap.sql`
   as `cloudsqlsuperuser` twice in one transaction (as `docs/operations/google-cloud-hosting.md`,
   _Set up the database_, does).

**Expected**: The second run of `bootstrap.sql` administers the existing roles cleanly,
confirms all role attributes and mutual-exclusivity invariants, and commits.

**Actual**: The second run raises
`bootstrap: roadmaps_owner exists and cloudsqlsuperuser cannot administer it` and aborts
the transaction. (In the local inherited-`ADMIN` regression test, `bootstrap.sql` raises
`bootstrap: <prefix>_app exists and <prefix>_admin cannot administer it` even though
`ALTER ROLE` succeeds.)

## Cause

Verified: `apps/api/src/roadmaps_api/bootstrap.sql` lines 51–57 guarded existing roles for
non-superuser runners by querying `pg_auth_members` directly for
`WHERE roleid = role_name::regrole AND member = runner.oid AND admin_option`. Observed live
on `pre-prod` Cloud SQL PostgreSQL 18 (not documented in Google's Cloud SQL PostgreSQL users
docs, which state only that `ALTER ROLE` is permitted), `SET ROLE cloudsqlsuperuser; CREATE
ROLE … NOLOGIN;` inserts zero rows into `pg_auth_members`, and a subsequent `GRANT … TO
cloudsqlsuperuser WITH INHERIT FALSE, SET TRUE` writes `grantor = cloudsqladmin,
admin_option = false`, because Cloud SQL grants `cloudsqlsuperuser` role-administration
privileges in PostgreSQL's privilege check itself rather than through `pg_auth_members`.

Search across the repository for direct `admin_option` checks on the runner:

- `rg -n 'pg_auth_members|admin_option' apps/api/src/roadmaps_api/bootstrap.sql` — 6 sites:
  lines 53–54 (the broken pre-check), lines 109–113 and 123–127 (`roadmaps_owner` and
  definer-role membership invariants, which already exempt `member = runner.oid` regardless
  of `admin_option`), line 139 (`roadmaps_owner`/`roadmaps_migrator` outgoing grants),
  line 151 (`inert_roles` outgoing grants) and line 166 (recursive caller-role mutual
  exclusivity). Only lines 53–54 required a direct `admin_option` row for the runner.

## Acceptance criteria

### S1: `bootstrap.sql` delegates role-administration verification to PostgreSQL while keeping its refusal on unadministrable roles

**Given** `apps/api/src/roadmaps_api/bootstrap.sql`
**When** a non-superuser runner executes `bootstrap.sql` against an existing role it can
administer without a direct `(roleid, runner, admin_option = true)` row in `pg_auth_members`
(both on Cloud SQL PG18 as `cloudsqlsuperuser` and locally via inherited `ADMIN`)
**Then** `ALTER ROLE` succeeds and `bootstrap.sql` completes cleanly (including on a second
run after granting all five caller roles)
**And** when a non-superuser runner executes `bootstrap.sql` against an existing role it
cannot administer, `ALTER ROLE` raises `insufficient_privilege` and `bootstrap.sql` raises
the exact refusal `bootstrap: <role> exists and <runner> cannot administer it` and changes
nothing.

## Decisions

- **D1** (owner, 2026-12-24, triage during `STY-264` live `pre-prod` session): fix now ahead
  of `STY-264` Stage 2 — replace the direct `pg_auth_members` `admin_option` pre-check with
  catching `insufficient_privilege` on `ALTER ROLE`, verify via a rolled-back live dry-run on
  `pre-prod` and local integration tests, and merge to `main` before taking `STY-264`'s
  clean-empty baseline backup (avoiding a repeat under `STY-258` D7).

## Delivery

- Removed the `ELSIF NOT runner.rolsuper AND NOT EXISTS (SELECT FROM pg_auth_members ...)`
  pre-check in `apps/api/src/roadmaps_api/bootstrap.sql` and wrapped
  `EXECUTE format('ALTER ROLE %I %s', ...)` in
  `BEGIN ... EXCEPTION WHEN insufficient_privilege THEN RAISE EXCEPTION ... END;`.
  Because `attributes` includes only attributes `runner` holds, `ALTER ROLE` translates
  PostgreSQL's privilege refusals — missing role-administration rights, an existing target
  role holding `SUPERUSER`, or a runner lacking `CREATEROLE` — into the `cannot administer
it` refusal and aborts the transaction, while preserving the `cannot clear it` refusal for
  higher non-`SUPERUSER` attributes such as `BYPASSRLS`.
- Residual note (security review F2): delegating to `ALTER ROLE` adopts an existing caller
  role whenever the platform permits the runner to alter it (including inherited `ADMIN` on
  stock PostgreSQL or `cloudsqlsuperuser`'s implicit administration on Cloud SQL), rather
  than requiring a direct `pg_auth_members` `admin_option` row. Any actor holding
  `CREATEROLE` is already inside the admin boundary, `check.sql` lists every login reaching
  a caller role transitively, and `/ready` refuses a serving login that holds `ADMIN`.
- Verified with a rolled-back (`BEGIN; ... ROLLBACK;`) double-run Data API dry-run on live
  `pre-prod` Cloud SQL PG18 (both `bootstrap.sql` passes, all five caller-role grants and
  `check.sql` succeeded cleanly with `0` roles left after rollback) and a local PostgreSQL 18
  regression test (`test_the_file_administers_an_existing_role_without_a_direct_admin_option_row`)
  that failed red at `1586646e7` and passes green after the fix.
