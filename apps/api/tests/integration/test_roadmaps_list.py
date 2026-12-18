"""STY-116 S4, STY-137 S1, STY-183 S5/S6, STY-222 S1: `GET /api/v1/tenants/{tenantSlug}/roadmaps`.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected: the body is the settled wire contract, ordered by slug, holding
neither retired roadmaps nor another tenant's, each with its latest saved snapshot,
active publication and draft-vs-published status (STY-222, STY-184 D2-D3), what the
caller may do to it (STY-137 S1) and whether the caller holds their own private scratch
on it, read from one read-only snapshot (STY-183 S5, D7). Which members and non-members
reach the route is `test_authorisation.py`'s matrix and cross-tenant sweep (S4/S5/S6); an
unknown tenant, which neither sweeps, has one wiring check here.
"""

import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, Engine, delete, select
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import Permission, ShippedRoleKey
from roadmaps_api.models import ChangeSet, Publication, RoadmapScratch, Snapshot
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import (
    RESPONSE_HEADERS,
    ROW_LOCK,
    app_as,
    before_first,
    statements_run,
    transaction_mode,
)
from tools.seed.factories import (
    PublicationInput,
    RoadmapInput,
    create_publication,
    create_roadmap,
)


@dataclass(frozen=True)
class ListFixture:
    tenant_a: uuid.UUID
    member_a: uuid.UUID
    admin: uuid.UUID
    lead: uuid.UUID
    other_lead: uuid.UUID
    unassigned_lead: uuid.UUID
    editor: uuid.UUID
    family_a: uuid.UUID
    category_a: uuid.UUID
    full_roadmap: uuid.UUID
    full_snapshot_1: uuid.UUID
    full_published_at: datetime
    bare_roadmap: uuid.UUID
    bare_snapshot_1: uuid.UUID
    retired_roadmap: uuid.UUID


def _snapshot_at(session: Session, roadmap_id: uuid.UUID, revision: int) -> uuid.UUID:
    return session.scalars(
        select(Snapshot.id)
        .join(ChangeSet, ChangeSet.id == Snapshot.change_set_id)
        .where(
            ChangeSet.scope == "roadmap",
            ChangeSet.scope_id == roadmap_id,
            ChangeSet.revision == revision,
        )
    ).one()


def _iso_utc(moment: datetime) -> str:
    return moment.isoformat().replace("+00:00", "Z")


@pytest.fixture
def list_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> ListFixture:
    with harness.admin_session(worker_database) as session:
        tenant_a = seeding.tenant(session, "alpha").id
        tenant_b = seeding.tenant(session, "beta").id
        member_a, admin, lead, other_lead, unassigned_lead, editor = (
            seeding.person(session, name)[0].id
            for name in ("Member A", "Admin", "Lead", "Other Lead", "Unassigned Lead", "Editor")
        )
        with seeding.access_change_set(session, tenant_a, "roles-a"):
            roles = seeding.shipped_roles(session, tenant_a)
            # May edit what they are assigned to, but publish nothing.
            no_publish = seeding.role(session, tenant_a, "Editor", Permission.ROADMAPS_EDIT)
            for person_id, role_id in (
                (member_a, roles[ShippedRoleKey.VIEWER].id),
                (admin, roles[ShippedRoleKey.ADMIN].id),
                (lead, roles[ShippedRoleKey.PRODUCT_LEAD].id),
                (other_lead, roles[ShippedRoleKey.PRODUCT_LEAD].id),
                (unassigned_lead, roles[ShippedRoleKey.PRODUCT_LEAD].id),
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
        full_pub = seeding.publish(session, tenant_a, full_roadmap, "publish-full")
        full_snapshot_1 = _snapshot_at(session, full_roadmap, 1)
        full_published_at = full_pub.published_at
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
        bare_snapshot_1 = _snapshot_at(session, bare_roadmap, 1)
        retired = seeding.roadmap(session, tenant_a, "aaa-retired")
        retired_roadmap = retired.id
        with seeding.roadmap_change_set(
            session, tenant_a, retired_roadmap, "retire", kind="retire"
        ):
            retired.retired_at = SEED_TIME
        # Another tenant's roadmap, sorting first, must never leak.
        seeding.roadmap(session, tenant_b, "aaa-other-tenant")
        with seeding.access_change_set(session, tenant_a, "assign"):
            for person_id in (lead, editor):
                seeding.roadmap_assignment(session, tenant_a, full_roadmap, person_id)
            seeding.roadmap_assignment(session, tenant_a, bare_roadmap, other_lead)
            # Assigned to the retired roadmap too, which is still not listed.
            seeding.roadmap_assignment(session, tenant_a, retired_roadmap, lead)
        session.commit()
    return ListFixture(
        tenant_a=tenant_a,
        member_a=member_a,
        admin=admin,
        lead=lead,
        other_lead=other_lead,
        unassigned_lead=unassigned_lead,
        editor=editor,
        family_a=family_a,
        category_a=category_a,
        full_roadmap=full_roadmap,
        full_snapshot_1=full_snapshot_1,
        full_published_at=full_published_at,
        bare_roadmap=bare_roadmap,
        bare_snapshot_1=bare_snapshot_1,
        retired_roadmap=retired_roadmap,
    )


def test_a_member_lists_the_tenant_s_active_roadmaps_in_the_wire_contract(
    database_url: str, list_env: ListFixture
) -> None:
    with TestClient(app_as(database_url, list_env.member_a)) as client:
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
                "latestSnapshot": {"id": str(list_env.bare_snapshot_1), "revision": 1},
                "publication": None,
                "hasUnpublishedChanges": False,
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
                "hasScratch": False,
            },
            {
                "id": str(list_env.full_roadmap),
                "slug": "nhs-wales-app",
                "shortName": "NHS Wales App",
                "title": {"en": "NHS Wales App roadmap", "cy": "Map ffordd Ap GIG Cymru"},
                "latestSnapshot": {"id": str(list_env.full_snapshot_1), "revision": 1},
                "publication": {
                    "snapshotId": str(list_env.full_snapshot_1),
                    "revision": 1,
                    "publishedAt": _iso_utc(list_env.full_published_at),
                },
                "hasUnpublishedChanges": False,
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
                "revision": 2,
                "canEdit": False,
                "canPublish": False,
                "hasScratch": False,
            },
        ]
    }


def test_every_active_member_reads_accurate_draft_vs_published_status_across_all_four_states(
    database_url: str, list_env: ListFixture, worker_database: str
) -> None:
    """STY-222 S1, STY-184 D2-D3: all four states exposed identically to every tenant member."""
    with harness.admin_session(worker_database) as session:
        # State 3: published, then shared draft saved after publishing.
        draft_ahead = seeding.roadmap(session, list_env.tenant_a, "draft-ahead", published=True).id
        draft_ahead_s1 = _snapshot_at(session, draft_ahead, 1)
        draft_ahead_at = session.scalars(
            select(Publication.published_at).where(
                Publication.roadmap_id == draft_ahead, Publication.ended_at.is_(None)
            )
        ).one()
        seeding.save(session, list_env.tenant_a, draft_ahead, "after-publish")
        draft_ahead_s2 = _snapshot_at(session, draft_ahead, 3)

        # State 4: published pinning an earlier snapshot (S1 pinned at rev 3 while S2 is rev 2).
        pinned_earlier = seeding.roadmap(session, list_env.tenant_a, "pinned-earlier").id
        pinned_earlier_s1 = _snapshot_at(session, pinned_earlier, 1)
        seeding.save(session, list_env.tenant_a, pinned_earlier, "before-pin")
        pinned_earlier_s2 = _snapshot_at(session, pinned_earlier, 2)
        pinned_earlier_at = SEED_TIME + timedelta(hours=2)
        with seeding.roadmap_change_set(
            session, list_env.tenant_a, pinned_earlier, "pin-s1", kind="publish"
        ) as pin_cs:
            create_publication(
                session,
                PublicationInput(
                    tenant_id=list_env.tenant_a,
                    roadmap_id=pinned_earlier,
                    snapshot_id=pinned_earlier_s1,
                    published_by_change_set_id=pin_cs,
                    published_at=pinned_earlier_at,
                ),
            )
        session.commit()

    expected_by_slug = {
        "data-platform": {
            "revision": 1,
            "latestSnapshot": {"id": str(list_env.bare_snapshot_1), "revision": 1},
            "publication": None,
            "hasUnpublishedChanges": False,
        },
        "nhs-wales-app": {
            "revision": 2,
            "latestSnapshot": {"id": str(list_env.full_snapshot_1), "revision": 1},
            "publication": {
                "snapshotId": str(list_env.full_snapshot_1),
                "revision": 1,
                "publishedAt": _iso_utc(list_env.full_published_at),
            },
            "hasUnpublishedChanges": False,
        },
        "draft-ahead": {
            "revision": 3,
            "latestSnapshot": {"id": str(draft_ahead_s2), "revision": 3},
            "publication": {
                "snapshotId": str(draft_ahead_s1),
                "revision": 1,
                "publishedAt": _iso_utc(draft_ahead_at),
            },
            "hasUnpublishedChanges": True,
        },
        "pinned-earlier": {
            "revision": 3,
            "latestSnapshot": {"id": str(pinned_earlier_s2), "revision": 2},
            "publication": {
                "snapshotId": str(pinned_earlier_s1),
                "revision": 1,
                "publishedAt": _iso_utc(pinned_earlier_at),
            },
            "hasUnpublishedChanges": True,
        },
    }

    for person_id in (
        list_env.admin,
        list_env.lead,
        list_env.unassigned_lead,
        list_env.member_a,
    ):
        with TestClient(app_as(database_url, person_id)) as client:
            response = client.get("/api/v1/tenants/alpha/roadmaps")
        assert response.status_code == 200, response.text
        roadmaps = response.json()["roadmaps"]
        assert all("published" not in r for r in roadmaps)
        assert {
            r["slug"]: {
                "revision": r["revision"],
                "latestSnapshot": r["latestSnapshot"],
                "publication": r["publication"],
                "hasUnpublishedChanges": r["hasUnpublishedChanges"],
            }
            for r in roadmaps
        } == expected_by_slug


def test_an_unknown_tenant_answers_not_found(database_url: str, list_env: ListFixture) -> None:
    with TestClient(app_as(database_url, list_env.member_a)) as client:
        unknown = client.get("/api/v1/tenants/no-such-tenant/roadmaps")

    assert (unknown.status_code, unknown.json()["code"]) == (404, "request.not_found")


@pytest.mark.parametrize(
    ("caller", "full", "bare", "assignment_reads"),
    [
        ("admin", (True, True), (True, True), 0),
        ("lead", (True, True), (False, False), 1),
        ("editor", (True, False), (False, False), 1),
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
    """S1: from one read of the caller's edit rights.

    Which callers have them is `test_edit_rights.py`'s.
    """
    app = app_as(database_url, getattr(list_env, caller))

    with TestClient(app) as client, statements_run(app.state.engine) as statements:
        response = client.get("/api/v1/tenants/alpha/roadmaps")

    assert response.status_code == 200, response.text
    assert {
        roadmap["slug"]: (roadmap["canEdit"], roadmap["canPublish"])
        for roadmap in response.json()["roadmaps"]
    } == {"nhs-wales-app": full, "data-platform": bare}
    assert sum("roadmap_assignments" in each for each in statements) == assignment_reads


def test_each_roadmap_reports_only_the_callers_own_editable_scratch_presence(
    database_url: str, list_env: ListFixture, worker_database: str
) -> None:
    """STY-183 S5/D7: owner-only, `canEdit`-gated, bounded to one query, retired stays hidden."""
    # Person A (`lead`, assigned to `full_roadmap` only) holds a scratch on `full_roadmap`,
    # an orphaned scratch on unassigned `bare_roadmap` (proves `can_edit` gating when
    # `roadmap_ids()` runs) and a scratch on `retired_roadmap` (stays unlisted).
    # Person B (`other_lead`, assigned to `bare_roadmap`) holds a scratch on `bare_roadmap`.
    # Viewer (`member_a`) holds an orphaned scratch row; must still see no scratches.
    with harness.admin_session(worker_database) as session:
        session.add_all(
            [
                seeding.scratch(list_env.tenant_a, list_env.full_roadmap, list_env.lead),
                seeding.scratch(list_env.tenant_a, list_env.bare_roadmap, list_env.lead),
                seeding.scratch(list_env.tenant_a, list_env.retired_roadmap, list_env.lead),
                seeding.scratch(list_env.tenant_a, list_env.bare_roadmap, list_env.other_lead),
                seeding.scratch(list_env.tenant_a, list_env.full_roadmap, list_env.member_a),
            ]
        )
        session.commit()

    def read_presence(person_id: uuid.UUID) -> tuple[dict[str, bool], int]:
        app = app_as(database_url, person_id)
        with TestClient(app) as client, statements_run(app.state.engine) as statements:
            response = client.get("/api/v1/tenants/alpha/roadmaps")
        assert response.status_code == 200, response.text
        presence = {r["slug"]: r["hasScratch"] for r in response.json()["roadmaps"]}
        scratch_reads = sum("roadmap_scratches" in stmt for stmt in statements)
        return presence, scratch_reads

    assert read_presence(list_env.lead) == ({"nhs-wales-app": True, "data-platform": False}, 1)
    assert read_presence(list_env.other_lead) == (
        {"nhs-wales-app": False, "data-platform": True},
        1,
    )
    # Tenant Admin sees neither Person A's nor Person B's scratch.
    assert read_presence(list_env.admin) == ({"nhs-wales-app": False, "data-platform": False}, 1)
    # Once Admin creates their own scratch on `bare_roadmap`, Admin sees only their own.
    with harness.admin_session(worker_database) as session:
        session.add(seeding.scratch(list_env.tenant_a, list_env.bare_roadmap, list_env.admin))
        session.commit()
    assert read_presence(list_env.admin) == ({"nhs-wales-app": False, "data-platform": True}, 1)
    # Viewer and unassigned Product Lead see no scratches and run zero scratch queries.
    assert read_presence(list_env.member_a) == (
        {"nhs-wales-app": False, "data-platform": False},
        0,
    )
    assert read_presence(list_env.unassigned_lead) == (
        {"nhs-wales-app": False, "data-platform": False},
        0,
    )


def test_list_roadmaps_reads_editability_and_scratch_presence_in_one_read_only_snapshot(
    database_url: str,
    engine: Engine,
    sessions: sessionmaker[Session],
    list_env: ListFixture,
    worker_database: str,
) -> None:
    """STY-183 D7/S6: `begin_one_snapshot` (`REPEATABLE READ READ ONLY`), no locks, clean pool."""
    with harness.admin_session(worker_database) as session:
        session.add(seeding.scratch(list_env.tenant_a, list_env.full_roadmap, list_env.lead))
        session.commit()

    app = app_as(database_url, list_env.lead)
    app.state.engine.dispose()
    app.state.engine = engine
    app.state.sessions = sessions

    modes: list[tuple[str, str]] = []
    mutated: list[bool] = []

    def mutate_between_reads(connection: Connection) -> None:
        modes.append(transaction_mode(connection))
        with harness.admin_session(worker_database) as session:
            seeding.save(session, list_env.tenant_a, list_env.full_roadmap, "concurrent-save")
            seeding.unassign(session, list_env.tenant_a, list_env.lead, "concurrent-unassign")
            session.execute(
                delete(RoadmapScratch).where(
                    RoadmapScratch.tenant_id == list_env.tenant_a,
                    RoadmapScratch.roadmap_id == list_env.full_roadmap,
                    RoadmapScratch.person_id == list_env.lead,
                )
            )
            session.commit()
        mutated.append(True)

    with TestClient(app) as client:
        with (
            statements_run(engine) as statements,
            before_first(engine, "FROM roadmap_scratches", mutate_between_reads),
        ):
            during = client.get("/api/v1/tenants/alpha/roadmaps")
        after = client.get("/api/v1/tenants/alpha/roadmaps")

    assert mutated == [True]
    assert modes == [("repeatable read", "on")]
    assert not [stmt for stmt in statements if ROW_LOCK.search(stmt)]
    during_full = next(r for r in during.json()["roadmaps"] if r["slug"] == "nhs-wales-app")
    after_full = next(r for r in after.json()["roadmaps"] if r["slug"] == "nhs-wales-app")
    assert (
        during_full["revision"],
        during_full["latestSnapshot"]["revision"],
        during_full["publication"]["revision"],
        during_full["hasUnpublishedChanges"],
        during_full["canEdit"],
        during_full["hasScratch"],
    ) == (
        2,
        1,
        1,
        False,
        True,
        True,
    )
    assert (
        after_full["revision"],
        after_full["latestSnapshot"]["revision"],
        after_full["publication"]["revision"],
        after_full["hasUnpublishedChanges"],
        after_full["canEdit"],
        after_full["hasScratch"],
    ) == (
        3,
        3,
        1,
        True,
        False,
        False,
    )
    with engine.connect() as connection:
        assert transaction_mode(connection) == ("read committed", "off")
