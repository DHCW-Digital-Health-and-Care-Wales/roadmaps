"""The tenant's roadmaps, under tenant-scoped row-level security (STY-116 S4, STY-128 S2).

A roadmap is published when it has an active publication (STY-140 S3); no statement here
names the frozen `roadmaps.published` column. Never ends a transaction (ADR-017
_Layering_).
"""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from typing import Final
from uuid import UUID

from sqlalchemy import Row, Select, func, insert, select, text, update
from sqlalchemy.orm import Session, joinedload

from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import Publication, Roadmap
from roadmaps_api.repositories.field_columns import FieldColumns, columns_written
from roadmaps_api.roadmap_merge import RoadmapField, RoadmapFieldWrite

# Read in the statement that reads the roadmap, so a listing makes no query per roadmap.
_HAS_ACTIVE_PUBLICATION: Final = (
    select(Publication.id)
    .where(
        Publication.tenant_id == Roadmap.tenant_id,
        Publication.roadmap_id == Roadmap.id,
        Publication.ended_at.is_(None),
    )
    .exists()
    .label("has_active_publication")
)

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
class ReadRoadmap:
    """A roadmap as read, and whether it is published."""

    roadmap: Roadmap
    published: bool


def _select_roadmaps() -> Select[Roadmap, bool]:
    return select(Roadmap, _HAS_ACTIVE_PUBLICATION)


def _read(row: Row[Roadmap, bool]) -> ReadRoadmap:
    roadmap, published = row
    return ReadRoadmap(roadmap=roadmap, published=published)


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
