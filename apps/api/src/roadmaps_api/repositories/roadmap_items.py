"""A roadmap's items and their links, under tenant-scoped row-level security (STY-137 S2).

Each read is one query, whatever the number of items. Never ends a transaction (ADR-017
_Layering_).
"""

from collections.abc import Sequence
from uuid import UUID

from sqlalchemy import Row, case, func, select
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


class RoadmapItemsRepository:
    """One tenant's roadmap items, read a roadmap at a time."""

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
