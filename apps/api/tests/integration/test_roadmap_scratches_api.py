"""STY-153 S1, S2: `PUT …/roadmaps/{roadmapId}/scratch`.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected. Which roles reach the route, its same-origin and person guards and
the cross-tenant sweep are `test_authorisation.py`'s; every caller against every missing,
retired and other tenant's roadmap is `test_edit_rights.py`'s, and the refusals S2 names
here prove the route asks it and writes nothing. What the wire model refuses is
`tests/test_scratch_payload.py`'s; one refusal here proves the route answers it. What the
table and its owner-only row-level security hold is `test_roadmap_scratches.py`'s.
"""

import dataclasses
import json
import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Final

import httpx2
import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Text, cast, delete, func, select, update

from roadmaps_api.app import create_app
from roadmaps_api.authz import PERSON_ASSERTION_HEADER, ShippedRoleKey, get_current_principal
from roadmaps_api.models import (
    ROADMAP_ITEM_PLACEMENTS,
    ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES,
    ChangeSet,
    ChangeSummary,
    RoadmapScratch,
    Snapshot,
)
from roadmaps_api.scratch_payload import (
    SCRATCH_MAX_ITEMS,
    SCRATCH_MAX_LINKS,
    PutRoadmapScratchRequest,
    jsonb_text_bytes,
)
from roadmaps_api.settings import MAX_BODY_BYTES
from tests import harness, seeding
from tests.support import RESPONSE_HEADERS, SAME_ORIGIN_HEADERS, make_principal, make_settings

NOT_FOUND: Final = {
    "detail": "Nothing is found at this path.",
    "code": "request.not_found",
    "params": {},
}
FORBIDDEN_CODE: Final = "authz.forbidden"
SUBMITTED: Final = "SUBMITTED-VALUE"
# No roadmap's id in any tenant.
UNKNOWN_ROADMAP: Final = uuid.UUID("01950000-0000-7000-8000-0000000000ee")
NEW_ITEM: Final = "01950000-0000-7000-8000-0000000000b1"
BODY: Final[dict[str, Any]] = {
    "baseRevision": 1,
    "roadmap": {"title": {"base": "Roadmap ", "value": "  Renamed  "}},
    "newItems": [{"id": NEW_ITEM, "title": "New item", "placement": "now"}],
}


@dataclass(frozen=True)
class ScratchApiFixture:
    alpha: uuid.UUID
    admin: uuid.UUID
    lead: uuid.UUID
    unassigned_lead: uuid.UUID
    ended_lead: uuid.UUID
    viewer: uuid.UUID
    active: uuid.UUID
    retired: uuid.UUID
    other_tenants_roadmap: uuid.UUID

    def person(self, name: str) -> uuid.UUID:
        return getattr(self, name)

    def roadmap(self, name: str) -> uuid.UUID:
        return {
            "active": self.active,
            "unknown": UNKNOWN_ROADMAP,
            "retired": self.retired,
            "other tenant's": self.other_tenants_roadmap,
        }[name]


@pytest.fixture
def env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> ScratchApiFixture:
    """Tenant alpha's Admin, Viewer and leads: one assigned, one never, one whose ended."""
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        admin, lead, unassigned_lead, ended_lead, viewer = (
            seeding.person(session, name)[0].id
            for name in ("Admin", "Lead", "Unassigned Lead", "Ended Lead", "Viewer")
        )
        active = seeding.roadmap(session, alpha, "active").id
        retired = seeding.roadmap(session, alpha, "retired").id
        seeding.retire(session, alpha, retired, "retire")
        other_tenants_roadmap = seeding.roadmap(session, beta, "other").id
        with seeding.access_change_set(session, alpha, "members"):
            roles = seeding.shipped_roles(session, alpha)
            for person_id, role_key in (
                (admin, ShippedRoleKey.ADMIN),
                (lead, ShippedRoleKey.PRODUCT_LEAD),
                (unassigned_lead, ShippedRoleKey.PRODUCT_LEAD),
                (ended_lead, ShippedRoleKey.PRODUCT_LEAD),
                (viewer, ShippedRoleKey.VIEWER),
            ):
                seeding.membership(session, alpha, person_id, roles[role_key].id)
            for roadmap_id in (active, retired):
                seeding.roadmap_assignment(session, alpha, roadmap_id, lead)
            seeding.roadmap_assignment(session, alpha, active, ended_lead)
        seeding.unassign(session, alpha, ended_lead, "unassign")
        session.commit()
        return ScratchApiFixture(
            alpha=alpha,
            admin=admin,
            lead=lead,
            unassigned_lead=unassigned_lead,
            ended_lead=ended_lead,
            viewer=viewer,
            active=active,
            retired=retired,
            other_tenants_roadmap=other_tenants_roadmap,
        )


@pytest.fixture
def app(database_url: str) -> FastAPI:
    return create_app(make_settings(database_url))


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


def _as(app: FastAPI, person_id: uuid.UUID) -> dict[str, str]:
    """Signs the person in and returns their write's guard headers."""
    principal = make_principal(person_id)
    app.dependency_overrides[get_current_principal] = lambda: principal
    return {**SAME_ORIGIN_HEADERS, PERSON_ASSERTION_HEADER: str(person_id)}


def _path(roadmap_id: uuid.UUID) -> str:
    return f"/api/v1/tenants/alpha/roadmaps/{roadmap_id}/scratch"


type Put = Callable[..., httpx2.Response]


def _putter(app: FastAPI, client: TestClient, env: ScratchApiFixture) -> Put:
    def _put(
        roadmap_id: uuid.UUID,
        body: dict[str, Any] | None = None,
        *,
        person_id: uuid.UUID | None = None,
        content: bytes | None = None,
    ) -> httpx2.Response:
        headers = _as(app, person_id or env.admin)
        if content is not None:
            headers["Content-Type"] = "application/json"
            return client.put(_path(roadmap_id), headers=headers, content=content)
        return client.put(_path(roadmap_id), headers=headers, json=BODY if body is None else body)

    return _put


@pytest.fixture
def put(app: FastAPI, client: TestClient, env: ScratchApiFixture) -> Put:
    """PUTs a scratch of the roadmap, `BODY` and as the Admin unless others are given."""
    return _putter(app, client, env)


def _scratches(worker_database: str) -> list[RoadmapScratch]:
    """Every scratch, of any tenant or person, oldest version first."""
    with harness.admin_session(worker_database) as session:
        return list(session.scalars(select(RoadmapScratch).order_by(RoadmapScratch.version)))


def _history_counts(worker_database: str) -> tuple[int, int, int]:
    """How many change sets, snapshots and change summaries there are."""
    with harness.admin_session(worker_database) as session:
        return (
            session.scalar(select(func.count()).select_from(ChangeSet)) or 0,
            session.scalar(select(func.count()).select_from(Snapshot)) or 0,
            session.scalar(select(func.count()).select_from(ChangeSummary)) or 0,
        )


@pytest.mark.parametrize("caller", ["admin", "lead"])
def test_an_editor_s_put_keeps_the_normalised_scratch_and_answers_its_version(
    put: Put, env: ScratchApiFixture, worker_database: str, caller: str
) -> None:
    history = _history_counts(worker_database)

    response = put(env.active, person_id=env.person(caller))

    assert response.status_code == 200, response.text
    assert RESPONSE_HEADERS.items() <= response.headers.items()
    answer = response.json()
    assert set(answer) == {"version", "updatedAt"}
    [scratch] = _scratches(worker_database)
    assert uuid.UUID(answer["version"]) == scratch.version
    assert scratch.version.version == 7
    assert datetime.fromisoformat(answer["updatedAt"]) == scratch.updated_at
    assert (scratch.tenant_id, scratch.roadmap_id, scratch.person_id) == (
        env.alpha,
        env.active,
        env.person(caller),
    )
    assert (scratch.schema_version, scratch.base_revision, scratch.warned_at) == (1, 1, None)
    # The edits as the model normalised them, never the request's JSON: the value trimmed,
    # the base as sent, every defaulted key written out and `baseRevision` its own column.
    assert scratch.payload == PutRoadmapScratchRequest.model_validate(BODY).stored_payload()
    assert scratch.payload["roadmap"]["title"] == {"base": "Roadmap ", "value": "Renamed"}
    assert scratch.payload["newItems"][0]["tagIds"] == []
    assert "baseRevision" not in scratch.payload
    assert _history_counts(worker_database) == history


def test_every_put_takes_a_fresh_version_and_clears_the_warning(
    put: Put, env: ScratchApiFixture, worker_database: str
) -> None:
    first = uuid.UUID(put(env.active).json()["version"])
    with harness.admin_session(worker_database) as session:
        session.execute(update(RoadmapScratch).values(warned_at=datetime(2026, 12, 1, tzinfo=UTC)))
        session.commit()

    second_response = put(env.active, BODY | {"baseRevision": 2})
    second = uuid.UUID(second_response.json()["version"])
    [updated] = _scratches(worker_database)
    assert (updated.version, updated.base_revision, updated.warned_at) == (second, 2, None)
    assert second != first

    with harness.admin_session(worker_database) as session:
        session.execute(delete(RoadmapScratch))
        session.commit()
    third = uuid.UUID(put(env.active).json()["version"])

    [recreated] = _scratches(worker_database)
    assert recreated.version == third
    assert third not in {first, second}
    assert all(version.version == 7 for version in (first, second, third))


def test_each_person_keeps_their_own_scratch(
    put: Put, env: ScratchApiFixture, worker_database: str
) -> None:
    put(env.active, person_id=env.admin)
    put(env.active, BODY | {"baseRevision": 2}, person_id=env.lead)

    scratches = {
        scratch.person_id: scratch.base_revision for scratch in _scratches(worker_database)
    }
    assert scratches == {env.admin: 1, env.lead: 2}


@pytest.mark.parametrize(
    ("caller", "roadmap", "status", "code"),
    [
        ("viewer", "active", 403, FORBIDDEN_CODE),
        ("unassigned_lead", "active", 403, FORBIDDEN_CODE),
        ("ended_lead", "active", 403, FORBIDDEN_CODE),
        ("admin", "unknown", 404, NOT_FOUND["code"]),
        ("lead", "unknown", 404, NOT_FOUND["code"]),
        ("admin", "retired", 404, NOT_FOUND["code"]),
        ("lead", "retired", 404, NOT_FOUND["code"]),
        ("admin", "other tenant's", 404, NOT_FOUND["code"]),
    ],
)
def test_a_refused_caller_or_roadmap_writes_nothing(  # noqa: PLR0913, PLR0917
    put: Put,
    env: ScratchApiFixture,
    worker_database: str,
    caller: str,
    roadmap: str,
    status: int,
    code: str,
) -> None:
    """S2's refusals: missing and retired alike to every caller, Admin and lead included."""
    response = put(env.roadmap(roadmap), person_id=env.person(caller))

    assert (response.status_code, response.json()["code"]) == (status, code)
    assert _scratches(worker_database) == []


def test_a_refused_body_answers_422_without_its_values_and_keeps_nothing(
    put: Put, env: ScratchApiFixture, worker_database: str
) -> None:
    """A NUL, which `jsonb` cannot hold, is refused by the model before it meets the column."""
    body = BODY | {"roadmap": {"title": {"base": f"{SUBMITTED}\x00", "value": SUBMITTED}}}

    response = put(env.active, body)

    assert response.status_code == 422
    assert response.json()["code"] == "request.invalid"
    assert response.json()["params"]["errors"] == [
        {"loc": ["body", "roadmap", "title", "base"], "type": "text_not_storable"}
    ]
    assert SUBMITTED not in response.text
    assert _scratches(worker_database) == []


def _near_limit_body() -> bytes:
    """Compact JSON just under the body limit, of the minimal entries the dump grows most.

    Every list at its cap of entries with nothing but what each requires, so the dump
    writes out each defaulted key, then tag ids up to the limit.
    """

    def new_id() -> str:
        return str(uuid.uuid7())

    new_items: list[dict[str, Any]] = [
        {"id": new_id(), "title": "x", "placement": "now", "tagIds": []}
        for _ in range(SCRATCH_MAX_ITEMS)
    ]
    body: dict[str, Any] = {
        "baseRevision": 1,
        "items": [{"itemId": new_id(), "fields": {}} for _ in range(SCRATCH_MAX_ITEMS)],
        "newItems": new_items,
        "orders": [
            {"placement": placement, "base": [], "items": []}
            for placement in ROADMAP_ITEM_PLACEMENTS
        ],
        "removals": [
            {"itemId": new_id(), "baseline": {"placement": "now", "title": {"en": "x"}}}
            for _ in range(SCRATCH_MAX_ITEMS)
        ],
    }
    # Each tag id adds its 36 characters, two quotes and, after a list's first, a comma.
    room = MAX_BODY_BYTES - len(json.dumps(body, separators=(",", ":")))
    for item in new_items:
        while room >= 39 and len(item["tagIds"]) < SCRATCH_MAX_LINKS:
            room -= 39 if item["tagIds"] else 38
            item["tagIds"].append(new_id())
    return json.dumps(body, separators=(",", ":")).encode()


def test_a_body_near_its_limit_of_minimal_entries_is_kept_however_its_dump_grows(
    put: Put, env: ScratchApiFixture, worker_database: str
) -> None:
    content = _near_limit_body()
    assert MAX_BODY_BYTES - 64 < len(content) <= MAX_BODY_BYTES

    response = put(env.active, content=content)

    assert response.status_code == 200, response.text[:200]
    with harness.admin_session(worker_database) as session:
        stored_bytes = session.scalar(select(func.octet_length(cast(RoadmapScratch.payload, Text))))
    assert stored_bytes is not None
    assert len(content) < stored_bytes <= ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES


def _oversize_body() -> dict[str, Any]:
    """Valid edits whose dump passes the payload's bound, in a body under 4 MiB."""
    return BODY | {
        "newItems": [
            {
                "id": str(uuid.uuid7()),
                "title": "x",
                "placement": "now",
                "description": "d" * 4000,
                "expectedOutcome": "o" * 2000,
            }
            for _ in range(SCRATCH_MAX_ITEMS)
        ]
    }


def test_a_scratch_past_the_payload_bound_answers_422_not_500(
    database_url: str, env: ScratchApiFixture, worker_database: str
) -> None:
    """With the body limit raised past it, the model still refuses what the column would."""
    settings = dataclasses.replace(make_settings(database_url), max_body_bytes=4 * MAX_BODY_BYTES)
    app = create_app(settings)
    with TestClient(app) as client:
        response = _putter(app, client, env)(env.active, _oversize_body())

    assert response.status_code == 422, response.text[:200]
    assert response.json()["params"]["errors"] == [{"loc": ["body"], "type": "payload_too_large"}]
    assert _scratches(worker_database) == []


def test_the_model_measures_a_payload_as_postgresql_spells_it(
    worker_admin: psycopg.Connection,
) -> None:
    """`jsonb_text_bytes` against `octet_length(jsonb::text)`, escapes and all."""
    payload = {
        "text": 'quote " backslash \\ tab \t line\nfeed \x01 \x1f \x7f é 😀 / end',
        "separator": "\N{LINE SEPARATOR}",
        "nested": {"empty": {}, "list": [], "values": [None, True, False, 0, 9223372036854775807]},
        "date": "2026-12-06",
        "keys": {"b": 1, "aa": 2, "a": 3},
    }

    # Raw: the measure under test is PostgreSQL's own.
    row = worker_admin.execute(
        "SELECT octet_length(%s::jsonb::text)", (json.dumps(payload),)
    ).fetchone()

    assert row is not None
    assert jsonb_text_bytes(payload) == row[0]
