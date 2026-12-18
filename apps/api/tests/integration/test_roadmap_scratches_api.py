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
import threading
import uuid
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Final

import httpx2
import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Text, cast, create_engine, func, select, update

from roadmaps_api.app import create_app
from roadmaps_api.authz import PERSON_ASSERTION_HEADER, ShippedRoleKey, get_current_principal
from roadmaps_api.database import create_sessions
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.item_placements import ROADMAP_ITEM_PLACEMENTS
from roadmaps_api.models import (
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
    RoadmapScratchPayload,
    jsonb_text_bytes,
)
from roadmaps_api.services.roadmap_scratches import RoadmapScratchesService
from roadmaps_api.settings import MAX_BODY_BYTES
from tests import harness, seeding
from tests.seeding import UNKNOWN_ROADMAP
from tests.support import (
    RESPONSE_HEADERS,
    SAME_ORIGIN_HEADERS,
    make_principal,
    make_settings,
    resolved_as,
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
    viewer: uuid.UUID
    roles: dict[ShippedRoleKey, uuid.UUID]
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
    """Tenant alpha's Admin, leads and Viewer, plus tenant beta where the Admin also belongs."""
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        admin, lead, unassigned_lead, viewer = (
            seeding.person(session, name)[0].id
            for name in ("Admin", "Lead", "Unassigned Lead", "Viewer")
        )
        active = seeding.roadmap(session, alpha, "active").id
        retired = seeding.roadmap(session, alpha, "retired").id
        beta_roadmap = seeding.roadmap(session, beta, "beta-roadmap").id
        seeding.retire(session, alpha, retired, "retire")
        with seeding.access_change_set(session, alpha, "members"):
            shipped = seeding.shipped_roles(session, alpha)
            roles = {key: role.id for key, role in shipped.items()}
            for person_id, role_key in (
                (admin, ShippedRoleKey.ADMIN),
                (lead, ShippedRoleKey.PRODUCT_LEAD),
                (unassigned_lead, ShippedRoleKey.PRODUCT_LEAD),
                (viewer, ShippedRoleKey.VIEWER),
            ):
                seeding.membership(session, alpha, person_id, roles[role_key])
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
            viewer=viewer,
            roles=roles,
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


type Put = Callable[..., httpx2.Response]
type Discard = Callable[..., httpx2.Response]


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


def test_put_enforces_expected_version_against_a_stale_tab_and_rotates_on_match(
    put: Put, discard: Discard, env: ScratchApiFixture, worker_database: str
) -> None:
    """STY-220 S2 / STY-183 D4: create-only on null, update-only on UUID, 409 on stale."""
    tab_a = put(env.active, person_id=env.lead)
    assert tab_a.status_code == 200
    v1 = tab_a.json()["version"]

    # Tab B expecting no scratch when Tab A already created one is refused without overwriting.
    tab_b_create = put(
        env.active,
        {"baseRevision": 2, "expectedVersion": None, "roadmap": {}},
        person_id=env.lead,
    )
    assert (tab_b_create.status_code, tab_b_create.json()) == (409, SCRATCH_VERSION_CONFLICT)

    # Tab B sending a mismatched UUID is refused without overwriting.
    tab_b_stale = put(
        env.active,
        {"baseRevision": 2, "expectedVersion": str(uuid.uuid7()), "roadmap": {}},
        person_id=env.lead,
    )
    assert (tab_b_stale.status_code, tab_b_stale.json()) == (409, SCRATCH_VERSION_CONFLICT)
    [kept] = _scratches(worker_database)
    assert (str(kept.version), kept.base_revision) == (v1, 1)

    # Matching version succeeds, rotates to a fresh UUIDv7 and clears `warned_at`.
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

    # Stale V1 from Tab B is refused without overwriting V2.
    tab_b_old = put(
        env.active,
        {"baseRevision": 2, "expectedVersion": v1, "roadmap": {}},
        person_id=env.lead,
    )
    assert (tab_b_old.status_code, tab_b_old.json()) == (409, SCRATCH_VERSION_CONFLICT)
    assert str(_scratches(worker_database)[0].version) == v2

    # Once deleted, an update carrying the old version is refused rather than recreating.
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

    # Omitting `expectedVersion` is a 422 validation refusal.
    omitted = put(env.active, {"baseRevision": 1}, person_id=env.lead)
    assert (omitted.status_code, omitted.json()["code"]) == (422, "request.invalid")
    assert omitted.json()["params"]["errors"] == [
        {"loc": ["body", "expectedVersion"], "type": "missing"}
    ]


@pytest.mark.parametrize("mode", ["create", "update"])
def test_concurrent_put_scratches_for_the_same_expected_version_admit_one_winner(
    database_url: str, env: ScratchApiFixture, worker_database: str, mode: str
) -> None:
    """Two tabs racing on `null` or `V1` against PostgreSQL 18: one wins, one gets 409."""
    pool_engine = create_engine(database_url, pool_size=2, max_overflow=0)
    try:
        sessions = create_sessions(pool_engine)
        lead = resolved_as(
            sessions,
            tenant_id=env.alpha,
            person_id=env.lead,
            role_id=env.roles[ShippedRoleKey.PRODUCT_LEAD],
            role=ShippedRoleKey.PRODUCT_LEAD,
        )
        service = RoadmapScratchesService()
        expected: uuid.UUID | None = None
        if mode == "update":
            expected = service.put_scratch(
                lead,
                env.active,
                expected_version=None,
                base_revision=1,
                scratch=RoadmapScratchPayload(),
            ).version

        barrier = threading.Barrier(2)

        def write(label: str) -> tuple[str, uuid.UUID | ErrorCode]:
            payload = RoadmapScratchPayload.model_validate(
                {"roadmap": {"title": {"base": "Roadmap", "value": label}}}
            )
            barrier.wait(timeout=10.0)
            try:
                written = service.put_scratch(
                    lead,
                    env.active,
                    expected_version=expected,
                    base_revision=1,
                    scratch=payload,
                )
            except ApiError as refused:
                return label, refused.code
            return label, written.version

        with ThreadPoolExecutor(max_workers=2) as pool:
            first, second = pool.submit(write, "Tab A"), pool.submit(write, "Tab B")
            outcomes = [first.result(timeout=20.0), second.result(timeout=20.0)]

        winners = [(label, res) for label, res in outcomes if isinstance(res, uuid.UUID)]
        losers = [(label, res) for label, res in outcomes if isinstance(res, ErrorCode)]
        assert len(winners) == 1
        assert len(losers) == 1
        assert losers[0][1] is ErrorCode.SCRATCH_VERSION_CONFLICT
        [stored] = _scratches(worker_database)
        assert stored.version == winners[0][1]
        assert stored.payload["roadmap"]["title"]["value"] == winners[0][0]
    finally:
        pool_engine.dispose()


@pytest.mark.parametrize("caller", ["admin", "lead"])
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
    put: Put, discard: Discard, env: ScratchApiFixture, worker_database: str
) -> None:
    """STY-220 S6: a multi-tenant Admin cannot reach beta's scratch through alpha's route."""
    beta_version = put(env.beta_roadmap, person_id=env.admin, tenant="beta").json()["version"]

    put_foreign = put(env.beta_roadmap, person_id=env.admin, tenant="alpha")
    delete_foreign = discard(env.beta_roadmap, person_id=env.admin, tenant="alpha")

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
        ("viewer", "active", 403, FORBIDDEN_CODE),
        ("lead", "retired", 404, NOT_FOUND["code"]),
        ("admin", "retired", 404, NOT_FOUND["code"]),
        ("admin", "unknown", 404, NOT_FOUND["code"]),
    ],
    ids=[
        "a lead not assigned",
        "a viewer",
        "a lead on a retired roadmap",
        "an admin on a retired roadmap",
        "an unknown roadmap",
    ],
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
    roadmap_id = UNKNOWN_ROADMAP if roadmap == "unknown" else env.named(roadmap)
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
