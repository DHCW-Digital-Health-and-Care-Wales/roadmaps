"""The saves that changed one thing on a roadmap, read from `change_summaries`.

That is one of its items (STY-281) or its product details (STY-288). An item is named by its
roadmap and its id, since another roadmap's history can hold the same id (ADR-015 _STY-147
amendments_), so each read joins the roadmap's `change_sets`. Its own rows and its tags' and
organisations' are all kept under its id (`record_roadmap_item_change_summary`, migration
`0010`). Never ends a transaction (ADR-017 _Layering_).
"""

from collections.abc import Collection, Sequence
from dataclasses import dataclass
from typing import Any, Final, Self
from uuid import UUID

from sqlalchemy import ColumnElement, Select, and_, exists, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.orm import Session

from roadmaps_api.models import ChangeSet, ChangeSummary, Roadmap, Snapshot
from roadmaps_api.repositories.roadmap_snapshots import (
    ReadSnapshotsPage,
    RoadmapSnapshotsRepository,
)

ITEM: Final = "roadmap_item"
ITEM_TAG: Final = "item_tag"
ITEM_ORGANISATION: Final = "item_organisation"
_ROADMAP: Final = "roadmap"

# What a comparison counts as product details (EPC-032), and so all a roadmap's rows show.
# They also cover `slug`, `short_name`, `last_updated`, `retired_at` and, before migration
# `0011`, `published`.
_PRODUCT_DETAILS: Final = tuple(
    column.key
    for column in (
        Roadmap.title_en,
        Roadmap.title_cy,
        Roadmap.family_id,
        Roadmap.category_id,
        Roadmap.status_label_en,
        Roadmap.status_label_cy,
        Roadmap.product_lead,
        Roadmap.vision_en,
        Roadmap.vision_cy,
        Roadmap.service_description_en,
        Roadmap.service_description_cy,
    )
)


@dataclass(frozen=True)
class ReadChange:
    """One `change_summaries` row, and the snapshot its save stored."""

    snapshot_id: UUID
    entity_type: str
    action: str
    field: str | None
    old_value: Any
    new_value: Any


class RoadmapHistoryRepository:
    """What one tenant's saves changed on a roadmap's item or its product details."""

    def __init__(
        self,
        session: Session,
        tenant_id: UUID,
        roadmap_id: UUID,
        *,
        entity_type: str,
        changes: ColumnElement[bool],
    ) -> None:
        """`changes` picks the rows; those of `entity_type` hold the thing's own columns."""
        self._session = session
        self._tenant_id = tenant_id
        self._roadmap_id = roadmap_id
        self._entity_type = entity_type
        self._changes = and_(ChangeSummary.tenant_id == tenant_id, changes)

    @classmethod
    def of_item(cls, session: Session, tenant_id: UUID, roadmap_id: UUID, item_id: UUID) -> Self:
        """The item's, but for its place in its horizon's or section's order.

        A save writes a row for `position` on each item it pushes along.
        """
        return cls(
            session,
            tenant_id,
            roadmap_id,
            entity_type=ITEM,
            changes=and_(
                ChangeSummary.entity_type.in_((ITEM, ITEM_TAG, ITEM_ORGANISATION)),
                ChangeSummary.entity_id == item_id,
                ChangeSummary.field.is_distinct_from("position"),
            ),
        )

    @classmethod
    def of_product_details(cls, session: Session, tenant_id: UUID, roadmap_id: UUID) -> Self:
        """The product details', from the save that created the roadmap."""
        return cls(
            session,
            tenant_id,
            roadmap_id,
            entity_type=_ROADMAP,
            changes=and_(
                ChangeSummary.entity_type == _ROADMAP,
                ChangeSummary.entity_id == roadmap_id,
                (ChangeSummary.action == "added") | ChangeSummary.field.in_(_PRODUCT_DETAILS),
            ),
        )

    def has_any(self) -> bool:
        """Whether any save has changed it: `False` for an item the roadmap never held."""
        statement = select(exists().where(self._changes, self._in_roadmap()))
        return bool(self._session.scalar(statement))

    def list_saves(self, *, limit: int, before_revision: int | None) -> ReadSnapshotsPage:
        """Up to `limit` of the saves that changed it, newest first, and the next cursor."""
        return RoadmapSnapshotsRepository(self._session, self._tenant_id).list_saves_where(
            self._roadmap_id,
            exists().where(self._changes, ChangeSummary.change_set_id == ChangeSet.id),
            limit=limit,
            before_revision=before_revision,
        )

    def changes(self, snapshot_ids: Collection[UUID]) -> Sequence[ReadChange]:
        """What the saves of `snapshot_ids` changed on it, each save's in order written."""
        if not snapshot_ids:
            return ()
        statement = (
            self._changes_select().where(Snapshot.id.in_(snapshot_ids)).order_by(ChangeSummary.id)
        )
        return [ReadChange(*row) for row in self._session.execute(statement)]

    def welsh_changes_before(self, revision: int) -> Sequence[ReadChange]:
        """Its latest adding and latest change to each Welsh text, oldest first.

        Of the saves before `revision`: what tells which texts had Welsh as it began, in
        one row for each at most, however long the history (STY-281 D6).
        """
        latest = (
            self._changes_select()
            .add_columns(ChangeSet.revision)
            .ext(distinct_on(ChangeSummary.field))
            .where(
                ChangeSummary.entity_type == self._entity_type,
                (ChangeSummary.action == "added")
                | ChangeSummary.field.endswith("_cy", autoescape=True),
                ChangeSet.revision < revision,
            )
            .order_by(ChangeSummary.field, ChangeSet.revision.desc())
        )
        rows = sorted(self._session.execute(latest), key=lambda row: row.revision)
        return [ReadChange(*row[:-1]) for row in rows]

    def _changes_select(self) -> Select[UUID, str, str, str | None, Any, Any]:
        """The rows of the roadmap's saves that change it, each with its snapshot."""
        return (
            select(
                Snapshot.id,
                ChangeSummary.entity_type,
                ChangeSummary.action,
                ChangeSummary.field,
                ChangeSummary.old_value,
                ChangeSummary.new_value,
            )
            .select_from(ChangeSummary)
            .join(ChangeSet, self._in_roadmap())
            .join(
                Snapshot,
                (Snapshot.tenant_id == ChangeSet.tenant_id)
                & (Snapshot.change_set_id == ChangeSet.id),
            )
            .where(self._changes)
        )

    def _in_roadmap(self) -> ColumnElement[bool]:
        """Joins a summary to its change set, of the roadmap alone."""
        return and_(
            ChangeSet.tenant_id == ChangeSummary.tenant_id,
            ChangeSet.id == ChangeSummary.change_set_id,
            ChangeSet.scope == "roadmap",
            ChangeSet.scope_id == self._roadmap_id,
        )
