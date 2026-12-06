"""The caller's right to edit a roadmap, as ADR-019 gives it (STY-137 S1, D2).

A holder of `roadmaps:edit-any` may edit every roadmap of the tenant, and a holder of
`roadmaps:edit` those they are actively assigned to; a role with neither edits none,
whatever assignment it still has. Neither question asks an admin or such a role for its
assignments.

This is the caller's right alone, and it takes the roadmap as given: ask only about a
roadmap already loaded under the tenant's scope, since `roadmaps:edit-any` answers yes to
any id without reading it. It does not look at retirement either: who holds the right
still sees a retired roadmap (ADR-015 Option 33), and a write route refuses a retired
roadmap itself before asking (STY-141 D3), as `refuse_unless_editable` does for every
roadmap write route.
"""

from dataclasses import dataclass
from enum import Enum, auto
from uuid import UUID

from sqlalchemy.orm import Session

from roadmaps_api.authz import Permission, TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.repositories.roadmap_assignments import RoadmapAssignmentRepository
from roadmaps_api.repositories.roadmaps import RoadmapsRepository


class _Reach(Enum):
    """Which of the tenant's roadmaps a role's permissions let it edit."""

    EVERY = auto()
    ASSIGNED = auto()
    NONE = auto()


def _reach(tenant: TenantContext) -> _Reach:
    if Permission.ROADMAPS_EDIT_ANY in tenant.permissions:
        return _Reach.EVERY
    if Permission.ROADMAPS_EDIT in tenant.permissions:
        return _Reach.ASSIGNED
    return _Reach.NONE


@dataclass(frozen=True)
class EditRights:
    """The roadmaps one caller may edit: every one, or only those assigned to them."""

    every: bool
    assigned: frozenset[UUID]

    def covers(self, roadmap_id: UUID) -> bool:
        return self.every or roadmap_id in self.assigned


def can_edit_roadmap(session: Session, tenant: TenantContext, roadmap_id: UUID) -> bool:
    """Whether the caller may edit the roadmap, asking for one assignment at most."""
    reach = _reach(tenant)
    if reach is not _Reach.ASSIGNED:
        return reach is _Reach.EVERY
    return RoadmapAssignmentRepository(session, tenant.tenant_id).is_assigned(
        roadmap_id=roadmap_id, person_id=tenant.person_id
    )


def edit_rights(session: Session, tenant: TenantContext) -> EditRights:
    """The roadmaps the caller may edit, for a list: one query for their assignments at most."""
    reach = _reach(tenant)
    if reach is not _Reach.ASSIGNED:
        return EditRights(every=reach is _Reach.EVERY, assigned=frozenset())
    assigned = RoadmapAssignmentRepository(session, tenant.tenant_id).assigned_roadmap_ids(
        person_id=tenant.person_id
    )
    return EditRights(every=False, assigned=assigned)


def refuse_unless_editable(session: Session, tenant: TenantContext, roadmap_id: UUID) -> None:
    """Refuses a roadmap that is missing or retired, then a caller who may not edit it.

    Missing and retired answer alike, to every caller, so a lead not assigned to a roadmap
    learns nothing of its retirement (STY-141 D3). Checked with `is_active`, which reads
    no `Roadmap`, so a re-check under a lock never meets one the session still holds.
    """
    if not RoadmapsRepository(session, tenant.tenant_id).is_active(roadmap_id):
        raise ApiError(ErrorCode.NOT_FOUND)
    if not can_edit_roadmap(session, tenant, roadmap_id):
        raise ApiError(ErrorCode.FORBIDDEN)
