"""A roadmap's publications and the snapshot a publication pins (ADR-015 _Publication_).

Under tenant-scoped row-level security, written only in the `'publish'` or `'unpublish'`
change set open on the roadmap (STY-140, STY-141). Never ends a transaction (ADR-017
_Layering_).
"""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import Select, func, insert, select, update
from sqlalchemy.orm import Session
from sqlalchemy.sql.elements import SQLCoreOperations

from roadmaps_api.models import ChangeSet, Publication, Snapshot


def latest_roadmap_snapshot_select(
    tenant_id: SQLCoreOperations[UUID] | UUID,
    roadmap_id: SQLCoreOperations[UUID] | UUID,
) -> Select[UUID, int]:
    """The roadmap's latest snapshot-storing change set's `(snapshot_id, revision)`.

    Filters `ChangeSet.scope == 'roadmap'` and `ChangeSet.scope_id == roadmap_id` so
    PostgreSQL walks `uq_change_sets_roadmap_revision` backwards with no sort, skipping
    non-snapshot change sets (`'publish'`, `'unpublish'`) via `snapshots`, with explicit
    tenant-scoped predicates alongside forced RLS (STY-222, STY-184 D2).
    """
    return (
        select(Snapshot.id.label("id"), ChangeSet.revision.label("revision"))
        .select_from(ChangeSet)
        .join(
            Snapshot,
            (Snapshot.tenant_id == ChangeSet.tenant_id)
            & (Snapshot.change_set_id == ChangeSet.id)
            & (Snapshot.scope == "roadmap")
            & (Snapshot.scope_id == ChangeSet.scope_id),
        )
        .where(
            ChangeSet.tenant_id == tenant_id,
            ChangeSet.scope == "roadmap",
            ChangeSet.scope_id == roadmap_id,
        )
        .order_by(ChangeSet.revision.desc())
        .limit(1)
    )


@dataclass(frozen=True)
class ActivePublication:
    """A roadmap's active publication: its id and the snapshot it pins."""

    id: UUID
    snapshot_id: UUID


class PublicationsRepository:
    """One roadmap's publications in one tenant."""

    def __init__(self, session: Session, tenant_id: UUID, roadmap_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id
        self._roadmap_id = roadmap_id

    def active(self) -> ActivePublication | None:
        """The roadmap's active publication, if it is published."""
        row = self._session.execute(
            select(Publication.id, Publication.snapshot_id).where(
                Publication.tenant_id == self._tenant_id,
                Publication.roadmap_id == self._roadmap_id,
                Publication.ended_at.is_(None),
            )
        ).one_or_none()
        return None if row is None else ActivePublication(id=row.id, snapshot_id=row.snapshot_id)

    def latest_snapshot_id(self) -> UUID:
        """The snapshot the roadmap's latest snapshot-storing change set stored.

        Every roadmap has one: the change set that created or imported it stored its first.
        """
        return self._session.scalars(
            latest_roadmap_snapshot_select(self._tenant_id, self._roadmap_id)
        ).one()

    def end(self, publication_id: UUID, *, change_set_id: UUID) -> None:
        """Ends the publication in the open change set.

        At the statement's own time, or its publication's if that is later: a publication
        committed while this transaction waited for the roadmap's lock was published after
        this transaction's `now()` (STY-141 S1, S2).
        """
        self._session.execute(
            update(Publication)
            .where(Publication.tenant_id == self._tenant_id, Publication.id == publication_id)
            .values(
                ended_at=func.greatest(func.clock_timestamp(), Publication.published_at),
                ended_by_change_set_id=change_set_id,
            )
        )

    def publish(self, snapshot_id: UUID, *, change_set_id: UUID) -> None:
        """Adds the roadmap's active publication of the snapshot, in its open change set.

        End any active one first: the roadmap's one active publication is checked row by
        row (`uq_publications_tenant_id_roadmap_id_active`).
        """
        self._session.execute(
            insert(Publication).values(
                tenant_id=self._tenant_id,
                roadmap_id=self._roadmap_id,
                snapshot_id=snapshot_id,
                published_by_change_set_id=change_set_id,
            )
        )
