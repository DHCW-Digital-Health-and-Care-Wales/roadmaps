"""STY-244 S1: `POST …/retire` and `…/reinstate` of a category or an organisation.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected. Which members reach the routes, their same-origin and person guards
and the cross-tenant sweep are `test_authorisation.py`'s; a write racing its caller's
access change is `test_access_change_races.py`'s; a roadmap write racing a retirement is
`test_roadmap_save.py`'s; the reads of retired entries are `test_tenant_lists_read.py`'s.
That a retired entry's name, key and abbreviations are reserved, and that a replayed add or
change of one is not found, is `test_category_writes.py`'s and `test_organisation_writes.py`'s.
"""

import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import datetime
from types import ModuleType
from typing import Final, Literal, Protocol

import httpx2
import pytest
from fastapi.testclient import TestClient

from roadmaps_api.app import create_app
from roadmaps_api.authz import ShippedRoleKey, get_current_principal
from roadmaps_api.models import Category, Organisation
from roadmaps_api.services import categories as categories_service
from roadmaps_api.services import organisations as organisations_service
from tests import harness, seeding
from tests.list_writes import (
    IDEMPOTENCY_CONFLICT,
    NOT_FOUND,
    answer,
    asserted_principal,
    signed_off,
    write_headers,
    written,
)
from tests.support import canonical_hash, iso_utc, make_settings

type Action = Literal["retire", "reinstate"]

LISTS_URL: Final = "/api/v1/tenants/alpha"


@dataclass(frozen=True)
class ListUnderTest:
    """One of the lists whose entries are retired."""

    path: str
    # What its history calls an entry, and the field its request's hash holds the id in.
    entity: str
    id_field: str
    model: type[Category | Organisation]
    # Where its cap is read.
    service: ModuleType
    cap: str


LISTS: Final = (
    ListUnderTest(
        "categories", "category", "categoryId", Category, categories_service, "MAX_CATEGORIES"
    ),
    ListUnderTest(
        "organisations",
        "organisation",
        "organisationId",
        Organisation,
        organisations_service,
        "MAX_ORGANISATIONS",
    ),
)


@dataclass(frozen=True)
class RetirementFixture:
    of: ListUnderTest
    alpha: uuid.UUID
    admin: uuid.UUID
    other_admin: uuid.UUID
    # Two active entries of each list, by path, the first "Nursing"; and another tenant's.
    entries: dict[str, tuple[uuid.UUID, uuid.UUID]]
    other_tenant: uuid.UUID

    @property
    def entry(self) -> uuid.UUID:
        return self.entries[self.of.path][0]


@pytest.fixture(params=LISTS, ids=lambda of: of.path)
def env(
    request: pytest.FixtureRequest,
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> RetirementFixture:
    with harness.admin_session(worker_database) as session:
        alpha, beta = (seeding.tenant(session, slug).id for slug in ("alpha", "beta"))
        admin, other_admin = (seeding.person(session, name)[0].id for name in ("Admin", "Other"))
        with seeding.access_change_set(session, alpha, "members"):
            role_id = seeding.shipped_roles(session, alpha)[ShippedRoleKey.ADMIN].id
            for person_id in (admin, other_admin):
                seeding.membership(session, alpha, person_id, role_id)
        with seeding.lists_change_set(session, alpha, "lists"):
            entries = {
                "categories": (
                    seeding.category(session, alpha, "Nursing", position=3, name_cy="Nyrsio").id,
                    seeding.category(session, alpha, "Wards", position=4).id,
                ),
                "organisations": (
                    seeding.organisation(session, alpha, "NUR", name_en="Nursing").id,
                    seeding.organisation(session, alpha, "WAR").id,
                ),
            }
        with seeding.lists_change_set(session, beta, "beta-lists"):
            other_tenant = {
                "categories": seeding.category(session, beta, "Beta").id,
                "organisations": seeding.organisation(session, beta, "BETA").id,
            }
        session.commit()
    return RetirementFixture(
        of=request.param,
        alpha=alpha,
        admin=admin,
        other_admin=other_admin,
        entries=entries,
        other_tenant=other_tenant[request.param.path],
    )


@pytest.fixture
def client(database_url: str) -> Iterator[TestClient]:
    app = create_app(make_settings(database_url))
    app.dependency_overrides[get_current_principal] = asserted_principal
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


class Send(Protocol):
    def __call__(
        self,
        action: Action,
        entry_id: uuid.UUID | str | None = None,
        *,
        key: uuid.UUID | str | None = None,
        path: str | None = None,
        person_id: uuid.UUID | None = None,
    ) -> httpx2.Response: ...


@pytest.fixture
def send(client: TestClient, env: RetirementFixture) -> Send:
    """Retires or reinstates the list's first entry as the Admin, unless another is given.

    No call has a body or a `Content-Type`; each takes a new idempotency key unless given one.
    """

    def _send(
        action: Action,
        entry_id: uuid.UUID | str | None = None,
        *,
        key: uuid.UUID | str | None = None,
        path: str | None = None,
        person_id: uuid.UUID | None = None,
    ) -> httpx2.Response:
        return client.post(
            f"{LISTS_URL}/{path or env.of.path}/{entry_id or env.entry}/{action}",
            headers=write_headers(person_id or env.admin, key or uuid.uuid4()),
        )

    return _send


def _row(worker_database: str, env: RetirementFixture) -> dict[str, object]:
    """Every column of the list's first entry."""
    with harness.admin_session(worker_database) as session:
        row = session.get_one(env.of.model, env.entry)
        return {column.key: getattr(row, column.key) for column in row.__table__.columns}


def _retired_at(row: dict[str, object]) -> datetime:
    retired_at = row["retired_at"]
    assert isinstance(retired_at, datetime)
    return retired_at


def test_an_admin_retires_an_entry_and_reinstates_it_as_it_was(
    send: Send, client: TestClient, env: RetirementFixture, worker_database: str
) -> None:
    [listed] = [
        entry
        for entry in client.get(
            f"{LISTS_URL}/{env.of.path}", headers=write_headers(env.admin, "")
        ).json()[env.of.path]
        if entry["id"] == str(env.entry)
    ]
    before, revision = (
        _row(worker_database, env),
        written(worker_database, env.alpha, env.of.model).lists_revision,
    )

    retired_at: datetime | None = None
    # Retired again at the end, once it has been reinstated.
    actions: tuple[Action, ...] = ("retire", "reinstate", "retire")
    for number, action in enumerate(actions, start=1):
        old, key = retired_at, uuid.uuid4()

        response = send(action, key=key)

        row = _row(worker_database, env)
        retired_at = _retired_at(row) if action == "retire" else None
        on_the_wire = None if retired_at is None else iso_utc(retired_at)
        assert answer(response) == (200, listed | {"retiredAt": on_the_wire})
        # Nothing else of it changes, its key, place and names included.
        moved = {"retired_at": retired_at, "updated_at": row["updated_at"]}
        assert row == before | moved
        assert retired_at in {None, row["updated_at"]}
        change_set, snapshot, summaries = signed_off(worker_database, env.alpha)
        assert (
            change_set.scope,
            change_set.kind,
            change_set.actor_person_id,
            change_set.idempotency_key,
            change_set.revision,
        ) == ("lists", "list_change", env.admin, str(key), revision + number)
        assert change_set.request_hash == canonical_hash(
            {"op": f"{env.of.entity}.{action}", env.of.id_field: str(env.entry)}
        )
        # The history holds the time the answer gave.
        [kept] = [e for e in snapshot.content[env.of.path] if e["id"] == str(env.entry)]
        assert (snapshot.schema_version, _moment(kept["retired_at"])) == (4, retired_at)
        [summary] = summaries
        assert summary[:4] == (env.of.entity, env.entry, "changed", "retired_at")
        assert (_moment(summary[4]), _moment(summary[5])) == (old, retired_at)


def _moment(value: object) -> datetime | None:
    """A time as history holds it."""
    return None if value is None else datetime.fromisoformat(str(value))


def test_a_replay_answers_the_entry_as_it_is_now_and_never_moves_it_again(
    send: Send, env: RetirementFixture, worker_database: str
) -> None:
    retire_key, reinstate_key = uuid.uuid4(), uuid.uuid4()
    retired = send("retire", key=retire_key)
    assert retired.json()["retiredAt"] is not None

    assert answer(send("retire", key=retire_key)) == answer(retired)

    reinstated = send("reinstate", key=reinstate_key)
    before = written(worker_database, env.alpha, env.of.model)

    assert reinstated.json()["retiredAt"] is None
    assert answer(send("retire", key=retire_key)) == answer(reinstated)
    assert written(worker_database, env.alpha, env.of.model) == before

    again = send("retire")
    before = written(worker_database, env.alpha, env.of.model)

    assert again.json()["retiredAt"] is not None
    assert answer(send("reinstate", key=reinstate_key)) == answer(again)
    assert written(worker_database, env.alpha, env.of.model) == before


def test_an_entry_already_so_is_answered_keeping_nothing_and_leaves_the_key_unused(
    send: Send, env: RetirementFixture, worker_database: str
) -> None:
    for action, back in (("reinstate", "retire"), ("retire", "reinstate")):
        key = uuid.uuid4()
        before = written(worker_database, env.alpha, env.of.model)

        unmoved = send(action, key=key)

        assert unmoved.status_code == 200, unmoved.text
        assert _moment(unmoved.json()["retiredAt"]) == _row(worker_database, env)["retired_at"]
        assert written(worker_database, env.alpha, env.of.model) == before
        # Moved since: the same request, its answer lost, is judged afresh and moves it back.
        moved = [send(back), send(action, key=key), send(back)]
        assert [response.json()["retiredAt"] is not None for response in moved] == [
            back == "retire",
            action == "retire",
            back == "retire",
        ]


def test_a_retired_entry_is_changed_only_once_reinstated(
    send: Send, client: TestClient, env: RetirementFixture
) -> None:
    def rename() -> httpx2.Response:
        cy = "Nyrsio" if env.of.model is Category else None
        name = {"base": {"en": "Nursing", "cy": cy}, "value": {"en": "Nurses", "cy": cy}}
        return client.patch(
            f"{LISTS_URL}/{env.of.path}/{env.entry}",
            headers=write_headers(env.admin, uuid.uuid4()),
            json={"name": name},
        )

    assert send("retire").status_code == 200
    assert answer(rename()) == NOT_FOUND

    assert send("reinstate").status_code == 200
    assert rename().status_code == 200


def test_an_entry_is_retired_and_reinstated_past_its_list_s_limit(
    send: Send, env: RetirementFixture, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(env.of.service, env.of.cap, 1)

    assert [send(action).status_code for action in ("retire", "reinstate")] == [200, 200]


def test_a_refused_request_keeps_nothing(
    send: Send, client: TestClient, env: RetirementFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    assert send("retire", key=key).status_code == 200
    before = written(worker_database, env.alpha, env.of.model)
    [other_list] = [path for path in env.entries if path != env.of.path]
    elsewhere = env.entries[other_list][0]

    not_found = [
        send(action, entry_id)
        for action in ("retire", "reinstate")
        # The other list's entry is not one of this list's.
        for entry_id in (uuid.uuid7(), env.other_tenant, elsewhere)
    ]
    conflicts = {
        "to reinstate it": send("reinstate", key=key),
        "on another entry": send("retire", env.entries[env.of.path][1], key=key),
        "on another list": send("retire", elsewhere, path=other_list, key=key),
        "by another person": send("retire", key=key, person_id=env.other_admin),
    }
    url = f"{LISTS_URL}/{env.of.path}/{env.entry}/reinstate"
    headers = write_headers(env.admin, uuid.uuid4())
    not_json = client.post(url, headers=headers | {"Content-Type": "text/plain"}, content="x")
    del headers["Idempotency-Key"]
    invalid = {
        ("path", env.of.id_field, "uuid_parsing"): send("reinstate", "not-an-id"),
        ("header", "Idempotency-Key", "uuid_parsing"): send("reinstate", key="not-a-key"),
        ("header", "Idempotency-Key", "missing"): client.post(url, headers=headers),
    }

    assert [answer(response) for response in not_found] == [NOT_FOUND] * 6
    assert {name: answer(response) for name, response in conflicts.items()} == dict.fromkeys(
        conflicts, IDEMPOTENCY_CONFLICT
    )
    assert (not_json.status_code, not_json.json()["code"]) == (
        415,
        "request.unsupported_media_type",
    )
    for (where, name, error_type), response in invalid.items():
        assert response.status_code == 422, response.text
        assert response.json()["params"]["errors"] == [{"loc": [where, name], "type": error_type}]
    assert written(worker_database, env.alpha, env.of.model) == before
