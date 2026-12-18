"""The caller's right to edit a roadmap, as ADR-019 gives it (STY-137 S1, D2).

A holder of `roadmaps:edit-any` may edit every roadmap of the tenant, and a holder of
`roadmaps:edit` those they are actively assigned to; a role with neither edits none,
whatever assignment it still has. Neither question asks an admin or such a role for its
assignments.

This is the caller's right alone, and it takes the roadmap as given: ask only about a
roadmap already loaded under the tenant's scope, since `roadmaps:edit-any` answers yes to
any id without reading it. It does not look at retirement either: who holds the right
still sees a retired roadmap (ADR-015 Option 33).

A write takes its right through `hold_edit_right`, which refuses a missing or retired
roadmap before it asks about the right (STY-141 D3), then holds the caller's membership
and any assignment the right rests on `FOR SHARE` until the write ends, so an access
change committed first is refused and one made after waits for the write, then sees what
it wrote (STY-175, STY-166 D4 to D6). A change to a roadmap opens its change set through
`open_editable_change`, or locks the roadmap first through `lock_editable`: each asks
`refuse_unless_editable`, which only reads, before the lock, and holds the right under it.
Every other question here only reads, holding nothing. `readable_roadmap` is the read-side
counterpart of `refuse_unless_editable`: any tenant member reads an active roadmap, while a
retired roadmap is returned only to callers who may edit it and otherwise answers `404`.
"""

from dataclasses import dataclass
from enum import Enum, auto
from typing import Literal, Protocol
from uuid import UUID

from sqlalchemy.orm import Session

from roadmaps_api.authz import Permission, TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.repositories.change_set import (
    ChangeSetOpenResult,
    RoadmapChangeSetRepository,
)
from roadmaps_api.repositories.roadmap_assignments import RoadmapAssignmentRepository
from roadmaps_api.repositories.roadmaps import ReadRoadmap, RoadmapsRepository
from roadmaps_api.services.caller_membership import hold_caller_membership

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
    assignments = RoadmapAssignmentRepository(session, tenant.tenant_id)
    return _may_edit(tenant, roadmap_id, assignments.is_assigned)


class _AssignmentQuestion(Protocol):
    """Asks whether the person is actively assigned to the roadmap, and may hold the row."""

    def __call__(self, *, roadmap_id: UUID, person_id: UUID) -> bool: ...


def _may_edit(tenant: TenantContext, roadmap_id: UUID, assigned: _AssignmentQuestion) -> bool:
    """The caller's reach, asking `assigned` about the roadmap only for `roadmaps:edit`."""
    reach = _reach(tenant)
    if reach is not _Reach.ASSIGNED:
        return reach is _Reach.EVERY
    return assigned(roadmap_id=roadmap_id, person_id=tenant.person_id)


def edit_rights(session: Session, tenant: TenantContext) -> EditRights:
    """The roadmaps the caller may edit, for a list: one query for their assignments at most."""
    reach = _reach(tenant)
    if reach is not _Reach.ASSIGNED:
        return EditRights(every=reach is _Reach.EVERY, assigned=frozenset())
    assigned = RoadmapAssignmentRepository(session, tenant.tenant_id).assigned_roadmap_ids(
        person_id=tenant.person_id
    )
    return EditRights(every=False, assigned=assigned)


def readable_roadmap(session: Session, tenant: TenantContext, roadmap_id: UUID) -> ReadRoadmap:
    """Returns the roadmap if the caller may read it, else raises `404 request.not_found`.

    Every tenant member reads active roadmaps; a retired roadmap is seen only by who may
    edit it, and is otherwise answered as one that does not exist (ADR-015 Option 33,
    STY-137 D4, STY-184 D4).
    """
    read = RoadmapsRepository(session, tenant.tenant_id).get_or_none(roadmap_id)
    if read is None or (
        read.roadmap.retired_at is not None and not can_edit_roadmap(session, tenant, roadmap_id)
    ):
        raise ApiError(ErrorCode.NOT_FOUND)
    return read


def refuse_unless_editable(session: Session, tenant: TenantContext, roadmap_id: UUID) -> None:
    """Refuses a roadmap that is missing or retired, then a caller who may not edit it.

    Missing and retired answer alike, to every caller, so a lead not assigned to a roadmap
    learns nothing of its retirement (STY-141 D3). Checked with `is_active`, which reads
    no `Roadmap`, so a re-check under a lock never meets one the session still holds.
    """
    _refuse_unless_active(session, tenant, roadmap_id)
    if not can_edit_roadmap(session, tenant, roadmap_id):
        raise ApiError(ErrorCode.FORBIDDEN)


def hold_edit_right(session: Session, tenant: TenantContext, roadmap_id: UUID) -> None:
    """As `refuse_unless_editable`, holding what the right rests on until the transaction ends.

    A missing or retired roadmap answers `404` first. Then the caller's membership is held
    `FOR SHARE`: none active answers `404`, another role than the one resolved `403`; and,
    for `roadmaps:edit` without `roadmaps:edit-any`, their active assignment to the
    roadmap, none answering `403` (STY-166 D4, D6). After any roadmap lock, before any
    list entry or scratch, in ADR-015's lock order.
    """
    _refuse_unless_active(session, tenant, roadmap_id)
    hold_caller_membership(session, tenant)
    assignments = RoadmapAssignmentRepository(session, tenant.tenant_id)
    if not _may_edit(tenant, roadmap_id, assignments.hold_assignment):
        raise ApiError(ErrorCode.FORBIDDEN)


def _refuse_unless_active(session: Session, tenant: TenantContext, roadmap_id: UUID) -> None:
    if not RoadmapsRepository(session, tenant.tenant_id).is_active(roadmap_id):
        raise ApiError(ErrorCode.NOT_FOUND)


def lock_editable(session: Session, tenant: TenantContext, roadmap_id: UUID) -> None:
    """Locks an active roadmap the caller may edit, as opening its change set does.

    Checked before the lock, only reading, and again once it is held, holding the right,
    as `open_editable_change` checks (STY-141 S3, D3; STY-175), for a write that must look
    at the roadmap under its lock before it opens a change set, or opens none (STY-148 D4).
    """
    refuse_unless_editable(session, tenant, roadmap_id)
    RoadmapsRepository(session, tenant.tenant_id).lock(roadmap_id)
    hold_edit_right(session, tenant, roadmap_id)


def open_editable_change(  # noqa: PLR0913 - the change set's roadmap, kind, request and note
    session: Session,
    tenant: TenantContext,
    roadmap_id: UUID,
    kind: EditableChangeKind,
    *,
    idempotency_key: UUID,
    request_hash: bytes,
    note: str | None = None,
) -> tuple[RoadmapChangeSetRepository, ChangeSetOpenResult]:
    """Opens (or replays) a change set on an active roadmap the caller may edit.

    Checked before the open, only reading, so an unknown id never meets the open's refusal
    and a caller who may not edit the roadmap neither takes its lock nor probes its keys;
    and again once the open holds the roadmap, holding the right, for a retirement or an
    access change committed meanwhile, which also refuses a replay (STY-141 S3, D3;
    STY-175). `note`, when given, is stored on the opened change set (STY-224, STY-185 D4).
    """
    refuse_unless_editable(session, tenant, roadmap_id)
    change_sets = RoadmapChangeSetRepository(
        session, tenant.tenant_id, roadmap_id=roadmap_id, kind=kind
    )
    opened = change_sets.open(
        idempotency_key=str(idempotency_key), request_hash=request_hash, note=note
    )
    hold_edit_right(session, tenant, roadmap_id)
    return change_sets, opened
