from collections.abc import Sequence
from typing import Final

from sqlalchemy import text
from sqlalchemy.orm import Session

from roadmaps_api.database import TIMEOUT_SECONDS

# Whether the session's login holds the serving mode's caller role, the application's or
# the site reader's, and nothing more (STY-091 S8, STY-157 S5): a member, directly or
# through another role and under any option, of no role but that caller role, held
# without ADMIN, and those also admitted; and neither the login nor
# any role it is a member of has a role attribute that passes row-level security or
# administers roles or databases, owns a cluster-wide shared object (`dbid = 0`, such as
# a database or tablespace) or any object in `current_database()`, or may create on the
# database or on any schema, or create a temporary table. Objects owned in another
# database confer no authority in `current_database()`, so `pg_shdepend` is scoped to
# `dbid IN (0, current_database())` — avoiding false refusals on Cloud SQL PostgreSQL 18,
# where Google's `cloudsqliamserviceaccount` owns an internal `pg_class` object in
# `cloudsqladmin` (DEF-086). Roles are found by their exact names, never parsed as
# identifiers: Cloud SQL names an IAM login after its principal (`name@project.iam`),
# which a `::regrole` cast refuses, and the cast folds case.
LOGIN_IS_SAFE: Final = text("""
WITH RECURSIVE login AS (
    SELECT oid FROM pg_roles WHERE rolname = session_user
),
held (roleid, admin_option) AS (
    SELECT roleid, admin_option FROM pg_auth_members WHERE member = (SELECT oid FROM login)
    UNION
    SELECT member.roleid, member.admin_option
    FROM pg_auth_members AS member JOIN held ON member.member = held.roleid
),
roles AS (
    SELECT oid FROM login
    UNION
    SELECT roleid FROM held
)
SELECT
    EXISTS (
        SELECT FROM held JOIN pg_roles ON pg_roles.oid = held.roleid
        WHERE rolname = :caller_role
    )
    AND NOT EXISTS (
        SELECT FROM held JOIN pg_roles ON pg_roles.oid = held.roleid
        WHERE rolname <> ALL (CAST(:admitted AS text[]))
            OR (rolname = :caller_role AND held.admin_option)
    )
    AND NOT EXISTS (
        SELECT FROM pg_roles JOIN roles USING (oid)
        WHERE rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication
    )
    AND NOT EXISTS (
        SELECT FROM pg_shdepend JOIN roles ON pg_shdepend.refobjid = roles.oid
        WHERE refclassid = 'pg_authid'::regclass
            AND deptype = 'o'
            AND dbid IN (0, (SELECT oid FROM pg_database WHERE datname = current_database()))
    )
    AND NOT EXISTS (
        SELECT FROM roles
        WHERE has_database_privilege(oid, current_database(), 'CREATE')
            OR has_database_privilege(oid, current_database(), 'TEMPORARY')
    )
    AND NOT EXISTS (
        SELECT FROM roles CROSS JOIN pg_namespace
        WHERE has_schema_privilege(roles.oid, pg_namespace.oid, 'CREATE')
    )
""")


class ReadinessRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def limit_statement_time(self) -> None:
        """Has the database cancel each later statement after about two seconds."""
        self._session.execute(
            text("SELECT set_config('statement_timeout', :timeout, true)"),
            {"timeout": f"{TIMEOUT_SECONDS}s"},
        )

    def login_is_safe(self, caller_role: str, also_admitted: Sequence[str]) -> bool:
        """Whether the login holds the caller role and nothing more."""
        safe = self._session.execute(
            LOGIN_IS_SAFE,
            {"caller_role": caller_role, "admitted": [caller_role, *also_admitted]},
        ).scalar_one()
        return bool(safe)

    def revisions(self) -> list[str] | None:
        """The rows of `alembic_version`, or None when the table does not exist."""
        exists = self._session.execute(
            text("SELECT to_regclass('public.alembic_version') IS NOT NULL")
        ).scalar_one()
        if not exists:
            return None
        rows = self._session.execute(text("SELECT version_num FROM public.alembic_version"))
        return list(rows.scalars())
