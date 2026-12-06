"""Service for `PUT …/roadmaps/{roadmapId}/scratch` (ADR-015 _Editing_, STY-153).

Writes the caller's private scratch of a roadmap they may edit, in one transaction of a
session carrying their tenant and person, which the table's owner-only row-level security
binds the row to (STY-143). A scratch is never history: the write opens no change set and
moves no revision, and takes no `expectedVersion` until live multi-tab scratch UX lands
(D3).
"""

from typing import Annotated
from uuid import UUID

from fastapi import Depends

from roadmaps_api.authz import TenantContext
from roadmaps_api.repositories.roadmap_scratches import RoadmapScratchesRepository, ScratchVersion
from roadmaps_api.scratch_payload import SCRATCH_SCHEMA_VERSION, RoadmapScratchPayload
from roadmaps_api.services.edit_rights import refuse_unless_editable


class RoadmapScratchesService:
    """Keeps each person's scratch of the roadmaps they may edit."""

    def put_scratch(
        self,
        tenant: TenantContext,
        roadmap_id: UUID,
        *,
        base_revision: int,
        scratch: RoadmapScratchPayload,
    ) -> ScratchVersion:
        """Writes the caller's scratch of the roadmap, replacing any they had (STY-153 S1).

        A missing or retired roadmap answers `404` to every caller before one they may not
        edit answers `403` (STY-141 D3). Every write takes a fresh `version` (D4).
        """
        with tenant.open_session() as session:
            refuse_unless_editable(session, tenant, roadmap_id)
            written = RoadmapScratchesRepository(
                session, tenant.tenant_id, tenant.person_id
            ).upsert(
                roadmap_id,
                schema_version=SCRATCH_SCHEMA_VERSION,
                base_revision=base_revision,
                payload=scratch.stored_payload(),
            )
            session.commit()
            return written


def get_roadmap_scratches_service() -> RoadmapScratchesService:
    return RoadmapScratchesService()


RoadmapScratchesSvc = Annotated[RoadmapScratchesService, Depends(get_roadmap_scratches_service)]
