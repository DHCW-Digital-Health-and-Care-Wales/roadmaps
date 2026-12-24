"""For a suite of a tenant list's writes: the caller, the answers and what a write leaves."""

import threading
import uuid
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from typing import Annotated, Any, Final, NamedTuple

import httpx2
from fastapi import Header
from sqlalchemy import func, select

from roadmaps_api.authz import PERSON_ASSERTION_HEADER, AuthenticatedPrincipal
from roadmaps_api.models import (
    Category,
    ChangeSet,
    ChangeSummary,
    Family,
    Organisation,
    Snapshot,
    TenantScope,
)
from tests import harness, seeding
from tests.seeding import SEED_TIME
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


class Written(NamedTuple):
    change_sets: int
    lists_revision: int
    rows: tuple[tuple[object, ...], ...]


def written(
    worker_database: str, tenant_id: uuid.UUID, model: type[Category | Organisation]
) -> Written:
    """What a write leaves: change sets and the list's rows anywhere, and the lists revision."""
    with harness.admin_session(worker_database) as session:
        return Written(
            change_sets=session.scalar(select(func.count()).select_from(ChangeSet)) or 0,
            lists_revision=session.get_one(TenantScope, (tenant_id, "lists")).revision,
            rows=tuple(
                tuple(getattr(row, column.key) for column in model.__table__.columns)
                for row in session.scalars(select(model).order_by(model.id))
            ),
        )


def retire_entry(
    worker_database: str,
    tenant_id: uuid.UUID,
    model: type[Family | Category | Organisation],
    entry_id: uuid.UUID,
) -> None:
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, tenant_id, f"retire:{entry_id}"):
            session.get_one(model, entry_id).retired_at = SEED_TIME
            session.flush()
        session.commit()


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
