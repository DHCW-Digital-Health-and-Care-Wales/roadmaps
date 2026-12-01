"""The tenant's roadmaps, read under tenant-scoped row-level security (STY-116 S4).

Never ends a transaction (ADR-017 _Layering_).
"""

from collections.abc import Sequence
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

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
