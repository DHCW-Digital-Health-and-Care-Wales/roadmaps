"""A person's private scratches of a tenant's roadmaps (ADR-015 _Editing_, STY-143).

Under owner-only forced row-level security, so a session reaches only the scratches of
its own tenant and person. A scratch write is never history and opens no change set.
Another person's scratches go only through STY-166's routines, inside an access change
(`ScratchDeletionRepository`). Never ends a transaction (ADR-017 _Layering_).
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Any, Final
from uuid import UUID

from sqlalchemy import delete, func, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from roadmaps_api.models import RoadmapScratch

_DELETE_ROADMAP_SCRATCH: Final = text(
    "SELECT public.delete_person_roadmap_scratch(:roadmap_id, :person_id)"
)
_DELETE_UNEDITABLE: Final = text("SELECT public.delete_person_uneditable_scratches(:person_id)")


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

    def get(self, roadmap_id: UUID) -> RoadmapScratch | None:
        """The person's scratch of the roadmap, if they have one."""
        return self._session.scalar(
            select(RoadmapScratch).where(
                RoadmapScratch.tenant_id == self._tenant_id,
                RoadmapScratch.roadmap_id == roadmap_id,
                RoadmapScratch.person_id == self._person_id,
            )
        )

    def delete(self, roadmap_id: UUID, *, version: UUID) -> bool:
        """Deletes the person's scratch of the roadmap if it is still at `version`.

        Whether it did: a write that landed since (STY-143 D4) gave the scratch a new
        version, and that scratch stays.
        """
        deleted = self._session.scalar(
            delete(RoadmapScratch)
            .where(
                RoadmapScratch.tenant_id == self._tenant_id,
                RoadmapScratch.roadmap_id == roadmap_id,
                RoadmapScratch.person_id == self._person_id,
                RoadmapScratch.version == version,
            )
            .returning(RoadmapScratch.version)
            .execution_options(synchronize_session=False)
        )
        return deleted is not None


class ScratchDeletionRepository:
    """Another person's scratches, deleted where an access change ended their edit right.

    Each call is a statement of its own, run after the membership or assignment update
    and inside the caller's open, unsigned-off `'access'` change set, so the routine reads
    the target's edit right as the transaction leaves it (STY-166, STY-111 D4).
    """

    def __init__(self, session: Session) -> None:
        self._session = session

    def delete_uneditable(self, person_id: UUID) -> int:
        """Deletes the person's scratches of the session tenant's roadmaps they cannot edit.

        Returns how many it deleted.
        """
        return self._session.scalars(_DELETE_UNEDITABLE, {"person_id": person_id}).one()

    def delete_person_roadmap_scratch(self, *, roadmap_id: UUID, person_id: UUID) -> int:
        """Deletes the person's scratch after unassignment, returning the number deleted."""
        return self._session.scalars(
            _DELETE_ROADMAP_SCRATCH, {"roadmap_id": roadmap_id, "person_id": person_id}
        ).one()
