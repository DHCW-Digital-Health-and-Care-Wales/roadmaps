# AGENTS.md — the API's database tests

Rules for tests that reach the database, beside `apps/api/AGENTS.md`. A repository,
migration, role or row-level security test lives here; any API test may take the
harness's fixtures.

## The harness (`apps/api/tests/harness.py`, `apps/api/tests/conftest.py`)

- `pnpm api:test` runs pytest-xdist's workers, as many as the machine has cores and at
  most four. The controller builds a template database once per run, through the code
  `pnpm api:migrate` runs, plus the probe table; each worker clones its own, owned by
  `roadmaps_owner` and given the bootstrap file's database-scoped part, and drops it at
  its end. `-n0` runs one process.
- Connect as the application's login: take the `database_url` fixture. After each test
  that takes it, the worker's superuser connection empties every table but
  `alembic_version`, so the revision `/ready` reads stays.
- Take the `app` fixture for the editor API with its default settings: each worker builds
  it once, because every build costs time in proportion to the API's routes. A test that
  signs in, or changes the app's settings, state or routes, calls `create_app` itself.
- Only the harness holds the superuser connection (`worker_admin`, `harness.admin()`,
  `harness.admin_connection()`, `harness.admin_session()`, `harness.open_admin()`).
  Use it to set up what a test needs and to read what it checks, never as the login under
  test.
- Set up the domain rows a test needs but does not itself exercise with the helpers in
  `apps/api/tests/seeding.py` over `harness.admin_session()`, not raw SQL; call
  `apps/api/tools/seed/factories.py` for a value a helper fixes, and add an ORM row only
  where no factory fits. Write access rows inside `seeding.access_change_set`.
- Read the rows a test checks after the code under test runs through an ORM `select` over
  `harness.admin_session()`, so `ty` fails on a renamed column. A raw read of a table's
  rows says why in a comment: the table has no model (`alembic_version`, the probe
  table), it compares rows column for column, it reads as the login under test, or it
  sits inside a psycopg transaction the test rolls back. Catalog, role and privilege
  probes are the SQL under test and need no comment.
- Test custom SQL logic (RLS policies, triggers, `SECURITY DEFINER` routines, and
  multi-branch predicates where SQL `NULL` semantics can slip) and the runtime proofs
  ADR-015 and ADR-019 require (such as app-role refusal and a retired name staying
  reserved); rely on Alembic drift checks and PostgreSQL's own declarative `CHECK`,
  `NOT NULL` and foreign-key enforcement rather than copies of a table's column list
  or raw-SQL `INSERT` matrices.
- PostgreSQL roles are shared by every worker on the cluster: a test that changes a
  role, a role membership or a role's grants does it on throwaway roles of its own
  (`harness.unique_name`) and drops them, as `test_bootstrap.py` and `test_readiness.py`
  do. A test that needs a database the template's state does not fit makes its own with
  `harness.create_database` and drops it. A test that bootstraps the shared roles
  themselves takes the `shared_roles` fixture, so such tests take turns across workers.
- A test that changes `alembic_version`, a table's definition or grants, the database's
  own state, or rows without taking `database_url` puts it back before the next test on
  its worker.

## Row-level security and settings

- The probe table (`harness.PROBE_TABLE`) stands for a tenant-owned table: owned by the
  owner role, under forced row-level security with `TENANT_POLICY`
  (`apps/api/src/roadmaps_api/database.py`). It is the harness's, not a migration's, so
  the drift check leaves it out.
- Commit the transaction whose setting a test expects not to outlive it: a session that
  closes rolls back, and a rollback undoes even a session-wide `set_config`, so the test
  passes either way.
- Prove that row-level security refuses a transaction after one with a tenant on an
  engine with a pool of one connection, so the next transaction meets the connection the
  last one used.
