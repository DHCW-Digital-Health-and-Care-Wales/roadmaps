"""STY-128 S1, STY-131 S1 and STY-244 S3: the tenant's lists routes serve its list entries.

`GET …/families`, `…/categories` and `…/organisations`, through the real app over real
PostgreSQL 18 as `roadmaps_app`, with the caller's principal injected: each body is the
wire contract, ordered by English name ignoring case and surrounding spaces
(organisations national first), holding no other tenant's entries, and retired ones only
where `?includeRetired=true` asks for them. What values the query takes is
`tests/test_list_entries_query.py`'s.
Which members reach the routes, and that they write nothing, is
`test_authorisation.py`'s.
"""

import uuid
from dataclasses import dataclass
from typing import Any

import pytest
from fastapi.testclient import TestClient

from roadmaps_api.app import create_app
from roadmaps_api.authz import ShippedRoleKey, get_current_principal
from roadmaps_api.models import Category, Family, Organisation
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import RESPONSE_HEADERS, iso_utc, make_principal, make_settings


@dataclass(frozen=True)
class ListsFixture:
    # A Viewer of the tenant, a Product Lead of it, and an Admin of another alone.
    member: uuid.UUID
    lead: uuid.UUID
    outsider: uuid.UUID
    families: dict[str, uuid.UUID]
    categories: dict[str, uuid.UUID]
    organisations: dict[str, uuid.UUID]


@pytest.fixture
def lists_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> ListsFixture:
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        member, lead, outsider = (
            seeding.person(session, name)[0].id for name in ("Member", "Lead", "Outsider")
        )
        with seeding.access_change_set(session, alpha, "roles"):
            roles = seeding.shipped_roles(session, alpha)
            seeding.membership(session, alpha, member, roles[ShippedRoleKey.VIEWER].id)
            seeding.membership(session, alpha, lead, roles[ShippedRoleKey.PRODUCT_LEAD].id)
        with seeding.access_change_set(session, beta, "beta-roles"):
            admin = seeding.shipped_roles(session, beta)[ShippedRoleKey.ADMIN].id
            seeding.membership(session, beta, outsider, admin)
        with seeding.lists_change_set(session, alpha, "lists"):
            families = {
                name: seeding.family(session, alpha, name, name_cy=name_cy).id
                for name, name_cy in (
                    ("Zeta care", None),
                    ("alpha Services", "Gwasanaethau alpha"),
                    (" Mid", None),
                    ("Beta", None),
                    ("Aardvark retired", None),
                )
            }
            categories = {
                name: seeding.category(session, alpha, name).id
                for name in ("Mental Health", "acute care", "Aardvark retired")
            }
            # Seeded out of order; keyed by abbreviation.
            organisations = {
                abbreviation: seeding.organisation(
                    session,
                    alpha,
                    abbreviation,
                    name_en=name_en,
                    name_cy=name_cy,
                    national=national,
                ).id
                for abbreviation, name_en, name_cy, national in (
                    ("ZETA", "Zeta Health Board", None, False),
                    ("NWSSP", "zeta national", None, True),
                    ("ALPHA", "alpha Trust", "Ymddiriedolaeth alpha", False),
                    ("MID", " Mid Board", None, False),
                    ("AW", "All Wales", "Cymru gyfan", True),
                    ("BETA", "Beta Trust", None, False),
                )
            }
            organisations["RETIRED"] = seeding.organisation(
                session,
                alpha,
                "RETIRED",
                name_en="Aardvark retired",
                national=True,
                retired_at=SEED_TIME,
            ).id
        with seeding.lists_change_set(session, alpha, "retire"):
            for model, entry_id in (
                (Family, families["Aardvark retired"]),
                (Category, categories["Aardvark retired"]),
            ):
                entry = session.get_one(model, entry_id)
                entry.retired_at = SEED_TIME
            session.get_one(Organisation, organisations["AW"]).abbreviation_en = None
            trust = session.get_one(Organisation, organisations["ALPHA"])
            trust.abbreviation_cy = "YALPHA"
            trust.short_name_cy = "ALPHA byr"
            session.flush()
        # Another tenant's entries, sorting first, must never leak.
        with seeding.lists_change_set(session, beta, "beta-lists"):
            seeding.family(session, beta, "Aaa other tenant")
            seeding.category(session, beta, "Aaa other tenant")
            seeding.organisation(session, beta, "OTHER", name_en="Aaa other", national=True)
            seeding.category(session, beta, "Aaa retired").retired_at = SEED_TIME
            seeding.organisation(session, beta, "GONE", retired_at=SEED_TIME)
            session.flush()
        session.commit()
    return ListsFixture(
        member=member,
        lead=lead,
        outsider=outsider,
        families=families,
        categories=categories,
        organisations=organisations,
    )


def _client(database_url: str, person_id: uuid.UUID) -> TestClient:
    app = create_app(make_settings(database_url))
    principal = make_principal(person_id)
    app.dependency_overrides[get_current_principal] = lambda: principal
    return TestClient(app)


def test_a_member_lists_the_tenant_s_active_families_by_name(
    database_url: str, lists_env: ListsFixture
) -> None:
    with _client(database_url, lists_env.member) as client:
        response = client.get("/api/v1/tenants/alpha/families")

    assert response.status_code == 200
    for name, value in RESPONSE_HEADERS.items():
        assert response.headers.get(name) == value
    assert not [name for name in response.headers if name.startswith("access-control-")]
    families = lists_env.families
    assert response.json() == {
        "families": [
            {
                "id": str(families["alpha Services"]),
                "name": {"en": "alpha Services", "cy": "Gwasanaethau alpha"},
                "colour": "#12a3c9",
            },
            {"id": str(families["Beta"]), "name": {"en": "Beta", "cy": None}, "colour": "#12a3c9"},
            {"id": str(families[" Mid"]), "name": {"en": " Mid", "cy": None}, "colour": "#12a3c9"},
            {
                "id": str(families["Zeta care"]),
                "name": {"en": "Zeta care", "cy": None},
                "colour": "#12a3c9",
            },
        ]
    }


def test_a_member_lists_the_tenant_s_active_categories_by_name(
    database_url: str, lists_env: ListsFixture
) -> None:
    with _client(database_url, lists_env.member) as client:
        response = client.get("/api/v1/tenants/alpha/categories")

    assert response.status_code == 200
    categories = lists_env.categories
    assert response.json() == {
        "categories": [
            {
                "id": str(categories[name]),
                "name": {"en": name, "cy": None},
                "retiredAt": None,
            }
            for name in ("acute care", "Mental Health")
        ]
    }


def test_a_member_lists_the_tenant_s_active_organisations_national_first_by_name(
    database_url: str, lists_env: ListsFixture
) -> None:
    with _client(database_url, lists_env.member) as client:
        response = client.get("/api/v1/tenants/alpha/organisations")

    assert response.status_code == 200
    for name, value in RESPONSE_HEADERS.items():
        assert response.headers.get(name) == value
    assert not [name for name in response.headers if name.startswith("access-control-")]
    organisations = lists_env.organisations

    def entry(
        abbreviation_en: str,
        name_en: str,
        name_cy: str | None,
        *,
        national: bool,
        **fields: object,
    ) -> dict[str, object]:
        return {
            "id": str(organisations[abbreviation_en]),
            "abbreviation": {"en": abbreviation_en, "cy": None},
            "shortName": {"en": f"{abbreviation_en} short", "cy": None},
            "name": {"en": name_en, "cy": name_cy},
            "national": national,
            "retiredAt": None,
            **fields,
        }

    assert response.json() == {
        "organisations": [
            entry("AW", "All Wales", "Cymru gyfan", national=True, abbreviation=None),
            entry("NWSSP", "zeta national", None, national=True),
            entry(
                "ALPHA",
                "alpha Trust",
                "Ymddiriedolaeth alpha",
                national=False,
                abbreviation={"en": "ALPHA", "cy": "YALPHA"},
                shortName={"en": "ALPHA short", "cy": "ALPHA byr"},
            ),
            entry("BETA", "Beta Trust", None, national=False),
            entry("MID", " Mid Board", None, national=False),
            entry("ZETA", "Zeta Health Board", None, national=False),
        ]
    }


def test_a_member_of_a_tenant_without_organisations_lists_none(
    database_url: str,
    worker_database: str,
) -> None:
    with harness.admin_session(worker_database) as session:
        empty = seeding.tenant(session, "empty").id
        other = seeding.tenant(session, "other").id
        member = seeding.person(session, "Member")[0].id
        with seeding.access_change_set(session, empty, "roles"):
            viewer = seeding.shipped_roles(session, empty)[ShippedRoleKey.VIEWER].id
            seeding.membership(session, empty, member, viewer)
        with seeding.lists_change_set(session, other, "lists"):
            seeding.organisation(session, other, "OTHER")
        session.commit()

    with _client(database_url, member) as client:
        response = client.get("/api/v1/tenants/empty/organisations")

    assert response.status_code == 200
    assert response.json() == {"organisations": []}


def test_any_member_lists_the_retired_too_in_the_same_order_when_asked(
    database_url: str, lists_env: ListsFixture
) -> None:
    ordered = {
        "categories": ("Aardvark retired", "acute care", "Mental Health"),
        "organisations": ("RETIRED", "AW", "NWSSP", "ALPHA", "BETA", "MID", "ZETA"),
    }
    ids = {"categories": lists_env.categories, "organisations": lists_env.organisations}

    for person_id in (lists_env.member, lists_env.lead):
        with _client(database_url, person_id) as client:

            def read(path: str, query: str, client: TestClient = client) -> list[dict[str, Any]]:
                response = client.get(f"/api/v1/tenants/alpha/{path}{query}")
                assert response.status_code == 200, response.text
                return response.json()[path]

            for path, names in ordered.items():
                (retired_id, *active_ids) = (str(ids[path][name]) for name in names)

                listed = read(path, "?includeRetired=true")

                assert [entry["id"] for entry in listed] == [retired_id, *active_ids]
                assert [entry["retiredAt"] for entry in listed] == [
                    iso_utc(SEED_TIME),
                    *[None] * len(active_ids),
                ]
                # Left out again when not asked for; the last of a repeated value holds.
                active = listed[1:]
                assert read(path, "?includeRetired=false") == active
                assert read(path, "?includeRetired=true&includeRetired=false") == active


@pytest.mark.parametrize("path", ["categories", "organisations"])
def test_the_retired_are_neither_another_tenant_s_nor_read_by_a_query_out_of_shape(
    database_url: str, lists_env: ListsFixture, path: str
) -> None:
    url = f"/api/v1/tenants/alpha/{path}"
    with _client(database_url, lists_env.outsider) as client:
        outside = client.get(f"{url}?includeRetired=true")
    with _client(database_url, lists_env.member) as client:
        refused = [client.get(f"{url}?{query}") for query in ("includeRetired=x", "SENT=true")]

    assert (outside.status_code, outside.json()["code"]) == (404, "request.not_found")
    assert [(response.status_code, response.json()["params"]) for response in refused] == [
        (422, {"errors": [{"loc": ["query", "includeRetired"], "type": "bool_parsing"}]}),
        # The key sent is not named.
        (422, {"errors": [{"loc": ["query"], "type": "extra_forbidden"}]}),
    ]
