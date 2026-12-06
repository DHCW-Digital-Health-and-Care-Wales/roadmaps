"""A person's private scratches of a tenant's roadmaps (ADR-015 _Editing_, STY-143).

Under owner-only forced row-level security, so a session reaches only the scratches of
its own tenant and person. A scratch write is never history and opens no change set.
Never ends a transaction (ADR-017 _Layering_).
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from roadmaps_api.models import RoadmapScratch


@dataclass(frozen=True)
class ScratchVersion:
    """What a scratch write left: its new version and when it was written."""

    version: UUID
    updated_at: datetime


class RoadmapScratchesRepository:
    """One person's scratches in one tenant."""

    def __init__(self, session: Session, tenant_id: UUID, person_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id
        self._person_id = person_id

    def upsert(
        self,
        roadmap_id: UUID,
        *,
        schema_version: int,
        base_revision: int,
        payload: dict[str, Any],
    ) -> ScratchVersion:
        """Writes the person's scratch of the roadmap, replacing any they had.

        Every write takes a fresh `uuidv7()` `version`, the insert's by its default, and
        clears `warned_at` (STY-143 D4). Row-level security refuses a tenant or person
        other than the session's with `InsufficientPrivilege`.
        """
        statement = insert(RoadmapScratch).values(
            tenant_id=self._tenant_id,
            roadmap_id=roadmap_id,
            person_id=self._person_id,
            schema_version=schema_version,
            base_revision=base_revision,
            payload=payload,
        )
        statement = statement.on_conflict_do_update(
            index_elements=[
                RoadmapScratch.tenant_id,
                RoadmapScratch.roadmap_id,
                RoadmapScratch.person_id,
            ],
            set_={
                RoadmapScratch.schema_version: statement.excluded.schema_version,
                RoadmapScratch.base_revision: statement.excluded.base_revision,
                RoadmapScratch.payload: statement.excluded.payload,
                RoadmapScratch.version: func.uuidv7(),
                RoadmapScratch.warned_at: None,
                RoadmapScratch.updated_at: func.now(),
            },
        ).returning(RoadmapScratch.version, RoadmapScratch.updated_at)
        row = self._session.execute(statement).one()
        return ScratchVersion(version=row.version, updated_at=row.updated_at)
