"""The DDL the revisions share (CHO-064); only revisions import it, never the API.

A revision's PL/pgSQL routines live in its paired `versions/<revision>.sql`, holding
only their `CREATE [OR REPLACE] FUNCTION` statements, which `create_routines` sends to PostgreSQL as
written. The other helpers emit the security DDL that recurs across revisions.

Frozen once hosted (D4): a helper never changes what it emits, `TENANT_POLICY` included,
and a revision a hosted database has run never changes, its `.sql` file included.
Alembic never runs a revision again, so a change would reach fresh databases alone and
leave them differing from hosted ones while every test passes. A new need takes a new
helper or a new revision.
"""

from collections.abc import Generator
from contextlib import contextmanager

from alembic import op

from roadmaps_api.database import TENANT_POLICY
from roadmaps_api.migrations import MIGRATIONS_DIR
from roadmaps_api.roles import OWNER_ROLE


def create_routines(revision: str) -> None:
    """Creates the revision's routines by running `versions/<revision>.sql` as written.

    It runs in the migration's transaction, and the driver gets the text with no
    parameters: SQLAlchemy reads no `:name` as a bind and doubles no `%`, and psycopg
    sends it, several statements, as one simple query, as `tools/bootstrap_database.py`
    runs `bootstrap.sql`.
    """
    sql = (MIGRATIONS_DIR / "versions" / f"{revision}.sql").read_text(encoding="utf-8")
    op.get_bind().exec_driver_sql(sql, execution_options={"no_parameters": True})


def force_row_level_security(*tables: str) -> None:
    """Enables and forces row-level security on each table in `public` (ADR-015)."""
    for table in tables:
        op.execute(
            f"ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY"
        )


@contextmanager
def lists_backfill(table: str) -> Generator[None]:
    """Lets the block rewrite every tenant's rows of a lists table, as no lists write.

    The table's lists triggers are off, so the backfill opens no change set and records no
    summary, and its row-level security is unforced, so the owner reads every tenant's
    rows. Both come back on when the block ends; one that raises leaves them to the
    migration's one transaction, which rolls back (`0015` and `0026` spell this out).

    Never for a tag's names or `retired_at`: a tag's only history is the summary this does
    not record (CHO-134), so change those in a `'migration'` change set, triggers on.
    """
    triggers = (f"trg_{table}_01_lists_guard", f"trg_{table}_02_lists_summary")
    op.execute(f"ALTER TABLE public.{table} NO FORCE ROW LEVEL SECURITY")
    for trigger in triggers:
        op.execute(f"ALTER TABLE public.{table} DISABLE TRIGGER {trigger}")
    yield
    for trigger in triggers:
        op.execute(f"ALTER TABLE public.{table} ENABLE TRIGGER {trigger}")
    force_row_level_security(table)


def create_tenant_policy(*tables: str) -> None:
    """Gives each tenant-owned table in `public` the `tenant` policy for every command."""
    for table in tables:
        op.execute(
            f"CREATE POLICY tenant ON public.{table}"
            f" FOR ALL USING ({TENANT_POLICY}) WITH CHECK ({TENANT_POLICY})"
        )


def revoke_from_public(*routines: str) -> None:
    """Takes `PUBLIC`'s default `EXECUTE` from each routine, named with its argument types."""
    for routine in routines:
        op.execute(f"REVOKE ALL ON FUNCTION {routine} FROM PUBLIC")


def hand_over(definer: str, *routines: str) -> None:
    """Makes the definer role own each routine, holding `CREATE` on `public` only meanwhile.

    PostgreSQL needs the new owner to hold `CREATE` on the routine's schema; the role
    loses it again before the migration commits (STY-103 D1).
    """
    op.execute(f"GRANT CREATE ON SCHEMA public TO {definer}")
    for routine in routines:
        op.execute(f"ALTER FUNCTION {routine} OWNER TO {definer}")
    op.execute(f"REVOKE CREATE ON SCHEMA public FROM {definer}")


@contextmanager
def as_role(role: str) -> Generator[None]:
    """Runs the block's statements as a role the owner may switch to, then as the owner.

    A definer role grants and revokes `EXECUTE` on the routines it owns this way.
    """
    op.execute(f"SET LOCAL ROLE {role}")
    yield
    op.execute(f"SET LOCAL ROLE {OWNER_ROLE}")


@contextmanager
def lent_execute(definer: str, *routines: str) -> Generator[None]:
    """Lends the owner `EXECUTE` on the definer's routines for the block alone.

    The owner attaching a trigger needs `EXECUTE` on its function, which only the
    definer, its owner, holds; the definer takes it back when the block ends. A block
    that raises leaves the grant to the migration's one transaction, which rolls it back.
    """
    with as_role(definer):
        for routine in routines:
            op.execute(f"GRANT EXECUTE ON FUNCTION {routine} TO {OWNER_ROLE}")
    yield
    with as_role(definer):
        for routine in routines:
            op.execute(f"REVOKE EXECUTE ON FUNCTION {routine} FROM {OWNER_ROLE}")


@contextmanager
def as_definer(definer: str) -> Generator[None]:
    """Runs the block as the definer role, holding `CREATE` on `public` only meanwhile.

    Only a routine's owner may replace it, and creating or replacing one needs `CREATE`
    on its schema, so a revision changing a definer's routines runs their `CREATE OR
    REPLACE` here; a routine it creates here is the definer's from the start. The role
    loses `CREATE` again before the migration commits (STY-103 D1).
    """
    op.execute(f"GRANT CREATE ON SCHEMA public TO {definer}")
    with as_role(definer):
        yield
    op.execute(f"REVOKE CREATE ON SCHEMA public FROM {definer}")
