"""Tell the API when a redemption creates a person, and for which invitation (CHO-148 S2).

`redeem_invitation` returns three more columns, `new_person`, `tenant_id` and
`invitation_id`, so the API can log `platform.person_created` beside the audit row the
routine writes. PostgreSQL cannot replace a function whose returned columns change, so
this drops and recreates it in one transaction, as `0019` did, giving back its owner and
grants. Its body is `0022`'s but for the row it returns. The previous API names the five
columns it reads, which come first and unchanged, so it runs on while a deploy migrates.
"""

from collections.abc import Sequence
from typing import Final

from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError, ddl
from roadmaps_api.roles import APP_ROLE, AUTH_DEFINER_ROLE

revision: str = "0029_redemption_new_person"
down_revision: str | None = "0028_tag_history_in_summaries"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ROUTINE: Final = "public.redeem_invitation(uuid, text, text, text, text, text, bytea)"


def upgrade() -> None:
    with ddl.as_role(AUTH_DEFINER_ROLE):
        op.execute(f"DROP FUNCTION {ROUTINE}")
    ddl.create_routines(revision)
    ddl.revoke_from_public(ROUTINE)
    op.execute(f"GRANT EXECUTE ON FUNCTION {ROUTINE} TO {APP_ROLE}")
    ddl.hand_over(AUTH_DEFINER_ROLE, ROUTINE)


def downgrade() -> None:
    raise UpgradeOnlyError
