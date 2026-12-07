"""The caller's right to edit a roadmap, as ADR-019 gives it (STY-137 S1, D2).

A holder of `roadmaps:edit-any` may edit every roadmap of the tenant, and a holder of
`roadmaps:edit` those they are actively assigned to; a role with neither edits none,
whatever assignment it still has. Neither question asks an admin or such a role for its
assignments.

This is the caller's right alone, and it takes the roadmap as given: ask only about a
roadmap already loaded under the tenant's scope, since `roadmaps:edit-any` answers yes to
any id without reading it. It does not look at retirement either: who holds the right
still sees a retired roadmap (ADR-015 Option 33). A write route asks
`refuse_unless_editable` instead, which refuses a missing or retired roadmap before it
asks about the right (STY-141 D3), and a change to a roadmap opens its change set through
`open_editable_change`, which asks it before the open and again under its lock, or locks it
first through `lock_editable`, which does the same.
"""

from dataclasses import dataclass
from enum import Enum, auto
from typing import Literal
from uuid import UUID

from sqlalchemy.orm import Session

from roadmaps_api.authz import Permission, TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.repositories.change_set import (
    ChangeSetOpenResult,
    RoadmapChangeSetRepository,
)
from roadmaps_api.repositories.roadmap_assignments import RoadmapAssignmentRepository
from roadmaps_api.repositories.roadmaps import RoadmapsRepository

# The changes opened on a roadmap the caller may edit: a save, a publication and an
# unpublication (STY-141, STY-147). A creation has no roadmap to check yet, and a
# retirement is not opened here until a story builds it on this check.
type EditableChangeKind = Literal["save", "publish", "unpublish"]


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


def lock_editable(session: Session, tenant: TenantContext, roadmap_id: UUID) -> None:
    """Locks an active roadmap the caller may edit, as opening its change set does.

    Checked before the lock and again once it is held, as `open_editable_change` checks
    (STY-141 S3, D3), for a write that must look at the roadmap under its lock before it
    opens a change set, or opens none (STY-148 D4).
    """
    refuse_unless_editable(session, tenant, roadmap_id)
    RoadmapsRepository(session, tenant.tenant_id).lock(roadmap_id)
    refuse_unless_editable(session, tenant, roadmap_id)


def open_editable_change(  # noqa: PLR0913 - the change set's roadmap, kind and request
    session: Session,
    tenant: TenantContext,
    roadmap_id: UUID,
    kind: EditableChangeKind,
    *,
    idempotency_key: UUID,
    request_hash: bytes,
) -> tuple[RoadmapChangeSetRepository, ChangeSetOpenResult]:
    """Opens (or replays) a change set on an active roadmap the caller may edit.

    Checked before the open, so an unknown id never meets the open's refusal and a caller
    who may not edit the roadmap neither takes its lock nor probes its keys; and again
    once the open holds the roadmap, for a retirement or unassignment committed meanwhile,
    which also refuses a replay (STY-141 S3, D3).
    """
    refuse_unless_editable(session, tenant, roadmap_id)
    change_sets = RoadmapChangeSetRepository(
        session, tenant.tenant_id, roadmap_id=roadmap_id, kind=kind
    )
    opened = change_sets.open(idempotency_key=str(idempotency_key), request_hash=request_hash)
    refuse_unless_editable(session, tenant, roadmap_id)
    return change_sets, opened
