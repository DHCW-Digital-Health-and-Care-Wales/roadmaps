"""STY-144 S1-S2: `POST …/tags` matches a tenant's tag by name, or adds one.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected. Which members reach the route, its same-origin and person guards and
the cross-tenant sweep are `test_authorisation.py`'s; how a unique violation is
classified is `test_unique_violations.py`'s.
"""

import hashlib
import json
import threading
import uuid
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Any, Final, Protocol

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from roadmaps_api.app import create_app
from roadmaps_api.authz import PERSON_ASSERTION_HEADER, ShippedRoleKey, get_current_principal
from roadmaps_api.models import ChangeSet, ChangeSummary, Snapshot, Tag, TenantScope
from roadmaps_api.repositories.lists import TenantListsRepository
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import RESPONSE_HEADERS, SAME_ORIGIN_HEADERS, make_principal, make_settings

TAGS: Final = "/api/v1/tenants/alpha/tags"
SUBMITTED: Final = "submitted-value-never-echoed"


@dataclass(frozen=True)
class TagsFixture:
    alpha: uuid.UUID
    admin: uuid.UUID
    other_admin: uuid.UUID
    tag: uuid.UUID
    retired_tag: uuid.UUID
    other_tenant_tag: uuid.UUID


@pytest.fixture
def tags_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> TagsFixture:
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        admin, other_admin = (seeding.person(session, name)[0].id for name in ("Admin", "Other"))
        with seeding.access_change_set(session, alpha, "members"):
            roles = seeding.shipped_roles(session, alpha)
            for person_id in (admin, other_admin):
                seeding.membership(session, alpha, person_id, roles[ShippedRoleKey.ADMIN].id)
        with seeding.lists_change_set(session, alpha, "lists"):
            tag = seeding.tag(session, alpha, "Clinical Safety", name_cy="Diogelwch Clinigol")
            retired_tag = seeding.tag(session, alpha, "Old tag", retired_at=SEED_TIME)
        with seeding.lists_change_set(session, beta, "beta-lists"):
            other_tenant_tag = seeding.tag(session, beta, "Beta tag").id
        session.commit()
        return TagsFixture(
            alpha=alpha,
            admin=admin,
            other_admin=other_admin,
            tag=tag.id,
            retired_tag=retired_tag.id,
            other_tenant_tag=other_tenant_tag,
        )


@pytest.fixture
def app(database_url: str) -> FastAPI:
    return create_app(make_settings(database_url))


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


class Send(Protocol):
    def __call__(
        self,
        body: dict[str, Any],
        *,
        key: uuid.UUID | None = None,
        person_id: uuid.UUID | None = None,
    ) -> httpx2.Response: ...


def _as(app: FastAPI, person_id: uuid.UUID) -> dict[str, str]:
    """Signs the person in and returns their write's guard headers."""
    principal = make_principal(person_id)
    app.dependency_overrides[get_current_principal] = lambda: principal
    return {**SAME_ORIGIN_HEADERS, PERSON_ASSERTION_HEADER: str(person_id)}


@pytest.fixture
def send(app: FastAPI, client: TestClient, tags_env: TagsFixture) -> Send:
    """POSTs a tag as the Admin unless another is given, under a new key unless one is."""

    def _send(
        body: dict[str, Any],
        *,
        key: uuid.UUID | None = None,
        person_id: uuid.UUID | None = None,
    ) -> httpx2.Response:
        headers = _as(app, person_id or tags_env.admin) | {
            "Idempotency-Key": str(key or uuid.uuid4()),
            "Content-Type": "application/json",
        }
        # ASCII-escaped, so a body may hold an unpaired surrogate as JSON can.
        return client.post(TAGS, headers=headers, content=json.dumps(body))

    return _send


def _new_tag(**fields: Any) -> dict[str, Any]:  # noqa: ANN401 - JSON values
    return {"id": str(uuid.uuid7()), "name": {"en": "Accessibility", "cy": "Hygyrchedd"}, **fields}


def _request_hash(canonical: dict[str, Any]) -> bytes:
    text = json.dumps(canonical, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    return hashlib.sha256(text.encode()).digest()


def _change_sets(worker_database: str, tenant_id: uuid.UUID) -> list[ChangeSet]:
    """The change sets people made in the tenant, oldest first."""
    with harness.admin_session(worker_database) as session:
        return list(
            session.scalars(
                select(ChangeSet)
                .where(ChangeSet.tenant_id == tenant_id, ChangeSet.actor_kind == "person")
                .order_by(ChangeSet.id)
            )
        )


@dataclass(frozen=True)
class Written:
    change_sets: int
    lists_revision: int
    tags: tuple[tuple[uuid.UUID, str, str | None, bool], ...]


def _written(worker_database: str, tenant_id: uuid.UUID) -> Written:
    """What a write leaves in the database: change sets anywhere, every tenant's tags."""
    with harness.admin_session(worker_database) as session:
        return Written(
            change_sets=session.scalar(select(func.count()).select_from(ChangeSet)) or 0,
            lists_revision=session.get_one(TenantScope, (tenant_id, "lists")).revision,
            tags=tuple(
                (tag.id, tag.name_en, tag.name_cy, tag.retired_at is None)
                for tag in session.scalars(select(Tag).order_by(Tag.id))
            ),
        )


def _seeded_change(
    worker_database: str, tenant_id: uuid.UUID, tag_id: uuid.UUID, **values: object
) -> None:
    """Writes the tag's columns given, as a tag manager would, in its own change set."""
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, tenant_id, f"change-{uuid.uuid4()}"):
            tag = session.get_one(Tag, tag_id)
            for column, value in values.items():
                setattr(tag, column, value)
            session.flush()
        session.commit()


def _refusal(code: str, detail: str) -> dict[str, Any]:
    return {"detail": detail, "code": code, "params": {}}


NOT_FOUND: Final = _refusal("request.not_found", "Nothing is found at this path.")
TAG_RETIRED: Final = _refusal("tag.retired", "This tag has been retired.")
IDEMPOTENCY_CONFLICT: Final = _refusal(
    "request.idempotency_conflict",
    "This request's key or id was already used for another request.",
)


# S1: a new name adds a tag.


def test_a_new_name_adds_a_tag_in_a_signed_off_lists_change_set(
    send: Send, tags_env: TagsFixture, worker_database: str
) -> None:
    tag_id = uuid.uuid7()
    key = uuid.uuid4()
    before = _written(worker_database, tags_env.alpha)

    response = send(
        {
            "id": str(tag_id),
            "name": {"en": " Patient \t Flow\u00a0", "cy": "\u3000Llif\u2003\u2003Cleifion "},
        },
        key=key,
    )

    assert response.status_code == 201, response.text
    assert "location" not in response.headers
    for name, value in RESPONSE_HEADERS.items():
        assert response.headers.get(name) == value
    assert response.json() == {
        "id": str(tag_id),
        "name": {"en": "Patient Flow", "cy": "Llif Cleifion"},
    }
    [change_set] = _change_sets(worker_database, tags_env.alpha)
    assert (
        change_set.scope,
        change_set.scope_id,
        change_set.kind,
        change_set.actor_person_id,
        change_set.idempotency_key,
        change_set.revision,
    ) == ("lists", None, "list_change", tags_env.admin, str(key), before.lists_revision + 1)
    assert change_set.request_hash == _request_hash(
        {
            "op": "tag.create",
            "id": str(tag_id),
            "name": {"en": "Patient Flow", "cy": "Llif Cleifion"},
        }
    )
    with harness.admin_session(worker_database) as session:
        tag = session.get_one(Tag, tag_id)
        scope = session.get_one(TenantScope, (tags_env.alpha, "lists"))
        snapshot = session.scalars(
            select(Snapshot).where(Snapshot.change_set_id == change_set.id)
        ).one()
        summaries = list(
            session.scalars(
                select(ChangeSummary).where(ChangeSummary.change_set_id == change_set.id)
            )
        )
    assert (tag.tenant_id, tag.name_en, tag.name_cy, tag.retired_at) == (
        tags_env.alpha,
        "Patient Flow",
        "Llif Cleifion",
        None,
    )
    assert scope.revision == before.lists_revision + 1
    assert (snapshot.scope, snapshot.schema_version) == ("lists", 2)
    [entry] = [entry for entry in snapshot.content["tags"] if entry["id"] == str(tag_id)]
    assert (entry["name_en"], entry["name_cy"], entry["retired_at"]) == (
        "Patient Flow",
        "Llif Cleifion",
        None,
    )
    assert [(s.entity_type, s.entity_id, s.action) for s in summaries] == [("tag", tag_id, "added")]


@pytest.mark.parametrize(
    ("name_en", "stored"),
    [
        ("\U0001d400" * 100, "\U0001d400" * 100),
        # 101 code points as sent, 100 once its space run is collapsed.
        ("x" * 50 + "  " + "x" * 49, "x" * 50 + " " + "x" * 49),
        # Form feed, vertical tab and the line separator collapse as the editor's `\s` does.
        ("Patient\f\v\u2028Flow", "Patient Flow"),
    ],
    ids=["the longest name, astral", "bounded once collapsed", "other white space"],
)
def test_a_tag_with_no_welsh_name_is_added_with_its_name_collapsed(
    send: Send, name_en: str, stored: str
) -> None:
    response = send(_new_tag(name={"en": name_en}))

    assert response.status_code == 201, response.text
    assert response.json()["name"] == {"en": stored, "cy": None}


def test_a_name_in_use_in_another_tenant_is_free(send: Send) -> None:
    assert send(_new_tag(name={"en": "Beta tag"})).status_code == 201


# S1: a name an active tag holds answers that tag.


@pytest.mark.parametrize(
    "name_en",
    ["Clinical Safety", "clinical safety", " CLINICAL   SAFETY ", "Clinical\u00a0\tSafety"],
    ids=["as stored", "in lower case", "in capitals with spaces", "with other white space"],
)
def test_a_name_an_active_tag_holds_answers_that_tag_and_writes_nothing(
    send: Send, tags_env: TagsFixture, worker_database: str, name_en: str
) -> None:
    before = _written(worker_database, tags_env.alpha)

    response = send(_new_tag(name={"en": name_en, "cy": "Rhywbeth arall"}))

    assert response.status_code == 200, response.text
    for name, value in RESPONSE_HEADERS.items():
        assert response.headers.get(name) == value
    assert response.json() == {
        "id": str(tags_env.tag),
        "name": {"en": "Clinical Safety", "cy": "Diogelwch Clinigol"},
    }
    assert _written(worker_database, tags_env.alpha) == before


def test_a_key_that_matched_a_tag_is_judged_afresh_on_its_next_use(
    send: Send, tags_env: TagsFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    matching = _new_tag(name={"en": "clinical safety"})

    first = send(matching, key=key)
    again = send(matching, key=key)
    assert (first.status_code, again.status_code) == (200, 200)
    assert again.json() == first.json()
    assert _change_sets(worker_database, tags_env.alpha) == []

    # No change set holds the key, so another request may use it.
    added = send(_new_tag(), key=key)
    assert added.status_code == 201, added.text
    assert [c.idempotency_key for c in _change_sets(worker_database, tags_env.alpha)] == [str(key)]


# S1: a name a retired tag holds is refused.


@pytest.mark.parametrize("name_en", ["Old tag", " OLD   tag "], ids=["as stored", "folded"])
def test_a_name_a_retired_tag_holds_is_refused_and_nothing_is_kept(
    send: Send, tags_env: TagsFixture, worker_database: str, name_en: str
) -> None:
    before = _written(worker_database, tags_env.alpha)

    response = send(_new_tag(name={"en": name_en}))

    assert (response.status_code, response.json()) == (409, TAG_RETIRED)
    assert _written(worker_database, tags_env.alpha) == before


# S2: replays and reused keys or ids.


def test_an_exact_replay_writes_nothing_and_answers_the_tag_as_it_is_now(
    send: Send, tags_env: TagsFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    body = _new_tag()
    first = send(body, key=key)
    assert first.status_code == 201, first.text
    _seeded_change(worker_database, tags_env.alpha, uuid.UUID(body["id"]), name_en="Access")
    before = _written(worker_database, tags_env.alpha)

    replay = send(body, key=key)

    assert (replay.status_code, replay.json()) == (
        201,
        {"id": body["id"], "name": {"en": "Access", "cy": "Hygyrchedd"}},
    )
    assert _written(worker_database, tags_env.alpha) == before


def test_a_replay_of_a_tag_since_retired_answers_not_found(
    send: Send, tags_env: TagsFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    body = _new_tag()
    assert send(body, key=key).status_code == 201
    _seeded_change(worker_database, tags_env.alpha, uuid.UUID(body["id"]), retired_at=SEED_TIME)
    before = _written(worker_database, tags_env.alpha)

    replay = send(body, key=key)

    assert (replay.status_code, replay.json()) == (404, NOT_FOUND)
    assert _written(worker_database, tags_env.alpha) == before


def test_a_reused_key_or_id_is_refused_alike_and_nothing_is_kept(
    app: FastAPI,
    client: TestClient,
    send: Send,
    tags_env: TagsFixture,
    worker_database: str,
) -> None:
    key = uuid.uuid4()
    body = _new_tag()
    assert send(body, key=key).status_code == 201
    family_key = uuid.uuid4()
    family = {"id": str(uuid.uuid7()), "name": {"en": "Diagnostics"}, "colour": "#00a3e0"}
    family_headers = _as(app, tags_env.admin) | {"Idempotency-Key": str(family_key)}
    family_response = client.post(
        "/api/v1/tenants/alpha/families", headers=family_headers, json=family
    )
    assert family_response.status_code == 201
    before = _written(worker_database, tags_env.alpha)
    other = {"name": {"en": "Another name"}}
    elsewhere = str(tags_env.other_tenant_tag)

    refusals = {
        "the key with another body": send(body | other, key=key),
        "the key by another person": send(body, key=key, person_id=tags_env.other_admin),
        "a key used to add a family": send(_new_tag(), key=family_key),
        "the id under another key": send(body | other),
        "an existing tag's id": send(_new_tag(id=str(tags_env.tag), **other)),
        "a retired tag's id": send(_new_tag(id=str(tags_env.retired_tag), **other)),
        "another tenant's id": send(_new_tag(id=elsewhere, **other)),
        "another tenant's id with its own name": send(
            _new_tag(id=elsewhere, name={"en": "Beta tag"})
        ),
    }

    answers = {name: (refusal.status_code, refusal.json()) for name, refusal in refusals.items()}
    assert answers == dict.fromkeys(refusals, (409, IDEMPOTENCY_CONFLICT))
    assert _written(worker_database, tags_env.alpha) == before


def test_a_name_taken_past_the_match_answers_as_a_reused_id_does(
    send: Send,
    tags_env: TagsFixture,
    worker_database: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # The lists lock holds every tag writer, so only a match that missed meets the index.
    monkeypatch.setattr(TenantListsRepository, "tag_named", lambda *_args, **_kwargs: None)
    before = _written(worker_database, tags_env.alpha)

    response = send(_new_tag(name={"en": "clinical safety"}))

    assert (response.status_code, response.json()) == (409, IDEMPOTENCY_CONFLICT)
    assert _written(worker_database, tags_env.alpha) == before


# Concurrent writers: the tenant's lists scope queues them, so the second sees the first.


type Call = Callable[[TestClient], httpx2.Response]


def test_two_new_tags_with_one_name_race_and_the_second_matches_the_first(
    app: FastAPI, client: TestClient, tags_env: TagsFixture, worker_database: str
) -> None:
    def add(name_en: str) -> Call:
        headers = _as(app, tags_env.admin) | {"Idempotency-Key": str(uuid.uuid4())}
        body = _new_tag(name={"en": name_en})
        return lambda client: client.post(TAGS, headers=headers, json=body)

    calls = (add("Radiology"), add(" RADIOLOGY "))
    barrier = threading.Barrier(len(calls))

    def run(call: Call) -> httpx2.Response:
        barrier.wait(timeout=5.0)
        return call(client)

    with ThreadPoolExecutor(max_workers=len(calls)) as pool:
        responses = list(pool.map(run, calls))

    assert sorted(r.status_code for r in responses) == [200, 201]
    assert responses[0].json() == responses[1].json()
    assert len(_change_sets(worker_database, tags_env.alpha)) == 1


# S1: request validation, separators refused before white space is collapsed.


@pytest.mark.parametrize(
    ("change", "loc", "error_type"),
    [
        ({SUBMITTED: 1}, ["body"], "extra_forbidden"),
        ({"name": {"en": "Name", SUBMITTED: 1}}, ["body", "name"], "extra_forbidden"),
        ({"name": {"cy": "Enw"}}, ["body", "name", "en"], "missing"),
        ({"id": str(uuid.uuid4())}, ["body", "id"], "uuid_version"),
        ({"id": SUBMITTED}, ["body", "id"], "uuid_parsing"),
        ({"name": {"en": " \t\u3000 "}}, ["body", "name", "en"], "too_short"),
        ({"name": {"en": "n" * 101}}, ["body", "name", "en"], "too_long"),
        ({"name": {"en": "Name", "cy": " "}}, ["body", "name", "cy"], "too_short"),
        ({"name": {"en": "Name", "cy": "c" * 101}}, ["body", "name", "cy"], "too_long"),
        ({"name": {"en": "Clinical, Safety"}}, ["body", "name", "en"], "tag_name_separator"),
        ({"name": {"en": "Clinical\nSafety"}}, ["body", "name", "en"], "tag_name_separator"),
        ({"name": {"en": "Clinical\rSafety"}}, ["body", "name", "en"], "tag_name_separator"),
        ({"name": {"en": "Clinical Safety\n"}}, ["body", "name", "en"], "tag_name_separator"),
        ({"name": {"en": "\r\nClinical"}}, ["body", "name", "en"], "tag_name_separator"),
        (
            {"name": {"en": "Name", "cy": "Diogelwch,"}},
            ["body", "name", "cy"],
            "tag_name_separator",
        ),
        (
            {"name": {"en": "Name", "cy": "Llif\nCleifion"}},
            ["body", "name", "cy"],
            "tag_name_separator",
        ),
        (
            {"name": {"en": "Name", "cy": "Llif\rCleifion"}},
            ["body", "name", "cy"],
            "tag_name_separator",
        ),
        ({"name": {"en": "Patient\u0000Flow"}}, ["body", "name", "en"], "text_not_storable"),
        ({"name": {"en": "Name", "cy": "Llif\ud800"}}, ["body", "name", "cy"], "text_not_storable"),
    ],
)
def test_an_invalid_tag_is_refused_without_echoing_it(  # noqa: PLR0913, PLR0917
    send: Send,
    tags_env: TagsFixture,
    worker_database: str,
    change: dict[str, Any],
    loc: list[str],
    error_type: str,
) -> None:
    before = _written(worker_database, tags_env.alpha)

    response = send(_new_tag(**change))

    assert (response.status_code, response.json()["code"]) == (422, "request.invalid")
    assert response.json()["params"]["errors"] == [{"loc": loc, "type": error_type}]
    assert SUBMITTED not in response.text
    assert _written(worker_database, tags_env.alpha) == before


@pytest.mark.parametrize(("key", "error_type"), [(None, "missing"), (SUBMITTED, "uuid_parsing")])
def test_a_missing_or_malformed_idempotency_key_is_refused(
    app: FastAPI, client: TestClient, tags_env: TagsFixture, key: str | None, error_type: str
) -> None:
    headers = _as(app, tags_env.admin)
    if key is not None:
        headers["Idempotency-Key"] = key

    response = client.post(TAGS, headers=headers, json=_new_tag())

    assert (response.status_code, response.json()["params"]["errors"]) == (
        422,
        [{"loc": ["header", "Idempotency-Key"], "type": error_type}],
    )
    assert SUBMITTED not in response.text
