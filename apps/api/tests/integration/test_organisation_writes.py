"""STY-243 S1, S2, S4: `POST …/organisations` adds one, `PATCH …/{organisationId}` changes it.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected. Which members reach the routes, their same-origin and person guards
and the cross-tenant sweep are `test_authorisation.py`'s; a write racing its caller's
access change is `test_access_change_races.py`'s, and a roadmap's save
`test_save_and_publish.py`'s; what the models refuse, and the text a key is made from, are
`tests/test_organisation_request.py`'s.
"""

import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any, Final, Protocol

import httpx2
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from roadmaps_api.app import create_app
from roadmaps_api.authz import ShippedRoleKey, get_current_principal
from roadmaps_api.models import ChangeSet, Organisation, TenantScope
from roadmaps_api.services import organisations as organisations_service
from tests import harness, seeding
from tests.list_writes import (
    IDEMPOTENCY_CONFLICT,
    NOT_FOUND,
    Answer,
    answer,
    asserted_principal,
    race,
    refusal,
    signed_off,
    write_headers,
)
from tests.seeding import SEED_TIME
from tests.support import canonical_hash, make_settings
from tools.seed.factories import OrganisationInput, create_organisation

ORGANISATIONS: Final = "/api/v1/tenants/alpha/organisations"
SUBMITTED: Final = "submitted-value-never-echoed"

type Pair = dict[str, str | None]


def pair(en: str, cy: str | None = None) -> Pair:
    return {"en": en, "cy": cy}


# The seeded organisation, each field with a value of its own, so that one paired with
# another's current value is seen to conflict.
HEIW: Final[dict[str, Any]] = {
    "abbreviation": pair("HEIW", "AaGIC"),
    "shortName": pair("Health Education", "Addysg Iechyd"),
    "name": pair("Health Education and Improvement Wales", "Addysg a Gwella Iechyd Cymru"),
    "national": False,
}


@dataclass(frozen=True)
class OrganisationsFixture:
    alpha: uuid.UUID
    admin: uuid.UUID
    other_admin: uuid.UUID
    # HEIW; Velindre, retired, abbreviated VEL and FEL; and another tenant's, BETA.
    heiw: uuid.UUID
    retired: uuid.UUID
    other_tenant: uuid.UUID


@pytest.fixture
def env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> OrganisationsFixture:
    with harness.admin_session(worker_database) as session:
        alpha, beta = (seeding.tenant(session, slug).id for slug in ("alpha", "beta"))
        admin, other_admin = (seeding.person(session, name)[0].id for name in ("Admin", "Other"))
        with seeding.access_change_set(session, alpha, "members"):
            role_id = seeding.shipped_roles(session, alpha)[ShippedRoleKey.ADMIN].id
            for person_id in (admin, other_admin):
                seeding.membership(session, alpha, person_id, role_id)
        with seeding.lists_change_set(session, beta, "beta-lists"):
            other_tenant = seeding.organisation(session, beta, "BETA").id
        with seeding.lists_change_set(session, alpha, "retired"):
            retired = seeding.organisation(
                session,
                alpha,
                "VEL",
                abbreviation_cy="FEL",
                name_en="Velindre",
                retired_at=SEED_TIME,
            ).id
        session.commit()
    return OrganisationsFixture(
        alpha=alpha,
        admin=admin,
        other_admin=other_admin,
        heiw=_stored(
            worker_database,
            alpha,
            "heiw",
            abbreviation=HEIW["abbreviation"],
            shortName=HEIW["shortName"],
            name=HEIW["name"],
        ),
        retired=retired,
        other_tenant=other_tenant,
    )


def _stored(  # noqa: PLR0913 - one parameter per field
    worker_database: str,
    tenant_id: uuid.UUID,
    key: str,
    *,
    abbreviation: Pair | None = None,
    shortName: Pair | None = None,  # noqa: N803 - its name on the wire
    name: Pair | None = None,
) -> uuid.UUID:
    """An organisation stored with text as it is given, as an import may store it."""
    short_name, full_name = shortName or pair(key), name or pair(key)
    abbreviated = abbreviation or {"en": None, "cy": None}
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, tenant_id, f"stored-{key}"):
            organisation_id = create_organisation(
                session,
                OrganisationInput(
                    tenant_id=tenant_id,
                    key=key,
                    abbreviation_en=abbreviated["en"],
                    abbreviation_cy=abbreviated["cy"],
                    short_name_en=str(short_name["en"]),
                    short_name_cy=short_name["cy"],
                    name_en=str(full_name["en"]),
                    name_cy=full_name["cy"],
                    created_at=SEED_TIME,
                ),
            ).id
        session.commit()
        return organisation_id


@pytest.fixture
def client(database_url: str) -> Iterator[TestClient]:
    app = create_app(make_settings(database_url))
    app.dependency_overrides[get_current_principal] = asserted_principal
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


class Send(Protocol):
    def __call__(
        self,
        body: dict[str, Any],
        *,
        change: uuid.UUID | str | None = None,
        key: uuid.UUID | str | None = None,
        person_id: uuid.UUID | None = None,
    ) -> httpx2.Response: ...


@pytest.fixture
def send(client: TestClient, env: OrganisationsFixture) -> Send:
    """POSTs a new organisation, or PATCHes the one to `change`, as the Admin unless another.

    Each call takes a new idempotency key unless one is given.
    """

    def _send(
        body: dict[str, Any],
        *,
        change: uuid.UUID | str | None = None,
        key: uuid.UUID | str | None = None,
        person_id: uuid.UUID | None = None,
    ) -> httpx2.Response:
        headers = write_headers(person_id or env.admin, key or uuid.uuid4())
        if change is None:
            return client.post(ORGANISATIONS, headers=headers, json=body)
        return client.patch(f"{ORGANISATIONS}/{change}", headers=headers, json=body)

    return _send


def _new(en: str = "Digital Health", **fields: Any) -> dict[str, Any]:  # noqa: ANN401 - JSON
    """A new organisation named `en`, with no abbreviation unless one is given."""
    return {
        "id": str(uuid.uuid7()),
        "abbreviation": None,
        "shortName": pair(en),
        "name": pair(en),
        "national": False,
        **fields,
    }


def _edit(**values: Any) -> dict[str, Any]:  # noqa: ANN401 - JSON values
    """A change to `values` from what HEIW holds."""
    return {field: {"base": HEIW[field], "value": value} for field, value in values.items()}


def _organisation(worker_database: str, organisation_id: uuid.UUID | str) -> Organisation:
    with harness.admin_session(worker_database) as session:
        organisation = session.get_one(Organisation, organisation_id)
        session.expunge(organisation)
        return organisation


type Written = tuple[int, int, tuple[tuple[object, ...], ...]]


def _written(worker_database: str, tenant_id: uuid.UUID) -> Written:
    """What a write leaves: change sets and organisations anywhere, and the lists revision."""
    with harness.admin_session(worker_database) as session:
        return (
            session.scalar(select(func.count()).select_from(ChangeSet)) or 0,
            session.get_one(TenantScope, (tenant_id, "lists")).revision,
            tuple(
                tuple(getattr(row, column.key) for column in Organisation.__table__.columns)
                for row in session.scalars(select(Organisation).order_by(Organisation.id))
            ),
        )


def _taken(language: str) -> Answer:
    return refusal(
        409,
        "organisation.abbreviation_taken",
        "This organisation abbreviation is already in use.",
        language=language,
    )


NAME_TAKEN: Final = refusal(
    409, "organisation.name_taken", "This organisation name is already in use."
)
LIMIT_REACHED: Final = refusal(
    409, "organisation.limit_reached", "This tenant has too many organisations to add another."
)


def _conflict(**current: Any) -> Answer:  # noqa: ANN401 - each field's value
    return refusal(
        409,
        "organisation.conflict",
        "This organisation was changed by someone else.",
        conflicts=[{"field": field, "current": value} for field, value in current.items()],
    )


# S1: adding an organisation.


def test_an_admin_adds_an_organisation_in_a_signed_off_lists_change_set(
    send: Send, env: OrganisationsFixture, worker_database: str
) -> None:
    organisation_id, key = str(uuid.uuid7()), uuid.uuid4()
    _changes, revision, _rows = _written(worker_database, env.alpha)

    response = send(
        {
            "id": organisation_id,
            "abbreviation": {"en": " P&I ", "cy": "P\u00a0ac  I"},
            "shortName": {"en": "Partnerships  and Integration"},
            "name": {"en": "NHS Wales\u2028Partnerships", "cy": " Partneriaethau "},
            "national": True,
        },
        key=key,
    )

    kept = {
        "abbreviation": pair("P&I", "P ac I"),
        "shortName": pair("Partnerships and Integration"),
        "name": pair("NHS Wales Partnerships", "Partneriaethau"),
        "national": True,
    }
    assert answer(response) == (201, {"id": organisation_id, **kept})
    assert "location" not in response.headers
    organisation = _organisation(worker_database, organisation_id)
    assert (organisation.tenant_id, organisation.key, organisation.retired_at) == (
        env.alpha,
        "p-i",
        None,
    )
    change_set, snapshot, summaries = signed_off(worker_database, env.alpha)
    assert (
        change_set.scope,
        change_set.kind,
        change_set.actor_person_id,
        change_set.idempotency_key,
        change_set.revision,
    ) == ("lists", "list_change", env.admin, str(key), revision + 1)
    assert change_set.request_hash == canonical_hash(
        {"op": "organisation.create", "id": organisation_id, **kept}
    )
    assert snapshot.schema_version == 4
    [entry] = [o for o in snapshot.content["organisations"] if o["id"] == organisation_id]
    assert (entry["key"], entry["abbreviation_cy"], entry["national"]) == ("p-i", "P ac I", True)
    assert [summary[:3] for summary in summaries] == [
        ("organisation", uuid.UUID(organisation_id), "added")
    ]


def test_a_key_in_use_by_any_of_the_tenant_s_organisations_is_numbered(
    send: Send, worker_database: str
) -> None:
    keys = []
    for number, en in enumerate(("HEIW!", "HEIW?", "VEL.", "BETA")):
        response = send(_new(f"Organisation {number}", abbreviation={"en": en}))
        assert response.status_code == 201, response.text
        keys.append(_organisation(worker_database, response.json()["id"]).key)

    # A retired organisation's key is in use, and another tenant's is not.
    assert keys == ["heiw-2", "heiw-3", "vel-2", "beta"]


def test_a_name_or_abbreviation_in_use_is_refused_and_nothing_is_kept(
    send: Send, env: OrganisationsFixture, worker_database: str
) -> None:
    _stored(worker_database, env.alpha, "phw", abbreviation=pair("PHW"))
    other = _stored(worker_database, env.alpha, "other")
    before = _written(worker_database, env.alpha)

    # Each folded, in use by an active organisation or a retired one.
    refused: list[tuple[dict[str, Any], Answer]] = [
        ({"name": pair(" health education  and Improvement WALES")}, NAME_TAKEN),
        ({"name": pair("VELINDRE")}, NAME_TAKEN),
        # Alike on both languages' screens: the English is named.
        ({"abbreviation": pair("phw")}, _taken("en")),
        ({"abbreviation": pair("heiw", "Arall")}, _taken("en")),
        ({"abbreviation": pair("vel")}, _taken("en")),
        # Alike on a Welsh screen alone, which shows the English where there is no Welsh.
        ({"abbreviation": pair("New", "aagic")}, _taken("cy")),
        ({"abbreviation": pair("AaGIC")}, _taken("cy")),
        ({"abbreviation": pair("New", "PHW")}, _taken("cy")),
        ({"abbreviation": pair("New", "fel")}, _taken("cy")),
    ]
    for fields, expected in refused:
        change = {
            field: {"base": None if field == "abbreviation" else pair("other"), "value": value}
            for field, value in fields.items()
        }
        assert answer(send(_new(**fields))) == expected, fields
        assert answer(send(change, change=other)) == expected, fields

    assert _written(worker_database, env.alpha) == before


def test_an_organisation_abbreviates_alike_in_both_languages_or_as_another_does_in_one(
    send: Send,
) -> None:
    added = [
        send(_new("One", abbreviation=pair("SAME", "SAME"))),
        # HEIW's English in Welsh: no one screen shows the two.
        send(_new("Two", abbreviation=pair("TWO", "HEIW"))),
    ]

    assert [response.status_code for response in added] == [201, 201]


def test_a_reused_key_or_id_is_refused_alike_and_nothing_is_kept(
    send: Send, env: OrganisationsFixture, worker_database: str
) -> None:
    key, body = uuid.uuid4(), _new()
    assert send(body, key=key).status_code == 201
    before = _written(worker_database, env.alpha)
    # Neither name nor abbreviation is checked before the id, so no answer tells whose it is.
    in_use = {"name": HEIW["name"], "abbreviation": HEIW["abbreviation"]}

    refusals = {
        "the key with another body": send(body | {"national": True}, key=key),
        "the key by another person": send(body, key=key, person_id=env.other_admin),
        "the key to change one": send(_edit(national=True), change=env.heiw, key=key),
        "the id under another key": send(_new("Other", id=body["id"])),
        "a retired one's id": send(_new("Other", id=str(env.retired))),
        "another tenant's id": send(_new("Other", id=str(env.other_tenant))),
        "an id and text in use": send(_new(id=str(env.heiw), **in_use)),
        "another tenant's id and text in use": send(_new(id=str(env.other_tenant), **in_use)),
    }

    answers = {name: answer(refused) for name, refused in refusals.items()}
    assert answers == dict.fromkeys(refusals, IDEMPOTENCY_CONFLICT)
    assert _written(worker_database, env.alpha) == before


def test_a_tenant_adds_organisations_to_its_limit_retired_ones_counted_and_no_further(
    send: Send, env: OrganisationsFixture, worker_database: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Room for one more beside the active organisation and the retired one.
    monkeypatch.setattr(organisations_service, "MAX_ORGANISATIONS", 3)
    last, key = _new(), uuid.uuid4()
    assert send(last, key=key).status_code == 201
    before = _written(worker_database, env.alpha)

    refused = send(_new("One too many"))
    replay = send(last, key=key)

    assert answer(refused) == LIMIT_REACHED
    assert answer(replay) == (201, last)
    assert _written(worker_database, env.alpha) == before
    # Past its limit, as an import may leave it, an organisation is still changed.
    monkeypatch.setattr(organisations_service, "MAX_ORGANISATIONS", 2)
    assert send(_edit(national=True), change=env.heiw).status_code == 200


def test_a_key_not_chosen_free_answers_as_the_code_s_fault(
    send: Send, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(organisations_service, "free_list_key", lambda *_args, **_kwargs: "heiw")

    response = send(_new())

    assert (response.status_code, response.json()["code"]) == (500, "server.internal_error")


# S2: changing an organisation.


def test_an_admin_changes_every_field_and_the_key_is_kept(
    send: Send, env: OrganisationsFixture, worker_database: str
) -> None:
    changed = {
        "abbreviation": pair("HEI", "AGI"),
        "shortName": pair("Education", "Addysg"),
        "name": pair("Health Education Wales", "Addysg Iechyd Cymru"),
        "national": True,
    }

    response = send(_edit(**changed), change=env.heiw)

    assert answer(response) == (200, {"id": str(env.heiw), **changed})
    organisation = _organisation(worker_database, env.heiw)
    assert organisation.key == "heiw"
    assert organisation.updated_at > SEED_TIME
    change_set, snapshot, summaries = signed_off(worker_database, env.alpha)
    assert change_set.request_hash == canonical_hash(
        {"op": "organisation.update", "organisationId": str(env.heiw), **_edit(**changed)}
    )
    assert (change_set.kind, snapshot.schema_version) == ("list_change", 4)
    assert [summary[3:] for summary in summaries] == [
        ("abbreviation_cy", "AaGIC", "AGI"),
        ("abbreviation_en", "HEIW", "HEI"),
        ("name_cy", "Addysg a Gwella Iechyd Cymru", "Addysg Iechyd Cymru"),
        ("name_en", "Health Education and Improvement Wales", "Health Education Wales"),
        ("national", False, True),
        ("short_name_cy", "Addysg Iechyd", "Addysg"),
        ("short_name_en", "Health Education", "Education"),
    ]


def test_a_field_changed_alone_is_hashed_beside_the_others_as_not_given(
    send: Send, env: OrganisationsFixture, worker_database: str
) -> None:
    response = send(_edit(national=True), change=env.heiw)

    assert answer(response) == (200, {"id": str(env.heiw), **HEIW, "national": True})
    change_set, _snapshot, summaries = signed_off(worker_database, env.alpha)
    assert change_set.request_hash == canonical_hash(
        {
            "op": "organisation.update",
            "organisationId": str(env.heiw),
            "abbreviation": None,
            "shortName": None,
            "name": None,
            "national": {"base": False, "value": True},
        }
    )
    assert [summary[3] for summary in summaries] == ["national"]


def test_an_abbreviation_is_cleared_and_given_again(
    send: Send, env: OrganisationsFixture, worker_database: str
) -> None:
    given = pair("HEIW", "AaGIC")

    for base, value, summarised in (
        (given, None, [("abbreviation_cy", "AaGIC", None), ("abbreviation_en", "HEIW", None)]),
        (None, given, [("abbreviation_cy", None, "AaGIC"), ("abbreviation_en", None, "HEIW")]),
        # The Welsh alone, which then reads as the English does.
        (given, pair("HEIW"), [("abbreviation_cy", "AaGIC", None)]),
    ):
        response = send({"abbreviation": {"base": base, "value": value}}, change=env.heiw)

        assert answer(response) == (200, {"id": str(env.heiw), **HEIW, "abbreviation": value})
        _change_set, _snapshot, summaries = signed_off(worker_database, env.alpha)
        assert [summary[3:] for summary in summaries] == summarised


@pytest.mark.parametrize(
    ("field", "column"),
    [("abbreviation", "abbreviation"), ("shortName", "short_name"), ("name", "name")],
)
@pytest.mark.parametrize("language", ["en", "cy"])
def test_a_change_to_one_language_leaves_the_other_as_it_is_stored(  # noqa: PLR0913, PLR0917
    send: Send,
    env: OrganisationsFixture,
    worker_database: str,
    field: str,
    column: str,
    language: str,
) -> None:
    # Text no new value could be, as an import may have stored it.
    stored = pair("One  \u200btwo", "Un  \u200bdau")
    organisation_id = _stored(worker_database, env.alpha, "stored", **{field: stored})
    value = stored | {language: "New"}

    response = send({field: {"base": stored, "value": value}}, change=organisation_id)

    assert response.status_code == 200, response.text
    assert response.json()[field] == value
    organisation = _organisation(worker_database, organisation_id)
    assert {part: getattr(organisation, f"{column}_{part}") for part in ("en", "cy")} == value
    _change_set, _snapshot, summaries = signed_off(worker_database, env.alpha)
    assert [summary[3:] for summary in summaries] == [
        (f"{column}_{language}", stored[language], "New")
    ]


def test_a_replay_answers_the_organisation_as_it_is_now_until_it_is_retired(
    send: Send, env: OrganisationsFixture, worker_database: str
) -> None:
    body = _new("Added")
    organisation_id = uuid.UUID(body["id"])
    add_key, change_key = uuid.uuid4(), uuid.uuid4()
    change = {"name": {"base": pair("Added"), "value": pair("Changed")}}
    since = {"name": {"base": pair("Changed"), "value": pair("Changed since")}}
    assert send(body, key=add_key).status_code == 201
    assert send(change, change=organisation_id, key=change_key).status_code == 200
    # Changed again since: as new requests, each would be refused.
    assert send(since, change=organisation_id).status_code == 200
    before = _written(worker_database, env.alpha)

    def replays() -> tuple[Answer, Answer]:
        return (
            answer(send(body, key=add_key)),
            answer(send(change, change=organisation_id, key=change_key)),
        )

    now = body | {"name": pair("Changed since")}
    assert replays() == ((201, now), (200, now))
    assert _written(worker_database, env.alpha) == before
    # The key replays only on the organisation it changed.
    assert answer(send(change, change=env.heiw, key=change_key)) == IDEMPOTENCY_CONFLICT

    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.alpha, "retire"):
            session.get_one(Organisation, organisation_id).retired_at = SEED_TIME
            session.flush()
        session.commit()

    assert replays() == (NOT_FOUND, NOT_FOUND)


def test_a_change_refused_or_already_made_keeps_nothing(
    send: Send, env: OrganisationsFixture, worker_database: str
) -> None:
    plain = _stored(worker_database, env.alpha, "plain")
    before = _written(worker_database, env.alpha)
    unchanged = (200, {"id": str(env.heiw), **HEIW})
    stale = {
        "abbreviation": {"base": None, "value": pair("NEW")},
        "shortName": {"base": pair("Stale short"), "value": pair("New short")},
        "name": {"base": pair("Stale name"), "value": pair("New name")},
        "national": {"base": True, "value": True},
    }
    welsh_since = {"name": {"base": HEIW["name"] | {"cy": None}, "value": pair("New name")}}
    cleared = {"abbreviation": {"base": pair("GONE"), "value": pair("NEW")}}

    # A stale change to each target not listed, which is seen to answer first.
    answers = {
        "an unknown organisation": send(stale, change=uuid.uuid7()),
        "a retired organisation": send(stale, change=env.retired),
        "another tenant's organisation": send(stale, change=env.other_tenant),
        # The whole answer is checked, so nothing sent is in it.
        "every field stale": send(stale, change=env.heiw),
        "one field stale": send(_edit(national=True) | welsh_since, change=env.heiw),
        "an abbreviation cleared since": send(cleared, change=plain),
        "no change": send(_edit(**HEIW), change=env.heiw),
        "a change another made": send(
            {field: change | {"value": HEIW[field]} for field, change in stale.items()},
            change=env.heiw,
        ),
    }

    assert {name: answer(given) for name, given in answers.items()} == {
        "an unknown organisation": NOT_FOUND,
        "a retired organisation": NOT_FOUND,
        "another tenant's organisation": NOT_FOUND,
        "every field stale": _conflict(
            abbreviation=HEIW["abbreviation"],
            shortName=HEIW["shortName"],
            name=HEIW["name"],
            national=False,
        ),
        "one field stale": _conflict(name=HEIW["name"]),
        "an abbreviation cleared since": _conflict(abbreviation=None),
        "no change": unchanged,
        "a change another made": unchanged,
    }
    assert _written(worker_database, env.alpha) == before


# Two Admins at once: the tenant's lists scope queues them, so the second sees the first.


@pytest.mark.parametrize(
    ("fields", "lost"),
    [
        ({"name": pair("Theatres")}, NAME_TAKEN),
        ({"abbreviation": pair("THE")}, _taken("en")),
    ],
    ids=["name", "abbreviation"],
)
def test_two_admins_add_alike_and_the_second_is_refused(
    send: Send, env: OrganisationsFixture, fields: dict[str, Any], lost: Answer
) -> None:
    responses = race(
        lambda: send(_new("One", **fields)),
        lambda: send(_new("Two", **fields), person_id=env.other_admin),
    )

    won, refused = sorted(responses, key=lambda response: response.status_code)
    assert won.status_code == 201
    assert answer(refused) == lost


def test_two_admins_change_one_field_and_the_second_answers_a_conflict(
    send: Send, env: OrganisationsFixture
) -> None:
    responses = race(
        lambda: send(_edit(shortName=pair("One")), change=env.heiw),
        lambda: send(_edit(shortName=pair("Two")), change=env.heiw, person_id=env.other_admin),
    )

    won, refused = sorted(responses, key=lambda response: response.status_code)
    assert won.status_code == 200
    assert answer(refused) == _conflict(shortName=won.json()["shortName"])


# S4: an invalid request; what else the models refuse is `test_organisation_request.py`'s.


def test_an_invalid_request_is_refused_without_echoing_it(
    send: Send, client: TestClient, env: OrganisationsFixture, worker_database: str
) -> None:
    before = _written(worker_database, env.alpha)
    hidden = f"{SUBMITTED}\u202e"
    national = _edit(national=True)
    no_key = write_headers(env.admin, "")
    del no_key["Idempotency-Key"]
    key_missing = (["header", "Idempotency-Key"], "missing")

    refusals = [
        (send(_new(hidden)), (["body", "shortName", "en"], "text_invisible_character")),
        (send(_new() | {SUBMITTED: 1}), (["body"], "extra_forbidden")),
        (send(_new(national=SUBMITTED)), (["body", "national"], "bool_type")),
        (send(_new(), key=SUBMITTED), (["header", "Idempotency-Key"], "uuid_parsing")),
        (
            send(_edit(abbreviation=pair(SUBMITTED * 2)), change=env.heiw),
            (["body", "abbreviation", "value", "en"], "too_long"),
        ),
        (send({}, change=env.heiw), (["body"], "change_empty")),
        (send(national, change=SUBMITTED), (["path", "organisationId"], "uuid_parsing")),
        (client.post(ORGANISATIONS, headers=no_key, json=_new()), key_missing),
        (
            client.patch(f"{ORGANISATIONS}/{env.heiw}", headers=no_key, json=national),
            key_missing,
        ),
    ]

    for response, (loc, error_type) in refusals:
        assert (response.status_code, response.json()["code"]) == (422, "request.invalid")
        assert {"loc": loc, "type": error_type} in response.json()["params"]["errors"]
        assert SUBMITTED not in response.text
    assert _written(worker_database, env.alpha) == before
