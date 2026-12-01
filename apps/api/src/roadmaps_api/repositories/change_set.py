"""Repositories for change-set open, sign-off and summary reads, one per scope.

Each calls its scope's person-scoped `roadmaps_history_definer` `SECURITY DEFINER`
routines (STY-103 D15, STY-115 S3) and never ends a SQL transaction (ADR-017
_Layering_).
"""

from dataclasses import dataclass
from typing import ClassVar
from uuid import UUID

from sqlalchemy import TextClause, select, text
from sqlalchemy.orm import Session

from roadmaps_api.models import ChangeSummary


@dataclass(frozen=True)
class ChangeSetOpenResult:
    change_set_id: UUID
    revision: int
    is_replay: bool


class ChangeSetRepository:
    """A scope's change sets in one tenant; a subclass names its scope's routines."""

    _open: ClassVar[TextClause]
    _sign_off: ClassVar[TextClause]

    def __init__(self, session: Session, tenant_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id

    def open(
        self,
        *,
        idempotency_key: str,
        request_hash: bytes,
        note: str | None = None,
        batch_ref: UUID | None = None,
    ) -> ChangeSetOpenResult:
        """Locks the tenant's scope row and opens (or replays) a change set of the scope."""
        row = self._session.execute(
            self._open,
            {
                "idempotency_key": idempotency_key,
                "request_hash": request_hash,
                "note": note,
                "batch_ref": batch_ref,
            },
        ).one()
        return ChangeSetOpenResult(
            change_set_id=row.change_set_id,
            revision=row.revision,
            is_replay=row.is_replay,
        )

    def sign_off(self, change_set_id: UUID) -> None:
        """Marks the transaction's open change set of the scope completed."""
        self._session.execute(self._sign_off, {"change_set_id": change_set_id})

    def summaries_for(self, change_set_id: UUID) -> list[ChangeSummary]:
        """Returns the summaries recorded for one change set in this tenant."""
        statement = (
            select(ChangeSummary)
            .where(
                ChangeSummary.tenant_id == self._tenant_id,
                ChangeSummary.change_set_id == change_set_id,
            )
            .order_by(ChangeSummary.id)
        )
        return list(self._session.scalars(statement))


class AccessChangeSetRepository(ChangeSetRepository):
    """The tenant's access: roles, permissions, memberships and invitations (STY-103)."""

    _open = text(
        "SELECT change_set_id, revision, is_replay"
        " FROM public.open_access_change_set(:idempotency_key, :request_hash, :note, :batch_ref)"
    )
    _sign_off = text("SELECT public.sign_off_access_change_set(:change_set_id)")


class ListsChangeSetRepository(ChangeSetRepository):
    """The tenant's lists: families and categories (STY-115)."""

    _open = text(
        "SELECT change_set_id, revision, is_replay"
        " FROM public.open_lists_change_set(:idempotency_key, :request_hash, :note, :batch_ref)"
    )
    _sign_off = text("SELECT public.sign_off_lists_change_set(:change_set_id)")
