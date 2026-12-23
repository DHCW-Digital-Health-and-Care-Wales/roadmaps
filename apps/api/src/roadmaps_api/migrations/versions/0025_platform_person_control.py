"""Look up, disable and enable a person, and remove a sign-in identity (STY-259).

The four routines in `0025_platform_person_control.sql` join `roadmaps_platform_definer`'s,
which `roadmaps_platform` alone may execute; the `_internal` ones are the definer's alone.
The definer gains the columns they read and write, never an identity's subject.

Deleting an identity now clears `sessions.identity_id`, on a revoked session alone, so an
ended session is still kept for its 30 days (D3). The version before this one, which serves
while a deploy migrates, always writes that column and never reads it.
"""

from collections.abc import Sequence
from typing import Final

from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError, ddl
from roadmaps_api.roles import PLATFORM_DEFINER_ROLE, PLATFORM_ROLE

revision: str = "0025_platform_person_control"
down_revision: str | None = "0024_platform_invitations"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

REPLACED: Final = "public.revoke_open_invitations_internal(text, uuid, text, uuid, text, text)"
INTERNAL: Final = (
    "public.revoke_open_invitations_internal(text, uuid, text, uuid, text, text, uuid)",
    "public.identity_provider_internal(text)",
    "public.find_people_internal(uuid, text, text)",
    "public.find_person_to_change_internal(text, text, uuid, text, text)",
    "public.lock_person_to_change_internal(uuid, text, text, uuid, text, text)",
    "public.person_inviting_tenants_internal(uuid)",
    "public.person_access_tenants_internal(uuid)",
)
ROUTINES: Final = (
    "public.lookup_person(text, uuid, text, text, text)",
    "public.disable_person(text, uuid, text, text, bytea, text)",
    "public.enable_person(text, uuid, text, text, text)",
    "public.remove_identity(text, uuid, text, text, text, text)",
)
GRANTS: Final = (
    "SELECT (id, display_name, disabled_at) ON public.people",
    "UPDATE (disabled_at, updated_at) ON public.people",
    "SELECT (id, person_id, issuer, email, linked_at, last_sign_in_at) ON public.identities",
    "DELETE ON public.identities",
    "SELECT (id, tenant_id, person_id, role_id, created_at, ended_at) ON public.memberships",
    "SELECT (name) ON public.roles",
    "SELECT (invited_by_person_id) ON public.invitations",
    "SELECT (id, person_id, identity_id, revoked_at) ON public.sessions",
    "UPDATE (revoked_at) ON public.sessions",
    # PostgreSQL locks a row only for a role that may update a column of it.
    "SELECT (tenant_id, scope), UPDATE (updated_at) ON public.tenant_scopes",
)
# Each with its table, its command and what it admits.
POLICIES: Final = (
    ("people", "SELECT", "USING (true)"),
    ("people", "UPDATE", "USING (true) WITH CHECK (true)"),
    ("identities", "SELECT", "USING (true)"),
    ("identities", "DELETE", "USING (true)"),
    ("memberships", "SELECT", "USING (true)"),
    ("sessions", "SELECT", "USING (true)"),
    ("sessions", "UPDATE", "USING (revoked_at IS NULL) WITH CHECK (revoked_at IS NOT NULL)"),
    ("tenant_scopes", "SELECT", "USING (true)"),
    # Locks a tenant's access, and updates nothing.
    ("tenant_scopes", "UPDATE", "USING (scope = 'access') WITH CHECK (false)"),
)


def upgrade() -> None:
    op.alter_column("sessions", "identity_id", nullable=True)
    op.drop_constraint("fk_sessions_identity_id_identities", "sessions", type_="foreignkey")
    op.create_foreign_key(
        "fk_sessions_identity_id_identities",
        "sessions",
        "identities",
        ["identity_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_check_constraint(
        "identity_unless_revoked", "sessions", "revoked_at IS NOT NULL OR identity_id IS NOT NULL"
    )

    for grant in GRANTS:
        op.execute(f"GRANT {grant} TO {PLATFORM_DEFINER_ROLE}")
    for table, command, admits in POLICIES:
        op.execute(
            f"CREATE POLICY platform_definer_{command.lower()} ON public.{table}"
            f" FOR {command} TO {PLATFORM_DEFINER_ROLE} {admits}"
        )

    with ddl.as_role(PLATFORM_DEFINER_ROLE):
        op.execute(f"DROP FUNCTION {REPLACED}")
    ddl.create_routines(revision)
    ddl.revoke_from_public(*INTERNAL, *ROUTINES)
    op.execute(f"GRANT EXECUTE ON FUNCTION {', '.join(ROUTINES)} TO {PLATFORM_ROLE}")
    ddl.hand_over(PLATFORM_DEFINER_ROLE, *INTERNAL, *ROUTINES)


def downgrade() -> None:
    raise UpgradeOnlyError
