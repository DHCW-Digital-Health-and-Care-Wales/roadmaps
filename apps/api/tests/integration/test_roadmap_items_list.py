"""STY-137 S2, S3: `GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/items`.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected: the roadmap's revision and its items in page order, each with every
tag and organisation linked to it, retired or not, read from one snapshot. Which members
and non-members reach the route, that it writes nothing and that another tenant's
members are answered 404 are `test_authorisation.py`'s matrix and sweeps; which members
see a retired roadmap is here, since that rests on the roadmap and its assignments.
"""

import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Final

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Connection, event, select

from roadmaps_api.app import create_app
from roadmaps_api.authz import ShippedRoleKey, get_current_principal
from roadmaps_api.models import Organisation, Roadmap, RoadmapAssignment, Tag
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import RESPONSE_HEADERS, make_principal, make_settings

NOT_FOUND: Final = {
    "detail": "Nothing is found at this path.",
    "code": "request.not_found",
    "params": {},
}
DETAILS_EN: Final = "Book online\n- From the app\n-- On Android\n- From the website"
DETAILS_CY: Final = "Archebu ar-lein\n- O'r ap"


@dataclass(frozen=True)
class ItemsFixture:
    alpha: uuid.UUID
    admin: uuid.UUID
    lead: uuid.UUID
    other_lead: uuid.UUID
    ended_lead: uuid.UUID
    viewer: uuid.UUID
    demoted: uuid.UUID
    active: uuid.UUID
    empty: uuid.UUID
    retired: uuid.UUID
    other_tenant_roadmap: uuid.UUID
    # The full item's links, as they are answered: tags by name, organisations by id.
    tags: tuple[uuid.UUID, ...]
    organisations: tuple[uuid.UUID, ...]
    # The active roadmap's items, by `(placement, position)`.
    items: dict[tuple[str, int], uuid.UUID]


@pytest.fixture
def items_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> ItemsFixture:
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        admin, lead, other_lead, ended_lead, viewer, demoted = (
            seeding.person(session, name)[0].id
            for name in ("Admin", "Lead", "Other Lead", "Ended Lead", "Viewer", "Demoted")
        )
        with seeding.lists_change_set(session, alpha, "lists"):
            # Made in an order neither their names nor their ids follow.
            banana = seeding.tag(session, alpha, "banana", name_cy="banana")
            apple = seeding.tag(session, alpha, "Apple")
            cherry = seeding.tag(session, alpha, "cherry")
            organisations = [seeding.organisation(session, alpha, code) for code in "ABC"]
        active = seeding.roadmap(session, alpha, "active").id
        empty = seeding.roadmap(session, alpha, "empty").id
        retired = seeding.roadmap(session, alpha, "retired").id
        other_tenant_roadmap = seeding.roadmap(session, beta, "other").id
        items: dict[tuple[str, int], uuid.UUID] = {}
        with seeding.roadmap_change_set(session, alpha, active, "items", kind="save"):
            # Written out of page order, and a placement's positions out of order.
            for placement, position in (
                ("not-doing", 1),
                ("now", 2),
                ("later", 1),
                ("delivered-this-year", 1),
                ("next", 1),
                ("recently-delivered", 1),
            ):
                items[placement, position] = seeding.roadmap_item(
                    session, alpha, active, placement, position
                ).id
            items["now", 1] = seeding.roadmap_item(
                session,
                alpha,
                active,
                "now",
                1,
                title_en="Online booking",
                title_cy="Archebu ar-lein",
                description_en="Book a GP appointment",
                description_cy="Archebu apwyntiad meddyg teulu",
                expected_outcome_en="Fewer calls at 8am",
                phase_en="Beta",
                phase_cy="Beta",
                details_en=DETAILS_EN,
                details_cy=DETAILS_CY,
                tag_ids=(cherry.id, banana.id, apple.id),
                organisation_ids=tuple(reversed([each.id for each in organisations])),
            ).id
        with seeding.roadmap_change_set(session, alpha, retired, "retired-items", kind="save"):
            seeding.roadmap_item(session, alpha, retired, "now", 1)
        # What an item links to keeps its link once retired (ADR-015).
        with seeding.lists_change_set(session, alpha, "retire-lists"):
            session.get_one(Tag, cherry.id).retired_at = SEED_TIME
            session.get_one(Organisation, organisations[0].id).retired_at = SEED_TIME
            session.flush()
        with seeding.roadmap_change_set(session, alpha, retired, "retire", kind="retire"):
            session.get_one(Roadmap, retired).retired_at = SEED_TIME
            session.flush()
        with seeding.access_change_set(session, alpha, "members"):
            roles = seeding.shipped_roles(session, alpha)
            for person_id, role_key in (
                (admin, ShippedRoleKey.ADMIN),
                (lead, ShippedRoleKey.PRODUCT_LEAD),
                (other_lead, ShippedRoleKey.PRODUCT_LEAD),
                (ended_lead, ShippedRoleKey.PRODUCT_LEAD),
                (viewer, ShippedRoleKey.VIEWER),
                # Once a lead, still assigned below: a Viewer's role holds no edit right.
                (demoted, ShippedRoleKey.VIEWER),
            ):
                seeding.membership(session, alpha, person_id, roles[role_key].id)
            for person_id in (lead, ended_lead, demoted):
                seeding.roadmap_assignment(session, alpha, retired, person_id)
        with seeding.access_change_set(session, alpha, "unassign"):
            for assignment in session.scalars(
                select(RoadmapAssignment).where(RoadmapAssignment.person_id == ended_lead)
            ):
                assignment.ended_at = SEED_TIME
            session.flush()
        session.commit()
        return ItemsFixture(
            alpha=alpha,
            admin=admin,
            lead=lead,
            other_lead=other_lead,
            ended_lead=ended_lead,
            viewer=viewer,
            demoted=demoted,
            active=active,
            empty=empty,
            retired=retired,
            other_tenant_roadmap=other_tenant_roadmap,
            tags=(apple.id, banana.id, cherry.id),
            organisations=tuple(sorted(each.id for each in organisations)),
            items=items,
        )


@pytest.fixture
def app(database_url: str) -> FastAPI:
    return create_app(make_settings(database_url))


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


def _get(
    app: FastAPI, client: TestClient, person_id: uuid.UUID, roadmap_id: uuid.UUID
) -> httpx2.Response:
    principal = make_principal(person_id)
    app.dependency_overrides[get_current_principal] = lambda: principal
    return client.get(f"/api/v1/tenants/alpha/roadmaps/{roadmap_id}/items")


def _bare(item_id: uuid.UUID, placement: str, position: int) -> dict[str, object]:
    return {
        "id": str(item_id),
        "placement": placement,
        "position": position,
        "title": {"en": f"{placement} {position}", "cy": None},
        "description": None,
        "expectedOutcome": None,
        "phase": None,
        "details": None,
        "tags": [],
        "organisationIds": [],
    }


def test_a_member_reads_the_items_in_page_order_with_every_link(
    app: FastAPI, client: TestClient, items_env: ItemsFixture
) -> None:
    response = _get(app, client, items_env.viewer, items_env.active)

    assert response.status_code == 200, response.text
    for name, value in RESPONSE_HEADERS.items():
        assert response.headers.get(name) == value
    apple, banana, cherry = (str(each) for each in items_env.tags)
    full = {
        "id": str(items_env.items["now", 1]),
        "placement": "now",
        "position": 1,
        "title": {"en": "Online booking", "cy": "Archebu ar-lein"},
        "description": {"en": "Book a GP appointment", "cy": "Archebu apwyntiad meddyg teulu"},
        "expectedOutcome": {"en": "Fewer calls at 8am", "cy": None},
        "phase": {"en": "Beta", "cy": "Beta"},
        "details": {"en": DETAILS_EN, "cy": DETAILS_CY},
        "tags": [
            {"id": apple, "name": {"en": "Apple", "cy": None}},
            {"id": banana, "name": {"en": "banana", "cy": "banana"}},
            {"id": cherry, "name": {"en": "cherry", "cy": None}},
        ],
        "organisationIds": [str(each) for each in items_env.organisations],
    }
    ids = items_env.items
    assert response.json() == {
        # Created at 1, then the change set that wrote its items.
        "revision": 2,
        "items": [
            _bare(ids["recently-delivered", 1], "recently-delivered", 1),
            full,
            _bare(ids["now", 2], "now", 2),
            _bare(ids["next", 1], "next", 1),
            _bare(ids["later", 1], "later", 1),
            _bare(ids["delivered-this-year", 1], "delivered-this-year", 1),
            _bare(ids["not-doing", 1], "not-doing", 1),
        ],
    }


def test_a_roadmap_with_no_items_answers_its_revision_and_none(
    app: FastAPI, client: TestClient, items_env: ItemsFixture
) -> None:
    response = _get(app, client, items_env.viewer, items_env.empty)

    assert (response.status_code, response.json()) == (200, {"revision": 1, "items": []})


@pytest.mark.parametrize(
    ("caller", "roadmap", "expected"),
    [
        ("admin", "active", 200),
        ("lead", "active", 200),
        ("other_lead", "active", 200),
        ("viewer", "active", 200),
        ("admin", "retired", 200),
        ("lead", "retired", 200),
        ("other_lead", "retired", 404),
        ("ended_lead", "retired", 404),
        ("viewer", "retired", 404),
        ("demoted", "retired", 404),
        ("admin", "other_tenant_roadmap", 404),
        ("admin", "unknown", 404),
    ],
)
def test_only_who_may_edit_a_retired_roadmap_sees_its_items(  # noqa: PLR0913, PLR0917
    app: FastAPI,
    client: TestClient,
    items_env: ItemsFixture,
    caller: str,
    roadmap: str,
    expected: int,
) -> None:
    roadmap_id = uuid.uuid7() if roadmap == "unknown" else getattr(items_env, roadmap)

    response = _get(app, client, getattr(items_env, caller), roadmap_id)

    assert response.status_code == expected, response.text
    if expected == 404:
        # Told apart from no roadmap at all by nothing.
        assert response.json() == NOT_FOUND
    else:
        assert response.json()["revision"] >= 1


def test_the_reads_are_bounded_whatever_the_number_of_items(
    app: FastAPI, client: TestClient, items_env: ItemsFixture
) -> None:
    counts: list[int] = []
    seen: list[str] = []

    def record(*args: object) -> None:
        seen.append(str(args[2]))

    event.listen(app.state.engine, "before_cursor_execute", record)
    try:
        for roadmap_id in (items_env.empty, items_env.retired, items_env.active):
            seen.clear()
            assert _get(app, client, items_env.admin, roadmap_id).status_code == 200
            counts.append(len(seen))
    finally:
        event.remove(app.state.engine, "before_cursor_execute", record)

    # None, one item with no link, and seven with seven links between them.
    assert len(set(counts)) == 1, counts


def test_a_save_between_the_reads_is_not_half_seen(
    app: FastAPI, client: TestClient, items_env: ItemsFixture, worker_database: str
) -> None:
    """The revision and the items come from one read-only snapshot, whatever commits meanwhile."""
    saved: list[uuid.UUID] = []
    modes: list[tuple[object, ...]] = []

    def save_once(connection: Connection, *args: object) -> None:
        if saved or "roadmap_items" not in str(args[1]):
            return
        dbapi = connection.connection.dbapi_connection
        assert dbapi is not None
        probe = dbapi.cursor()
        try:
            probe.execute(
                "SELECT current_setting('transaction_isolation'),"
                " current_setting('transaction_read_only')"
            )
            modes.append(tuple(probe.fetchone() or ()))
        finally:
            probe.close()
        with harness.admin_session(worker_database) as session:
            with seeding.roadmap_change_set(
                session, items_env.alpha, items_env.active, "save", kind="save"
            ):
                saved.append(
                    seeding.roadmap_item(session, items_env.alpha, items_env.active, "later", 2).id
                )
            session.commit()

    event.listen(app.state.engine, "before_cursor_execute", save_once)
    try:
        during = _get(app, client, items_env.viewer, items_env.active)
    finally:
        event.remove(app.state.engine, "before_cursor_execute", save_once)
    after = _get(app, client, items_env.viewer, items_env.active)

    assert len(saved) == 1
    assert modes == [("repeatable read", "on")]
    assert (during.json()["revision"], len(during.json()["items"])) == (2, 7)
    assert (after.json()["revision"], len(after.json()["items"])) == (3, 8)
