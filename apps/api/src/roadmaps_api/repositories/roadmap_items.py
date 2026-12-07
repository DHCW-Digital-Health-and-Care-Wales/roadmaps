"""A roadmap's items and their links, under tenant-scoped row-level security.

Read a roadmap at a time (STY-137 S2), each read one query whatever the number of items,
and written by a save in its open `'roadmap'` change set (STY-147 S3), each kind of write
one statement. Never ends a transaction (ADR-017 _Layering_).
"""

from collections.abc import Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Final
from uuid import UUID

from sqlalchemy import (
    ARRAY,
    Integer,
    Row,
    Text,
    Uuid,
    bindparam,
    case,
    column,
    delete,
    func,
    insert,
    select,
    text,
    tuple_,
    update,
    values,
)
from sqlalchemy.orm import Session

from roadmaps_api.item_placements import ROADMAP_ITEM_PLACEMENTS
from roadmaps_api.models import (
    ItemOrganisation,
    ItemTag,
    RoadmapItem,
    Tag,
)

# Placements in the order a roadmap's page shows them (ADR-014).
_PAGE_ORDER = case(
    {placement: index for index, placement in enumerate(ROADMAP_ITEM_PLACEMENTS)},
    value=RoadmapItem.placement,
)


_IDS_TAKEN_ELSEWHERE: Final = text(
    "SELECT public.roadmap_item_ids_taken_elsewhere(:roadmap_id, :item_ids)"
).bindparams(bindparam("item_ids", type_=ARRAY(Uuid)))


@dataclass(frozen=True)
class ItemPosition:
    """Where an item is to sit: its placement and its position there."""

    item_id: UUID
    placement: str
    position: int


@dataclass(frozen=True)
class ItemLinks:
    """An item's tags or organisations to add, or to take away."""

    item_id: UUID
    entry_ids: frozenset[UUID]


class RoadmapItemsRepository:
    """One tenant's roadmap items, read and written a roadmap at a time."""

    def __init__(self, session: Session, tenant_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id

    def in_page_order(self, roadmap_id: UUID) -> Sequence[RoadmapItem]:
        """The roadmap's items by placement, in page order, then by position."""
        statement = (
            select(RoadmapItem)
            .where(RoadmapItem.tenant_id == self._tenant_id, RoadmapItem.roadmap_id == roadmap_id)
            .order_by(_PAGE_ORDER, RoadmapItem.position)
        )
        return self._session.scalars(statement).all()

    def item_tags(self, roadmap_id: UUID) -> Sequence[Row[UUID, Tag]]:
        """Each `(item id, tag)` the roadmap's items are marked with, retired tags too.

        By the tag's English name as its unique key folds it, then by id (STY-137 D1).
        """
        statement = (
            select(ItemTag.item_id, Tag)
            .join(Tag, (Tag.tenant_id == ItemTag.tenant_id) & (Tag.id == ItemTag.tag_id))
            .where(ItemTag.tenant_id == self._tenant_id, ItemTag.roadmap_id == roadmap_id)
            .order_by(func.lower(func.btrim(Tag.name_en)), Tag.id)
        )
        return self._session.execute(statement).all()

    def item_organisation_ids(self, roadmap_id: UUID) -> Sequence[Row[UUID, UUID]]:
        """Each `(item id, organisation id)` the roadmap's items are for, by organisation id.

        Retired organisations too: what references an entry keeps it (ADR-015).
        """
        statement = (
            select(ItemOrganisation.item_id, ItemOrganisation.organisation_id)
            .where(
                ItemOrganisation.tenant_id == self._tenant_id,
                ItemOrganisation.roadmap_id == roadmap_id,
            )
            .order_by(ItemOrganisation.organisation_id)
        )
        return self._session.execute(statement).all()

    def ids_taken_elsewhere(self, roadmap_id: UUID, item_ids: Collection[UUID]) -> bool:
        """Whether any id is held by an item of another roadmap, in any tenant (TM-40).

        Asked through `roadmap_item_ids_taken_elsewhere`, a `SECURITY DEFINER` routine, as
        row-level security hides other tenants' items: it answers yes or no alone, and only
        within the open `'roadmap'` change set on the roadmap. An id this roadmap holds is
        not elsewhere.
        """
        return bool(
            self._session.scalar(
                _IDS_TAKEN_ELSEWHERE, {"roadmap_id": roadmap_id, "item_ids": list(item_ids)}
            )
        )

    def change(self, roadmap_id: UUID, item_id: UUID, columns: Mapping[str, Any]) -> None:
        """Writes the item's columns given, by name, in the open change set."""
        self._session.execute(
            update(RoadmapItem)
            .where(
                RoadmapItem.tenant_id == self._tenant_id,
                RoadmapItem.roadmap_id == roadmap_id,
                RoadmapItem.id == item_id,
            )
            .values({**columns, "updated_at": func.now()})
            .execution_options(synchronize_session=False)
        )

    def delete(self, roadmap_id: UUID, item_ids: Collection[UUID]) -> None:
        """Deletes the items, and with them their links (STY-135 D5)."""
        self._session.execute(
            delete(RoadmapItem)
            .where(
                RoadmapItem.tenant_id == self._tenant_id,
                RoadmapItem.roadmap_id == roadmap_id,
                RoadmapItem.id.in_(item_ids),
            )
            .execution_options(synchronize_session=False)
        )

    def move(self, roadmap_id: UUID, positions: Sequence[ItemPosition]) -> None:
        """Sets each item's placement and position in one statement (STY-147 D2).

        The placement's position key is checked at the end of the statement
        (`DEFERRABLE INITIALLY IMMEDIATE`, STY-135 D4), so items may swap positions.
        """
        moved = values(
            column("id", Uuid),
            column("placement", Text),
            column("position", Integer),
            name="moved",
        ).data([(at.item_id, at.placement, at.position) for at in positions])
        self._session.execute(
            update(RoadmapItem)
            .where(
                RoadmapItem.tenant_id == self._tenant_id,
                RoadmapItem.roadmap_id == roadmap_id,
                RoadmapItem.id == moved.c.id,
            )
            .values(placement=moved.c.placement, position=moved.c.position, updated_at=func.now())
            .execution_options(synchronize_session=False)
        )

    def add(self, roadmap_id: UUID, items: Sequence[Mapping[str, Any]]) -> None:
        """Inserts the items, each given by its columns, in one statement.

        An id any tenant's item holds raises `IntegrityError` on `pk_roadmap_items`.
        """
        self._session.execute(
            insert(RoadmapItem).values(
                [{**item, "tenant_id": self._tenant_id, "roadmap_id": roadmap_id} for item in items]
            )
        )

    def link_tags(self, roadmap_id: UUID, links: Iterable[ItemLinks]) -> None:
        """Marks each item with the tags given, in one statement."""
        self._link(ItemTag, ItemTag.tag_id.key, roadmap_id, links)

    def unlink_tags(self, roadmap_id: UUID, links: Iterable[ItemLinks]) -> None:
        """Takes the tags given off each item, in one statement."""
        self._unlink(ItemTag, ItemTag.tag_id.key, roadmap_id, links)

    def link_organisations(self, roadmap_id: UUID, links: Iterable[ItemLinks]) -> None:
        """Gives each item the organisations given, in one statement."""
        self._link(ItemOrganisation, ItemOrganisation.organisation_id.key, roadmap_id, links)

    def unlink_organisations(self, roadmap_id: UUID, links: Iterable[ItemLinks]) -> None:
        """Takes the organisations given off each item, in one statement."""
        self._unlink(ItemOrganisation, ItemOrganisation.organisation_id.key, roadmap_id, links)

    def _link(
        self,
        model: type[ItemTag | ItemOrganisation],
        entry_column: str,
        roadmap_id: UUID,
        links: Iterable[ItemLinks],
    ) -> None:
        rows = [
            {
                "tenant_id": self._tenant_id,
                "roadmap_id": roadmap_id,
                "item_id": link.item_id,
                entry_column: entry_id,
            }
            for link in links
            for entry_id in sorted(link.entry_ids)
        ]
        if rows:
            self._session.execute(insert(model).values(rows))

    def _unlink(
        self,
        model: type[ItemTag | ItemOrganisation],
        entry_column: str,
        roadmap_id: UUID,
        links: Iterable[ItemLinks],
    ) -> None:
        pairs = [(link.item_id, entry_id) for link in links for entry_id in link.entry_ids]
        if pairs:
            self._session.execute(
                delete(model).where(
                    model.tenant_id == self._tenant_id,
                    model.roadmap_id == roadmap_id,
                    tuple_(model.item_id, getattr(model, entry_column)).in_(pairs),
                )
            )
