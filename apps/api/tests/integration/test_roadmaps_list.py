"""STY-116 S4: `GET /api/v1/tenants/{tenantSlug}/roadmaps` serves the tenant's active roadmaps.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected: the body is the settled wire contract, ordered by slug, holding
neither retired roadmaps nor another tenant's. Which callers reach the route at all is
`test_authorisation.py`'s matrix (S5).
"""

import uuid
from dataclasses import dataclass
from datetime import date

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from roadmaps_api.app import create_app
from roadmaps_api.authz import ShippedRoleKey, get_current_principal
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import make_principal, make_settings
from tools.seed.factories import (
    ChangeSetRequest,
    FamilyInput,
    RoadmapInput,
    create_family,
    create_roadmap,
    system_lists_change_set,
    system_roadmap_change_set,
)

SECURITY_HEADERS = {
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    "cross-origin-resource-policy": "same-origin",
}


@dataclass(frozen=True)
class ListFixture:
    member_a: uuid.UUID
    family_a: uuid.UUID
    category_a: uuid.UUID
    full_roadmap: uuid.UUID
    bare_roadmap: uuid.UUID


def _roadmap(session: Session, data: RoadmapInput) -> None:
    with system_roadmap_change_set(
        session,
        data.tenant_id,
        data.roadmap_id,
        ChangeSetRequest.seeded(seeding.TEST_SEED, f"list:{data.slug}"),
    ):
        create_roadmap(session, data)


def _app_as(database_url: str, person_id: uuid.UUID) -> FastAPI:
    app = create_app(make_settings(database_url))
    principal = make_principal(person_id)
    app.dependency_overrides[get_current_principal] = lambda: principal
    return app


@pytest.fixture
def list_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> ListFixture:
    with harness.admin_session(worker_database) as session:
        tenant_a = seeding.tenant(session, "alpha").id
        tenant_b = seeding.tenant(session, "beta").id
        member_a = seeding.person(session, "Member A")[0].id
        with seeding.access_change_set(session, tenant_a, "roles-a"):
            viewer = seeding.shipped_roles(session, tenant_a)[ShippedRoleKey.VIEWER].id
            seeding.membership(session, tenant_a, member_a, viewer)
        with system_lists_change_set(
            session, tenant_a, ChangeSetRequest.seeded(seeding.TEST_SEED, "lists-a")
        ):
            family_a = create_family(
                session,
                FamilyInput(
                    tenant_id=tenant_a,
                    name_en="Single Record",
                    name_cy="Cofnod Sengl",
                    colour="#12a3c9",
                    created_at=SEED_TIME,
                ),
            ).id
            category_a = seeding.category(session, tenant_a, "GP & Community Services").id
        full_roadmap = uuid.uuid7()
        bare_roadmap = uuid.uuid7()
        _roadmap(
            session,
            RoadmapInput(
                tenant_id=tenant_a,
                roadmap_id=full_roadmap,
                short_name="NHS Wales App",
                slug="nhs-wales-app",
                title_en="NHS Wales App roadmap",
                title_cy="Map ffordd Ap GIG Cymru",
                published=True,
                family_id=family_a,
                category_id=category_a,
                status_label_en="Live",
                status_label_cy="Byw",
                product_lead="Rhian Jones",
                last_updated=date(2026, 11, 2),
                vision_en="Health in your pocket",
                vision_cy="Iechyd yn eich poced",
                service_description_en="The national app",
                created_at=SEED_TIME,
            ),
        )
        # English only, with no family, category or optional field.
        _roadmap(
            session,
            RoadmapInput(
                tenant_id=tenant_a,
                roadmap_id=bare_roadmap,
                short_name="Data",
                slug="data-platform",
                title_en="Data platform roadmap",
                created_at=SEED_TIME,
            ),
        )
        retired = seeding.roadmap(session, tenant_a, "aaa-retired")
        with system_roadmap_change_set(
            session,
            tenant_a,
            retired.id,
            ChangeSetRequest.seeded(seeding.TEST_SEED, "retire"),
            kind="retire",
        ):
            retired.retired_at = SEED_TIME
        # Another tenant's roadmap, sorting first, must never leak.
        seeding.roadmap(session, tenant_b, "aaa-other-tenant")
        session.commit()
    return ListFixture(
        member_a=member_a,
        family_a=family_a,
        category_a=category_a,
        full_roadmap=full_roadmap,
        bare_roadmap=bare_roadmap,
    )


def test_a_member_lists_the_tenant_s_active_roadmaps_in_the_wire_contract(
    database_url: str, list_env: ListFixture
) -> None:
    with TestClient(_app_as(database_url, list_env.member_a)) as client:
        response = client.get("/api/v1/tenants/alpha/roadmaps")

    assert response.status_code == 200
    for name, value in SECURITY_HEADERS.items():
        assert response.headers.get(name) == value
    assert not [name for name in response.headers if name.startswith("access-control-")]
    assert response.json() == {
        "roadmaps": [
            {
                "id": str(list_env.bare_roadmap),
                "slug": "data-platform",
                "shortName": "Data",
                "title": {"en": "Data platform roadmap", "cy": None},
                "published": False,
                "family": None,
                "category": None,
                "statusLabel": None,
                "productLead": None,
                "lastUpdated": None,
                "vision": None,
                "serviceDescription": None,
                "revision": 1,
            },
            {
                "id": str(list_env.full_roadmap),
                "slug": "nhs-wales-app",
                "shortName": "NHS Wales App",
                "title": {"en": "NHS Wales App roadmap", "cy": "Map ffordd Ap GIG Cymru"},
                "published": True,
                "family": {
                    "id": str(list_env.family_a),
                    "name": {"en": "Single Record", "cy": "Cofnod Sengl"},
                    "colour": "#12a3c9",
                },
                "category": {
                    "id": str(list_env.category_a),
                    "name": {"en": "GP & Community Services", "cy": None},
                },
                "statusLabel": {"en": "Live", "cy": "Byw"},
                "productLead": "Rhian Jones",
                "lastUpdated": "2026-11-02",
                "vision": {"en": "Health in your pocket", "cy": "Iechyd yn eich poced"},
                "serviceDescription": {"en": "The national app", "cy": None},
                "revision": 1,
            },
        ]
    }


def test_an_unknown_tenant_answers_not_found(database_url: str, list_env: ListFixture) -> None:
    with TestClient(_app_as(database_url, list_env.member_a)) as client:
        unknown = client.get("/api/v1/tenants/no-such-tenant/roadmaps")
        other = client.get("/api/v1/tenants/beta/roadmaps")

    assert (unknown.status_code, unknown.json()["code"]) == (404, "request.not_found")
    assert other.json() == unknown.json()
