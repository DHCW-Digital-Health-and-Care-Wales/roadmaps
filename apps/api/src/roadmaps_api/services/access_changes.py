"""Opening a tenant's access change set for a write its caller's membership authorises.

Used by the invitation writes (STY-110 D15), and to be shared by the membership (STY-111
D11) and assignment (STY-167 D4) writes; a roadmap's creation, which assigns its creator,
opens its own. The
tenant dependency resolved the caller's membership in a transaction of its own, before
this write queued on the tenant's `'access'` lock, so an Admin removed or demoted
meanwhile could otherwise still write. Once the open holds the lock, and before a replay
is answered, the caller's active membership is read again: none answers not found, as for
any non-member; another role than the one resolved answers forbidden. Either refusal ends
the transaction with nothing kept. Every membership change queues on that lock too, so the
read needs no row lock of its own (`services/caller_membership.py`).
"""

from uuid import UUID

from sqlalchemy.orm import Session

from roadmaps_api.authz import TenantContext
from roadmaps_api.repositories.authorisation import TenantAuthorisationRepository
from roadmaps_api.repositories.change_set import AccessChangeSetRepository, ChangeSetOpenResult
from roadmaps_api.services.caller_membership import refuse_unless_still_resolved


def open_access_change(
    session: Session, tenant: TenantContext, *, idempotency_key: UUID, request_hash: bytes
) -> tuple[AccessChangeSetRepository, ChangeSetOpenResult]:
    """Opens (or replays) the tenant's access change set, then re-checks its caller."""
    change_sets = AccessChangeSetRepository(session, tenant.tenant_id)
    opened = change_sets.open(idempotency_key=str(idempotency_key), request_hash=request_hash)
    role_id = TenantAuthorisationRepository(session, tenant.tenant_id).active_role_id(
        person_id=tenant.person_id
    )
    refuse_unless_still_resolved(tenant, role_id)
    return change_sets, opened
