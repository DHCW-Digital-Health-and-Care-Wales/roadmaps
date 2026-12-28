"""The saves that changed a roadmap's item, read from `change_summaries` (STY-281).

An item is named by its roadmap and its id, since another roadmap's history can hold the
same id (ADR-015 _STY-147 amendments_), so each read joins the roadmap's `change_sets`. Its
own rows and its tags' and organisations' are all kept under its id
(`record_roadmap_item_change_summary`, migration `0010`). A row for `position` alone is left
out everywhere: a save writes one for each item it pushes along. Never ends a transaction
(ADR-017 _Layering_).
"""

from collections.abc import Collection, Sequence
from dataclasses import dataclass
from typing import Any, Final
from uuid import UUID

from sqlalchemy import ColumnElement, Select, and_, exists, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.orm import Session

from roadmaps_api.models import ChangeSet, ChangeSummary, Snapshot
from roadmaps_api.repositories.roadmap_snapshots import (
    ReadSnapshotsPage,
    read_snapshots_page,
    saved_snapshots_select,
)

ITEM: Final = "roadmap_item"
ITEM_TAG: Final = "item_tag"
ITEM_ORGANISATION: Final = "item_organisation"


@dataclass(frozen=True)
class ReadItemChange:
    """One `change_summaries` row of an item, and the snapshot its save stored."""

    snapshot_id: UUID
    entity_type: str
    action: str
    field: str | None
    old_value: Any
    new_value: Any


class RoadmapHistoryRepository:
    """What one tenant's saves changed on a roadmap's items."""

    def __init__(self, session: Session, tenant_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id

    def held_item(self, roadmap_id: UUID, item_id: UUID) -> bool:
        """Whether the roadmap has ever held the item, removed since or not."""
        statement = select(
            exists().where(
                ChangeSummary.tenant_id == self._tenant_id,
                ChangeSummary.entity_type == ITEM,
                ChangeSummary.entity_id == item_id,
                _in_roadmap(roadmap_id),
            )
        )
        return bool(self._session.scalar(statement))

    def list_item_saves(
        self, roadmap_id: UUID, item_id: UUID, *, limit: int, before_revision: int | None
    ) -> ReadSnapshotsPage:
        """Up to `limit` of the saves that changed the item, newest first, and the next cursor."""
        statement = saved_snapshots_select(
            self._tenant_id, roadmap_id, limit=limit, before_revision=before_revision
        ).where(
            exists().where(self._changes_item(item_id), ChangeSummary.change_set_id == ChangeSet.id)
        )
        return read_snapshots_page(self._session, statement, limit=limit)

    def item_changes(
        self, roadmap_id: UUID, item_id: UUID, snapshot_ids: Collection[UUID]
    ) -> Sequence[ReadItemChange]:
        """What the saves of `snapshot_ids` changed on the item, each save's in order written."""
        statement = (
            self._changes_select(roadmap_id, item_id)
            .where(Snapshot.id.in_(snapshot_ids))
            .order_by(ChangeSummary.id)
        )
        return [ReadItemChange(*row) for row in self._session.execute(statement)]

    def welsh_changes_before(
        self, roadmap_id: UUID, item_id: UUID, revision: int
    ) -> Sequence[ReadItemChange]:
        """The item's latest adding and latest change to each Welsh text, oldest first.

        Of the saves before `revision`: what tells which texts had Welsh as it began, in
        one row for each at most, however long the history (STY-281 D6).
        """
        latest = (
            self._changes_select(roadmap_id, item_id)
            .add_columns(ChangeSet.revision)
            .ext(distinct_on(ChangeSummary.field))
            .where(
                ChangeSummary.entity_type == ITEM,
                (ChangeSummary.action == "added")
                | ChangeSummary.field.endswith("_cy", autoescape=True),
                ChangeSet.revision < revision,
            )
            .order_by(ChangeSummary.field, ChangeSet.revision.desc())
        )
        rows = sorted(self._session.execute(latest), key=lambda row: row.revision)
        return [ReadItemChange(*row[:-1]) for row in rows]

    def _changes_select(
        self, roadmap_id: UUID, item_id: UUID
    ) -> Select[UUID, str, str, str | None, Any, Any]:
        """The rows of the roadmap's saves that change the item, each with its snapshot."""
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
            .join(ChangeSet, _in_roadmap(roadmap_id))
            .join(
                Snapshot,
                (Snapshot.tenant_id == ChangeSet.tenant_id)
                & (Snapshot.change_set_id == ChangeSet.id),
            )
            .where(self._changes_item(item_id))
        )

    def _changes_item(self, item_id: UUID) -> ColumnElement[bool]:
        """A row that changes the item, its place in its horizon's or section's order aside."""
        return and_(
            ChangeSummary.tenant_id == self._tenant_id,
            ChangeSummary.entity_type.in_((ITEM, ITEM_TAG, ITEM_ORGANISATION)),
            ChangeSummary.entity_id == item_id,
            ChangeSummary.field.is_distinct_from("position"),
        )


def _in_roadmap(roadmap_id: UUID) -> ColumnElement[bool]:
    """Joins a summary to its change set, of the roadmap alone."""
    return and_(
        ChangeSet.tenant_id == ChangeSummary.tenant_id,
        ChangeSet.id == ChangeSummary.change_set_id,
        ChangeSet.scope == "roadmap",
        ChangeSet.scope_id == roadmap_id,
    )
