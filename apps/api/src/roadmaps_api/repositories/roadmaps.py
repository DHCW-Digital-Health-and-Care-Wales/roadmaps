"""The tenant's roadmaps, under tenant-scoped row-level security (STY-116 S4, STY-128 S2).

Never ends a transaction (ADR-017 _Layering_).
"""

from collections.abc import Sequence
from uuid import UUID

from sqlalchemy import insert, select
from sqlalchemy.orm import Session, joinedload

from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import Roadmap


class RoadmapsRepository:
    """One tenant's roadmaps, with their family and category loaded in the same query."""

    def __init__(self, session: Session, tenant_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id

    def list_active(self) -> Sequence[Roadmap]:
        """Returns the tenant's roadmaps that are not retired, ordered by slug."""
        statement = (
            select(Roadmap)
            .where(Roadmap.tenant_id == self._tenant_id, Roadmap.retired_at.is_(None))
            .options(joinedload(Roadmap.family), joinedload(Roadmap.category))
            .order_by(Roadmap.slug)
        )
        return self._session.scalars(statement).all()

    def get(self, roadmap_id: UUID) -> Roadmap:
        """Returns the tenant's roadmap, retired or not; it must exist."""
        statement = (
            select(Roadmap)
            .where(Roadmap.tenant_id == self._tenant_id, Roadmap.id == roadmap_id)
            .options(joinedload(Roadmap.family), joinedload(Roadmap.category))
        )
        return self._session.scalars(statement).one()

    def get_or_none(self, roadmap_id: UUID) -> Roadmap | None:
        """Returns the tenant's roadmap, retired or not, without its family or category."""
        statement = select(Roadmap).where(
            Roadmap.tenant_id == self._tenant_id, Roadmap.id == roadmap_id
        )
        return self._session.scalars(statement).one_or_none()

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
        """Inserts an unpublished roadmap at revision 1, in its open `'create'` change set.

        A slug in use in the tenant raises `IntegrityError` on
        `uq_roadmaps_tenant_id_slug`, and an id in use in another tenant on `pk_roadmaps`.
        """
        self._session.execute(
            insert(Roadmap).values(
                id=roadmap_id,
                tenant_id=self._tenant_id,
                short_name=short_name,
                slug=slug,
                title_en=title.en,
                title_cy=title.cy,
                published=False,
                family_id=family_id,
                category_id=category_id,
                product_lead=product_lead,
                revision=1,
            )
        )
