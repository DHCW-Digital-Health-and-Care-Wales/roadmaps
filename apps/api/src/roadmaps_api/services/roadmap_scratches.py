"""Service for `GET`, `PUT` and `DELETE …/scratch` (ADR-015 _Editing_, STY-153, STY-220, STY-221).

Reads, writes and discards the caller's private scratch of a roadmap they may edit, each
in one transaction of a session carrying their tenant and person, which the table's
owner-only row-level security binds the row to (STY-143). A scratch is never history: no
route opens a change set or moves a revision. `GET` runs in one strictly read-only
snapshot (`begin_one_snapshot`) taking no row locks (STY-183 D2, D8); `PUT` requires
`expectedVersion` (`None` create-only, UUID update-only); `DELETE` takes optional
`expectedVersion` (STY-183 D4, D5). `read_stored_scratch` is the one stored-scratch reader
shared with `POST …/save` and `POST …/save-and-publish` (STY-183 D3).
"""

import logging
from dataclasses import dataclass
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import Depends
from pydantic import ValidationError

from roadmaps_api.authz import TenantContext
from roadmaps_api.database import begin_one_snapshot
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.models import RoadmapScratch
from roadmaps_api.repositories.lists import TenantListsRepository
from roadmaps_api.repositories.roadmap_scratches import RoadmapScratchesRepository, ScratchVersion
from roadmaps_api.scratch_payload import SCRATCH_SCHEMA_VERSION, RoadmapScratchPayload
from roadmaps_api.services.edit_rights import hold_edit_right, refuse_unless_editable
from roadmaps_api.services.lists import RoadmapTag, tag_entry

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ReadScratch:
    """A caller's validated scratch and the tenant tags its payload references (STY-183 D2, D8)."""

    version: UUID
    base_revision: int
    updated_at: datetime
    payload: RoadmapScratchPayload
    tags: tuple[RoadmapTag, ...]


def read_stored_scratch(scratch: RoadmapScratch) -> RoadmapScratchPayload:
    """Parses a stored scratch row for its schema version, refusing unreadable rows (STY-183 D3).

    The database holds a payload only to "a JSON object of at most 2 MiB" (STY-143), so
    every reader (`GET …/scratch`, `POST …/save` and `POST …/save-and-publish`) validates
    the stored row through the bounded model for its schema version (including details
    length before pattern and `lastUpdated` against UTC+14's today). An unreadable row is
    logged with parsed row UUIDs and a closed reason name alone — never payload text — and
    refused with `409 scratch.unreadable` so callers can offer unconditional Discard.
    """
    if scratch.schema_version != SCRATCH_SCHEMA_VERSION:
        _log_unreadable(scratch, "schema_version")
        raise ApiError(ErrorCode.SCRATCH_UNREADABLE)
    try:
        return RoadmapScratchPayload.model_validate(scratch.payload)
    except ValidationError:
        _log_unreadable(scratch, "payload")
        raise ApiError(ErrorCode.SCRATCH_UNREADABLE) from None


def _log_unreadable(scratch: RoadmapScratch, reason: Literal["schema_version", "payload"]) -> None:
    logger.warning(
        "roadmap_scratch.unreadable",
        extra={
            "tenant_id": str(scratch.tenant_id),
            "person_id": str(scratch.person_id),
            "roadmap_id": str(scratch.roadmap_id),
            "reason": reason,
        },
    )


class RoadmapScratchesService:
    """Keeps each person's scratch of the roadmaps they may edit."""

    def get_scratch(self, tenant: TenantContext, roadmap_id: UUID) -> ReadScratch | None:
        """Reads the caller's own scratch and its referenced tenant tags in one read-only snapshot.

        A missing or retired roadmap answers `404` before one the caller may not edit
        answers `403`, taking no row lock (`refuse_unless_editable`, ADR-015 _STY-166
        amendments_). Returns `None` when the caller holds no scratch; refuses an
        unreadable stored row with `409 scratch.unreadable` (STY-183 D2, D3, D8).
        """
        with tenant.open_session() as session:
            begin_one_snapshot(session)
            refuse_unless_editable(session, tenant, roadmap_id)
            stored = RoadmapScratchesRepository(session, tenant.tenant_id, tenant.person_id).get(
                roadmap_id
            )
            if stored is None:
                return None
            payload = read_stored_scratch(stored)
            referenced = TenantListsRepository(session, tenant.tenant_id).tags(
                payload.referenced_tag_ids()
            )
            return ReadScratch(
                version=stored.version,
                base_revision=stored.base_revision,
                updated_at=stored.updated_at,
                payload=payload,
                tags=tuple(tag_entry(tag) for tag in referenced),
            )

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
        expected_version: UUID | None,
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
