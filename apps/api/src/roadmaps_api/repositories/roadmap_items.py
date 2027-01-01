"""A roadmap's items and their links, under tenant-scoped row-level security.

Read for one roadmap (STY-137 S2) or several at once (STY-318), each read one query
whatever the number of roadmaps or items, and written by a save in its open `'save'`
change set (STY-147 S3): one statement for each item whose fields change, and one for each
other kind of write. Never ends a transaction (ADR-017 _Layering_).
"""

from collections.abc import Collection, Iterable, Sequence
from dataclasses import dataclass
from typing import Final
from uuid import UUID

from sqlalchemy import (
    ARRAY,
    Integer,
    Row,
    TableValuedAlias,
    Text,
    Uuid,
    bindparam,
    case,
    column,
    delete,
    func,
    insert,
    literal,
    select,
    text,
    tuple_,
    update,
    values,
)
from sqlalchemy.orm import InstrumentedAttribute, Session

from roadmaps_api.item_placements import ROADMAP_ITEM_PLACEMENTS
from roadmaps_api.models import (
    ItemOrganisation,
    ItemTag,
    RoadmapItem,
    Tag,
)
from roadmaps_api.repositories.field_columns import FieldColumns, columns_written
from roadmaps_api.roadmap_merge import ItemField, ItemFieldWrite, NewItem

# Placements in the order a roadmap's page shows them (ADR-014).
_PAGE_ORDER = case(
    {placement: index for index, placement in enumerate(ROADMAP_ITEM_PLACEMENTS)},
    value=RoadmapItem.placement,
)


# Each of an item's fields a save writes as a column; its placement, tags and
# organisations are moved and linked instead (STY-147 D4).
_FIELD_COLUMNS: Final[FieldColumns[ItemField]] = {
    "title": (RoadmapItem.title_en, None),
    "description": (RoadmapItem.description_en, RoadmapItem.description_cy),
    "expectedOutcome": (RoadmapItem.expected_outcome_en, RoadmapItem.expected_outcome_cy),
    "phase": (RoadmapItem.phase_en, RoadmapItem.phase_cy),
    "details": (RoadmapItem.details_en, RoadmapItem.details_cy),
}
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
    """One tenant's roadmap items, read for the roadmaps given and written a roadmap at a time."""

    def __init__(self, session: Session, tenant_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id

    def in_page_order(self, roadmap_ids: Collection[UUID]) -> Sequence[RoadmapItem]:
        """The roadmaps' items by placement, in page order, then by position.

        Items of several roadmaps are interleaved, each roadmap's own in its page's order.
        """
        statement = (
            select(RoadmapItem)
            .where(
                RoadmapItem.tenant_id == self._tenant_id, RoadmapItem.roadmap_id.in_(roadmap_ids)
            )
            .order_by(_PAGE_ORDER, RoadmapItem.position)
        )
        return self._session.scalars(statement).all()

    def item_tags(self, roadmap_ids: Collection[UUID]) -> Sequence[Row[UUID, Tag]]:
        """Each `(item id, tag)` the roadmaps' items are marked with, retired tags too.

        By the tag's English name as its unique key folds it, then by id (STY-137 D1).
        """
        statement = (
            select(ItemTag.item_id, Tag)
            .join(Tag, (Tag.tenant_id == ItemTag.tenant_id) & (Tag.id == ItemTag.tag_id))
            .where(ItemTag.tenant_id == self._tenant_id, ItemTag.roadmap_id.in_(roadmap_ids))
            .order_by(func.lower(func.btrim(Tag.name_en)), Tag.id)
        )
        return self._session.execute(statement).all()

    def item_organisation_ids(self, roadmap_ids: Collection[UUID]) -> Sequence[Row[UUID, UUID]]:
        """Each `(item id, organisation id)` the roadmaps' items are for, by organisation id.

        Retired organisations too: what references an entry keeps it (ADR-015).
        """
        statement = (
            select(ItemOrganisation.item_id, ItemOrganisation.organisation_id)
            .where(
                ItemOrganisation.tenant_id == self._tenant_id,
                ItemOrganisation.roadmap_id.in_(roadmap_ids),
            )
            .order_by(ItemOrganisation.organisation_id)
        )
        return self._session.execute(statement).all()

    def ids_taken_elsewhere(self, roadmap_id: UUID, item_ids: Collection[UUID]) -> bool:
        """Whether any id is held by an item of another roadmap, in any tenant (TM-40).

        Asked through `roadmap_item_ids_taken_elsewhere`, a `SECURITY DEFINER` routine, as
        row-level security hides other tenants' items: it answers yes or no alone, and only
        within the roadmap's open `'save'` change set. An id this roadmap holds is not
        elsewhere.
        """
        return bool(
            self._session.scalar(
                _IDS_TAKEN_ELSEWHERE, {"roadmap_id": roadmap_id, "item_ids": list(item_ids)}
            )
        )

    def write_fields(self, roadmap_id: UUID, writes: Iterable[ItemFieldWrite]) -> None:
        """Writes the items' fields a save's merge writes, one statement for each item.

        A cleared optional English field's Welsh goes with it (STY-147 D4). An item's
        placement, tags and organisations are left to `move` and the link writes.
        """
        by_item: dict[UUID, list[ItemFieldWrite]] = {}
        for write in writes:
            if write.field in _FIELD_COLUMNS:
                by_item.setdefault(write.item_id, []).append(write)
        for item_id, item_writes in by_item.items():
            self._session.execute(
                update(RoadmapItem)
                .where(
                    RoadmapItem.tenant_id == self._tenant_id,
                    RoadmapItem.roadmap_id == roadmap_id,
                    RoadmapItem.id == item_id,
                )
                .values({**columns_written(item_writes, _FIELD_COLUMNS), "updated_at": func.now()})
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

    def add(self, roadmap_id: UUID, new_items: Sequence[tuple[NewItem, ItemPosition]]) -> None:
        """Inserts each new item, in English, where it is to sit, in one statement.

        An id any tenant's item holds raises `IntegrityError` on `pk_roadmap_items`, or on
        `uq_roadmap_items_tenant_id_id` should PostgreSQL meet that key first.
        """
        self._session.execute(
            insert(RoadmapItem).values(
                [
                    {
                        RoadmapItem.tenant_id: self._tenant_id,
                        RoadmapItem.roadmap_id: roadmap_id,
                        RoadmapItem.id: new_item.id,
                        RoadmapItem.placement: at.placement,
                        RoadmapItem.position: at.position,
                        RoadmapItem.title_en: new_item.title,
                        RoadmapItem.description_en: new_item.description,
                        RoadmapItem.expected_outcome_en: new_item.expected_outcome,
                        RoadmapItem.phase_en: new_item.phase,
                        RoadmapItem.details_en: new_item.details,
                    }
                    for new_item, at in new_items
                ]
            )
        )

    def link_tags(self, roadmap_id: UUID, links: Iterable[ItemLinks]) -> None:
        """Marks each item with the tags given, in one statement."""
        self._link(ItemTag, ItemTag.tag_id, roadmap_id, links)

    def unlink_tags(self, roadmap_id: UUID, links: Iterable[ItemLinks]) -> None:
        """Takes the tags given off each item, in one statement."""
        self._unlink(ItemTag, ItemTag.tag_id, roadmap_id, links)

    def link_organisations(self, roadmap_id: UUID, links: Iterable[ItemLinks]) -> None:
        """Gives each item the organisations given, in one statement."""
        self._link(ItemOrganisation, ItemOrganisation.organisation_id, roadmap_id, links)

    def unlink_organisations(self, roadmap_id: UUID, links: Iterable[ItemLinks]) -> None:
        """Takes the organisations given off each item, in one statement."""
        self._unlink(ItemOrganisation, ItemOrganisation.organisation_id, roadmap_id, links)

    def _link(
        self,
        model: type[ItemTag | ItemOrganisation],
        entry: InstrumentedAttribute[UUID],
        roadmap_id: UUID,
        links: Iterable[ItemLinks],
    ) -> None:
        if (pairs := _pairs(links)) is not None:
            self._session.execute(
                insert(model).from_select(
                    [model.tenant_id, model.roadmap_id, model.item_id, entry],
                    select(
                        literal(self._tenant_id, Uuid),
                        literal(roadmap_id, Uuid),
                        pairs.c.item_id,
                        pairs.c.entry_id,
                    ),
                )
            )

    def _unlink(
        self,
        model: type[ItemTag | ItemOrganisation],
        entry: InstrumentedAttribute[UUID],
        roadmap_id: UUID,
        links: Iterable[ItemLinks],
    ) -> None:
        if (pairs := _pairs(links)) is not None:
            self._session.execute(
                delete(model).where(
                    model.tenant_id == self._tenant_id,
                    model.roadmap_id == roadmap_id,
                    tuple_(model.item_id, entry).in_(select(pairs.c.item_id, pairs.c.entry_id)),
                )
            )


def _pairs(links: Iterable[ItemLinks]) -> TableValuedAlias | None:
    """Each `(item id, entry id)` as rows of two arrays, `None` for none.

    Two parameters however many links a save changes: a bounded scratch may change more
    than the 65,535 parameters one statement binds.
    """
    pairs = [(link.item_id, entry_id) for link in links for entry_id in sorted(link.entry_ids)]
    if not pairs:
        return None
    item_ids, entry_ids = zip(*pairs, strict=True)
    return (
        func.unnest(
            bindparam("item_ids", list(item_ids), type_=ARRAY(Uuid)),
            bindparam("entry_ids", list(entry_ids), type_=ARRAY(Uuid)),
        )
        .table_valued(column("item_id", Uuid), column("entry_id", Uuid))
        .render_derived(name="pairs")
    )
