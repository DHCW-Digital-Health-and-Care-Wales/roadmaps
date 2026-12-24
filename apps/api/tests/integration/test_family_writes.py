"""STY-132 S1-S3: `POST …/families` adds a family and `PATCH …/families/{familyId}` changes one.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected. Which members reach the routes, their same-origin and person guards
and the cross-tenant sweep are `test_authorisation.py`'s; how a unique violation is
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
import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from roadmaps_api.app import create_app
from roadmaps_api.authz import PERSON_ASSERTION_HEADER, ShippedRoleKey, get_current_principal
from roadmaps_api.models import ChangeSet, ChangeSummary, Family, Snapshot, TenantScope
from roadmaps_api.repositories.lists import TenantListsRepository
from roadmaps_api.services import families as families_service
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import RESPONSE_HEADERS, SAME_ORIGIN_HEADERS, make_principal, make_settings

FAMILIES: Final = "/api/v1/tenants/alpha/families"
SEEDED_COLOUR: Final = "#12a3c9"


@dataclass(frozen=True)
class FamiliesFixture:
    alpha: uuid.UUID
    admin: uuid.UUID
    other_admin: uuid.UUID
    family: uuid.UUID
    retired_family: uuid.UUID
    other_tenant_family: uuid.UUID


@pytest.fixture
def families_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> FamiliesFixture:
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        admin, other_admin = (seeding.person(session, name)[0].id for name in ("Admin", "Other"))
        with seeding.access_change_set(session, alpha, "members"):
            roles = seeding.shipped_roles(session, alpha)
            for person_id in (admin, other_admin):
                seeding.membership(session, alpha, person_id, roles[ShippedRoleKey.ADMIN].id)
        with seeding.lists_change_set(session, alpha, "lists"):
            family = seeding.family(session, alpha, "Nursing", name_cy="Nyrsio")
            retired_family = seeding.family(session, alpha, "Old family")
        with seeding.lists_change_set(session, alpha, "retire-lists"):
            retired_family.retired_at = SEED_TIME
            session.flush()
        with seeding.lists_change_set(session, beta, "beta-lists"):
            other_tenant_family = seeding.family(session, beta, "Beta family").id
        session.commit()
        return FamiliesFixture(
            alpha=alpha,
            admin=admin,
            other_admin=other_admin,
            family=family.id,
            retired_family=retired_family.id,
            other_tenant_family=other_tenant_family,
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
        family_id: uuid.UUID | str | None = None,
        key: uuid.UUID | None = None,
        person_id: uuid.UUID | None = None,
    ) -> httpx2.Response: ...


def _as(app: FastAPI, person_id: uuid.UUID) -> dict[str, str]:
    """Signs the person in and returns their write's guard headers."""
    principal = make_principal(person_id)
    app.dependency_overrides[get_current_principal] = lambda: principal
    return {**SAME_ORIGIN_HEADERS, PERSON_ASSERTION_HEADER: str(person_id)}


@pytest.fixture
def send(app: FastAPI, client: TestClient, families_env: FamiliesFixture) -> Send:
    """POSTs a new family, or PATCHes the one given, as the Admin unless another is given.

    Each call takes a new idempotency key unless one is given.
    """

    def _send(
        body: dict[str, Any],
        *,
        family_id: uuid.UUID | str | None = None,
        key: uuid.UUID | None = None,
        person_id: uuid.UUID | None = None,
    ) -> httpx2.Response:
        headers = _as(app, person_id or families_env.admin) | {
            "Idempotency-Key": str(key or uuid.uuid4()),
            "Content-Type": "application/json",
        }
        # ASCII-escaped, so a body may hold an unpaired surrogate as JSON can.
        content = json.dumps(body)
        if family_id is None:
            return client.post(FAMILIES, headers=headers, content=content)
        return client.patch(f"{FAMILIES}/{family_id}", headers=headers, content=content)

    return _send


def _new_family(**fields: Any) -> dict[str, Any]:  # noqa: ANN401 - JSON values
    return {
        "id": str(uuid.uuid7()),
        "name": {"en": "Diagnostics", "cy": "Diagnosteg"},
        "colour": "#00a3e0",
        **fields,
    }


def _rename(base_en: str, value_en: str, cy: str | None = "Nyrsio") -> dict[str, Any]:
    """A change's `name` from one English name to another, the Welsh one left as it is."""
    return {"base": {"en": base_en, "cy": cy}, "value": {"en": value_en, "cy": cy}}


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
    families: tuple[tuple[uuid.UUID, str, str | None, str], ...]


def _written(worker_database: str, tenant_id: uuid.UUID) -> Written:
    """What a write leaves in the database: change sets anywhere, the tenant's lists."""
    with harness.admin_session(worker_database) as session:
        return Written(
            change_sets=session.scalar(select(func.count()).select_from(ChangeSet)) or 0,
            lists_revision=session.get_one(TenantScope, (tenant_id, "lists")).revision,
            families=tuple(
                (family.id, family.name_en, family.name_cy, family.colour)
                for family in session.scalars(select(Family).order_by(Family.id))
            ),
        )


def _family(worker_database: str, family_id: uuid.UUID) -> Family:
    with harness.admin_session(worker_database) as session:
        family = session.get_one(Family, family_id)
        session.expunge(family)
        return family


def _stored(
    worker_database: str, tenant_id: uuid.UUID, name_en: str, name_cy: str | None
) -> uuid.UUID:
    """A family stored with names as they are given, as an import may store them."""
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, tenant_id, "stored"):
            family_id = seeding.family(session, tenant_id, name_en, name_cy=name_cy).id
        session.commit()
        return family_id


def _summaries(
    worker_database: str, tenant_id: uuid.UUID
) -> list[tuple[str | None, str | None, str | None]]:
    """Each field the one change set a person made records, with its old and new value."""
    [change_set] = _change_sets(worker_database, tenant_id)
    with harness.admin_session(worker_database) as session:
        return [
            (s.field, s.old_value, s.new_value)
            for s in session.scalars(
                select(ChangeSummary)
                .where(ChangeSummary.change_set_id == change_set.id)
                .order_by(ChangeSummary.field)
            )
        ]


def _retire(worker_database: str, tenant_id: uuid.UUID, family_id: uuid.UUID) -> None:
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, tenant_id, f"retire-{family_id}"):
            session.get_one(Family, family_id).retired_at = SEED_TIME
            session.flush()
        session.commit()


NOT_FOUND: Final = {
    "detail": "Nothing is found at this path.",
    "code": "request.not_found",
    "params": {},
}
NAME_TAKEN: Final = {
    "detail": "This family name is already in use.",
    "code": "family.name_taken",
    "params": {},
}
IDEMPOTENCY_CONFLICT: Final = {
    "detail": "This request's key or id was already used for another request.",
    "code": "request.idempotency_conflict",
    "params": {},
}


LIMIT_REACHED: Final = {
    "detail": "This tenant has too many families to add another.",
    "code": "family.limit_reached",
    "params": {},
}


def _family_conflict(*conflicts: tuple[str, object]) -> dict[str, Any]:
    return {
        "detail": "This family was changed by someone else.",
        "code": "family.conflict",
        "params": {
            "conflicts": [{"field": field, "current": current} for field, current in conflicts]
        },
    }


# S1: adding a family.


def test_an_admin_adds_a_family_in_a_signed_off_lists_change_set(
    send: Send, families_env: FamiliesFixture, worker_database: str
) -> None:
    family_id = uuid.uuid7()
    key = uuid.uuid4()
    before = _written(worker_database, families_env.alpha)

    response = send(
        {
            "id": str(family_id),
            "name": {"en": " Diagnostics ", "cy": "\u3000Diagnosteg "},
            "colour": "#00a3e0",
        },
        key=key,
    )

    assert response.status_code == 201, response.text
    assert "location" not in response.headers
    for name, value in RESPONSE_HEADERS.items():
        assert response.headers.get(name) == value
    assert response.json() == {
        "id": str(family_id),
        "name": {"en": "Diagnostics", "cy": "Diagnosteg"},
        "colour": "#00a3e0",
    }
    [change_set] = _change_sets(worker_database, families_env.alpha)
    assert (
        change_set.scope,
        change_set.scope_id,
        change_set.kind,
        change_set.actor_person_id,
        change_set.idempotency_key,
        change_set.revision,
    ) == ("lists", None, "list_change", families_env.admin, str(key), before.lists_revision + 1)
    assert change_set.request_hash == _request_hash(
        {
            "op": "family.create",
            "id": str(family_id),
            "name": {"en": "Diagnostics", "cy": "Diagnosteg"},
            "colour": "#00a3e0",
        }
    )
    with harness.admin_session(worker_database) as session:
        family = session.get_one(Family, family_id)
        snapshot = session.scalars(
            select(Snapshot).where(Snapshot.change_set_id == change_set.id)
        ).one()
        summaries = list(
            session.scalars(
                select(ChangeSummary).where(ChangeSummary.change_set_id == change_set.id)
            )
        )
    assert (family.tenant_id, family.name_en, family.name_cy, family.retired_at) == (
        families_env.alpha,
        "Diagnostics",
        "Diagnosteg",
        None,
    )
    assert (snapshot.scope, snapshot.schema_version) == ("lists", 4)
    assert {
        "id": str(family_id),
        "name_en": "Diagnostics",
        "name_cy": "Diagnosteg",
        "colour": "#00a3e0",
        "retired_at": None,
    } in snapshot.content["families"]
    assert [(s.entity_type, s.entity_id, s.action) for s in summaries] == [
        ("family", family_id, "added")
    ]


def test_a_family_with_no_welsh_name_and_the_longest_names_is_added(send: Send) -> None:
    # Three hundred astral letters: six hundred UTF-16 units, but 300 code points.
    response = send(_new_family(name={"en": "\U0001d400" * 300}))

    assert response.status_code == 201, response.text
    assert response.json()["name"] == {"en": "\U0001d400" * 300, "cy": None}


def test_a_new_family_s_names_are_kept_and_hashed_collapsed(
    send: Send, families_env: FamiliesFixture, worker_database: str
) -> None:
    family_id = uuid.uuid7()
    key = uuid.uuid4()
    body = {
        "id": str(family_id),
        "name": {"en": " Single \t Record\u00a0", "cy": "Cofnod\u00a0\u00a0 Sengl"},
        "colour": "#00a3e0",
    }

    response = send(body, key=key)

    collapsed = {"en": "Single Record", "cy": "Cofnod Sengl"}
    assert (response.status_code, response.json()["name"]) == (201, collapsed)
    family = _family(worker_database, family_id)
    assert (family.name_en, family.name_cy) == ("Single Record", "Cofnod Sengl")
    [change_set] = _change_sets(worker_database, families_env.alpha)
    assert change_set.request_hash == _request_hash(
        {"op": "family.create", "id": str(family_id), "name": collapsed, "colour": "#00a3e0"}
    )
    before = _written(worker_database, families_env.alpha)

    # The same names spaced otherwise are the same request, so its key replays.
    replay = send(body | {"name": {"en": "Single  Record", "cy": "Cofnod Sengl"}}, key=key)

    assert (replay.status_code, replay.json()) == (201, response.json())
    assert _written(worker_database, families_env.alpha) == before


def test_an_exact_replay_writes_nothing_and_answers_the_family_as_it_is_now(
    send: Send, families_env: FamiliesFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    body = _new_family()
    first = send(body, key=key)
    assert first.status_code == 201, first.text
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, families_env.alpha, "recolour"):
            session.get_one(Family, uuid.UUID(body["id"])).colour = "#000000"
            session.flush()
        session.commit()
    before = _written(worker_database, families_env.alpha)

    replay = send(body, key=key)

    assert (replay.status_code, replay.json()) == (201, first.json() | {"colour": "#000000"})
    assert _written(worker_database, families_env.alpha) == before


def test_a_replay_of_a_family_since_retired_answers_not_found(
    send: Send, families_env: FamiliesFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    body = _new_family()
    assert send(body, key=key).status_code == 201
    _retire(worker_database, families_env.alpha, uuid.UUID(body["id"]))
    before = _written(worker_database, families_env.alpha)

    replay = send(body, key=key)

    assert (replay.status_code, replay.json()) == (404, NOT_FOUND)
    assert _written(worker_database, families_env.alpha) == before


@pytest.mark.parametrize(
    "name_en",
    [
        "Nursing",
        " nursing ",
        "NURSING",
        "Old family",
        "old FAMILY",
        "Old \t family",
        "OLD\u00a0FAMILY",
    ],
    ids=[
        "an active family's",
        "with spaces",
        "in capitals",
        "a retired family's",
        "folded",
        "with inner white space",
        "folded with a no-break space",
    ],
)
def test_a_name_in_use_by_any_family_is_refused_and_nothing_is_kept(
    send: Send, families_env: FamiliesFixture, worker_database: str, name_en: str
) -> None:
    before = _written(worker_database, families_env.alpha)

    response = send(_new_family(name={"en": name_en}))

    assert (response.status_code, response.json()) == (409, NAME_TAKEN)
    assert _written(worker_database, families_env.alpha) == before


def test_a_name_in_use_in_another_tenant_is_free(send: Send) -> None:
    assert send(_new_family(name={"en": "Beta family"})).status_code == 201


def test_a_reused_key_or_id_is_refused_alike_and_nothing_is_kept(
    send: Send, families_env: FamiliesFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    body = _new_family()
    assert send(body, key=key).status_code == 201
    before = _written(worker_database, families_env.alpha)
    other = {"name": {"en": "Other name"}}
    # No name is checked before the id, so no answer tells whose an id is.
    taken = {"name": {"en": "Nursing"}}
    elsewhere = str(families_env.other_tenant_family)

    refusals = {
        "the key with another body": send(body | other, key=key),
        "the key by another person": send(body, key=key, person_id=families_env.other_admin),
        "the key to change a family": send(
            {"colour": {"base": SEEDED_COLOUR, "value": "#000000"}},
            family_id=families_env.family,
            key=key,
        ),
        "the id under another key": send(body | other),
        "an existing family's id": send(_new_family(id=str(families_env.family), **other)),
        "a retired family's id": send(_new_family(id=str(families_env.retired_family), **other)),
        "another tenant's id": send(_new_family(id=elsewhere, **other)),
        "another tenant's id with its own name": send(
            _new_family(id=elsewhere, name={"en": "Beta family"})
        ),
        "another tenant's id with a name in use": send(_new_family(id=elsewhere, **taken)),
        "an existing id with a name in use": send(
            _new_family(id=str(families_env.retired_family), **taken)
        ),
    }

    answers = {name: (refusal.status_code, refusal.json()) for name, refusal in refusals.items()}
    assert answers == dict.fromkeys(refusals, (409, IDEMPOTENCY_CONFLICT))
    assert _written(worker_database, families_env.alpha) == before


# The tenant's limit of families (CHO-082 S1).


def test_a_tenant_adds_families_to_its_limit_retired_ones_counted_and_no_further(
    send: Send,
    families_env: FamiliesFixture,
    worker_database: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Room for one more beside the active family and the retired one, both counted, and not
    # the other tenant's.
    monkeypatch.setattr(families_service, "MAX_FAMILIES", 3)
    last, key = _new_family(), uuid.uuid4()
    assert send(last, key=key).status_code == 201
    before = _written(worker_database, families_env.alpha)
    new = {"name": {"en": "One too many"}}

    refusals = {
        "a new name": send(_new_family(**new)),
        "a name in use": send(_new_family(name={"en": "Nursing"})),
        "an existing family's id": send(_new_family(id=str(families_env.family), **new)),
        "another tenant's id": send(_new_family(id=str(families_env.other_tenant_family), **new)),
    }
    replay = send(last, key=key)

    answers = {name: (refusal.status_code, refusal.json()) for name, refusal in refusals.items()}
    assert answers == dict.fromkeys(refusals, (409, LIMIT_REACHED))
    assert (replay.status_code, replay.json()["id"]) == (201, last["id"])
    assert _written(worker_database, families_env.alpha) == before

    # Past its limit, as an import may leave it, a family is still changed.
    monkeypatch.setattr(families_service, "MAX_FAMILIES", 2)
    changed = send(
        {"name": _rename("Nursing", "Community nursing")},
        family_id=families_env.family,
    )
    added = send(_new_family(**new))

    assert (changed.status_code, changed.json()["name"]["en"]) == (200, "Community nursing")
    assert (added.status_code, added.json()) == (409, LIMIT_REACHED)


def test_a_key_used_on_a_roadmap_is_refused(
    app: FastAPI,
    send: Send,
    client: TestClient,
    families_env: FamiliesFixture,
    worker_database: str,
) -> None:
    key = uuid.uuid4()
    roadmap = {"id": str(uuid.uuid7()), "shortName": "Theatres", "title": {"en": "Theatres"}}
    headers = _as(app, families_env.admin) | {"Idempotency-Key": str(key)}
    assert (
        client.post("/api/v1/tenants/alpha/roadmaps", headers=headers, json=roadmap).status_code
        == 201
    )
    before = _written(worker_database, families_env.alpha)

    response = send(_new_family(), key=key)

    assert (response.status_code, response.json()) == (409, IDEMPOTENCY_CONFLICT)
    assert _written(worker_database, families_env.alpha) == before


# S2: changing a family.


def test_an_admin_renames_and_recolours_a_family_keeping_its_welsh_name(
    send: Send, families_env: FamiliesFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    before = _written(worker_database, families_env.alpha)

    response = send(
        {
            "name": {
                "base": {"en": " Nursing ", "cy": "Nyrsio "},
                "value": {"en": " Nursing and Midwifery\u00a0", "cy": " Nyrsio"},
            },
            "colour": {"base": SEEDED_COLOUR, "value": "#ff0000"},
        },
        family_id=families_env.family,
        key=key,
    )

    assert (response.status_code, response.json()) == (
        200,
        {
            "id": str(families_env.family),
            "name": {"en": "Nursing and Midwifery", "cy": "Nyrsio"},
            "colour": "#ff0000",
        },
    )
    [change_set] = _change_sets(worker_database, families_env.alpha)
    assert (change_set.scope, change_set.kind, change_set.revision) == (
        "lists",
        "list_change",
        before.lists_revision + 1,
    )
    assert change_set.request_hash == _request_hash(
        {
            "op": "family.update",
            "familyId": str(families_env.family),
            "name": _rename("Nursing", "Nursing and Midwifery"),
            "colour": {"base": SEEDED_COLOUR, "value": "#ff0000"},
        }
    )
    family = _family(worker_database, families_env.family)
    assert (family.name_en, family.name_cy, family.colour) == (
        "Nursing and Midwifery",
        "Nyrsio",
        "#ff0000",
    )
    assert family.updated_at > SEED_TIME
    with harness.admin_session(worker_database) as session:
        summaries = {
            (s.entity_id, s.action, s.field, s.old_value, s.new_value)
            for s in session.scalars(
                select(ChangeSummary).where(ChangeSummary.change_set_id == change_set.id)
            )
        }
        snapshot = session.scalars(
            select(Snapshot).where(Snapshot.change_set_id == change_set.id)
        ).one()
    assert summaries == {
        (families_env.family, "changed", "name_en", "Nursing", "Nursing and Midwifery"),
        (families_env.family, "changed", "colour", SEEDED_COLOUR, "#ff0000"),
    }
    assert snapshot.schema_version == 4


@pytest.mark.parametrize(
    ("change", "expected"),
    [
        ({"name": _rename("Nursing", "Nurses")}, ("Nurses", SEEDED_COLOUR)),
        ({"colour": {"base": SEEDED_COLOUR, "value": "#000000"}}, ("Nursing", "#000000")),
        # Only the case changes: the family's own folded name is no collision.
        ({"name": _rename("Nursing", "NURSING")}, ("NURSING", SEEDED_COLOUR)),
    ],
    ids=["the name alone", "the colour alone", "the name's case"],
)
def test_a_change_writes_only_the_fields_it_changes(
    send: Send,
    families_env: FamiliesFixture,
    worker_database: str,
    change: dict[str, Any],
    expected: tuple[str, str],
) -> None:
    response = send(change, family_id=families_env.family)

    assert response.status_code == 200, response.text
    fields = [field for field, _, _ in _summaries(worker_database, families_env.alpha)]
    family = _family(worker_database, families_env.family)
    assert (family.name_en, family.colour) == expected
    assert fields == ["name_en" if "name" in change else "colour"]


@pytest.mark.parametrize(
    ("stored", "value", "kept", "summary"),
    [
        (None, " Nyrsio  Cymunedol ", "Nyrsio Cymunedol", (None, "Nyrsio Cymunedol")),
        ("Nyrsio", "Nyrsys", "Nyrsys", ("Nyrsio", "Nyrsys")),
        ("Nyrsio", None, None, ("Nyrsio", None)),
    ],
    ids=["set", "changed", "cleared"],
)
def test_a_welsh_name_is_set_changed_or_cleared_beside_an_english_one_left_as_it_is(  # noqa: PLR0913, PLR0917
    send: Send,
    families_env: FamiliesFixture,
    worker_database: str,
    stored: str | None,
    value: str | None,
    kept: str | None,
    summary: tuple[str | None, str | None],
) -> None:
    # An English name stored before names were collapsed, which the change leaves alone.
    family_id = _stored(worker_database, families_env.alpha, "Single  Record", stored)
    name = {
        "base": {"en": "Single  Record", "cy": stored},
        "value": {"en": "Single  Record", "cy": value},
    }

    response = send({"name": name}, family_id=family_id)

    now = {"en": "Single  Record", "cy": kept}
    assert (response.status_code, response.json()["name"]) == (200, now)
    family = _family(worker_database, family_id)
    assert (family.name_en, family.name_cy) == ("Single  Record", kept)
    assert _summaries(worker_database, families_env.alpha) == [("name_cy", *summary)]


def test_an_english_rename_leaves_a_welsh_name_no_new_name_could_be_as_it_is_stored(
    send: Send, families_env: FamiliesFixture, worker_database: str
) -> None:
    name_cy = "Cofnod  \u200bSengl"
    family_id = _stored(worker_database, families_env.alpha, "Single Record", name_cy)

    response = send(
        {"name": _rename("Single Record", "Shared Record", cy=name_cy)}, family_id=family_id
    )

    assert response.status_code == 200, response.text
    family = _family(worker_database, family_id)
    assert (family.name_en, family.name_cy) == ("Shared Record", name_cy)
    assert _summaries(worker_database, families_env.alpha) == [
        ("name_en", "Single Record", "Shared Record")
    ]


def test_an_exact_replay_of_a_change_writes_nothing_and_answers_the_family_now(
    send: Send, families_env: FamiliesFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    change = {"name": _rename("Nursing", "Nurses")}
    assert send(change, family_id=families_env.family, key=key).status_code == 200
    # Since then, renamed again and recoloured: as a new request the change would
    # conflict, but its replay answers the family as it is now.
    assert (
        send(
            {
                "name": _rename("Nurses", "Nursing team"),
                "colour": {"base": SEEDED_COLOUR, "value": "#000000"},
            },
            family_id=families_env.family,
        ).status_code
        == 200
    )
    before = _written(worker_database, families_env.alpha)

    replay = send(change, family_id=families_env.family, key=key)

    assert (replay.status_code, replay.json()) == (
        200,
        {
            "id": str(families_env.family),
            "name": {"en": "Nursing team", "cy": "Nyrsio"},
            "colour": "#000000",
        },
    )
    assert _written(worker_database, families_env.alpha) == before


def test_a_replay_of_a_change_to_a_family_since_retired_answers_not_found(
    send: Send, families_env: FamiliesFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    change = {"name": _rename("Nursing", "Nurses")}
    assert send(change, family_id=families_env.family, key=key).status_code == 200
    _retire(worker_database, families_env.alpha, families_env.family)
    before = _written(worker_database, families_env.alpha)

    replay = send(change, family_id=families_env.family, key=key)

    assert (replay.status_code, replay.json()) == (404, NOT_FOUND)
    assert _written(worker_database, families_env.alpha) == before


def test_a_key_replays_only_on_the_family_it_changed(
    send: Send, families_env: FamiliesFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    change = {"colour": {"base": SEEDED_COLOUR, "value": "#000000"}}
    assert send(change, family_id=families_env.family, key=key).status_code == 200
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, families_env.alpha, "another"):
            another = seeding.family(session, families_env.alpha, "Another").id
        session.commit()
    before = _written(worker_database, families_env.alpha)

    response = send(change, family_id=another, key=key)

    assert (response.status_code, response.json()) == (409, IDEMPOTENCY_CONFLICT)
    assert _written(worker_database, families_env.alpha) == before


@pytest.mark.parametrize(
    "target",
    ["unknown", "retired_family", "other_tenant_family"],
    ids=["an unknown family", "a retired family", "another tenant's family"],
)
def test_a_change_to_a_family_not_listed_answers_not_found_and_keeps_nothing(
    send: Send, families_env: FamiliesFixture, worker_database: str, target: str
) -> None:
    family_id = uuid.uuid7() if target == "unknown" else getattr(families_env, target)
    before = _written(worker_database, families_env.alpha)

    # Even with bases that conflict: a target not listed answers first.
    response = send(
        {"name": _rename("Not its name", "Taken")},
        family_id=family_id,
    )

    assert (response.status_code, response.json()) == (404, NOT_FOUND)
    assert _written(worker_database, families_env.alpha) == before


SUBMITTED: Final = "submitted-value-never-echoed"
NURSING: Final = {"en": "Nursing", "cy": "Nyrsio"}


@pytest.mark.parametrize(
    ("change", "conflicts"),
    [
        ({"name": _rename(SUBMITTED, f"{SUBMITTED} too")}, [("name", NURSING)]),
        ({"colour": {"base": "#abcdef", "value": "#fedcba"}}, [("colour", SEEDED_COLOUR)]),
        (
            {
                "name": _rename(SUBMITTED, f"{SUBMITTED} too"),
                "colour": {"base": "#abcdef", "value": "#fedcba"},
            },
            [("name", NURSING), ("colour", SEEDED_COLOUR)],
        ),
        # A field whose base matches is no conflict; the other still refuses the whole.
        (
            {
                "name": _rename("Nursing", "Nurses"),
                "colour": {"base": "#abcdef", "value": "#fedcba"},
            },
            [("colour", SEEDED_COLOUR)],
        ),
        # The name's base is compared exactly, not folded.
        ({"name": _rename("nursing", "Nurses")}, [("name", NURSING)]),
        # The name is one pair: its Welsh changed since stops a change to its English.
        ({"name": _rename("Nursing", "Nurses", cy=SUBMITTED)}, [("name", NURSING)]),
        # A Welsh name said to be stored, holding what no new name may, is not kept.
        ({"name": _rename("Nursing", "Nurses", cy="Nyrs\u200bio")}, [("name", NURSING)]),
    ],
    ids=[
        "the name",
        "the colour",
        "both",
        "one of two",
        "the name's case",
        "its Welsh alone",
        "a hidden character in a false base",
    ],
)
def test_a_change_from_a_stale_base_answers_each_field_s_current_value_only(
    send: Send,
    families_env: FamiliesFixture,
    worker_database: str,
    change: dict[str, Any],
    conflicts: list[tuple[str, object]],
) -> None:
    before = _written(worker_database, families_env.alpha)

    response = send(change, family_id=families_env.family)

    assert (response.status_code, response.json()) == (409, _family_conflict(*conflicts))
    assert SUBMITTED not in response.text
    for submitted in ("#abcdef", "#fedcba", "Nurses"):
        assert submitted not in response.text
    assert _written(worker_database, families_env.alpha) == before


@pytest.mark.parametrize(
    "change",
    [
        {"name": _rename("Nursing", "Nursing")},
        {"name": {"base": {"en": "Someone's"}, "value": NURSING}},
        {"colour": {"base": "#abcdef", "value": SEEDED_COLOUR}},
        {
            "name": _rename("Old", "Nursing"),
            "colour": {"base": SEEDED_COLOUR, "value": SEEDED_COLOUR},
        },
    ],
    ids=["no change", "the name another made", "the colour another made", "both"],
)
def test_a_change_already_made_answers_the_family_and_keeps_no_change_set(
    send: Send,
    families_env: FamiliesFixture,
    worker_database: str,
    change: dict[str, Any],
) -> None:
    before = _written(worker_database, families_env.alpha)

    response = send(change, family_id=families_env.family)

    assert (response.status_code, response.json()) == (
        200,
        {
            "id": str(families_env.family),
            "name": {"en": "Nursing", "cy": "Nyrsio"},
            "colour": SEEDED_COLOUR,
        },
    )
    assert _written(worker_database, families_env.alpha) == before
    assert _family(worker_database, families_env.family).updated_at == SEED_TIME


@pytest.mark.parametrize(
    ("value", "renamed"),
    [
        ("Community Record", "Community Record"),
        (" Community \t Record ", "Community Record"),
        ("Single Record", "Single Record"),
        ("Single\u00a0 Record", "Single Record"),
    ],
    ids=["another name", "another name, collapsed", "its name collapsed", "with a no-break space"],
)
def test_a_family_stored_with_inner_spaces_is_renamed_from_its_name_as_read(
    send: Send, families_env: FamiliesFixture, worker_database: str, value: str, renamed: str
) -> None:
    # Stored before names were collapsed (D2): its base is sent as read, spaces and all.
    spaced = _stored(worker_database, families_env.alpha, "Single  Record", None)

    response = send({"name": _rename(" Single  Record ", value, cy=None)}, family_id=spaced)

    assert (response.status_code, response.json()["name"]) == (
        200,
        {"en": renamed, "cy": None},
    )
    assert _family(worker_database, spaced).name_en == renamed
    [change_set] = _change_sets(worker_database, families_env.alpha)
    assert change_set.request_hash == _request_hash(
        {
            "op": "family.update",
            "familyId": str(spaced),
            "name": _rename("Single  Record", renamed, cy=None),
            "colour": None,
        }
    )


@pytest.mark.parametrize(
    "name_en",
    ["Old family", " old family ", "OLD FAMILY", "Another", "Old \u00a0 family"],
    ids=[
        "a retired family's",
        "with spaces",
        "in capitals",
        "an active family's",
        "with inner white space",
    ],
)
def test_a_rename_to_a_name_in_use_is_refused_and_nothing_is_kept(
    send: Send, families_env: FamiliesFixture, worker_database: str, name_en: str
) -> None:
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, families_env.alpha, "another"):
            seeding.family(session, families_env.alpha, "Another")
        session.commit()
    before = _written(worker_database, families_env.alpha)

    response = send({"name": _rename("Nursing", name_en)}, family_id=families_env.family)

    assert (response.status_code, response.json()) == (409, NAME_TAKEN)
    assert _written(worker_database, families_env.alpha) == before


# Concurrent writers: the tenant's lists scope queues them, so the second sees the first.


type Call = Callable[[TestClient], httpx2.Response]


def _race(client: TestClient, *calls: Call) -> list[httpx2.Response]:
    """Runs the calls at once, each on its own connection from the app's pool."""
    barrier = threading.Barrier(len(calls))

    def run(call: Call) -> httpx2.Response:
        barrier.wait(timeout=5.0)
        return call(client)

    with ThreadPoolExecutor(max_workers=len(calls)) as pool:
        return list(pool.map(run, calls))


def _headers(app: FastAPI, families_env: FamiliesFixture) -> dict[str, str]:
    return _as(app, families_env.admin) | {"Idempotency-Key": str(uuid.uuid4())}


def test_two_changes_from_one_base_race_and_the_second_answers_a_conflict(
    app: FastAPI, client: TestClient, families_env: FamiliesFixture, worker_database: str
) -> None:
    url = f"{FAMILIES}/{families_env.family}"

    def change(value: str) -> Call:
        headers = _headers(app, families_env)
        return lambda client: client.patch(
            url,
            headers=headers,
            json={"colour": {"base": SEEDED_COLOUR, "value": value}},
        )

    responses = _race(client, change("#111111"), change("#222222"))

    answers = sorted((r.status_code, r.json().get("code")) for r in responses)
    assert answers == [(200, None), (409, "family.conflict")]
    [won] = [r for r in responses if r.status_code == 200]
    [lost] = [r for r in responses if r.status_code == 409]
    assert lost.json()["params"] == {
        "conflicts": [{"field": "colour", "current": won.json()["colour"]}]
    }
    assert len(_change_sets(worker_database, families_env.alpha)) == 1


def test_two_families_race_for_the_last_place_and_one_is_refused(
    app: FastAPI,
    client: TestClient,
    families_env: FamiliesFixture,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(families_service, "MAX_FAMILIES", 3)

    def add(name_en: str) -> Call:
        headers = _headers(app, families_env)
        body = _new_family(name={"en": name_en})
        return lambda client: client.post(FAMILIES, headers=headers, json=body)

    responses = _race(client, add("Diagnostics"), add("Radiology"))

    assert sorted(r.status_code for r in responses) == [201, 409]
    [refused] = [r.json() for r in responses if r.status_code == 409]
    assert refused == LIMIT_REACHED


def test_two_families_with_one_name_race_and_the_second_answers_name_taken(
    app: FastAPI, client: TestClient, families_env: FamiliesFixture, worker_database: str
) -> None:
    def add() -> Call:
        headers = _headers(app, families_env)
        body = _new_family(name={"en": "Radiology"})
        return lambda client: client.post(FAMILIES, headers=headers, json=body)

    responses = _race(client, add(), add())

    assert sorted((r.status_code, r.json().get("code")) for r in responses) == [
        (201, None),
        (409, "family.name_taken"),
    ]
    assert len(_change_sets(worker_database, families_env.alpha)) == 1


# S3: request validation; what the models admit and refuse is `tests/test_family_request.py`'s.


@pytest.mark.parametrize(
    ("change", "loc", "error_type"),
    [
        (
            {"name": {"en": f"{SUBMITTED}\u0000Care"}},
            ["body", "name", "en"],
            "text_not_storable",
        ),
        (
            {"name": {"en": f"{SUBMITTED}\u202eCare"}},
            ["body", "name", "en"],
            "text_invisible_character",
        ),
        ({SUBMITTED: 1}, ["body"], "extra_forbidden"),
    ],
    ids=["a NUL", "a character that cannot be seen", "an unknown key"],
)
def test_an_invalid_new_family_is_refused_without_echoing_it(  # noqa: PLR0913, PLR0917
    send: Send,
    families_env: FamiliesFixture,
    worker_database: str,
    change: dict[str, Any],
    loc: list[str],
    error_type: str,
) -> None:
    response = send(_new_family(**change))

    assert (response.status_code, response.json()["code"]) == (422, "request.invalid")
    assert response.json()["params"]["errors"] == [{"loc": loc, "type": error_type}]
    assert SUBMITTED not in response.text
    assert _change_sets(worker_database, families_env.alpha) == []


@pytest.mark.parametrize(
    ("body", "loc", "error_type"),
    [
        ({}, ["body"], "change_empty"),
        ({"nameEn": {"base": "Nursing", "value": SUBMITTED}}, ["body"], "extra_forbidden"),
        (
            {"name": {"base": NURSING, "value": {"en": "Nursing", "cy": f"{SUBMITTED}\u200b"}}},
            ["body", "name", "value", "cy"],
            "text_invisible_character",
        ),
    ],
    ids=["no change", "a key it does not know", "a Welsh name with a hidden character"],
)
def test_an_invalid_change_is_refused_without_echoing_it(  # noqa: PLR0913, PLR0917
    send: Send,
    families_env: FamiliesFixture,
    worker_database: str,
    body: dict[str, Any],
    loc: list[str],
    error_type: str,
) -> None:
    response = send(body, family_id=families_env.family)

    assert (response.status_code, response.json()["code"]) == (422, "request.invalid")
    assert response.json()["params"]["errors"] == [{"loc": loc, "type": error_type}]
    assert SUBMITTED not in response.text
    assert _change_sets(worker_database, families_env.alpha) == []


def test_a_malformed_family_id_is_refused(send: Send) -> None:
    response = send({"colour": {"base": SEEDED_COLOUR, "value": "#000000"}}, family_id=SUBMITTED)

    assert (response.status_code, response.json()["params"]["errors"]) == (
        422,
        [{"loc": ["path", "familyId"], "type": "uuid_parsing"}],
    )
    assert SUBMITTED not in response.text


@pytest.mark.parametrize(
    ("method", "key", "error_type"),
    [("POST", None, "missing"), ("PATCH", SUBMITTED, "uuid_parsing")],
)
def test_a_missing_or_malformed_idempotency_key_is_refused(  # noqa: PLR0913, PLR0917
    app: FastAPI,
    client: TestClient,
    families_env: FamiliesFixture,
    method: str,
    key: str | None,
    error_type: str,
) -> None:
    headers = _as(app, families_env.admin)
    if key is not None:
        headers["Idempotency-Key"] = key
    url, body = (
        (FAMILIES, _new_family())
        if method == "POST"
        else (
            f"{FAMILIES}/{families_env.family}",
            {"colour": {"base": SEEDED_COLOUR, "value": "#000000"}},
        )
    )

    response = client.request(method, url, headers=headers, json=body)

    assert (response.status_code, response.json()["params"]["errors"]) == (
        422,
        [{"loc": ["header", "Idempotency-Key"], "type": error_type}],
    )
    assert SUBMITTED not in response.text


@pytest.mark.parametrize("method", ["POST", "PATCH"])
def test_an_integrity_error_no_conflict_explains_answers_as_the_code_s_fault(
    app: FastAPI, families_env: FamiliesFixture, monkeypatch: pytest.MonkeyPatch, method: str
) -> None:
    def refuse(*_args: object, **_kwargs: object) -> None:
        statement = "INSERT"
        raise IntegrityError(statement, {}, psycopg.errors.CheckViolation())

    monkeypatch.setattr(TenantListsRepository, "add_family", refuse)
    monkeypatch.setattr(TenantListsRepository, "change_family", refuse)
    headers = _as(app, families_env.admin) | {"Idempotency-Key": str(uuid.uuid4())}
    url, body = (
        (FAMILIES, _new_family())
        if method == "POST"
        else (
            f"{FAMILIES}/{families_env.family}",
            {"colour": {"base": SEEDED_COLOUR, "value": "#000000"}},
        )
    )

    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.request(method, url, headers=headers, json=body)

    assert (response.status_code, response.json()["code"]) == (500, "server.internal_error")
