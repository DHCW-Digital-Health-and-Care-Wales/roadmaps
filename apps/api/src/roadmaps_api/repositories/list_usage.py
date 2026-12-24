"""Which roadmaps use a list entry, in their shared draft or in what they publish (STY-273).

Under tenant-scoped row-level security. Takes no lock: what it answers may change as soon as
it is read. Never ends a transaction (ADR-017 _Layering_).
"""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import literal, select, union_all
from sqlalchemy.orm import InstrumentedAttribute, Session

from roadmaps_api.models import Publication, Roadmap, Snapshot


@dataclass(frozen=True)
class ListEntryUsage:
    """The roadmaps not retired that use an entry, by id; one may be in both."""

    draft_roadmap_ids: tuple[UUID, ...]
    published_roadmap_ids: tuple[UUID, ...]


class ListUsageRepository:
    """The use one tenant's roadmaps make of its list entries."""

    def __init__(self, session: Session, tenant_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id

    def of_family(self, family_id: UUID) -> ListEntryUsage:
        return self._of(Roadmap.family_id, family_id)

    def of_category(self, category_id: UUID) -> ListEntryUsage:
        return self._of(Roadmap.category_id, category_id)

    def _of(self, column: InstrumentedAttribute[UUID | None], entry_id: UUID) -> ListEntryUsage:
        """The roadmaps whose `column` names the entry, now or in the snapshot they publish.

        A roadmap's snapshot holds the column under its own name, as lower-case text
        (`roadmap_snapshot.py`). Only the snapshot an active publication pins counts, and a
        roadmap has at most one.
        """
        active = (Roadmap.tenant_id == self._tenant_id, Roadmap.retired_at.is_(None))
        drafts = select(Roadmap.id.label("id"), literal(value=False).label("published")).where(
            *active, column == entry_id
        )
        published = (
            select(Roadmap.id, literal(value=True))
            .select_from(Publication)
            .join(
                Snapshot,
                (Snapshot.tenant_id == Publication.tenant_id)
                & (Snapshot.id == Publication.snapshot_id)
                & (Snapshot.scope == "roadmap")
                & (Snapshot.scope_id == Publication.roadmap_id),
            )
            .join(
                Roadmap,
                (Roadmap.tenant_id == Publication.tenant_id)
                & (Roadmap.id == Publication.roadmap_id),
            )
            .where(
                *active,
                Publication.ended_at.is_(None),
                Snapshot.content[column.key].astext == str(entry_id),
            )
        )
        rows = self._session.execute(union_all(drafts, published).order_by("id")).all()
        return ListEntryUsage(
            draft_roadmap_ids=tuple(row.id for row in rows if not row.published),
            published_roadmap_ids=tuple(row.id for row in rows if row.published),
        )
