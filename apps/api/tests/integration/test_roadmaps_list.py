"""STY-116 S4: `GET /api/v1/tenants/{tenantSlug}/roadmaps` serves the tenant's active roadmaps.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected: the body is the settled wire contract, ordered by slug, holding
neither retired roadmaps nor another tenant's, each with what the caller may do to it
(STY-137 S1). Which members and non-members reach the route is `test_authorisation.py`'s
matrix and cross-tenant sweep (S5); an unknown tenant, which neither sweeps, has one
wiring check here.
"""

import uuid
from dataclasses import dataclass
from datetime import date

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import event, select

from roadmaps_api.app import create_app
from roadmaps_api.authz import Permission, ShippedRoleKey, get_current_principal
from roadmaps_api.models import RoadmapAssignment
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import RESPONSE_HEADERS, make_principal, make_settings
from tools.seed.factories import RoadmapInput, create_roadmap


@dataclass(frozen=True)
class ListFixture:
    member_a: uuid.UUID
    admin: uuid.UUID
    lead: uuid.UUID
    ended_lead: uuid.UUID
    demoted: uuid.UUID
    editor: uuid.UUID
    family_a: uuid.UUID
    category_a: uuid.UUID
    full_roadmap: uuid.UUID
    bare_roadmap: uuid.UUID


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
        member_a, admin, lead, ended_lead, demoted, editor = (
            seeding.person(session, name)[0].id
            for name in ("Member A", "Admin", "Lead", "Ended Lead", "Demoted", "Editor")
        )
        with seeding.access_change_set(session, tenant_a, "roles-a"):
            roles = seeding.shipped_roles(session, tenant_a)
            # May edit what they are assigned to, but publish nothing.
            no_publish = seeding.role(session, tenant_a, "Editor", Permission.ROADMAPS_EDIT)
            for person_id, role_id in (
                (member_a, roles[ShippedRoleKey.VIEWER].id),
                (admin, roles[ShippedRoleKey.ADMIN].id),
                (lead, roles[ShippedRoleKey.PRODUCT_LEAD].id),
                (ended_lead, roles[ShippedRoleKey.PRODUCT_LEAD].id),
                # Once a lead, still assigned below.
                (demoted, roles[ShippedRoleKey.VIEWER].id),
                (editor, no_publish.id),
            ):
                seeding.membership(session, tenant_a, person_id, role_id)
        with seeding.lists_change_set(session, tenant_a, "lists-a"):
            family_a = seeding.family(session, tenant_a, "Single Record", name_cy="Cofnod Sengl").id
            category_a = seeding.category(session, tenant_a, "GP & Community Services").id
        full_roadmap = uuid.uuid7()
        bare_roadmap = uuid.uuid7()
        with seeding.roadmap_change_set(session, tenant_a, full_roadmap, "full"):
            create_roadmap(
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
        with seeding.roadmap_change_set(session, tenant_a, bare_roadmap, "bare"):
            create_roadmap(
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
        with seeding.roadmap_change_set(session, tenant_a, retired.id, "retire", kind="retire"):
            retired.retired_at = SEED_TIME
        # Another tenant's roadmap, sorting first, must never leak.
        seeding.roadmap(session, tenant_b, "aaa-other-tenant")
        with seeding.access_change_set(session, tenant_a, "assign"):
            for person_id in (lead, ended_lead, demoted, editor):
                seeding.roadmap_assignment(session, tenant_a, full_roadmap, person_id)
            # Assigned to the retired roadmap too, which is still not listed.
            seeding.roadmap_assignment(session, tenant_a, retired.id, lead)
        with seeding.access_change_set(session, tenant_a, "unassign"):
            session.scalars(
                select(RoadmapAssignment).where(RoadmapAssignment.person_id == ended_lead)
            ).one().ended_at = SEED_TIME
            session.flush()
        session.commit()
    return ListFixture(
        member_a=member_a,
        admin=admin,
        lead=lead,
        ended_lead=ended_lead,
        demoted=demoted,
        editor=editor,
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
    for name, value in RESPONSE_HEADERS.items():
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
                "canEdit": False,
                "canPublish": False,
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
                "canEdit": False,
                "canPublish": False,
            },
        ]
    }


def test_an_unknown_tenant_answers_not_found(database_url: str, list_env: ListFixture) -> None:
    with TestClient(_app_as(database_url, list_env.member_a)) as client:
        unknown = client.get("/api/v1/tenants/no-such-tenant/roadmaps")

    assert (unknown.status_code, unknown.json()["code"]) == (404, "request.not_found")


@pytest.mark.parametrize(
    ("caller", "full", "bare", "assignment_reads"),
    [
        ("admin", (True, True), (True, True), 0),
        ("lead", (True, True), (False, False), 1),
        ("ended_lead", (False, False), (False, False), 1),
        ("editor", (True, False), (False, False), 1),
        ("member_a", (False, False), (False, False), 0),
        ("demoted", (False, False), (False, False), 0),
    ],
)
def test_each_roadmap_says_what_the_caller_may_do_to_it(  # noqa: PLR0913, PLR0917
    database_url: str,
    list_env: ListFixture,
    caller: str,
    full: tuple[bool, bool],
    bare: tuple[bool, bool],
    assignment_reads: int,
) -> None:
    """S1: from the caller's role and assignments, read in one query at most."""
    app = _app_as(database_url, getattr(list_env, caller))
    seen: list[str] = []

    def record(*args: object) -> None:
        if "roadmap_assignments" in str(args[2]):
            seen.append(str(args[2]))

    with TestClient(app) as client:
        event.listen(app.state.engine, "before_cursor_execute", record)
        try:
            response = client.get("/api/v1/tenants/alpha/roadmaps")
        finally:
            event.remove(app.state.engine, "before_cursor_execute", record)

    assert response.status_code == 200, response.text
    assert {
        roadmap["slug"]: (roadmap["canEdit"], roadmap["canPublish"])
        for roadmap in response.json()["roadmaps"]
    } == {"nhs-wales-app": full, "data-platform": bare}
    assert len(seen) == assignment_reads
