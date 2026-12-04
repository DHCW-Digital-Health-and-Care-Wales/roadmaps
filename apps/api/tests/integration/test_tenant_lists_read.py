"""STY-128 S1: `GET …/families` and `…/categories` serve the tenant's active list entries.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected: each body is the wire contract, ordered by English name ignoring
case and surrounding spaces, holding neither retired entries nor another tenant's. Which
members reach the routes, and that they write nothing, is `test_authorisation.py`'s.
"""

import uuid
from dataclasses import dataclass

import pytest
from fastapi.testclient import TestClient

from roadmaps_api.app import create_app
from roadmaps_api.authz import ShippedRoleKey, get_current_principal
from roadmaps_api.models import Category, Family
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import RESPONSE_HEADERS, make_principal, make_settings


@dataclass(frozen=True)
class ListsFixture:
    member: uuid.UUID
    families: dict[str, uuid.UUID]
    categories: dict[str, uuid.UUID]


@pytest.fixture
def lists_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> ListsFixture:
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        member = seeding.person(session, "Member")[0].id
        with seeding.access_change_set(session, alpha, "roles"):
            viewer = seeding.shipped_roles(session, alpha)[ShippedRoleKey.VIEWER].id
            seeding.membership(session, alpha, member, viewer)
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
        with seeding.lists_change_set(session, alpha, "retire"):
            for model, entry_id in (
                (Family, families["Aardvark retired"]),
                (Category, categories["Aardvark retired"]),
            ):
                entry = session.get_one(model, entry_id)
                entry.retired_at = SEED_TIME
            session.flush()
        # Another tenant's entries, sorting first, must never leak.
        with seeding.lists_change_set(session, beta, "beta-lists"):
            seeding.family(session, beta, "Aaa other tenant")
            seeding.category(session, beta, "Aaa other tenant")
        session.commit()
    return ListsFixture(member=member, families=families, categories=categories)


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
            {"id": str(categories["acute care"]), "name": {"en": "acute care", "cy": None}},
            {"id": str(categories["Mental Health"]), "name": {"en": "Mental Health", "cy": None}},
        ]
    }
