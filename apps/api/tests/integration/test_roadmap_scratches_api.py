"""STY-153 S1/S2, STY-220 S2/S3/S6: `PUT` and `DELETE …/roadmaps/{roadmapId}/scratch`.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected. Which roles reach each route, its same-origin and person guards and
the cross-tenant sweep are `test_authorisation.py`'s; every caller against every missing,
retired and other tenant's roadmap is `test_edit_rights.py`'s, and the refusals here prove
each route asks it and writes nothing. What the PUT wire model refuses is
`tests/test_scratch_payload.py`'s; one refusal here proves the route answers it. What the
table and its owner-only row-level security hold is `test_roadmap_scratches.py`'s.
"""

import dataclasses
import json
import re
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
from sqlalchemy import Connection, Engine, Text, cast, func, select, update
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.app import create_app
from roadmaps_api.authz import PERSON_ASSERTION_HEADER, ShippedRoleKey, get_current_principal
from roadmaps_api.item_placements import ROADMAP_ITEM_PLACEMENTS
from roadmaps_api.models import (
    ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES,
    ChangeSet,
    ChangeSummary,
    RoadmapScratch,
    Snapshot,
    Tag,
)
from roadmaps_api.scratch_payload import (
    SCRATCH_MAX_ITEMS,
    SCRATCH_MAX_LINKS,
    PutRoadmapScratchRequest,
    jsonb_text_bytes,
)
from roadmaps_api.settings import MAX_BODY_BYTES
from tests import harness, seeding
from tests.support import (
    RESPONSE_HEADERS,
    SAME_ORIGIN_HEADERS,
    Lines,
    before_first,
    make_principal,
    make_settings,
    statements_run,
    transaction_mode,
)

NOT_FOUND: Final = {
    "detail": "Nothing is found at this path.",
    "code": "request.not_found",
    "params": {},
}
SCRATCH_VERSION_CONFLICT: Final = {
    "detail": "The pending edits are not at the expected version.",
    "code": "scratch.version_conflict",
    "params": {},
}
SCRATCH_UNREADABLE: Final = {
    "detail": "The pending edits could not be read.",
    "code": "scratch.unreadable",
    "params": {},
}
ROW_LOCK: Final = re.compile(r"\bFOR (?:NO KEY UPDATE|UPDATE|KEY SHARE|SHARE)\b")
FORBIDDEN_CODE: Final = "authz.forbidden"
SUBMITTED: Final = "SUBMITTED-VALUE"
WARNED_AT: Final = datetime(2026, 12, 6, 9, 0, tzinfo=UTC)
NEW_ITEM: Final = "01950000-0000-7000-8000-0000000000b1"
BODY: Final[dict[str, Any]] = {
    "baseRevision": 1,
    "expectedVersion": None,
    "roadmap": {"title": {"base": "Roadmap ", "value": "  Renamed  "}},
    "newItems": [{"id": NEW_ITEM, "title": "New item", "placement": "now"}],
}


@dataclass(frozen=True)
class ScratchApiFixture:
    alpha: uuid.UUID
    beta: uuid.UUID
    admin: uuid.UUID
    lead: uuid.UUID
    unassigned_lead: uuid.UUID
    active: uuid.UUID
    retired: uuid.UUID
    beta_roadmap: uuid.UUID

    def named(self, name: str) -> uuid.UUID:
        return getattr(self, name)


@pytest.fixture
def env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> ScratchApiFixture:
    """Tenant alpha's Admin and leads, plus tenant beta where the Admin also belongs."""
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        admin, lead, unassigned_lead = (
            seeding.person(session, name)[0].id for name in ("Admin", "Lead", "Unassigned Lead")
        )
        active = seeding.roadmap(session, alpha, "active").id
        retired = seeding.roadmap(session, alpha, "retired").id
        beta_roadmap = seeding.roadmap(session, beta, "beta-roadmap").id
        seeding.retire(session, alpha, retired, "retire")
        with seeding.access_change_set(session, alpha, "members"):
            roles = seeding.shipped_roles(session, alpha)
            for person_id, role_key in (
                (admin, ShippedRoleKey.ADMIN),
                (lead, ShippedRoleKey.PRODUCT_LEAD),
                (unassigned_lead, ShippedRoleKey.PRODUCT_LEAD),
            ):
                seeding.membership(session, alpha, person_id, roles[role_key].id)
            for roadmap_id in (active, retired):
                seeding.roadmap_assignment(session, alpha, roadmap_id, lead)
        with seeding.access_change_set(session, beta, "members-beta"):
            beta_roles = seeding.shipped_roles(session, beta)
            seeding.membership(session, beta, admin, beta_roles[ShippedRoleKey.ADMIN].id)
        session.commit()
        return ScratchApiFixture(
            alpha=alpha,
            beta=beta,
            admin=admin,
            lead=lead,
            unassigned_lead=unassigned_lead,
            active=active,
            retired=retired,
            beta_roadmap=beta_roadmap,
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


def _path(roadmap_id: uuid.UUID, *, tenant: str = "alpha") -> str:
    return f"/api/v1/tenants/{tenant}/roadmaps/{roadmap_id}/scratch"


type Get = Callable[..., httpx2.Response]
type Put = Callable[..., httpx2.Response]
type Discard = Callable[..., httpx2.Response]


def _getter(app: FastAPI, client: TestClient, env: ScratchApiFixture) -> Get:
    def _get(
        roadmap_id: uuid.UUID,
        *,
        person_id: uuid.UUID | None = None,
        tenant: str = "alpha",
    ) -> httpx2.Response:
        principal = make_principal(person_id or env.admin)
        app.dependency_overrides[get_current_principal] = lambda: principal
        return client.get(_path(roadmap_id, tenant=tenant))

    return _get


def _putter(app: FastAPI, client: TestClient, env: ScratchApiFixture) -> Put:
    def _put(
        roadmap_id: uuid.UUID,
        body: dict[str, Any] | None = None,
        *,
        person_id: uuid.UUID | None = None,
        content: bytes | None = None,
        tenant: str = "alpha",
    ) -> httpx2.Response:
        headers = _as(app, person_id or env.admin)
        if content is not None:
            headers["Content-Type"] = "application/json"
            return client.put(_path(roadmap_id, tenant=tenant), headers=headers, content=content)
        return client.put(
            _path(roadmap_id, tenant=tenant), headers=headers, json=BODY if body is None else body
        )

    return _put


def _discarder(app: FastAPI, client: TestClient, env: ScratchApiFixture) -> Discard:
    def _discard(
        roadmap_id: uuid.UUID,
        *,
        person_id: uuid.UUID | None = None,
        expected_version: str | uuid.UUID | None = None,
        query: str | None = None,
        tenant: str = "alpha",
    ) -> httpx2.Response:
        headers = _as(app, person_id or env.admin)
        url = _path(roadmap_id, tenant=tenant)
        if query is not None:
            url = f"{url}?{query}"
        elif expected_version is not None:
            url = f"{url}?expectedVersion={expected_version}"
        return client.delete(url, headers=headers)

    return _discard


@pytest.fixture
def get(app: FastAPI, client: TestClient, env: ScratchApiFixture) -> Get:
    """GETs the caller's scratch of the roadmap, as the Admin unless another is given."""
    return _getter(app, client, env)


@pytest.fixture
def put(app: FastAPI, client: TestClient, env: ScratchApiFixture) -> Put:
    """PUTs a scratch of the roadmap, `BODY` and as the Admin unless others are given."""
    return _putter(app, client, env)


@pytest.fixture
def discard(app: FastAPI, client: TestClient, env: ScratchApiFixture) -> Discard:
    """DELETEs the caller's scratch of the roadmap, as the Admin unless another is given."""
    return _discarder(app, client, env)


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

    response = put(env.active, person_id=env.named(caller))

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
        env.named(caller),
    )
    assert (scratch.schema_version, scratch.base_revision, scratch.warned_at) == (1, 1, None)
    # The edits as the model normalised them, never the request's JSON: the value trimmed,
    # the base as sent, every defaulted key written out and `baseRevision` its own column.
    assert scratch.payload == PutRoadmapScratchRequest.model_validate(BODY).stored_payload()
    assert scratch.payload["roadmap"]["title"] == {"base": "Roadmap ", "value": "Renamed"}
    assert scratch.payload["newItems"][0]["tagIds"] == []
    assert "baseRevision" not in scratch.payload
    assert "expectedVersion" not in scratch.payload
    assert _history_counts(worker_database) == history


def test_an_editors_put_rotates_the_version_and_clears_warned_at_when_expected_version_matches(
    put: Put, env: ScratchApiFixture, worker_database: str
) -> None:
    """STY-220 S2 / STY-183 D4: matching `expectedVersion` rotates to a new UUIDv7."""
    tab_a = put(env.active, person_id=env.lead)
    assert tab_a.status_code == 200
    v1 = tab_a.json()["version"]

    with harness.admin_session(worker_database) as session:
        session.execute(update(RoadmapScratch).values(warned_at=WARNED_AT))
        session.commit()
    tab_a_next = put(
        env.active,
        {
            "baseRevision": 2,
            "expectedVersion": v1,
            "roadmap": {"title": {"base": "Roadmap ", "value": "Updated"}},
        },
        person_id=env.lead,
    )
    assert tab_a_next.status_code == 200, tab_a_next.text
    v2 = tab_a_next.json()["version"]
    assert v2 != v1
    [updated] = _scratches(worker_database)
    assert (str(updated.version), updated.version.version, updated.warned_at) == (v2, 7, None)
    assert updated.payload["roadmap"]["title"] == {"base": "Roadmap ", "value": "Updated"}


def test_a_stale_put_answers_409_without_overwriting_or_recreating(
    put: Put, discard: Discard, env: ScratchApiFixture, worker_database: str
) -> None:
    """STY-220 S2 / STY-183 D4: stale null, stale UUID, or update after discard answers 409."""
    v1 = put(env.active, person_id=env.lead).json()["version"]

    tab_b_create = put(
        env.active,
        {"baseRevision": 2, "expectedVersion": None, "roadmap": {}},
        person_id=env.lead,
    )
    tab_b_stale = put(
        env.active,
        {"baseRevision": 2, "expectedVersion": str(uuid.uuid7()), "roadmap": {}},
        person_id=env.lead,
    )
    assert (tab_b_create.status_code, tab_b_create.json()) == (409, SCRATCH_VERSION_CONFLICT)
    assert (tab_b_stale.status_code, tab_b_stale.json()) == (409, SCRATCH_VERSION_CONFLICT)
    [kept] = _scratches(worker_database)
    assert (str(kept.version), kept.base_revision) == (v1, 1)

    v2 = put(
        env.active,
        {"baseRevision": 2, "expectedVersion": v1, "roadmap": {}},
        person_id=env.lead,
    ).json()["version"]
    tab_b_old = put(
        env.active,
        {"baseRevision": 2, "expectedVersion": v1, "roadmap": {}},
        person_id=env.lead,
    )
    assert (tab_b_old.status_code, tab_b_old.json()) == (409, SCRATCH_VERSION_CONFLICT)
    assert str(_scratches(worker_database)[0].version) == v2

    assert discard(env.active, person_id=env.lead).status_code == 200
    recreate_attempt = put(
        env.active,
        {"baseRevision": 2, "expectedVersion": v2, "roadmap": {}},
        person_id=env.lead,
    )
    assert (recreate_attempt.status_code, recreate_attempt.json()) == (
        409,
        SCRATCH_VERSION_CONFLICT,
    )
    assert _scratches(worker_database) == []


@pytest.mark.parametrize("caller", ["lead", "admin"])
def test_an_editor_discards_only_their_own_scratch_with_no_history_change(
    put: Put, discard: Discard, env: ScratchApiFixture, worker_database: str, caller: str
) -> None:
    """STY-220 S3: unconditional DELETE deletes caller's scratch, converges on absence."""
    other = "lead" if caller == "admin" else "admin"
    assert put(env.active, person_id=env.named(caller)).status_code == 200
    other_version = put(env.active, person_id=env.named(other)).json()["version"]
    history = _history_counts(worker_database)

    response = discard(env.active, person_id=env.named(caller))
    again = discard(env.active, person_id=env.named(caller))

    assert (response.status_code, response.json()) == (200, {"status": "ok"})
    assert RESPONSE_HEADERS.items() <= response.headers.items()
    assert (again.status_code, again.json()) == (200, {"status": "ok"})
    [remaining] = _scratches(worker_database)
    assert (remaining.person_id, str(remaining.version)) == (env.named(other), other_version)
    assert _history_counts(worker_database) == history


def test_unconditional_delete_discards_an_unreadable_scratch(
    put: Put, discard: Discard, env: ScratchApiFixture, worker_database: str
) -> None:
    """STY-183 D3/D5 escape hatch: unconditional DELETE removes an unreadable stored row."""
    assert put(env.active, person_id=env.lead).status_code == 200
    with harness.admin_session(worker_database) as session:
        session.execute(
            update(RoadmapScratch)
            .where(RoadmapScratch.person_id == env.lead)
            .values(schema_version=99, payload={"corrupt": True})
        )
        session.commit()

    response = discard(env.active, person_id=env.lead)

    assert (response.status_code, response.json()) == (200, {"status": "ok"})
    assert _scratches(worker_database) == []


def test_conditional_delete_deletes_on_match_converges_when_absent_and_refuses_mismatch(
    put: Put, discard: Discard, env: ScratchApiFixture, worker_database: str
) -> None:
    """STY-220 S3 / STY-183 D5: optional `?expectedVersion=<uuid>` rules."""
    absent = discard(env.active, person_id=env.lead, expected_version=uuid.uuid7())
    assert (absent.status_code, absent.json()) == (200, {"status": "ok"})

    v1 = put(env.active, person_id=env.lead).json()["version"]
    mismatch = discard(env.active, person_id=env.lead, expected_version=uuid.uuid7())
    assert (mismatch.status_code, mismatch.json()) == (409, SCRATCH_VERSION_CONFLICT)
    assert [str(row.version) for row in _scratches(worker_database)] == [v1]

    matched = discard(env.active, person_id=env.lead, expected_version=v1)
    assert (matched.status_code, matched.json()) == (200, {"status": "ok"})
    assert _scratches(worker_database) == []

    converged = discard(env.active, person_id=env.lead, expected_version=v1)
    assert (converged.status_code, converged.json()) == (200, {"status": "ok"})


@pytest.mark.parametrize(
    ("query", "expected_loc", "expected_type"),
    [
        (f"expectedVersion={SUBMITTED}", ["query", "expectedVersion"], "uuid_parsing"),
        ("expectedVersion=", ["query", "expectedVersion"], "uuid_parsing"),
        (f"expected_version={uuid.uuid7()}", ["query"], "extra_forbidden"),
        (f"{SUBMITTED}=1", ["query"], "extra_forbidden"),
    ],
    ids=["invalid uuid", "empty expectedVersion", "snake_case", "unknown parameter"],
)
def test_delete_refuses_bad_or_unknown_query_parameters_without_echoing_input(  # noqa: PLR0913, PLR0917
    put: Put,
    discard: Discard,
    env: ScratchApiFixture,
    worker_database: str,
    query: str,
    expected_loc: list[str],
    expected_type: str,
) -> None:
    """Strict `ApiRequestModel` (`Query()`): bad UUIDs and unknown keys answer 422 safely."""
    v1 = put(env.active, person_id=env.lead).json()["version"]

    response = discard(env.active, person_id=env.lead, query=query)

    assert (response.status_code, response.json()["code"]) == (422, "request.invalid")
    assert response.json()["params"]["errors"] == [{"loc": expected_loc, "type": expected_type}]
    assert SUBMITTED not in response.text
    assert [str(row.version) for row in _scratches(worker_database)] == [v1]


def test_cross_tenant_roadmap_id_answers_404_and_never_touches_foreign_scratch(
    get: Get, put: Put, discard: Discard, env: ScratchApiFixture, worker_database: str
) -> None:
    """STY-220/STY-221 S6: a multi-tenant Admin cannot reach beta's scratch through alpha."""
    beta_version = put(env.beta_roadmap, person_id=env.admin, tenant="beta").json()["version"]

    get_foreign = get(env.beta_roadmap, person_id=env.admin, tenant="alpha")
    put_foreign = put(env.beta_roadmap, person_id=env.admin, tenant="alpha")
    delete_foreign = discard(env.beta_roadmap, person_id=env.admin, tenant="alpha")

    assert (get_foreign.status_code, get_foreign.json()) == (404, NOT_FOUND)
    assert (put_foreign.status_code, put_foreign.json()) == (404, NOT_FOUND)
    assert (delete_foreign.status_code, delete_foreign.json()) == (404, NOT_FOUND)
    [kept] = _scratches(worker_database)
    assert (kept.tenant_id, kept.roadmap_id, str(kept.version)) == (
        env.beta,
        env.beta_roadmap,
        beta_version,
    )


@pytest.mark.parametrize(
    ("caller", "roadmap", "status", "code"),
    [
        ("unassigned_lead", "active", 403, FORBIDDEN_CODE),
        ("lead", "retired", 404, NOT_FOUND["code"]),
    ],
    ids=["a lead not assigned", "a retired roadmap"],
)
def test_a_refused_caller_or_roadmap_writes_and_deletes_nothing(  # noqa: PLR0913, PLR0917
    put: Put,
    discard: Discard,
    env: ScratchApiFixture,
    worker_database: str,
    caller: str,
    roadmap: str,
    status: int,
    code: str,
) -> None:
    """S2/S3 refusals: every caller against every roadmap is `test_edit_rights.py`'s."""
    roadmap_id = env.named(roadmap)
    lead_version = put(env.active, person_id=env.lead).json()["version"]

    put_response = put(roadmap_id, person_id=env.named(caller))
    delete_response = discard(roadmap_id, person_id=env.named(caller))

    assert (put_response.status_code, put_response.json()["code"]) == (status, code)
    assert (delete_response.status_code, delete_response.json()["code"]) == (status, code)
    [kept] = _scratches(worker_database)
    assert (kept.person_id, str(kept.version)) == (env.lead, lead_version)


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
        "expectedVersion": None,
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


# STY-221 S1, S4, S6: `GET …/scratch`, private pending tags, dormant edits and read-only snapshot.


@pytest.mark.parametrize("caller", ["admin", "lead"])
def test_get_scratch_answers_null_when_absent_and_never_returns_another_persons_scratch(
    get: Get, put: Put, env: ScratchApiFixture, caller: str
) -> None:
    """STY-221 S1 / STY-183 D2: `200 { "scratch": null }` when absent, owner-only."""
    other = "lead" if caller == "admin" else "admin"

    empty = get(env.active, person_id=env.named(caller))
    assert (empty.status_code, empty.json()) == (200, {"scratch": None})
    assert RESPONSE_HEADERS.items() <= empty.headers.items()

    assert put(env.active, person_id=env.named(other)).status_code == 200
    still_empty = get(env.active, person_id=env.named(caller))
    assert (still_empty.status_code, still_empty.json()) == (200, {"scratch": None})


def test_get_scratch_round_trips_pending_tags_dormant_edits_and_resolves_only_own_tenant_tags(
    get: Get, put: Put, env: ScratchApiFixture, worker_database: str
) -> None:
    """STY-221 S1, S4, S6 / STY-183 D2, D6, D8: full round-trip, active+retired tags, isolation."""
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.alpha, "alpha-tags"):
            zebra = seeding.tag(session, env.alpha, "Zebra", name_cy="Sebra").id
            alpha_tag = seeding.tag(session, env.alpha, "alpha tag").id
            retired_tag = seeding.tag(
                session, env.alpha, "Middle retired", retired_at=seeding.SEED_TIME
            ).id
            excluded_as_new = seeding.tag(session, env.alpha, "Excluded if in newTags").id
            seeding.tag(session, env.alpha, "Unreferenced active")
        with seeding.lists_change_set(session, env.beta, "beta-tags"):
            beta_tag = seeding.tag(session, env.beta, "BETA-SECRET-TAG").id
        session.commit()

    history = _history_counts(worker_database)
    item_id = str(uuid.uuid7())
    removed_id = str(uuid.uuid7())
    pending_tag = str(uuid.uuid7())
    unknown_tag = str(uuid.uuid7())
    body: dict[str, Any] = {
        "baseRevision": 4,
        "expectedVersion": None,
        "roadmap": {"title": {"base": "Roadmap ", "value": "  Renamed  "}},
        "items": [
            {
                "itemId": item_id,
                "fields": {
                    "tagIds": {
                        "base": [str(retired_tag), str(beta_tag)],
                        "value": [str(zebra), pending_tag, str(excluded_as_new)],
                    }
                },
            },
            {
                "itemId": removed_id,
                "fields": {
                    "title": {"base": "Old", "value": "Dormant edit"},
                    "tagIds": {"base": [str(alpha_tag)], "value": [str(alpha_tag), pending_tag]},
                },
            },
        ],
        "newItems": [
            {
                "id": NEW_ITEM,
                "title": "New item",
                "placement": "now",
                "tagIds": [str(zebra), pending_tag, unknown_tag],
            }
        ],
        "removals": [
            {
                "itemId": removed_id,
                "baseline": {
                    "placement": "later",
                    "title": {"en": "Old", "cy": "Hen"},
                    "tagIds": [str(alpha_tag), str(beta_tag)],
                },
            }
        ],
        "newTags": [
            {
                "id": pending_tag,
                "name": {"en": "  Patient \t Flow ", "cy": " Llif   Cleifion "},
            },
            {"id": str(excluded_as_new), "name": {"en": "Shadowing existing id"}},
        ],
    }

    written = put(env.active, body, person_id=env.admin)
    assert written.status_code == 200, written.text
    # PUT …/scratch never writes to `tags` or opens a `'lists'` change set (S4).
    assert _history_counts(worker_database) == history
    with harness.admin_session(worker_database) as session:
        assert session.get(Tag, uuid.UUID(pending_tag)) is None

    read = get(env.active, person_id=env.admin)

    assert read.status_code == 200, read.text
    assert RESPONSE_HEADERS.items() <= read.headers.items()
    data = read.json()
    assert set(data) == {"scratch"}
    scratch = data["scratch"]
    assert set(scratch) == {"version", "baseRevision", "updatedAt", "payload", "tags"}
    assert "schemaVersion" not in scratch
    assert scratch["version"] == written.json()["version"]
    assert scratch["baseRevision"] == 4
    assert scratch["updatedAt"] == written.json()["updatedAt"]
    assert scratch["payload"] == PutRoadmapScratchRequest.model_validate(body).stored_payload()
    # Active and retired alpha tags in English-name order; excludes `newTags` IDs, unknown,
    # unreferenced, and foreign tenant beta's tag (even though admin belongs to beta too).
    assert scratch["tags"] == [
        {"id": str(alpha_tag), "name": {"en": "alpha tag", "cy": None}},
        {"id": str(retired_tag), "name": {"en": "Middle retired", "cy": None}},
        {"id": str(zebra), "name": {"en": "Zebra", "cy": "Sebra"}},
    ]
    assert "BETA-SECRET-TAG" not in read.text

    # Returned payload round-trips cleanly back into `PUT …/scratch`.
    resaved = put(
        env.active,
        {
            "baseRevision": scratch["baseRevision"],
            "expectedVersion": scratch["version"],
            **scratch["payload"],
        },
        person_id=env.admin,
    )
    assert resaved.status_code == 200, resaved.text
    assert resaved.json()["version"] != scratch["version"]


def test_get_scratch_round_trips_legacy_v1_stored_payload_without_new_tags(
    get: Get, put: Put, env: ScratchApiFixture, worker_database: str
) -> None:
    """STY-221 D1 / STY-183 D6: stored v1 payloads written before `newTags` read cleanly."""
    assert put(env.active, person_id=env.lead).status_code == 200
    with harness.admin_session(worker_database) as session:
        row = session.scalars(
            select(RoadmapScratch).where(RoadmapScratch.person_id == env.lead)
        ).one()
        legacy = dict(row.payload)
        legacy.pop("newTags", None)
        row.payload = legacy
        session.commit()

    response = get(env.active, person_id=env.lead)

    assert response.status_code == 200, response.text
    scratch = response.json()["scratch"]
    assert scratch["payload"]["newTags"] == []
    assert scratch["tags"] == []


@pytest.mark.parametrize(
    ("change", "reason"),
    [
        ({"schema_version": 99}, "schema_version"),
        ({"payload": {"items": SUBMITTED}}, "payload"),
    ],
    ids=["schema_version", "payload"],
)
def test_get_scratch_answers_409_unreadable_logs_safe_ids_and_delete_recovers(  # noqa: PLR0913, PLR0917
    get: Get,
    put: Put,
    discard: Discard,
    env: ScratchApiFixture,
    worker_database: str,
    lines: Lines,
    change: dict[str, Any],
    reason: str,
) -> None:
    """STY-183 D3: unreadable scratch answers `409`, logs UUIDs, and recovers via DELETE."""
    assert put(env.active, person_id=env.lead).status_code == 200
    with harness.admin_session(worker_database) as session:
        row = session.scalars(
            select(RoadmapScratch).where(RoadmapScratch.person_id == env.lead)
        ).one()
        for column, value in change.items():
            setattr(row, column, value)
        session.commit()

    response = get(env.active, person_id=env.lead)

    assert (response.status_code, response.json()) == (409, SCRATCH_UNREADABLE)
    assert SUBMITTED not in response.text
    logged = lines.read()
    [event_line] = [line for line in logged if line.get("message") == "roadmap_scratch.unreadable"]
    assert (
        event_line["level"],
        event_line["tenant_id"],
        event_line["person_id"],
        event_line["roadmap_id"],
        event_line["reason"],
    ) == ("warning", str(env.alpha), str(env.lead), str(env.active), reason)
    assert SUBMITTED not in str(logged)

    # Escape hatch: unconditional DELETE removes the unreadable row, then GET answers null.
    assert discard(env.active, person_id=env.lead).status_code == 200
    recovered = get(env.active, person_id=env.lead)
    assert (recovered.status_code, recovered.json()) == (200, {"scratch": None})


@pytest.mark.parametrize(
    ("caller", "roadmap", "status", "code"),
    [
        # 404 before 403: unassigned lead on unknown/retired still sees 404.
        ("unassigned_lead", "unknown", 404, NOT_FOUND["code"]),
        ("unassigned_lead", "retired", 404, NOT_FOUND["code"]),
        ("lead", "retired", 404, NOT_FOUND["code"]),
        ("admin", "retired", 404, NOT_FOUND["code"]),
        ("unassigned_lead", "active", 403, FORBIDDEN_CODE),
    ],
    ids=[
        "unknown roadmap for unassigned lead",
        "retired roadmap for unassigned lead",
        "retired roadmap for assigned lead",
        "retired roadmap for admin",
        "active roadmap for unassigned lead",
    ],
)
def test_get_scratch_refuses_unknown_or_retired_404_before_uneditable_403(  # noqa: PLR0913, PLR0917
    get: Get,
    env: ScratchApiFixture,
    caller: str,
    roadmap: str,
    status: int,
    code: str,
) -> None:
    """STY-221 S1: unknown/retired roadmaps answer 404 before uneditable roadmaps answer 403."""
    roadmap_id = uuid.uuid7() if roadmap == "unknown" else env.named(roadmap)

    response = get(roadmap_id, person_id=env.named(caller))

    assert (response.status_code, response.json()["code"]) == (status, code)


def test_get_scratch_reads_in_one_read_only_snapshot_with_no_row_locks(
    database_url: str,
    engine: Engine,
    sessions: sessionmaker[Session],
    env: ScratchApiFixture,
    worker_database: str,
) -> None:
    """STY-221 S1/S6: `begin_one_snapshot` (`REPEATABLE READ READ ONLY`), no locks, clean pool."""
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.alpha, "snapshot-tag"):
            tag_id = seeding.tag(session, env.alpha, "Original tag").id
        session.commit()

    app = create_app(make_settings(database_url))
    app.state.engine.dispose()
    app.state.engine = engine
    app.state.sessions = sessions

    modes: list[tuple[str, str]] = []
    mutated: list[bool] = []

    with TestClient(app) as client:
        put = _putter(app, client, env)
        get = _getter(app, client, env)
        first_version = put(
            env.active,
            {
                "baseRevision": 1,
                "expectedVersion": None,
                "newItems": [
                    {"id": NEW_ITEM, "title": "One", "placement": "now", "tagIds": [str(tag_id)]}
                ],
            },
            person_id=env.lead,
        ).json()["version"]

        def mutate_between_reads(connection: Connection) -> None:
            modes.append(transaction_mode(connection))
            with harness.admin_session(worker_database) as admin_session:
                with seeding.lists_change_set(admin_session, env.alpha, "rename-tag"):
                    admin_session.get_one(Tag, tag_id).name_en = "Renamed tag"
                    admin_session.flush()
                admin_session.execute(
                    update(RoadmapScratch)
                    .where(RoadmapScratch.person_id == env.lead)
                    .values(base_revision=99)
                )
                admin_session.commit()
            mutated.append(True)

        with (
            statements_run(engine) as statements,
            before_first(engine, "FROM tags", mutate_between_reads),
        ):
            during = get(env.active, person_id=env.lead)

        after = get(env.active, person_id=env.lead)

    assert mutated == [True]
    assert modes == [("repeatable read", "on")]
    assert not [stmt for stmt in statements if ROW_LOCK.search(stmt)]
    assert during.status_code == 200
    assert during.json()["scratch"]["version"] == first_version
    assert during.json()["scratch"]["baseRevision"] == 1
    assert during.json()["scratch"]["tags"] == [
        {"id": str(tag_id), "name": {"en": "Original tag", "cy": None}}
    ]
    assert after.status_code == 200
    assert after.json()["scratch"]["baseRevision"] == 99
    assert after.json()["scratch"]["tags"] == [
        {"id": str(tag_id), "name": {"en": "Renamed tag", "cy": None}}
    ]
    # Snapshot options do not outlive the request on the pooled connection.
    with engine.connect() as connection:
        assert transaction_mode(connection) == ("read committed", "off")
