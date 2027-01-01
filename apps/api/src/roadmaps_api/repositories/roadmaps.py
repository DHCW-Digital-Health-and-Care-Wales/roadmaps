"""The tenant's roadmaps, under tenant-scoped row-level security (STY-116 S4, STY-128 S2).

A roadmap's publication status comes from its active publication and latest saved snapshot
(STY-140 S3, STY-222, STY-184 D2); no statement here names the frozen `roadmaps.published`
column. Never ends a transaction (ADR-017 _Layering_).
"""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Final, cast
from uuid import UUID

from sqlalchemy import ColumnElement, Row, Select, func, insert, select, text, true, update
from sqlalchemy.orm import Session, aliased, joinedload
from sqlalchemy.sql.elements import SQLCoreOperations

from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import ChangeSet, Publication, Roadmap, Snapshot
from roadmaps_api.repositories.field_columns import FieldColumns, columns_written
from roadmaps_api.repositories.publications import latest_roadmap_snapshot_select
from roadmaps_api.roadmap_merge import RoadmapField, RoadmapFieldWrite

# Read in the statement that reads the roadmap, so a listing makes no query per roadmap
# (STY-222, STY-184 D2). Every join keeps explicit tenant-scoped predicates alongside
# forced RLS; the lateral subquery walks `uq_change_sets_roadmap_revision` backwards.
_LATEST_SNAPSHOT: Final = latest_roadmap_snapshot_select(Roadmap.tenant_id, Roadmap.id).lateral(
    "latest_snapshot"
)
_PUBLISHED_SNAPSHOT: Final = aliased(Snapshot, name="published_snapshot")
_PUBLISHED_CHANGE_SET: Final = aliased(ChangeSet, name="published_change_set")

# The queue an open of a change set on the roadmap waits on before its row (STY-116 D11),
# keyed as `open_roadmap_change_set_internal` keys it.
_QUEUE_ON_ROADMAP: Final = text(
    "SELECT pg_advisory_xact_lock(hashtextextended("
    "'roadmap:' || CAST(:tenant_id AS text) || ':' || CAST(:roadmap_id AS text), 0))"
)

# Each field a save writes, never `retired_at` or `published` (STY-147 D4).
_FIELD_COLUMNS: Final[FieldColumns[RoadmapField]] = {
    "title": (Roadmap.title_en, None),
    "statusLabel": (Roadmap.status_label_en, Roadmap.status_label_cy),
    "productLead": (Roadmap.product_lead, None),
    "vision": (Roadmap.vision_en, Roadmap.vision_cy),
    "serviceDescription": (Roadmap.service_description_en, Roadmap.service_description_cy),
    "familyId": (Roadmap.family_id, None),
    "categoryId": (Roadmap.category_id, None),
    "lastUpdated": (Roadmap.last_updated, None),
}


@dataclass(frozen=True)
class LatestSnapshot:
    """The roadmap's latest saved snapshot: its id and the change-set revision that stored it."""

    id: UUID
    revision: int


@dataclass(frozen=True)
class RoadmapPublication:
    """The roadmap's active publication: pinned snapshot id, its revision and publication time."""

    snapshot_id: UUID
    revision: int
    published_at: datetime


@dataclass(frozen=True)
class ReadRoadmap:
    """A roadmap as read, with its latest saved snapshot and active publication if any."""

    roadmap: Roadmap
    latest_snapshot: LatestSnapshot
    publication: RoadmapPublication | None


def _outer[T](column: SQLCoreOperations[T]) -> ColumnElement[T | None]:
    """Marks an outer-joined `NOT NULL` column nullable for static typing."""
    return cast("ColumnElement[T | None]", column)


def _select_roadmaps() -> Select[Roadmap, UUID, int, UUID | None, int | None, datetime | None]:
    return (
        select(
            Roadmap,
            _LATEST_SNAPSHOT.c.id.label("latest_snapshot_id"),
            _LATEST_SNAPSHOT.c.revision.label("latest_snapshot_revision"),
            _outer(Publication.snapshot_id).label("published_snapshot_id"),
            _outer(_PUBLISHED_CHANGE_SET.revision).label("published_revision"),
            _outer(Publication.published_at).label("published_at"),
        )
        .select_from(Roadmap)
        .join(_LATEST_SNAPSHOT, true())
        .outerjoin(
            Publication,
            (Publication.tenant_id == Roadmap.tenant_id)
            & (Publication.roadmap_id == Roadmap.id)
            & Publication.ended_at.is_(None),
        )
        .outerjoin(
            _PUBLISHED_SNAPSHOT,
            (_PUBLISHED_SNAPSHOT.tenant_id == Publication.tenant_id)
            & (_PUBLISHED_SNAPSHOT.scope == "roadmap")
            & (_PUBLISHED_SNAPSHOT.scope_id == Publication.roadmap_id)
            & (_PUBLISHED_SNAPSHOT.id == Publication.snapshot_id),
        )
        .outerjoin(
            _PUBLISHED_CHANGE_SET,
            (_PUBLISHED_CHANGE_SET.tenant_id == _PUBLISHED_SNAPSHOT.tenant_id)
            & (_PUBLISHED_CHANGE_SET.id == _PUBLISHED_SNAPSHOT.change_set_id)
            & (_PUBLISHED_CHANGE_SET.scope == "roadmap")
            & (_PUBLISHED_CHANGE_SET.scope_id == _PUBLISHED_SNAPSHOT.scope_id),
        )
    )


def _read(
    row: Row[Roadmap, UUID, int, UUID | None, int | None, datetime | None],
) -> ReadRoadmap:
    (
        roadmap,
        latest_snapshot_id,
        latest_snapshot_revision,
        published_snapshot_id,
        published_revision,
        published_at,
    ) = row
    publication: RoadmapPublication | None = None
    if published_snapshot_id is not None:
        if (
            published_revision is None or published_at is None
        ):  # pragma: no cover - FK/CHECK and sign-off invariants guarantee both
            msg = "Active publication is missing its pinned snapshot's revision or timestamp."
            raise RuntimeError(msg)
        publication = RoadmapPublication(
            snapshot_id=published_snapshot_id,
            revision=published_revision,
            published_at=published_at,
        )
    return ReadRoadmap(
        roadmap=roadmap,
        latest_snapshot=LatestSnapshot(
            id=latest_snapshot_id,
            revision=latest_snapshot_revision,
        ),
        publication=publication,
    )


class RoadmapsRepository:
    """One tenant's roadmaps, with their family and category loaded in the same query."""

    def __init__(self, session: Session, tenant_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id

    def list_active(self) -> Sequence[ReadRoadmap]:
        """Returns the tenant's roadmaps that are not retired, ordered by slug."""
        statement = (
            _select_roadmaps()
            .where(Roadmap.tenant_id == self._tenant_id, Roadmap.retired_at.is_(None))
            .options(joinedload(Roadmap.family), joinedload(Roadmap.category))
            .order_by(Roadmap.slug)
        )
        return [_read(row) for row in self._session.execute(statement)]

    def active_revisions(self) -> dict[UUID, int]:
        """The revision of each of the tenant's roadmaps that is not retired, ordered by slug."""
        statement = (
            select(Roadmap.id, Roadmap.revision)
            .where(Roadmap.tenant_id == self._tenant_id, Roadmap.retired_at.is_(None))
            .order_by(Roadmap.slug)
        )
        return dict(self._session.execute(statement).all())

    def get(self, roadmap_id: UUID) -> ReadRoadmap:
        """Returns the tenant's roadmap, retired or not; it must exist."""
        statement = (
            _select_roadmaps()
            .where(Roadmap.tenant_id == self._tenant_id, Roadmap.id == roadmap_id)
            .options(joinedload(Roadmap.family), joinedload(Roadmap.category))
        )
        return _read(self._session.execute(statement).one())

    def get_or_none(self, roadmap_id: UUID) -> ReadRoadmap | None:
        """Returns the tenant's roadmap, retired or not, without its family or category."""
        statement = _select_roadmaps().where(
            Roadmap.tenant_id == self._tenant_id, Roadmap.id == roadmap_id
        )
        row = self._session.execute(statement).one_or_none()
        return None if row is None else _read(row)

    def is_active(self, roadmap_id: UUID) -> bool:
        """Whether the tenant has the roadmap and it is not retired, as the database holds it now.

        Reads no `Roadmap`, so no roadmap the session loaded before can answer for it.
        """
        return self._session.scalar(self._active_id(roadmap_id)) is not None

    def lock_active(self, roadmap_id: UUID) -> bool:
        """Holds an active roadmap against retirement until the access change ends.

        FOR SHARE still admits a first scratch insert's foreign-key check while we
        wait for the writer's assignment lock (STY-167 D10).
        """
        statement = self._active_id(roadmap_id).with_for_update(read=True)
        return self._session.scalar(statement) is not None

    def _active_id(self, roadmap_id: UUID) -> Select[UUID]:
        return select(Roadmap.id).where(
            Roadmap.tenant_id == self._tenant_id,
            Roadmap.id == roadmap_id,
            Roadmap.retired_at.is_(None),
        )

    def lock(self, roadmap_id: UUID) -> None:
        """Locks the roadmap until the transaction ends, as opening its change set does.

        Its queue, then its row `FOR UPDATE`, in the open's order, so a writer that locks
        first and opens after never waits in a cycle with one that opens (STY-148 D4).
        Opening a change set in this transaction then waits on neither.
        """
        params = {"tenant_id": self._tenant_id, "roadmap_id": roadmap_id}
        self._session.execute(_QUEUE_ON_ROADMAP, params)
        self._session.execute(
            select(Roadmap.id)
            .where(Roadmap.tenant_id == self._tenant_id, Roadmap.id == roadmap_id)
            .with_for_update()
        )

    def create(  # noqa: PLR0913 - one keyword per column a new roadmap is given
        self,
        *,
        roadmap_id: UUID,
        short_name: str,
        slug: str,
        title: LocalisedText,
        family_id: UUID | None,
        category_id: UUID | None,
        product_lead: str | None,
    ) -> None:
        """Inserts a roadmap at revision 1, in its open `'create'` change set.

        It is unpublished, having no publication. A slug in use in the tenant raises
        `IntegrityError` on `uq_roadmaps_tenant_id_slug`, and an id in use in another tenant
        on `pk_roadmaps`.
        """
        self._session.execute(
            insert(Roadmap).values(
                id=roadmap_id,
                tenant_id=self._tenant_id,
                short_name=short_name,
                slug=slug,
                title_en=title.en,
                title_cy=title.cy,
                family_id=family_id,
                category_id=category_id,
                product_lead=product_lead,
                revision=1,
            )
        )

    def write_fields(self, roadmap_id: UUID, writes: Iterable[RoadmapFieldWrite]) -> None:
        """Writes the fields a save's merge writes, in its open change set.

        A cleared optional English field's Welsh goes with it (STY-147 D4). Never the
        roadmap's `revision`, which opening the change set moved (STY-116 D6).
        """
        self._session.execute(
            update(Roadmap)
            .where(Roadmap.tenant_id == self._tenant_id, Roadmap.id == roadmap_id)
            .values({**columns_written(writes, _FIELD_COLUMNS), "updated_at": func.now()})
            .execution_options(synchronize_session=False)
        )
