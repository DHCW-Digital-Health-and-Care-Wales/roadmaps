"""Service for `PUT` and `DELETE …/scratch` (ADR-015 _Editing_, STY-153, STY-220).

Writes and discards the caller's private scratch of a roadmap they may edit, each in one
transaction of a session carrying their tenant and person, which the table's owner-only
row-level security binds the row to (STY-143). A scratch is never history: neither route
opens a change set or moves a revision. `PUT` requires `expectedVersion` (`None`
create-only, UUID update-only); `DELETE` takes optional `expectedVersion` (STY-183 D4, D5).
"""

from typing import Annotated
from uuid import UUID

from fastapi import Depends

from roadmaps_api.authz import TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.repositories.roadmap_scratches import RoadmapScratchesRepository, ScratchVersion
from roadmaps_api.scratch_payload import SCRATCH_SCHEMA_VERSION, RoadmapScratchPayload
from roadmaps_api.services.edit_rights import hold_edit_right


class RoadmapScratchesService:
    """Keeps each person's scratch of the roadmaps they may edit."""

    def put_scratch(
        self,
        tenant: TenantContext,
        roadmap_id: UUID,
        *,
        expected_version: UUID | None,
        base_revision: int,
        scratch: RoadmapScratchPayload,
    ) -> ScratchVersion:
        """Writes the caller's scratch if it matches `expected_version` (STY-220 S2, STY-183 D4).

        A missing or retired roadmap answers `404` to every caller before one they may not
        edit answers `403` (STY-141 D3). `expected_version=None` creates only when absent;
        a UUID updates only when matched; either mismatch answers `409
        scratch.version_conflict` without overwriting. Every accepted write takes a fresh
        `uuidv7()` `version` and clears `warned_at` (STY-143 D4). The caller's right is
        held until the write commits, so an access change ending it waits, then deletes the
        scratch, or commits first and the write is refused (STY-175).
        """
        with tenant.open_session() as session:
            hold_edit_right(session, tenant, roadmap_id)
            scratches = RoadmapScratchesRepository(session, tenant.tenant_id, tenant.person_id)
            payload = scratch.stored_payload()
            if expected_version is None:
                written = scratches.create(
                    roadmap_id,
                    schema_version=SCRATCH_SCHEMA_VERSION,
                    base_revision=base_revision,
                    payload=payload,
                )
            else:
                written = scratches.update(
                    roadmap_id,
                    expected_version=expected_version,
                    schema_version=SCRATCH_SCHEMA_VERSION,
                    base_revision=base_revision,
                    payload=payload,
                )
            if written is None:
                raise ApiError(ErrorCode.SCRATCH_VERSION_CONFLICT)
            session.commit()
            return written

    def delete_scratch(
        self,
        tenant: TenantContext,
        roadmap_id: UUID,
        *,
        expected_version: UUID | None = None,
    ) -> None:
        """Discards the caller's own scratch of the roadmap (STY-220 S3, STY-183 D5).

        A missing or retired roadmap answers `404` before one the caller may not edit
        answers `403`, and the caller's edit right is held `FOR SHARE` until the
        transaction ends (STY-175, ADR-015 _STY-220 amendments_). Without
        `expected_version`, any scratch is deleted unconditionally and absence converges.
        With `expected_version`, a matching scratch is deleted, absence converges, and a
        mismatched version stays untouched and raises `409 scratch.version_conflict`.
        """
        with tenant.open_session() as session:
            hold_edit_right(session, tenant, roadmap_id)
            scratches = RoadmapScratchesRepository(session, tenant.tenant_id, tenant.person_id)
            deleted = scratches.delete(roadmap_id, version=expected_version)
            if not deleted:
                if expected_version is not None and scratches.exists(roadmap_id):
                    raise ApiError(ErrorCode.SCRATCH_VERSION_CONFLICT)
                return
            session.commit()


def get_roadmap_scratches_service() -> RoadmapScratchesService:
    return RoadmapScratchesService()


RoadmapScratchesSvc = Annotated[RoadmapScratchesService, Depends(get_roadmap_scratches_service)]
