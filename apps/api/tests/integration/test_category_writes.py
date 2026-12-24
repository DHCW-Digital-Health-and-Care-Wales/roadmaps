"""STY-242 S1-S3: `POST …/categories` adds one, `PATCH …/categories/{categoryId}` renames it.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected. Which members reach the routes, their same-origin and person guards
and the cross-tenant sweep are `test_authorisation.py`'s; a write racing its caller's
access change is `test_access_change_races.py`'s; how a name gives a key is
`tests/test_list_key.py`'s, and what the models refuse `tests/test_category_request.py`'s.
"""

import threading
import uuid
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Annotated, Any, Final, Protocol

import httpx2
import pytest
from fastapi import Header
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from roadmaps_api.app import create_app
from roadmaps_api.authz import (
    PERSON_ASSERTION_HEADER,
    AuthenticatedPrincipal,
    ShippedRoleKey,
    get_current_principal,
)
from roadmaps_api.models import Category, ChangeSet, ChangeSummary, Snapshot, TenantScope
from roadmaps_api.services import categories as categories_service
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import SAME_ORIGIN_HEADERS, canonical_hash, make_principal, make_settings

CATEGORIES: Final = "/api/v1/tenants/alpha/categories"
SUBMITTED: Final = "submitted-value-never-echoed"
NURSING: Final[dict[str, str | None]] = {"en": "Nursing", "cy": "Nyrsio"}


@dataclass(frozen=True)
class CategoriesFixture:
    alpha: uuid.UUID
    admin: uuid.UUID
    other_admin: uuid.UUID
    category: uuid.UUID
    retired_category: uuid.UUID
    other_tenant_category: uuid.UUID


@pytest.fixture
def env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> CategoriesFixture:
    with harness.admin_session(worker_database) as session:
        alpha, beta = (seeding.tenant(session, slug).id for slug in ("alpha", "beta"))
        admin, other_admin = (seeding.person(session, name)[0].id for name in ("Admin", "Other"))
        with seeding.access_change_set(session, alpha, "members"):
            role_id = seeding.shipped_roles(session, alpha)[ShippedRoleKey.ADMIN].id
            for person_id in (admin, other_admin):
                seeding.membership(session, alpha, person_id, role_id)
        with seeding.lists_change_set(session, alpha, "lists"):
            category = seeding.category(session, alpha, "Nursing", position=3, name_cy="Nyrsio")
            # The last in order, though retired.
            retired_category = seeding.category(session, alpha, "Old category", position=7)
            retired_category.retired_at = SEED_TIME
            session.flush()
        with seeding.lists_change_set(session, beta, "beta-lists"):
            other_tenant_category = seeding.category(session, beta, "Beta", position=40).id
        session.commit()
        return CategoriesFixture(
            alpha=alpha,
            admin=admin,
            other_admin=other_admin,
            category=category.id,
            retired_category=retired_category.id,
            other_tenant_category=other_tenant_category,
        )


def _asserted_principal(
    person_id: Annotated[uuid.UUID, Header(alias=PERSON_ASSERTION_HEADER)],
) -> AuthenticatedPrincipal:
    """Signs in whom the request names, so two people may write at once."""
    return make_principal(person_id)


@pytest.fixture
def client(database_url: str) -> Iterator[TestClient]:
    app = create_app(make_settings(database_url))
    app.dependency_overrides[get_current_principal] = _asserted_principal
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


class Send(Protocol):
    def __call__(
        self,
        body: dict[str, Any],
        *,
        category_id: uuid.UUID | str | None = None,
        key: uuid.UUID | str | None = None,
        person_id: uuid.UUID | None = None,
    ) -> httpx2.Response: ...


def _headers(person_id: uuid.UUID, key: uuid.UUID | str) -> dict[str, str]:
    return {
        **SAME_ORIGIN_HEADERS,
        PERSON_ASSERTION_HEADER: str(person_id),
        "Idempotency-Key": str(key),
    }


@pytest.fixture
def send(client: TestClient, env: CategoriesFixture) -> Send:
    """POSTs a new category, or PATCHes the one given, as the Admin unless another is given.

    Each call takes a new idempotency key unless one is given.
    """

    def _send(
        body: dict[str, Any],
        *,
        category_id: uuid.UUID | str | None = None,
        key: uuid.UUID | str | None = None,
        person_id: uuid.UUID | None = None,
    ) -> httpx2.Response:
        headers = _headers(person_id or env.admin, key or uuid.uuid4())
        if category_id is None:
            return client.post(CATEGORIES, headers=headers, json=body)
        return client.patch(f"{CATEGORIES}/{category_id}", headers=headers, json=body)

    return _send


def _new_category(**fields: Any) -> dict[str, Any]:  # noqa: ANN401 - JSON values
    return {"id": str(uuid.uuid7()), "name": {"en": "Diagnostics", "cy": "Diagnosteg"}, **fields}


def _rename(base_en: str, value_en: str, cy: str | None = "Nyrsio") -> dict[str, Any]:
    """A change from one English name to another, the Welsh one left as it is."""
    return {"name": {"base": {"en": base_en, "cy": cy}, "value": {"en": value_en, "cy": cy}}}


@dataclass(frozen=True)
class Written:
    change_sets: int
    lists_revision: int
    categories: tuple[tuple[object, ...], ...]


def _written(worker_database: str, tenant_id: uuid.UUID) -> Written:
    """What a write leaves in the database: change sets and categories anywhere."""
    with harness.admin_session(worker_database) as session:
        return Written(
            change_sets=session.scalar(select(func.count()).select_from(ChangeSet)) or 0,
            lists_revision=session.get_one(TenantScope, (tenant_id, "lists")).revision,
            categories=tuple(
                (c.id, c.key, c.position, c.name_en, c.name_cy, c.updated_at)
                for c in session.scalars(select(Category).order_by(Category.id))
            ),
        )


def _category(worker_database: str, category_id: uuid.UUID | str) -> Category:
    with harness.admin_session(worker_database) as session:
        category = session.get_one(Category, category_id)
        session.expunge(category)
        return category


def _stored(worker_database: str, env: CategoriesFixture, en: str, cy: str | None) -> uuid.UUID:
    """A category stored with names as they are given, as an import may store them."""
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.alpha, "stored"):
            category_id = seeding.category(session, env.alpha, en, name_cy=cy).id
        session.commit()
        return category_id


def _retire(worker_database: str, env: CategoriesFixture, category_id: uuid.UUID) -> None:
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.alpha, f"retire-{category_id}"):
            session.get_one(Category, category_id).retired_at = SEED_TIME
            session.flush()
        session.commit()


def _signed_off(
    worker_database: str, env: CategoriesFixture
) -> tuple[ChangeSet, Snapshot, list[tuple[object, ...]]]:
    """The last change set a person made, its snapshot, and its summaries in field order."""
    with harness.admin_session(worker_database) as session:
        change_set = session.scalars(
            select(ChangeSet)
            .where(ChangeSet.tenant_id == env.alpha, ChangeSet.actor_kind == "person")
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


type Answer = tuple[int, dict[str, Any]]


def _refusal(status: int, code: str, detail: str, **params: object) -> Answer:
    return status, {"detail": detail, "code": code, "params": params}


NOT_FOUND: Final = _refusal(404, "request.not_found", "Nothing is found at this path.")
NAME_TAKEN: Final = _refusal(409, "category.name_taken", "This category name is already in use.")
LIMIT_REACHED: Final = _refusal(
    409, "category.limit_reached", "This tenant has too many categories to add another."
)
IDEMPOTENCY_CONFLICT: Final = _refusal(
    409,
    "request.idempotency_conflict",
    "This request's key or id was already used for another request.",
)


def _conflict(current: dict[str, str | None]) -> Answer:
    return _refusal(
        409,
        "category.conflict",
        "This category was changed by someone else.",
        conflicts=[{"field": "name", "current": current}],
    )


def _answer(response: httpx2.Response) -> Answer:
    return response.status_code, response.json()


# S1: adding a category.


def test_an_admin_adds_a_category_last_in_a_signed_off_lists_change_set(
    send: Send, env: CategoriesFixture, worker_database: str
) -> None:
    category_id, key = str(uuid.uuid7()), uuid.uuid4()
    before = _written(worker_database, env.alpha)

    response = send(
        {"id": category_id, "name": {"en": " Môn &  Rural Care ", "cy": "\u3000Gofal\tGwledig"}},
        key=key,
    )

    name = {"en": "Môn & Rural Care", "cy": "Gofal Gwledig"}
    assert _answer(response) == (201, {"id": category_id, "name": name})
    assert "location" not in response.headers
    category = _category(worker_database, category_id)
    assert (category.tenant_id, category.retired_at) == (env.alpha, None)
    assert (category.key, category.position) == ("mon-rural-care", 8)
    change_set, snapshot, summaries = _signed_off(worker_database, env)
    assert (
        change_set.scope,
        change_set.kind,
        change_set.actor_person_id,
        change_set.idempotency_key,
        change_set.revision,
    ) == ("lists", "list_change", env.admin, str(key), before.lists_revision + 1)
    assert change_set.request_hash == canonical_hash(
        {"op": "category.create", "id": category_id, "name": name}
    )
    assert snapshot.schema_version == 4
    [entry] = [c for c in snapshot.content["categories"] if c["id"] == category_id]
    assert (entry["key"], entry["position"], entry["name_cy"]) == (
        "mon-rural-care",
        8,
        "Gofal Gwledig",
    )
    assert [summary[:3] for summary in summaries] == [("category", uuid.UUID(category_id), "added")]


def test_a_key_in_use_by_any_of_the_tenant_s_categories_is_numbered(
    send: Send, worker_database: str
) -> None:
    keys = []
    for name_en in ("Nursing!", "Nursing?", "Old/category", "Beta"):
        response = send(_new_category(name={"en": name_en}))
        assert response.status_code == 201, response.text
        category = _category(worker_database, response.json()["id"])
        keys.append((category.key, category.position))

    # A retired category's key is in use, and another tenant's is not.
    assert keys == [("nursing-2", 8), ("nursing-3", 9), ("old-category-2", 10), ("beta", 11)]


def test_a_tenant_s_first_category_is_first_in_order(
    client: TestClient, env: CategoriesFixture, worker_database: str
) -> None:
    with harness.admin_session(worker_database) as session:
        empty = seeding.tenant(session, "empty").id
        with seeding.access_change_set(session, empty, "members"):
            role_id = seeding.shipped_roles(session, empty)[ShippedRoleKey.ADMIN].id
            seeding.membership(session, empty, env.admin, role_id)
        session.commit()

    response = client.post(
        "/api/v1/tenants/empty/categories",
        headers=_headers(env.admin, uuid.uuid4()),
        json=_new_category(),
    )

    assert response.status_code == 201, response.text
    assert _category(worker_database, response.json()["id"]).position == 1


def test_a_name_in_use_is_refused_and_nothing_is_kept(
    send: Send, env: CategoriesFixture, worker_database: str
) -> None:
    other = _stored(worker_database, env, "Another", None)
    before = _written(worker_database, env.alpha)

    # An active category's and a retired one's, each folded and the second collapsed.
    for name_en in (" NURSING ", "old \u00a0 CATEGORY"):
        added = send(_new_category(name={"en": name_en}))
        renamed = send(_rename("Another", name_en, cy=None), category_id=other)
        assert (_answer(added), _answer(renamed)) == (NAME_TAKEN, NAME_TAKEN)

    assert _written(worker_database, env.alpha) == before


def test_a_reused_key_or_id_is_refused_alike_and_nothing_is_kept(
    send: Send, env: CategoriesFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    body = _new_category()
    assert send(body, key=key).status_code == 201
    before = _written(worker_database, env.alpha)
    other = {"name": {"en": "Other name"}}
    # No name is checked before the id, so no answer tells whose an id is.
    taken = {"name": {"en": "Nursing"}}
    elsewhere = str(env.other_tenant_category)

    refusals = {
        "the key with another body": send(body | other, key=key),
        "the key by another person": send(body, key=key, person_id=env.other_admin),
        "the key to rename a category": send(
            _rename("Nursing", "Nurses"), category_id=env.category, key=key
        ),
        "the id under another key": send(body | other),
        "a retired category's id": send(_new_category(id=str(env.retired_category), **other)),
        "an existing id with a name in use": send(_new_category(id=str(env.category), **taken)),
        "another tenant's id": send(_new_category(id=elsewhere, **other)),
        "another tenant's id with a name in use": send(_new_category(id=elsewhere, **taken)),
    }

    answers = {name: _answer(refusal) for name, refusal in refusals.items()}
    assert answers == dict.fromkeys(refusals, IDEMPOTENCY_CONFLICT)
    assert _written(worker_database, env.alpha) == before


def test_a_tenant_adds_categories_to_its_limit_retired_ones_counted_and_no_further(
    send: Send, env: CategoriesFixture, worker_database: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Room for one more beside the active category and the retired one.
    monkeypatch.setattr(categories_service, "MAX_CATEGORIES", 3)
    last, key = _new_category(), uuid.uuid4()
    assert send(last, key=key).status_code == 201
    before = _written(worker_database, env.alpha)

    refused = send(_new_category(name={"en": "One too many"}))
    replay = send(last, key=key)

    assert _answer(refused) == LIMIT_REACHED
    assert _answer(replay) == (201, last)
    assert _written(worker_database, env.alpha) == before
    # Past its limit, as an import may leave it, a category is still renamed.
    monkeypatch.setattr(categories_service, "MAX_CATEGORIES", 2)
    assert send(_rename("Nursing", "Nurses"), category_id=env.category).status_code == 200


def test_a_key_not_chosen_free_answers_as_the_code_s_fault(
    send: Send, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(categories_service, "free_list_key", lambda *_args, **_kwargs: "nursing")

    response = send(_new_category())

    assert (response.status_code, response.json()["code"]) == (500, "server.internal_error")


# S2: renaming a category.


def test_an_admin_renames_a_category_keeping_its_key_position_and_welsh_name(
    send: Send, env: CategoriesFixture, worker_database: str
) -> None:
    response = send(_rename("Nursing", " Community  Nursing "), category_id=env.category)

    name = {"en": "Community Nursing", "cy": "Nyrsio"}
    assert _answer(response) == (200, {"id": str(env.category), "name": name})
    category = _category(worker_database, env.category)
    assert (category.key, category.position) == ("nursing", 3)
    assert category.updated_at > SEED_TIME
    change_set, snapshot, summaries = _signed_off(worker_database, env)
    assert change_set.request_hash == canonical_hash(
        {
            "op": "category.update",
            "categoryId": str(env.category),
            "name": {"base": NURSING, "value": name},
        }
    )
    assert (change_set.kind, snapshot.schema_version) == ("list_change", 4)
    assert summaries == [
        ("category", env.category, "changed", "name_en", "Nursing", "Community Nursing")
    ]


def test_a_welsh_name_is_set_changed_and_cleared_beside_an_english_one_left_as_stored(
    send: Send, env: CategoriesFixture, worker_database: str
) -> None:
    # Stored before names were collapsed.
    en = "Single  Record"
    category_id = _stored(worker_database, env, en, None)

    for base, value in ((None, "Cofnod"), ("Cofnod", "Cofnodion"), ("Cofnodion", None)):
        response = send(
            {"name": {"base": {"en": en, "cy": base}, "value": {"en": en, "cy": value}}},
            category_id=category_id,
        )

        name = {"en": en, "cy": value}
        assert _answer(response) == (200, {"id": str(category_id), "name": name})
        category = _category(worker_database, category_id)
        assert (category.name_en, category.name_cy) == (en, value)
        _change_set, _snapshot, summaries = _signed_off(worker_database, env)
        assert summaries == [("category", category_id, "changed", "name_cy", base, value)]


def test_an_english_rename_leaves_a_welsh_name_no_new_name_could_be_as_it_is_stored(
    send: Send, env: CategoriesFixture, worker_database: str
) -> None:
    name_cy = "Cofnod  \u200bSengl"
    category_id = _stored(worker_database, env, "Single Record", name_cy)

    response = send(_rename("Single Record", "Shared Record", cy=name_cy), category_id=category_id)

    assert response.status_code == 200, response.text
    category = _category(worker_database, category_id)
    assert (category.name_en, category.name_cy) == ("Shared Record", name_cy)
    _change_set, _snapshot, summaries = _signed_off(worker_database, env)
    assert [summary[3] for summary in summaries] == ["name_en"]


def test_a_replay_answers_the_category_as_it_is_now_until_it_is_retired(
    send: Send, env: CategoriesFixture, worker_database: str
) -> None:
    body = _new_category(name=NURSING | {"en": "Nurses"})
    category_id = uuid.UUID(body["id"])
    add_key, rename_key = uuid.uuid4(), uuid.uuid4()
    rename = _rename("Nurses", "Midwives")
    assert send(body, key=add_key).status_code == 201
    assert send(rename, category_id=category_id, key=rename_key).status_code == 200
    # Renamed again since: as new requests, each would be refused.
    assert send(_rename("Midwives", "Matrons"), category_id=category_id).status_code == 200
    before = _written(worker_database, env.alpha)

    def replays() -> tuple[Answer, Answer]:
        return (
            _answer(send(body, key=add_key)),
            _answer(send(rename, category_id=category_id, key=rename_key)),
        )

    now = body | {"name": {"en": "Matrons", "cy": "Nyrsio"}}
    assert replays() == ((201, now), (200, now))
    assert _written(worker_database, env.alpha) == before
    # The key replays only on the category it renamed.
    elsewhere = send(rename, category_id=env.category, key=rename_key)
    assert _answer(elsewhere) == IDEMPOTENCY_CONFLICT

    _retire(worker_database, env, category_id)

    assert replays() == (NOT_FOUND, NOT_FOUND)


def test_a_rename_refused_or_already_made_keeps_nothing(
    send: Send, env: CategoriesFixture, worker_database: str
) -> None:
    before = _written(worker_database, env.alpha)
    unchanged = (200, {"id": str(env.category), "name": NURSING})
    # From a base that conflicts, so a target not listed is seen to answer first.
    elsewhere = _rename("Not its name", "Taken")

    answers = {
        "an unknown category": send(elsewhere, category_id=uuid.uuid7()),
        "a retired category": send(elsewhere, category_id=env.retired_category),
        "another tenant's category": send(elsewhere, category_id=env.other_tenant_category),
        # The whole answer is checked, so nothing sent is in it.
        "a stale English base": send(_rename("Stale", "Nurses"), category_id=env.category),
        "a false Welsh base no new name could be": send(
            _rename("Nursing", "Nurses", cy="Nyrs\u200bio"), category_id=env.category
        ),
        "no change": send(_rename("Nursing", "Nursing"), category_id=env.category),
        "a change another made": send(_rename("Old", "Nursing"), category_id=env.category),
    }

    assert {name: _answer(answer) for name, answer in answers.items()} == {
        "an unknown category": NOT_FOUND,
        "a retired category": NOT_FOUND,
        "another tenant's category": NOT_FOUND,
        "a stale English base": _conflict(NURSING),
        "a false Welsh base no new name could be": _conflict(NURSING),
        "no change": unchanged,
        "a change another made": unchanged,
    }
    assert _written(worker_database, env.alpha) == before


# Two Admins at once: the tenant's lists scope queues them, so the second sees the first.


def _race(*calls: Callable[[], httpx2.Response]) -> list[httpx2.Response]:
    """Makes the calls at once, each on its own connection from the app's pool."""
    barrier = threading.Barrier(len(calls))

    def run(call: Callable[[], httpx2.Response]) -> httpx2.Response:
        barrier.wait(timeout=5.0)
        return call()

    with ThreadPoolExecutor(max_workers=len(calls)) as pool:
        return list(pool.map(run, calls))


def test_two_admins_add_categories_at_once_and_each_gets_its_own_key_and_place(
    send: Send, env: CategoriesFixture, worker_database: str
) -> None:
    # Two names that give one key.
    responses = _race(
        lambda: send(_new_category(name={"en": "Theatres!"})),
        lambda: send(_new_category(name={"en": "Theatres?"}), person_id=env.other_admin),
    )

    assert [response.status_code for response in responses] == [201, 201]
    added = [_category(worker_database, response.json()["id"]) for response in responses]
    assert sorted((c.key, c.position) for c in added) == [("theatres", 8), ("theatres-2", 9)]


def test_two_admins_add_a_category_for_the_last_place_and_the_second_is_refused(
    send: Send, env: CategoriesFixture, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(categories_service, "MAX_CATEGORIES", 3)

    responses = _race(
        lambda: send(_new_category(name={"en": "Theatres"})),
        lambda: send(_new_category(name={"en": "Wards"}), person_id=env.other_admin),
    )

    won, lost = sorted(responses, key=lambda response: response.status_code)
    assert won.status_code == 201
    assert _answer(lost) == LIMIT_REACHED


def test_two_admins_rename_from_one_base_and_the_second_answers_a_conflict(
    send: Send, env: CategoriesFixture
) -> None:
    responses = _race(
        lambda: send(_rename("Nursing", "Nurses"), category_id=env.category),
        lambda: send(
            _rename("Nursing", "Midwives"), category_id=env.category, person_id=env.other_admin
        ),
    )

    won, lost = sorted(responses, key=lambda response: response.status_code)
    assert won.status_code == 200
    assert _answer(lost) == _conflict(won.json()["name"])


# S3: an invalid request; what else the models refuse is `tests/test_category_request.py`'s.


def test_an_invalid_request_is_refused_without_echoing_it(
    send: Send, client: TestClient, env: CategoriesFixture, worker_database: str
) -> None:
    before = _written(worker_database, env.alpha)
    hidden = f"{SUBMITTED}\u202e"
    rename = _rename("Nursing", "Nurses")
    no_key = _headers(env.admin, "")
    del no_key["Idempotency-Key"]

    refusals = [
        (
            send(_new_category(name={"en": hidden})),
            ["body", "name", "en"],
            "text_invisible_character",
        ),
        (send(_new_category(**{SUBMITTED: 1})), ["body"], "extra_forbidden"),
        (
            send(_new_category(), key=SUBMITTED),
            ["header", "Idempotency-Key"],
            "uuid_parsing",
        ),
        (
            send(_rename("Nursing", hidden), category_id=env.category),
            ["body", "name", "value", "en"],
            "text_invisible_character",
        ),
        (send(rename, category_id=SUBMITTED), ["path", "categoryId"], "uuid_parsing"),
        (
            client.post(CATEGORIES, headers=no_key, json=_new_category()),
            ["header", "Idempotency-Key"],
            "missing",
        ),
        (
            client.patch(f"{CATEGORIES}/{env.category}", headers=no_key, json=rename),
            ["header", "Idempotency-Key"],
            "missing",
        ),
    ]

    for response, loc, error_type in refusals:
        assert (response.status_code, response.json()["code"]) == (422, "request.invalid")
        assert response.json()["params"]["errors"] == [{"loc": loc, "type": error_type}]
        assert SUBMITTED not in response.text
    assert _written(worker_database, env.alpha) == before
