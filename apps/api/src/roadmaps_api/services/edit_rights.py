"""The caller's right to edit a roadmap, as ADR-019 gives it (STY-137 S1, D2).

A holder of `roadmaps:edit-any` may edit every roadmap of the tenant, and a holder of
`roadmaps:edit` those they are actively assigned to; a role with neither edits none,
whatever assignment it still has. Neither question asks an admin or such a role for its
assignments.

This is the caller's right alone, whether or not the roadmap is retired: who holds it
still sees a retired roadmap (ADR-015 Option 33), and a write route refuses a retired
roadmap itself before asking (STY-141 D3).
"""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy.orm import Session

from roadmaps_api.authz import Permission, TenantContext
from roadmaps_api.repositories.roadmap_assignments import RoadmapAssignmentRepository


@dataclass(frozen=True)
class EditRights:
    """The roadmaps one caller may edit: every one, or only those assigned to them."""

    every: bool
    assigned: frozenset[UUID]

    def covers(self, roadmap_id: UUID) -> bool:
        return self.every or roadmap_id in self.assigned


def can_edit_roadmap(session: Session, tenant: TenantContext, roadmap_id: UUID) -> bool:
    """Whether the caller may edit the roadmap, asking for one assignment at most."""
    if Permission.ROADMAPS_EDIT_ANY in tenant.permissions:
        return True
    if Permission.ROADMAPS_EDIT not in tenant.permissions:
        return False
    return RoadmapAssignmentRepository(session, tenant.tenant_id).is_assigned(
        roadmap_id=roadmap_id, person_id=tenant.person_id
    )


def edit_rights(session: Session, tenant: TenantContext) -> EditRights:
    """The roadmaps the caller may edit, for a list: one query for their assignments at most."""
    if Permission.ROADMAPS_EDIT_ANY in tenant.permissions:
        return EditRights(every=True, assigned=frozenset())
    if Permission.ROADMAPS_EDIT not in tenant.permissions:
        return EditRights(every=False, assigned=frozenset())
    assigned = RoadmapAssignmentRepository(session, tenant.tenant_id).assigned_roadmap_ids(
        person_id=tenant.person_id
    )
    return EditRights(every=False, assigned=assigned)
