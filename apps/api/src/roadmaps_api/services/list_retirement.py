"""Retiring and reinstating a tenant's category or organisation (STY-244).

An entry is retired, never deleted (ADR-015 Option 15): the roadmaps and items that have it
keep it, and its name, key and abbreviation stay reserved. Neither move adds a row, so
neither meets a cap (D4).
"""

from collections.abc import Callable
from uuid import UUID

from roadmaps_api.authz import TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.models import Category, Organisation
from roadmaps_api.repositories.lists import TenantListsRepository
from roadmaps_api.services.idempotency import request_hash
from roadmaps_api.services.list_changes import open_lists_change
from roadmaps_api.services.unique_violations import IDEMPOTENCY_CONFLICTS, answering_conflicts


def set_retired[Row: (Category, Organisation), Entry](  # noqa: PLR0913 - one keyword per part
    tenant: TenantContext,
    *,
    idempotency_key: UUID,
    request: dict[str, str],
    find: Callable[[TenantListsRepository], Row | None],
    entry: Callable[[Row], Entry],
    retired: bool,
) -> Entry:
    """Retires the row `find` gives, or reinstates it, in a signed-off `'lists'` change set.

    `request` is what the idempotency key's hash holds: the operation and the row's id. A
    replay answers the entry as it is now and never moves it again, even if another request
    has moved it back since. An entry already so is answered with nothing kept, not even the
    key, which a later retry then uses afresh (ADR-015).
    """
    with answering_conflicts(IDEMPOTENCY_CONFLICTS), tenant.open_session() as session:
        change_sets, opened = open_lists_change(
            session, tenant, idempotency_key=idempotency_key, request_hash=request_hash(request)
        )
        lists = TenantListsRepository(session, tenant.tenant_id)
        row = find(lists)
        if row is None:
            raise ApiError(ErrorCode.NOT_FOUND)
        current = entry(row)
        if opened.is_replay:
            return current
        if (row.retired_at is not None) is retired:
            session.rollback()
            return current
        lists.set_retired(row, retired=retired)
        moved = entry(row)
        change_sets.sign_off(opened.change_set_id)
        session.commit()
        return moved
