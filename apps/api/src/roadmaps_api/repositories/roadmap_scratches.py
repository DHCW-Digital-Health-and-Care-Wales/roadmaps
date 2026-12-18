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

from sqlalchemy import Row, delete, func, select, text, update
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


def _written(row: Row[UUID, datetime] | None) -> ScratchVersion | None:
    return None if row is None else ScratchVersion(version=row.version, updated_at=row.updated_at)


class RoadmapScratchesRepository:
    """One person's scratches in one tenant."""

    def __init__(self, session: Session, tenant_id: UUID, person_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id
        self._person_id = person_id

    def create(
        self,
        roadmap_id: UUID,
        *,
        schema_version: int,
        base_revision: int,
        payload: dict[str, Any],
    ) -> ScratchVersion | None:
        """Inserts the person's scratch of the roadmap only when none exists (STY-220 S2).

        Takes a fresh `uuidv7()` `version` by its default and leaves `warned_at` unset
        (STY-143 D4, STY-183 D4). Returns `None` without overwriting when a scratch
        already exists. Row-level security refuses a tenant or person other than the
        session's with `InsufficientPrivilege`.
        """
        statement = (
            insert(RoadmapScratch)
            .values(
                tenant_id=self._tenant_id,
                roadmap_id=roadmap_id,
                person_id=self._person_id,
                schema_version=schema_version,
                base_revision=base_revision,
                payload=payload,
            )
            .on_conflict_do_nothing(
                index_elements=[
                    RoadmapScratch.tenant_id,
                    RoadmapScratch.roadmap_id,
                    RoadmapScratch.person_id,
                ]
            )
            .returning(RoadmapScratch.version, RoadmapScratch.updated_at)
        )
        return _written(self._session.execute(statement).one_or_none())

    def update(
        self,
        roadmap_id: UUID,
        *,
        expected_version: UUID,
        schema_version: int,
        base_revision: int,
        payload: dict[str, Any],
    ) -> ScratchVersion | None:
        """Replaces the person's scratch only if it is still at `expected_version` (STY-220 S2).

        Rotates `version` to a fresh `uuidv7()` and clears `warned_at` (STY-143 D4,
        STY-183 D4). Returns `None` without writing when no scratch exists or its version
        differs.
        """
        statement = (
            update(RoadmapScratch)
            .where(
                RoadmapScratch.tenant_id == self._tenant_id,
                RoadmapScratch.roadmap_id == roadmap_id,
                RoadmapScratch.person_id == self._person_id,
                RoadmapScratch.version == expected_version,
            )
            .values(
                schema_version=schema_version,
                base_revision=base_revision,
                payload=payload,
                version=func.uuidv7(),
                warned_at=None,
                updated_at=func.now(),
            )
            .returning(RoadmapScratch.version, RoadmapScratch.updated_at)
            .execution_options(synchronize_session=False)
        )
        return _written(self._session.execute(statement).one_or_none())

    def get(self, roadmap_id: UUID) -> RoadmapScratch | None:
        """The person's scratch of the roadmap, if they have one."""
        return self._session.scalar(
            select(RoadmapScratch).where(
                RoadmapScratch.tenant_id == self._tenant_id,
                RoadmapScratch.roadmap_id == roadmap_id,
                RoadmapScratch.person_id == self._person_id,
            )
        )

    def exists(self, roadmap_id: UUID) -> bool:
        """Whether the person holds a scratch of the roadmap (reads no `payload`)."""
        return (
            self._session.scalar(
                select(RoadmapScratch.version).where(
                    RoadmapScratch.tenant_id == self._tenant_id,
                    RoadmapScratch.roadmap_id == roadmap_id,
                    RoadmapScratch.person_id == self._person_id,
                )
            )
            is not None
        )

    def roadmap_ids(self) -> frozenset[UUID]:
        """The tenant's roadmaps the person holds a scratch of (reads no `payload`, STY-183 D7)."""
        statement = select(RoadmapScratch.roadmap_id).where(
            RoadmapScratch.tenant_id == self._tenant_id,
            RoadmapScratch.person_id == self._person_id,
        )
        return frozenset(self._session.scalars(statement))

    def delete(self, roadmap_id: UUID, *, version: UUID | None) -> bool:
        """Deletes the person's scratch at `version`, or unconditionally when `version` is `None`.

        Returns whether a row was deleted: with a UUID `version`, a write that landed
        since (STY-143 D4) gave the scratch a new version and stays untouched; with
        `version=None`, any scratch the person holds on the roadmap is deleted (STY-220
        S3, STY-183 D5).
        """
        criteria = [
            RoadmapScratch.tenant_id == self._tenant_id,
            RoadmapScratch.roadmap_id == roadmap_id,
            RoadmapScratch.person_id == self._person_id,
        ]
        if version is not None:
            criteria.append(RoadmapScratch.version == version)
        deleted = self._session.scalar(
            delete(RoadmapScratch)
            .where(*criteria)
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
