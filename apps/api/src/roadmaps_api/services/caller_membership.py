"""The caller's membership, read again inside the write it authorises (STY-110 D15, STY-175).

The tenant dependency resolves the caller's membership and its role's permissions in
transactions of their own, before the write's begins, so a membership ended or a role
changed meanwhile would otherwise still authorise it. Read again in the write's
transaction, no active membership answers not found, as for any non-member, as does a
caller disabled meanwhile (STY-259 D2). Another role than the one resolved answers
forbidden, accepting a retryable refusal of a caller promoted meanwhile (STY-166 D6).
Either refusal ends the transaction with nothing kept.

An access write, serialised with every membership change behind the tenant's
`'access'` scope, reads it plainly (`services/access_changes.py`). Every roadmap write
holds it `FOR SHARE` (`hold_caller_membership`), a creation included, whichever lock it
queued on, after the roadmap it locks and before any assignment, list entry or scratch,
in ADR-015's lock order (STY-166 D4, D5). Every write to the tenant's lists holds it so
too, right after its open (CHO-101).
"""

from uuid import UUID

from sqlalchemy.orm import Session

from roadmaps_api.authz import TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.repositories.authorisation import TenantAuthorisationRepository


def refuse_unless_still_resolved(tenant: TenantContext, role_id: UUID | None) -> None:
    """Refuses the caller unless `role_id`, their active role read now, is the one resolved."""
    if role_id is None:
        raise ApiError(ErrorCode.NOT_FOUND)
    if role_id != tenant.role_id:
        raise ApiError(ErrorCode.FORBIDDEN)


def hold_caller_membership(session: Session, tenant: TenantContext) -> None:
    """Holds the caller's membership until the transaction ends, refusing it as above.

    Ending it or changing its role then waits for this write to commit, and one committed
    first is refused here, so a write never outlives the membership it was authorised by.
    Disabling the caller waits for no write in progress, and refuses each that starts after.
    """
    role_id = TenantAuthorisationRepository(session, tenant.tenant_id).hold_caller_role_id(
        person_id=tenant.person_id
    )
    refuse_unless_still_resolved(tenant, role_id)
