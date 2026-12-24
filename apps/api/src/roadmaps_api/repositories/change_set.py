"""Repositories for change-set open, sign-off and summary reads, one per scope.

Each calls its scope's person-scoped `roadmaps_history_definer` `SECURITY DEFINER`
routines (STY-103 D15, STY-115 S3, STY-116 S2, STY-127) and never ends a SQL transaction
(ADR-017 _Layering_). Signing off a roadmap change set stores its snapshot, unless it
publishes or unpublishes, and a lists one does when it wrote more than tags (CHO-134).
"""

from dataclasses import dataclass
from typing import Any, ClassVar, Final, Literal
from uuid import UUID

from sqlalchemy import TextClause, select, text
from sqlalchemy.orm import Session

from roadmaps_api.models import ChangeSet, ChangeSummary

_LOCK_TENANT_SCOPE: Final = text("SELECT public.lock_tenant_scope(:scope)")


@dataclass(frozen=True)
class KeyedChangeSet:
    """The change set a key was used for: who made which change to what, and its request."""

    scope: str
    scope_id: UUID | None
    kind: str
    actor_person_id: UUID | None
    request_hash: bytes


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

    def _scope_params(self) -> dict[str, Any]:
        """The open routine's parameters beyond those every scope shares."""
        return {}

    def open(
        self,
        *,
        idempotency_key: str,
        request_hash: bytes,
        note: str | None = None,
        batch_ref: UUID | None = None,
    ) -> ChangeSetOpenResult:
        """Locks the scope and opens (or replays) a change set of it."""
        row = self._session.execute(
            self._open,
            {
                **self._scope_params(),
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

    def keyed(self, idempotency_key: str) -> KeyedChangeSet | None:
        """The tenant's change set kept under the key, of any scope, if one is.

        A key is the tenant's once: each scope's open refuses one kept for another call.
        """
        row = self._session.execute(
            select(
                ChangeSet.scope,
                ChangeSet.scope_id,
                ChangeSet.kind,
                ChangeSet.actor_person_id,
                ChangeSet.request_hash,
            ).where(
                ChangeSet.tenant_id == self._tenant_id,
                ChangeSet.idempotency_key == idempotency_key,
            )
        ).one_or_none()
        return None if row is None else KeyedChangeSet(*row)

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


class TenantScopeChangeSetRepository(ChangeSetRepository):
    """A scope the tenant holds one of, whose lock is its `tenant_scopes` row."""

    scope: ClassVar[Literal["access", "lists"]]

    def lock(self) -> None:
        """Locks the scope until the transaction ends, as opening its change set does.

        A transaction that writes several scopes takes its tenant's first, then a
        roadmap's, so writers never deadlock (ADR-015 _History_, STY-127 S3).
        """
        self._session.execute(_LOCK_TENANT_SCOPE, {"scope": self.scope})


class AccessChangeSetRepository(TenantScopeChangeSetRepository):
    """The tenant's access (STY-103, STY-127).

    Its roles and their permissions, memberships, invitations and roadmap assignments.
    """

    scope = "access"

    _open = text(
        "SELECT change_set_id, revision, is_replay"
        " FROM public.open_access_change_set(:idempotency_key, :request_hash, :note, :batch_ref)"
    )
    _sign_off = text("SELECT public.sign_off_access_change_set(:change_set_id)")


class ListsChangeSetRepository(TenantScopeChangeSetRepository):
    """The tenant's lists: families, categories, organisations and tags (STY-115, STY-130)."""

    scope = "lists"

    _open = text(
        "SELECT change_set_id, revision, is_replay"
        " FROM public.open_lists_change_set(:idempotency_key, :request_hash, :note, :batch_ref)"
    )
    _sign_off = text("SELECT public.sign_off_lists_change_set(:change_set_id)")


type PersonRoadmapChangeKind = Literal["create", "save", "retire", "publish", "unpublish"]


class RoadmapChangeSetRepository(ChangeSetRepository):
    """One roadmap of the tenant, changed by a person: created, saved, retired or published.

    Opening queues on the roadmap's id, locks its row when it exists and moves its revision
    on. `'create'` opens only on a roadmap that does not exist (SQLSTATE 23505, naming no
    constraint, otherwise), from revision 0, and must insert the roadmap at 1, since
    sign-off refuses a change set whose roadmap is not at its revision (STY-116 D11);
    `'save'`, `'retire'`, `'publish'` and `'unpublish'` open only on one that does (P0001
    otherwise). A replay of the request is answered first (STY-127 S2). `'publish'` and
    `'unpublish'` write `publications` alone, and their sign-off stores no snapshot
    (STY-140 S2).
    """

    _open = text(
        "SELECT change_set_id, revision, is_replay"
        " FROM public.open_roadmap_change_set("
        " :roadmap_id, :kind, :idempotency_key, :request_hash, :note, :batch_ref)"
    )
    _sign_off = text("SELECT public.sign_off_roadmap_change_set(:change_set_id)")

    def __init__(
        self,
        session: Session,
        tenant_id: UUID,
        *,
        roadmap_id: UUID,
        kind: PersonRoadmapChangeKind,
    ) -> None:
        super().__init__(session, tenant_id)
        self._roadmap_id = roadmap_id
        self._kind = kind

    def _scope_params(self) -> dict[str, Any]:
        return {"roadmap_id": self._roadmap_id, "kind": self._kind}
