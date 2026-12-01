# CHO-064: Migration routines live in paired `.sql` files that plpgsql_check checks

- **Status**: Done
- **Type**: Refactor + Chore
- **Area**: API + Infrastructure + CI/CD
- **Epic**: standalone
- **Depends on**: STY-116 (its revision `0005` is extracted too)
- **Binding ADRs**: ADR-015, ADR-017 §Migrations, §Tests, §Tooling, §STY-091 amendments
- **Suggested model**: Opus — rewrites security-definer migrations that must leave the
  database unchanged, and changes the API's local and CI database image and its
  supply-chain checks
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/380

## Summary

Revisions `0002`–`0005` held 31 PL/pgSQL routines as Python strings and repeated four
security DDL patterns. PostgreSQL checks only a routine's syntax at `CREATE FUNCTION`, so a
wrong column in a branch no test takes runs until a caller reaches it. Done: each
revision's routines live in a paired `versions/<revision>.sql`, run exactly as written,
the four patterns are helper calls, a migrated database is unchanged, and `pnpm api:test`
fails any routine plpgsql_check flags. General SQL linters were measured and rejected.

## Measurement

At commit `b6e5a787`, before STY-116 added `0005`, then re-measured on the base,
`20542ccb`:

| Area                                                                        | Measurement                                                                                                                                                                                                                                                                                                          | Verdict                                                 |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `0002`/`0003`/`0004`/`0005` routines                                        | 8/11/6/6 `CREATE FUNCTION` statements (31), 456/437/411/463 lines dedented, all plain string constants (no interpolation); every one in `0003` lacks a closing `;`                                                                                                                                                   | Move to `versions/<revision>.sql`                       |
| Repeated DDL                                                                | `ENABLE, FORCE ROW LEVEL SECURITY` loop (0002:541, 0003:153, 0004:74, 0005:134); `REVOKE ALL … FROM PUBLIC` loop (0002:1209, 0003:717, 0004:535, 0005:671); definer `GRANT CREATE` → `OWNER TO` → `REVOKE CREATE` (0002:1289, 0003:725, 0004:560, 0005:695); `tenant` `FOR ALL` policy (0002:607, 0004:78, 0005:135) | One helper each in `roadmaps_api.migrations.ddl`        |
| Tables, indexes, grants per object, other policies, `SET LOCAL ROLE` steps  | `op.create_table` / `op.create_index` / per-object `op.execute`                                                                                                                                                                                                                                                      | Keep in Python                                          |
| `text()` / `sa.text()` outside migrations                                   | 37 calls in 11 files, each one bound statement or a server default                                                                                                                                                                                                                                                   | Keep                                                    |
| `bootstrap.sql`                                                             | 289 lines, run as raw bytes by psycopg                                                                                                                                                                                                                                                                               | Keep as it is                                           |
| `op.execute(str)`                                                           | Alembic wraps it in `text()`: `:name` is parsed as a bind parameter and `%` is doubled                                                                                                                                                                                                                               | Loader uses `exec_driver_sql` with `no_parameters` (D3) |
| Packaging                                                                   | `uv build` puts `versions/*.sql` in the wheel; Alembic discovers only `*.py` revisions                                                                                                                                                                                                                               | No build configuration needed                           |
| sqlfluff 4.5.0                                                              | 15 packages; `$fn$` bodies are opaque (a removed `END IF` and a missing table both pass); `bootstrap.sql`: 13 LT05, 4 CP02                                                                                                                                                                                           | Rejected                                                |
| pglast 8.9 (GPL-3.0-or-later)                                               | Catches body syntax errors, misses a missing table; duplicates `check_function_bodies`, which every migration run applies                                                                                                                                                                                            | Rejected                                                |
| squawk-cli 2.74.0                                                           | Only `require-lock-timeout`/`require-statement-timeout` on routine files; misses a broken body; its lock rules target DDL that stays in Python                                                                                                                                                                       | Rejected                                                |
| plpgsql_check 2.11.1 (PGDG, installs on the pinned `18.7-1.pgdg13+5` image) | 31 routines, each trigger routine against each table it fires on (42 checks): 0 errors or warnings (extra, other, security), 4 performance warnings; a missing column in an untaken branch passes PostgreSQL and fails the check                                                                                     | Adopt (S3, D2)                                          |

What S3 would have caught: no bug so far. It guards a recurring class: every schema story
adds definer routines whose untested branches nothing else checks (STY-115 review round 1).

## Acceptance criteria

### S1: Routines run from paired `.sql` files and the migrated database is unchanged

**Given** revisions `0002`–`0005` on `main`
**When** an empty database is migrated on the base and on the branch
**Then** each revision that creates PL/pgSQL routines creates them by running its `versions/<revision>.sql`, which holds only those `CREATE FUNCTION` statements and reaches PostgreSQL byte for byte, inside the migration's transaction
**And** the revisions use `roadmaps_api.migrations.ddl` helpers for the four repeated patterns in Measurement, with no branch in the loader or helpers
**And** the two databases' `pg_dump --schema-only` outputs match under `diff -w`, an observed run recorded in Delivery
**And** `pnpm api:test` passes with 100% branch coverage and no existing assertion edited

### S2: Every `.sql` file beside the revisions pairs with one

**Given** a `.sql` file in `migrations/versions/` whose name is no revision's ID
**When** `tests/test_revisions.py` runs
**Then** it fails naming the file, while the package's own files pass

### S3: plpgsql_check passes every PL/pgSQL routine

**Given** the migrated database: each PL/pgSQL routine in `public`, and each trigger routine with each table it fires on (all 31 routines across `0002`–`0005`, re-measured on `main`)
**When** `pnpm api:test` runs, locally and in CI's `API: verify`
**Then** plpgsql_check, with extra, other and security warnings on, reports nothing (verified in a per-worker database using the harness's superuser connection, not the template)
**And** a routine that reads a missing column in a branch no call takes fails the check
**And** the extension is created only inside a transaction the test rolls back, so no migration, template or hosted database holds it (preserving ADR-015 _Engine_'s Cloud SQL extension boundary)
**And** the API's local and CI database image (used by `api:dev`/`migrate`/`seed`/`test`, CI's `API: verify` and `Editor: full-stack E2E`) is built from a dedicated small-context Dockerfile (`apps/api/db/Dockerfile`) based on the digest-pinned `postgres:18`, adding `trixie-pgdg-archive` (verified against the image's keyring), holding `postgresql-18` (`apt-mark hold postgresql-18`), and installing `postgresql-18-plpgsql-check` at an exact pinned version with an update comment; `apps/api/compose.yaml` leaves the image unnamed and sets `pull_policy: build` (or `--build` in `api.sh`), `build/api-compose.test.ts` holds Jaeger's `image:` digest pin and the Dockerfile's `FROM` digest pin, and `.github/dependabot.yml` replaces the `/apps/api` `docker-compose` entry with a `docker` entry for `/apps/api/db` (keeping the `semver-major` ignore on `postgres`)

## Decisions

- **D1** (owner, 2026-12-01): Keep SQLAlchemy 2 + Alembic; move migration PL/pgSQL to `.sql` files, rework existing raw SQL where it adds value, and enable appropriate SQL checking. Deliver at the end of the seeded roadmaps list queue as a PR for owner review.
- **D2** (owner, 2026-12-01): Adopt `plpgsql_check` in a derived local/CI database image (`apps/api/db/Dockerfile`) as the SQL check, not a general linter, with the five Opus consultation refinements: (1) include `trixie-pgdg-archive` so pinned builds remain installable after `trixie-pgdg` prunes them, (2) `apt-mark hold postgresql-18` so apt cannot silently upgrade PostgreSQL past the pinned digest, (3) `pull_policy: build` (or `--build` in `api.sh`) with an unnamed Compose image so stale local images rebuild and worktrees do not collide, (4) dedicated `apps/api/db/` build context + Dependabot `docker` entry replacing `/apps/api` `docker-compose` + `build/api-compose.test.ts` checking Jaeger by `image:` and DB by Dockerfile `FROM` digest, and (5) explicit ADR-015 Cloud SQL boundary note, per-worker superuser test database, re-measured `0005` baseline (31 routines), and an update comment next to the apt pin. `sqlfluff`, `pglast` and `squawk` see nothing inside routine bodies that PostgreSQL does not already reject at migration (Measurement).
- **D3** (record review, 2026-12-01): The loader runs a file through `op.get_bind().exec_driver_sql(sql, execution_options={"no_parameters": True})`: no bind parsing, no `%` doubling, several statements by psycopg's simple query protocol, as `tools/bootstrap_database.py` runs `bootstrap.sql`. It lives in `roadmaps_api.migrations.ddl`, which only revisions import.
- **D4** (record review, 2026-12-01): No hosted database exists (EPC-023), so `0002`–`0004` may be rewritten now. `ddl.py`'s docstring states the rule from here on: a helper never changes what it emits (add a new one), and a revision a hosted database has run, its `.sql` included, never changes. A check holding that belongs with EPC-023's first hosted database.
- **D5** (record review, 2026-12-01): No guide edit. The pairing check and the `migrations` docstrings carry the layout; the handoff names any `apps/api/AGENTS.md` line for the retrospective.

## Out of scope

- Replacing SQLAlchemy or Alembic (Atlas, Sqitch, `alembic_utils`).
- Moving RLS, column grants or `SECURITY DEFINER` routines into ORM or Python (ADR-015).
- Moving table, index or per-object grant DDL into `.sql` files; extracting `text()` calls.
- sqlfluff, pglast, squawk, or a SQL formatter (none formats PL/pgSQL bodies).
- plpgsql_check's performance warnings, its coverage profiler, and `DO` blocks in `bootstrap.sql`, which it cannot check.

## Delivery

### Departures

- **Every routine in `0003` lacked its `;`, not four** (agent, measurement drift): the
  extraction added a `;` to each of the 11; Measurement now says so.
- **Two loops split around a helper** (agent, routine): in `0003` and `0004` one loop
  enabled row-level security and then created each table's policies or grants. The
  helpers now force row-level security on every table first, and the loop keeps the rest,
  so the statements run in another order to the same state (S1's `pg_dump` run).
- **The image installs `ca-certificates` too** (agent, routine):
  `apt-archive.postgresql.org` answers only over HTTPS, and the base image carries no CA
  bundle, so the Dockerfile installs Debian's before adding `trixie-pgdg-archive`. Every
  `apt-get update` runs with `--error-on=any`, so a fetch or signature failure fails the
  build; pointed at another keyring, the archive's update fails as unsigned.
- **The build needs three apt hosts** (agent, residual for the owner): with no layer cache
  in CI, `API: verify` and `Editor: full-stack E2E` build the image on every run, so an
  outage at `deb.debian.org`, `apt.postgresql.org` or `apt-archive.postgresql.org` fails
  them, and `CI result` with them, until a re-run. Failing closed is deliberate.
- **The build, not a test, holds the pins** (agent, from quality review): each package's
  installed version must equal its pin or the build fails, which catches what a text
  check of the Dockerfile cannot (apt accepts a `2.11*` pin; the build then fails).
  `build/api-compose.test.ts` holds what would otherwise fail silently: the database is
  built, its image unnamed, `pull_policy: build`, the Dockerfile's `FROM` digest pin, and
  a digest pin on every image either Compose file pulls.
- **The pin is a week old only from 2026-12-01 16:05 UTC** (agent): PGDG published
  `2.11.1-1.pgdg13+1` on 2026-11-24, the version D2's measurement named. Its comment now
  asks for the latest version PGDG published at least a week ago, as Dependabot's
  cooldown waits.
- **`pull_policy: build`, not `--build`** (agent, D2's choice): the policy sits in
  `apps/api/compose.yaml`, so every command that starts the database rebuilds a stale
  image; an unchanged Dockerfile rebuilds from Docker's cache.
- **The plpgsql_check test asserts completeness, not a count** (agent, routine): the
  routines it checks must be every PL/pgSQL routine in `public`, so the next schema
  story's routines join it unasked.
- **`build/api-compose.test.ts` came after its files** (agent, departure from test-first):
  it was shown red by withholding them (the base's `compose.yaml` and no Dockerfile), and
  its digest check by unpinning an image in each Compose file, which proves it
  discriminates, not that it came first. S2's and S3's tests came first.
- **Files beyond the record** (agent, routine): `classify-changes.test.ts` names the
  Dockerfile among the API's paths (`apps/api/*` already routed it; `ci.yml` is
  unchanged); the threat model's evidence cites each revision's `.sql` beside its `.py`;
  `TENANT_POLICY`'s comment points at D4's freeze rule.

### Contract for dependents

- A revision that creates PL/pgSQL routines puts their `CREATE FUNCTION` statements, and
  nothing else, in `versions/<revision>.sql` and runs it with
  `ddl.create_routines(revision)`; it forces row-level security, creates the `tenant`
  policy, revokes `PUBLIC`'s `EXECUTE` and hands routines to a definer through `ddl`'s
  helpers. `ddl.py`'s docstring holds D4's freeze rule; a check for it belongs with
  EPC-023's first hosted database.
- `tests/integration/test_plpgsql_check.py` checks every PL/pgSQL routine in `public`,
  and each trigger routine against each table it fires on, with no list to update.
- `apps/api/db/Dockerfile` is the API's local and CI database image, used by
  `pnpm api:dev`, `api:migrate`, `api:seed` and `api:test`, and by CI's `API: verify`
  and `Editor: full-stack E2E`. Hosted databases run Cloud SQL (ADR-015 _Engine_), which
  never holds plpgsql_check: the test creates it in a schema of its own, inside a
  transaction it rolls back, in its worker's database, never the template.
- Dependabot proposes the base image's digest (`docker`, `/apps/api/db`); the
  `PLPGSQL_CHECK_VERSION` pin is bumped by hand, as its comment says.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | observed run: an empty database migrated on `20542ccb` and on the branch, then `pg_dump --schema-only`; `diff -w` shows only pg_dump's per-run random `\restrict` key, so ownership, `SECURITY DEFINER`, `search_path`, forced row-level security, policies, grants and triggers match. `uv build --wheel` packages the four `versions/*.sql`, and Alembic's `walk_revisions()` still returns only the `*.py` revisions. `pnpm api:test` holds 100% branch coverage with no existing assertion edited                                                                                                                                                                               |
| S2       | `apps/api/tests/test_revisions.py` (`test_each_of_the_package_s_sql_files_pairs_with_a_revision`; `test_the_check_names_each_sql_file_no_revision_pairs_with`), red first against a stub that ignored `.sql` files                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| S3       | `apps/api/tests/integration/test_plpgsql_check.py` (`test_plpgsql_check_finds_nothing_in_any_routine`; `test_a_missing_column_in_an_untaken_branch_passes_postgresql_and_fails_the_check`), red first on the stock image (`extension "plpgsql_check" is not available`); observed run in a migrated database: every one of the 31 routines checked, each trigger routine against each of its tables, no finding but plpgsql_check's performance warnings, and no extension left after the rollback. `build/api-compose.test.ts` holds the build and the digest pins; the image build fetches the pinned package from `trixie-pgdg-archive` and fails on any other installed version |
