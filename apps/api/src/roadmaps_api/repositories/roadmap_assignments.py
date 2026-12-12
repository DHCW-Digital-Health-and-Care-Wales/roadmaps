"""The people assigned to lead a tenant's roadmaps (STY-127 S3, ADR-019).

Written inside the tenant's open `'access'` change set, whose triggers guard and
summarise each write. Never ends a transaction (ADR-017 _Layering_).
"""

from dataclasses import dataclass
from typing import Final
from uuid import UUID

from sqlalchemy import ColumnElement, Select, exists, func, insert, select, update
from sqlalchemy.orm import Session

from roadmaps_api.models import Membership, Person, Roadmap, RoadmapAssignment, RolePermission

_MEMBER_ORDER: Final = (func.lower(func.btrim(Person.display_name)), Person.id)


@dataclass(frozen=True, slots=True)
class AssignableMember:
    person_id: UUID
    display_name: str


@dataclass(frozen=True, slots=True)
class ReadAssignment(AssignableMember):
    roadmap_id: UUID


class RoadmapAssignmentRepository:
    """One tenant's roadmap assignments."""

    def __init__(self, session: Session, tenant_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id

    def _eligible_person_ids(self, edit_permission: str) -> Select[UUID]:
        """Active members whose role grants the edit permission (STY-167 D7, D8).

        For both lists and STY-167's assignment writes. A person's disabled status is
        private to member managers and must never affect eligibility.
        """
        return (
            select(Membership.person_id)
            .join(
                RolePermission,
                (RolePermission.tenant_id == Membership.tenant_id)
                & (RolePermission.role_id == Membership.role_id),
            )
            .where(
                Membership.tenant_id == self._tenant_id,
                Membership.ended_at.is_(None),
                RolePermission.permission == edit_permission,
            )
        )

    def has_permission(self, *, person_id: UUID, permission: str) -> bool:
        """Whether an active membership grants this person the requested edit right."""
        eligible = self._eligible_person_ids(permission).where(Membership.person_id == person_id)
        return bool(self._session.scalar(select(eligible.exists())))

    def list_assignments(self, *, edit_permission: str) -> list[ReadAssignment]:
        """Current assignments on non-retired roadmaps, restricted to eligible members."""
        statement = (
            select(RoadmapAssignment.roadmap_id, Person.id, Person.display_name)
            .join_from(RoadmapAssignment, Roadmap)
            .join(Person, Person.id == RoadmapAssignment.person_id)
            .where(
                RoadmapAssignment.tenant_id == self._tenant_id,
                RoadmapAssignment.ended_at.is_(None),
                Roadmap.retired_at.is_(None),
                Person.id.in_(self._eligible_person_ids(edit_permission)),
            )
            .order_by(Roadmap.slug, *_MEMBER_ORDER)
        )
        return [
            ReadAssignment(roadmap_id=roadmap_id, person_id=person_id, display_name=name)
            for roadmap_id, person_id, name in self._session.execute(statement)
        ]

    def assignable_members(self, *, edit_permission: str) -> list[AssignableMember]:
        """All eligible members, whether assigned or not."""
        statement = (
            select(Person.id, Person.display_name)
            .where(Person.id.in_(self._eligible_person_ids(edit_permission)))
            .order_by(*_MEMBER_ORDER)
        )
        return [
            AssignableMember(person_id=person_id, display_name=name)
            for person_id, name in self._session.execute(statement)
        ]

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

    def is_assigned(self, *, roadmap_id: UUID, person_id: UUID) -> bool:
        """Whether the person has an active assignment to the roadmap."""
        statement = select(exists().where(*self._active(roadmap_id, person_id)))
        return bool(self._session.scalar(statement))

    def hold_assignment(self, *, roadmap_id: UUID, person_id: UUID) -> bool:
        """As `is_assigned`, holding the assignment `FOR SHARE` until the transaction ends.

        Ending it then waits for this transaction, and one ended meanwhile reads as none
        (STY-166 D4).
        """
        statement = (
            select(RoadmapAssignment.id)
            .where(*self._active(roadmap_id, person_id))
            .with_for_update(read=True)
        )
        return self._session.scalars(statement).one_or_none() is not None

    def _active(self, roadmap_id: UUID, person_id: UUID) -> tuple[ColumnElement[bool], ...]:
        """The person's active assignment to the roadmap, as a `WHERE`."""
        return (
            RoadmapAssignment.tenant_id == self._tenant_id,
            RoadmapAssignment.roadmap_id == roadmap_id,
            RoadmapAssignment.person_id == person_id,
            RoadmapAssignment.ended_at.is_(None),
        )

    def assigned_roadmap_ids(self, *, person_id: UUID) -> frozenset[UUID]:
        """The roadmaps the person has an active assignment to, in one query (STY-137 S1)."""
        statement = select(RoadmapAssignment.roadmap_id).where(
            RoadmapAssignment.tenant_id == self._tenant_id,
            RoadmapAssignment.person_id == person_id,
            RoadmapAssignment.ended_at.is_(None),
        )
        return frozenset(self._session.scalars(statement))

    def end(self, *, roadmap_id: UUID, person_id: UUID) -> bool:
        """Ends this active assignment, returning whether there was one to end."""
        statement = (
            update(RoadmapAssignment)
            .where(*self._active(roadmap_id, person_id))
            .values(ended_at=func.now(), updated_at=func.now())
            .returning(RoadmapAssignment.id)
            .execution_options(synchronize_session=False)
        )
        return self._session.scalar(statement) is not None

    def end_all(self, *, person_id: UUID) -> None:
        """Ends each of the person's active assignments in the tenant now (STY-111 D3, D9)."""
        self._session.execute(
            update(RoadmapAssignment)
            .where(
                RoadmapAssignment.tenant_id == self._tenant_id,
                RoadmapAssignment.person_id == person_id,
                RoadmapAssignment.ended_at.is_(None),
            )
            .values(ended_at=func.now(), updated_at=func.now())
            .execution_options(synchronize_session=False)
        )
