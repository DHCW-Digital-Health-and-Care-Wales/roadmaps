"""Which roadmaps use a list entry, in their shared draft or in what they publish (STY-273).

And, for an organisation, how many of their items do (STY-243).

Under tenant-scoped row-level security. Takes no lock: what it answers may change as soon as
it is read. Never ends a transaction (ADR-017 _Layering_).
"""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import ColumnElement, Select, case, column, func, literal, select, true, union_all
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import InstrumentedAttribute, Session

from roadmaps_api.models import ItemOrganisation, Publication, Roadmap, Snapshot


@dataclass(frozen=True)
class ListEntryUsage:
    """The roadmaps not retired that use an entry, by id; one may be in both."""

    draft_roadmap_ids: tuple[UUID, ...]
    published_roadmap_ids: tuple[UUID, ...]


@dataclass(frozen=True)
class OrganisationUsage(ListEntryUsage):
    """An organisation's roadmaps, and how many items they hold for it, draft and published."""

    draft_item_count: int
    published_item_count: int


class ListUsageRepository:
    """The use one tenant's roadmaps make of its list entries."""

    def __init__(self, session: Session, tenant_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id

    def of_family(self, family_id: UUID) -> ListEntryUsage:
        return self._of(Roadmap.family_id, family_id)

    def of_category(self, category_id: UUID) -> ListEntryUsage:
        return self._of(Roadmap.category_id, category_id)

    def of_organisation(self, organisation_id: UUID) -> OrganisationUsage:
        """The roadmaps with an item for the organisation, now or in the snapshot they publish.

        A snapshot's item lists its organisations as lower-case text, and counts once however
        often it names one. Whatever an older snapshot holds in place of its items, or of an
        item's organisations, counts as none: the `CASE` keeps the function from a value that
        is no array, whichever order PostgreSQL runs the joins in.
        """
        items = Snapshot.content["items"]
        item = (
            func.jsonb_array_elements(
                case((func.jsonb_typeof(items) == "array", items), else_=literal([], JSONB))
            )
            .table_valued(column("value", JSONB))
            .lateral("item")
        )
        drafts = (
            select(
                Roadmap.id.label("id"),
                literal(value=False).label("published"),
                func.count().label("items"),
            )
            .select_from(ItemOrganisation)
            .join(
                Roadmap,
                (Roadmap.tenant_id == ItemOrganisation.tenant_id)
                & (Roadmap.id == ItemOrganisation.roadmap_id),
            )
            .where(*self._not_retired(), ItemOrganisation.organisation_id == organisation_id)
            .group_by(Roadmap.id)
        )
        published = (
            self._publishing(select(Roadmap.id, literal(value=True), func.count()))
            .join(item, true())
            .where(item.c.value["organisation_ids"].contains([str(organisation_id)]))
            .group_by(Roadmap.id)
        )
        rows = self._session.execute(union_all(drafts, published).order_by("id")).all()
        return OrganisationUsage(
            draft_roadmap_ids=tuple(row.id for row in rows if not row.published),
            published_roadmap_ids=tuple(row.id for row in rows if row.published),
            draft_item_count=sum(row.items for row in rows if not row.published),
            published_item_count=sum(row.items for row in rows if row.published),
        )

    def _of(
        self, roadmap_column: InstrumentedAttribute[UUID | None], entry_id: UUID
    ) -> ListEntryUsage:
        """The roadmaps whose `roadmap_column` names the entry, now or in the snapshot they publish.

        A roadmap's snapshot holds the column under its own name, as lower-case text
        (`roadmap_snapshot.py`). Only the snapshot an active publication pins counts, and a
        roadmap has at most one.
        """
        drafts = select(Roadmap.id.label("id"), literal(value=False).label("published")).where(
            *self._not_retired(), roadmap_column == entry_id
        )
        published = self._publishing(select(Roadmap.id, literal(value=True))).where(
            Snapshot.content[roadmap_column.key].astext == str(entry_id)
        )
        rows = self._session.execute(union_all(drafts, published).order_by("id")).all()
        return ListEntryUsage(
            draft_roadmap_ids=tuple(row.id for row in rows if not row.published),
            published_roadmap_ids=tuple(row.id for row in rows if row.published),
        )

    def _not_retired(self) -> tuple[ColumnElement[bool], ColumnElement[bool]]:
        return Roadmap.tenant_id == self._tenant_id, Roadmap.retired_at.is_(None)

    def _publishing[*Row](self, selected: Select[*Row]) -> Select[*Row]:
        """`selected` from each roadmap not retired and the snapshot its active publication pins."""
        return (
            selected.select_from(Publication)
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
            .where(*self._not_retired(), Publication.ended_at.is_(None))
        )
