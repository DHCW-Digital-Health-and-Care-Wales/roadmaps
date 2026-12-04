"""The people assigned to lead a tenant's roadmaps (STY-127 S3, ADR-019).

Written inside the tenant's open `'access'` change set, whose triggers guard and
summarise each write. Never ends a transaction (ADR-017 _Layering_).
"""

from uuid import UUID

from sqlalchemy import insert
from sqlalchemy.orm import Session

from roadmaps_api.models import RoadmapAssignment


class RoadmapAssignmentRepository:
    """One tenant's roadmap assignments."""

    def __init__(self, session: Session, tenant_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id

    def assign(self, *, roadmap_id: UUID, person_id: UUID) -> RoadmapAssignment:
        """Inserts an active assignment of the person to the roadmap.

        Only the tenant, roadmap and person are written, the columns `roadmaps_app` may
        insert; a second active assignment of the same person raises `IntegrityError` on
        `uq_roadmap_assignments_tenant_id_roadmap_id_person_id_active`.
        """
        # An ORM add would also send `ended_at`, which the app may not insert.
        statement = (
            insert(RoadmapAssignment)
            .values(tenant_id=self._tenant_id, roadmap_id=roadmap_id, person_id=person_id)
            .returning(RoadmapAssignment)
        )
        return self._session.scalars(statement).one()
