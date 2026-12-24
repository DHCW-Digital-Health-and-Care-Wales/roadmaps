"""What the suites of the tenant list writes share: the caller, the answers and the history.

Used by `integration/test_category_writes.py` (STY-242) and
`integration/test_organisation_writes.py` (STY-243).
"""

import threading
import uuid
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from typing import Annotated, Any, Final

import httpx2
from fastapi import Header
from sqlalchemy import select

from roadmaps_api.authz import PERSON_ASSERTION_HEADER, AuthenticatedPrincipal
from roadmaps_api.models import ChangeSet, ChangeSummary, Snapshot
from tests import harness
from tests.support import SAME_ORIGIN_HEADERS, make_principal

type Answer = tuple[int, dict[str, Any]]


def asserted_principal(
    person_id: Annotated[uuid.UUID, Header(alias=PERSON_ASSERTION_HEADER)],
) -> AuthenticatedPrincipal:
    """Signs in whom the request names, so two people may write at once."""
    return make_principal(person_id)


def write_headers(person_id: uuid.UUID, key: uuid.UUID | str) -> dict[str, str]:
    return {
        **SAME_ORIGIN_HEADERS,
        PERSON_ASSERTION_HEADER: str(person_id),
        "Idempotency-Key": str(key),
    }


def answer(response: httpx2.Response) -> Answer:
    return response.status_code, response.json()


def refusal(status: int, code: str, detail: str, **params: object) -> Answer:
    return status, {"detail": detail, "code": code, "params": params}


NOT_FOUND: Final = refusal(404, "request.not_found", "Nothing is found at this path.")
IDEMPOTENCY_CONFLICT: Final = refusal(
    409,
    "request.idempotency_conflict",
    "This request's key or id was already used for another request.",
)


def signed_off(
    worker_database: str, tenant_id: uuid.UUID
) -> tuple[ChangeSet, Snapshot, list[tuple[object, ...]]]:
    """The last change set a person made, its snapshot, and its summaries in field order."""
    with harness.admin_session(worker_database) as session:
        change_set = session.scalars(
            select(ChangeSet)
            .where(ChangeSet.tenant_id == tenant_id, ChangeSet.actor_kind == "person")
            .order_by(ChangeSet.revision.desc())
            .limit(1)
        ).one()
        snapshot = session.scalars(
            select(Snapshot).where(Snapshot.change_set_id == change_set.id)
        ).one()
        summaries = session.scalars(
            select(ChangeSummary)
            .where(ChangeSummary.change_set_id == change_set.id)
            .order_by(ChangeSummary.field)
        )
        return (
            change_set,
            snapshot,
            [
                (s.entity_type, s.entity_id, s.action, s.field, s.old_value, s.new_value)
                for s in summaries
            ],
        )


def race(*calls: Callable[[], httpx2.Response]) -> list[httpx2.Response]:
    """Makes the calls at once, each on its own connection from the app's pool."""
    barrier = threading.Barrier(len(calls))

    def run(call: Callable[[], httpx2.Response]) -> httpx2.Response:
        barrier.wait(timeout=5.0)
        return call()

    with ThreadPoolExecutor(max_workers=len(calls)) as pool:
        return list(pool.map(run, calls))
