"""`GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/items` and `…/{tenantSlug}/items`.

The first reads one roadmap's (STY-137 S2, S3) and the second every active one's (STY-318).
Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected: the roadmap's revision and its items in page order, each with every
tag and organisation linked to it, retired or not, read from one snapshot. Which members
and non-members reach the route, that it writes nothing and that another tenant's
members are answered 404 are `test_authorisation.py`'s matrix and sweeps; which members
see a retired roadmap is here, since that rests on the roadmap and its assignments. The
matrix also holds that only the read of every item is compressed, and only its `200`.
"""

import random
import threading
import uuid
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Final

import httpx2
import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from sqlalchemy import Connection, Engine, insert, update

from roadmaps_api.authz import (
    AuthenticatedPrincipal,
    ShippedRoleKey,
    TenantContext,
    get_current_principal,
)
from roadmaps_api.item_placements import ROADMAP_ITEM_PLACEMENTS
from roadmaps_api.models import (
    ItemOrganisation,
    ItemTag,
    Membership,
    Organisation,
    RoadmapItem,
    Tag,
)
from roadmaps_api.routes import roadmaps
from roadmaps_api.routes.roadmaps import MAX_TENANT_ITEMS_HELD_EACH
from roadmaps_api.services.roadmaps import RoadmapItems, RoadmapsService
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import (
    RESPONSE_HEADERS,
    before_first,
    make_principal,
    statements_run,
    transaction_mode,
)
from tools.seed.tenants import TENANT_ROADMAPS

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
    viewer: uuid.UUID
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
        admin, lead, other_lead, viewer = (
            seeding.person(session, name)[0].id
            for name in ("Admin", "Lead", "Other Lead", "Viewer")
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
        seeding.retire(session, alpha, retired, "retire")
        with seeding.access_change_set(session, alpha, "members"):
            roles = seeding.shipped_roles(session, alpha)
            for person_id, role_key in (
                (admin, ShippedRoleKey.ADMIN),
                (lead, ShippedRoleKey.PRODUCT_LEAD),
                (other_lead, ShippedRoleKey.PRODUCT_LEAD),
                (viewer, ShippedRoleKey.VIEWER),
            ):
                seeding.membership(session, alpha, person_id, roles[role_key].id)
            seeding.roadmap_assignment(session, alpha, retired, lead)
        session.commit()
        return ItemsFixture(
            alpha=alpha,
            admin=admin,
            lead=lead,
            other_lead=other_lead,
            viewer=viewer,
            active=active,
            empty=empty,
            retired=retired,
            other_tenant_roadmap=other_tenant_roadmap,
            tags=(apple.id, banana.id, cherry.id),
            organisations=tuple(sorted(each.id for each in organisations)),
            items=items,
        )


def _get(
    app: FastAPI, client: TestClient, person_id: uuid.UUID, roadmap_id: uuid.UUID
) -> httpx2.Response:
    principal = make_principal(person_id)
    app.dependency_overrides[get_current_principal] = lambda: principal
    return client.get(f"/api/v1/tenants/alpha/roadmaps/{roadmap_id}/items")


def _get_all(
    app: FastAPI, client: TestClient, person_id: uuid.UUID, *, accept_encoding: str = "gzip, br"
) -> httpx2.Response:
    principal = make_principal(person_id)
    app.dependency_overrides[get_current_principal] = lambda: principal
    return client.get("/api/v1/tenants/alpha/items", headers={"Accept-Encoding": accept_encoding})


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
        # Which callers may edit is `test_edit_rights.py`'s; here, that the route asks.
        ("other_lead", "active", 200),
        ("lead", "retired", 200),
        ("other_lead", "retired", 404),
        ("viewer", "retired", 404),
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
    for roadmap_id in (items_env.empty, items_env.retired, items_env.active):
        with statements_run(app.state.engine) as statements:
            assert _get(app, client, items_env.admin, roadmap_id).status_code == 200
        counts.append(len(statements))

    # None, one item with no link, and seven with seven links between them.
    assert len(set(counts)) == 1, counts


def test_a_save_between_the_reads_is_not_half_seen(
    app: FastAPI, client: TestClient, items_env: ItemsFixture, worker_database: str
) -> None:
    """The revision and the items come from one read-only snapshot, whatever commits meanwhile."""
    saved: list[uuid.UUID] = []
    modes: list[tuple[str, str]] = []

    def save(connection: Connection) -> None:
        modes.append(transaction_mode(connection))
        with harness.admin_session(worker_database) as session:
            with seeding.roadmap_change_set(
                session, items_env.alpha, items_env.active, "save", kind="save"
            ):
                saved.append(
                    seeding.roadmap_item(session, items_env.alpha, items_env.active, "later", 2).id
                )
            session.commit()

    with before_first(app.state.engine, "roadmap_items", save):
        during = _get(app, client, items_env.viewer, items_env.active)
    after = _get(app, client, items_env.viewer, items_env.active)

    assert len(saved) == 1
    assert modes == [("repeatable read", "on")]
    assert (during.json()["revision"], len(during.json()["items"])) == (2, 7)
    assert (after.json()["revision"], len(after.json()["items"])) == (3, 8)


def test_the_snapshot_does_not_outlive_its_request(
    app: FastAPI,
    client: TestClient,
    app_engine: Engine,
    items_env: ItemsFixture,
) -> None:
    """The next transaction on the same pooled connection reads and writes as usual."""
    assert _get(app, client, items_env.viewer, items_env.active).status_code == 200

    with app_engine.connect() as connection:
        assert transaction_mode(connection) == ("read committed", "off")


def test_every_active_roadmap_s_items_are_read_as_its_own_read_gives_them(
    app: FastAPI, client: TestClient, items_env: ItemsFixture, worker_database: str
) -> None:
    alpha = items_env.alpha
    with harness.admin_session(worker_database) as session:
        # First by slug and made last; published, then changed on its shared draft.
        published = seeding.roadmap(session, alpha, "above", published=True).id
        with seeding.roadmap_change_set(session, alpha, published, "add", kind="save"):
            seeding.roadmap_item(session, alpha, published, "next", 1)
            removed = seeding.roadmap_item(session, alpha, published, "now", 1)
        with seeding.roadmap_change_set(session, alpha, published, "remove", kind="save"):
            session.delete(session.get_one(RoadmapItem, removed.id))
        scratch = seeding.scratch(alpha, items_env.active, items_env.admin)
        edit = {"title": {"base": "later 1", "value": "Private edit"}}
        scratch.payload = {
            "roadmap": {},
            "items": [{"itemId": str(items_env.items["later", 1]), "fields": edit}],
        }
        session.add(scratch)
        session.commit()

    response = _get_all(app, client, items_env.viewer)

    assert response.status_code == 200, response.text
    # The retired roadmap, the removed item and the other tenant's are in none of these.
    assert response.json() == {
        "roadmaps": [
            {"id": str(roadmap_id)} | _get(app, client, items_env.viewer, roadmap_id).json()
            for roadmap_id in (published, items_env.active, items_env.empty)
        ]
    }
    assert [len(each["items"]) for each in response.json()["roadmaps"]] == [1, 7, 0]
    assert "Private edit" not in response.text
    # An admin and the retired roadmap's lead could open it, and the admin holds the edit.
    for person_id in (items_env.admin, items_env.lead):
        assert _get_all(app, client, person_id).json() == response.json()


def test_the_read_of_every_item_is_compressed_for_who_accepts_it(
    app: FastAPI, client: TestClient, items_env: ItemsFixture
) -> None:
    def read(accept_encoding: str) -> httpx2.Response:
        return _get_all(app, client, items_env.viewer, accept_encoding=accept_encoding)

    compressed = [read(sent) for sent in ("gzip, deflate, br, zstd", "br;q=1.0,\tGZip;q=0.5")]
    plain = [read(sent) for sent in ("identity", "br", "identity, gzip;q=0", "gzip;\tq=0.0, br")]

    assert [each.headers.get("content-encoding") for each in compressed] == ["gzip", "gzip"]
    assert not [each for each in plain if "content-encoding" in each.headers]
    for response in (*compressed, *plain):
        assert response.json() == compressed[0].json()
        assert response.headers["vary"] == "Accept-Encoding"
        for name, value in RESPONSE_HEADERS.items():
            assert response.headers.get(name) == value


def test_a_save_as_every_item_is_read_is_not_half_seen(
    app: FastAPI, client: TestClient, items_env: ItemsFixture, worker_database: str
) -> None:
    def save(connection: Connection) -> None:
        assert transaction_mode(connection) == ("repeatable read", "on")
        with harness.admin_session(worker_database) as session:
            with seeding.roadmap_change_set(
                session, items_env.alpha, items_env.active, "save", kind="save"
            ):
                seeding.roadmap_item(session, items_env.alpha, items_env.active, "later", 2)
            session.commit()

    with before_first(app.state.engine, "roadmap_items", save) as triggered_by:
        during = _get_all(app, client, items_env.viewer)
    after = _get_all(app, client, items_env.viewer)

    assert len(triggered_by) == 1
    read = [
        [(each["revision"], len(each["items"])) for each in response.json()["roadmaps"]]
        for response in (during, after)
    ]
    assert read == [[(2, 7), (1, 0)], [(3, 8), (1, 0)]]


def test_three_thousand_items_take_no_more_queries_and_under_a_megabyte(
    app: FastAPI, client: TestClient, worker_database: str
) -> None:
    """S5 and S7, over items whose text compresses about as well as real items' does; S6 first."""
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        viewer = seeding.person(session, "Viewer")[0].id
        with seeding.access_change_set(session, alpha, "members"):
            role = seeding.shipped_roles(session, alpha)[ShippedRoleKey.VIEWER]
            seeding.membership(session, alpha, viewer, role.id)
        session.commit()
    with statements_run(app.state.engine) as for_none:
        none = _get_all(app, client, viewer)
    assert (none.status_code, none.json()) == (200, {"roadmaps": []})
    assert none.headers.get("content-encoding") == "gzip"
    _add_three_thousand_items(worker_database, alpha)

    with statements_run(app.state.engine) as for_all:
        response = _get_all(app, client, viewer)

    assert len(for_all) == len(for_none)
    listed = response.json()["roadmaps"]
    assert (len(listed), sum(len(each["items"]) for each in listed)) == (100, 3000)
    sent, whole = int(response.headers["content-length"]), len(response.content)
    assert whole > 3_000_000
    # Repeated text would shrink far more and prove nothing.
    assert sent / whole > 0.2
    assert sent < 1_000_000


@pytest.mark.parametrize(
    ("callers", "building"),
    [
        pytest.param(["viewer"] * (MAX_TENANT_ITEMS_HELD_EACH + 1), 3, id="one person's share"),
        pytest.param([*["viewer", "lead", "admin"] * 2, "other_lead"], 4, id="everyone's places"),
    ],
)
def test_a_read_of_every_item_past_the_places_is_refused_and_holds_up_no_other_route(  # noqa: PLR0913, PLR0917
    app: FastAPI,
    client: TestClient,
    items_env: ItemsFixture,
    monkeypatch: pytest.MonkeyPatch,
    callers: list[str],
    building: int,
) -> None:
    """All but one are answered, `MAX_TENANT_ITEMS_READS` at a time; the last is refused at once."""
    entered = threading.Semaphore(0)
    release = threading.Event()

    def held(_service: RoadmapsService, _tenant: TenantContext) -> dict[uuid.UUID, RoadmapItems]:
        entered.release()
        assert release.wait(timeout=10)
        return {}

    def named_principal(request: Request) -> AuthenticatedPrincipal:
        return make_principal(getattr(items_env, request.headers["X-Test-Person"]))

    def read(path: str, person: str) -> httpx2.Response:
        return client.get(f"/api/v1/tenants/alpha/{path}", headers={"X-Test-Person": person})

    app.dependency_overrides[get_current_principal] = named_principal
    monkeypatch.setattr(RoadmapsService, "list_tenant_items", held)
    monkeypatch.setattr(roadmaps, "MAX_TENANT_ITEMS_HELD", 6)
    with ThreadPoolExecutor(len(callers)) as pool:
        reads = [pool.submit(read, "items", person) for person in callers]
        try:
            assert all(entered.acquire(timeout=10) for _ in range(building))
            refused = wait(reads, timeout=10, return_when=FIRST_COMPLETED).done
            other = read(f"roadmaps/{items_env.active}/items", "viewer")
            one_more = entered.acquire(timeout=0.2)
        finally:
            release.set()

    assert other.status_code == 200
    assert not one_more
    assert [each.result().json()["code"] for each in refused] == ["service.unavailable"]
    assert sorted(each.result().status_code for each in reads) == [
        *[200] * (len(callers) - 1),
        503,
    ]
    # Every place is given back.
    assert read("items", "viewer").status_code == 200


def test_a_member_whose_access_ends_as_they_wait_their_turn_reads_nothing(
    app: FastAPI,
    client: TestClient,
    items_env: ItemsFixture,
    worker_database: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    read = RoadmapsService.list_tenant_items

    def read_after_removal(
        service: RoadmapsService, tenant: TenantContext
    ) -> dict[uuid.UUID, RoadmapItems]:
        with harness.admin_session(worker_database) as session:
            with seeding.access_change_set(session, items_env.alpha, "remove"):
                session.execute(
                    update(Membership)
                    .where(Membership.person_id == items_env.viewer)
                    .values(ended_at=datetime.now(UTC))
                )
            session.commit()
        return read(service, tenant)

    monkeypatch.setattr(RoadmapsService, "list_tenant_items", read_after_removal)

    response = _get_all(app, client, items_env.viewer)

    assert (response.status_code, response.json()) == (404, NOT_FOUND)


def _add_three_thousand_items(worker_database: str, tenant_id: uuid.UUID) -> None:
    """Thirty items on each of a hundred roadmaps, each with a tag and an organisation.

    Their text is pairs of words that follow each other in the seeded tenants' own items,
    in each language.
    """
    texts = [
        text
        for tenant in TENANT_ROADMAPS.values()
        for roadmap in tenant.roadmaps
        for item in roadmap.items
        for text in (item.title, item.description, item.expected_outcome, item.details)
        if text is not None
    ]
    # An outline's hyphens are levels, which only a whole outline keeps in order.
    english = [word for text in texts for word in text.en.split() if word.strip("-")]
    welsh = [word for text in texts for word in (text.cy or "").split() if word.strip("-")]
    draw = random.Random(318)  # noqa: S311 - test text, the same on every run

    def words(language: list[str], pairs: int) -> str:
        starts = draw.choices(range(len(language) - 1), k=pairs)
        return " ".join(f"{language[start]} {language[start + 1]}" for start in starts)

    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, tenant_id, "lists"):
            tags = [
                seeding.tag(session, tenant_id, f"Tag {number}", name_cy=f"Tag Cymraeg {number}").id
                for number in range(40)
            ]
            organisations = [
                seeding.organisation(session, tenant_id, f"O{number}").id for number in range(12)
            ]
        for number in range(100):
            roadmap_id = seeding.roadmap(session, tenant_id, f"roadmap-{number}").id
            items = [
                {
                    "tenant_id": tenant_id,
                    "roadmap_id": roadmap_id,
                    "id": uuid.uuid7(),
                    "placement": ROADMAP_ITEM_PLACEMENTS[index % len(ROADMAP_ITEM_PLACEMENTS)],
                    "position": index + 1,
                    "title_en": words(english, 3),
                    "title_cy": words(welsh, 3),
                    "description_en": words(english, 9),
                    "description_cy": words(welsh, 9),
                    "expected_outcome_en": words(english, 6),
                    "expected_outcome_cy": words(welsh, 6),
                    "details_en": words(english, 9),
                    "details_cy": words(welsh, 9),
                }
                for index in range(30)
            ]
            links = [
                {"tenant_id": tenant_id, "roadmap_id": roadmap_id, "item_id": item["id"]}
                for item in items
            ]
            # In bulk, over the factories, which write a row at a time.
            with seeding.roadmap_change_set(
                session, tenant_id, roadmap_id, f"items:{number}", kind="save"
            ):
                session.execute(insert(RoadmapItem), items)
                session.execute(
                    insert(ItemTag), [link | {"tag_id": draw.choice(tags)} for link in links]
                )
                session.execute(
                    insert(ItemOrganisation),
                    [link | {"organisation_id": draw.choice(organisations)} for link in links],
                )
        session.commit()
