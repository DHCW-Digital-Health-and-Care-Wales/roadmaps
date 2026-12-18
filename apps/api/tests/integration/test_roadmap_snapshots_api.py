"""STY-223 S2/S4/S5 (`STY-184` D4, D5, D7, D8, D9, D10): `GET …/roadmaps/{roadmapId}/snapshots`.

Through the real FastAPI app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected. Which roles reach the route, that it writes nothing, and cross-tenant
slug sweeps are `test_authorisation.py`'s; here we prove the exact wire contract, author
attribution without leaking emails or raw `actor_ref`, retired-roadmap visibility checked
before any snapshot query, both keyset pagination modes (including S5's >10 published
versions, republishing November after December without duplicates, unpublishing and
cross-mode agreement with `GET …/roadmaps`), `begin_one_snapshot` single-snapshot
consistency, and strict query parameter validation.
"""

import hashlib
import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any, Final

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Connection, Engine, select, text
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.app import create_app
from roadmaps_api.authz import ShippedRoleKey, get_current_principal
from roadmaps_api.models import ChangeSet, Roadmap, Snapshot
from tests import harness, seeding
from tests.seeding import SEED_TIME, TEST_SEED
from tests.support import (
    PLANTED,
    RESPONSE_HEADERS,
    ROW_LOCK,
    before_first,
    iso_utc,
    make_principal,
    make_settings,
    statements_run,
    transaction_mode,
)
from tools.seed.factories import (
    ChangeSetRequest,
    RoadmapInput,
    create_roadmap,
    person_roadmap_change_set,
)

NOT_FOUND: Final = {
    "detail": "Nothing is found at this path.",
    "code": "request.not_found",
    "params": {},
}
JOB_ACTOR_REF: Final = "platform-job-exec-771"
OPEN_INTERNAL: Final = text(
    "SELECT change_set_id, revision FROM public.open_roadmap_change_set_internal("
    " :tenant_id, :roadmap_id, :kind, :actor_kind, :actor_person_id, :actor_ref,"
    " :idempotency_key, :request_hash, :note, NULL)"
)
SIGN_OFF_INTERNAL: Final = text(
    "SELECT public.sign_off_roadmap_change_set_internal(:tenant_id, :change_set_id)"
)


def _internal_save(  # noqa: PLR0913 - test helper for non-person / unseen-person actors
    session: Session,
    tenant_id: uuid.UUID,
    roadmap_id: uuid.UUID,
    key: str,
    *,
    actor_kind: str,
    actor_person_id: uuid.UUID | None = None,
    actor_ref: str | None = None,
    note: str | None = None,
) -> uuid.UUID:
    opened = session.execute(
        OPEN_INTERNAL,
        {
            "tenant_id": tenant_id,
            "roadmap_id": roadmap_id,
            "kind": "save",
            "actor_kind": actor_kind,
            "actor_person_id": actor_person_id,
            "actor_ref": actor_ref,
            "idempotency_key": key,
            "request_hash": hashlib.sha256(key.encode()).digest(),
            "note": note,
        },
    ).one()
    session.get_one(Roadmap, roadmap_id).title_en = f"Title {key}"
    session.flush()
    session.execute(
        SIGN_OFF_INTERNAL, {"tenant_id": tenant_id, "change_set_id": opened.change_set_id}
    )
    return session.scalars(
        select(Snapshot.id).where(Snapshot.change_set_id == opened.change_set_id)
    ).one()


def _snapshot_created_at(session: Session, snapshot_id: uuid.UUID) -> datetime:
    return session.scalars(select(Snapshot.created_at).where(Snapshot.id == snapshot_id)).one()


@dataclass(frozen=True)
class SnapshotsApiFixture:
    alpha: uuid.UUID
    beta: uuid.UUID
    admin: uuid.UUID
    lead: uuid.UUID
    other_lead: uuid.UUID
    viewer: uuid.UUID
    multi_ab: uuid.UUID
    active: uuid.UUID
    unpublished: uuid.UUID
    retired: uuid.UUID
    other_tenant_roadmap: uuid.UUID
    expected_active: list[dict[str, Any]]
    member_emails: tuple[str, ...]


@pytest.fixture
def env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> SnapshotsApiFixture:
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        people = [
            seeding.person(session, name)
            for name in (
                "Admin Person",
                "Assigned Lead",
                "Unassigned Lead",
                "Viewer Person",
                "Former Lead",
                "Multi Tenant",
                "Beta Only Author",
            )
        ]
        admin, lead, other_lead, viewer, former_lead, multi_ab, beta_only = (
            p.id for p, _ident in people
        )
        member_emails = tuple(ident.email for _p, ident in people)

        with seeding.access_change_set(session, alpha, "members-a"):
            roles_a = seeding.shipped_roles(session, alpha)
            for person_id, role_key in (
                (admin, ShippedRoleKey.ADMIN),
                (lead, ShippedRoleKey.PRODUCT_LEAD),
                (other_lead, ShippedRoleKey.PRODUCT_LEAD),
                (viewer, ShippedRoleKey.VIEWER),
                (multi_ab, ShippedRoleKey.ADMIN),
            ):
                seeding.membership(session, alpha, person_id, roles_a[role_key].id)
            seeding.membership(
                session,
                alpha,
                former_lead,
                roles_a[ShippedRoleKey.PRODUCT_LEAD].id,
                ended_at=SEED_TIME + timedelta(hours=1),
            )
        with seeding.access_change_set(session, beta, "members-b"):
            roles_b = seeding.shipped_roles(session, beta)
            seeding.membership(session, beta, multi_ab, roles_b[ShippedRoleKey.VIEWER].id)
            seeding.membership(session, beta, beta_only, roles_b[ShippedRoleKey.ADMIN].id)

        # Active roadmap with every author kind, notes, publications and draft-ahead state.
        active = uuid.uuid7()
        with person_roadmap_change_set(
            session,
            alpha,
            lead,
            active,
            ChangeSetRequest.seeded(TEST_SEED, "create-active", note="Created roadmap"),
            kind="create",
        ):
            create_roadmap(
                session,
                RoadmapInput(
                    tenant_id=alpha,
                    roadmap_id=active,
                    short_name="Active",
                    slug="active",
                    title_en="Active roadmap",
                    created_at=SEED_TIME,
                ),
            )
        s1 = seeding.snapshot_at(session, active, 1)

        pub1_at = SEED_TIME + timedelta(days=1)
        seeding.publish_snapshot(session, alpha, active, s1, "pub-active-1", published_at=pub1_at)

        with person_roadmap_change_set(
            session,
            alpha,
            former_lead,
            active,
            ChangeSetRequest.seeded(TEST_SEED, "save-former", note="Former lead save"),
            kind="save",
        ):
            session.get_one(Roadmap, active).title_en = "Former lead title"
            session.flush()
        s2 = seeding.snapshot_at(session, active, 3)

        s3 = _internal_save(
            session,
            alpha,
            active,
            "save-unseen",
            actor_kind="person",
            actor_person_id=beta_only,
            note=None,
        )
        s4 = _internal_save(
            session,
            alpha,
            active,
            "save-job",
            actor_kind="platform_job",
            actor_ref=JOB_ACTOR_REF,
            note="Automated migration note",
        )
        pub2_at = SEED_TIME + timedelta(days=2)
        seeding.publish_snapshot(session, alpha, active, s4, "pub-active-2", published_at=pub2_at)

        with seeding.roadmap_change_set(
            session, alpha, active, "save-system", kind="save", note=None
        ):
            session.get_one(Roadmap, active).title_en = "Latest draft title"
            session.flush()
        s5 = seeding.snapshot_at(session, active, 7)

        unpublished = seeding.roadmap(session, alpha, "never-published").id
        retired = seeding.roadmap(session, alpha, "retired-rm", published=True).id
        seeding.retire(session, alpha, retired, "retire-rm")
        other_tenant_roadmap = seeding.roadmap(session, beta, "beta-rm", published=True).id

        with seeding.access_change_set(session, alpha, "assignments-a"):
            seeding.roadmap_assignment(session, alpha, active, lead)
            seeding.roadmap_assignment(session, alpha, retired, lead)

        expected_active = [
            {
                "id": str(s5),
                "revision": 7,
                "kind": "save",
                "createdAt": iso_utc(_snapshot_created_at(session, s5)),
                "author": {"kind": "system", "displayName": None},
                "note": None,
                "lastPublishedAt": None,
                "isPublished": False,
                "isLatestDraft": True,
            },
            {
                "id": str(s4),
                "revision": 5,
                "kind": "save",
                "createdAt": iso_utc(_snapshot_created_at(session, s4)),
                "author": {"kind": "platform_job", "displayName": None},
                "note": "Automated migration note",
                "lastPublishedAt": iso_utc(pub2_at),
                "isPublished": True,
                "isLatestDraft": False,
            },
            {
                "id": str(s3),
                "revision": 4,
                "kind": "save",
                "createdAt": iso_utc(_snapshot_created_at(session, s3)),
                "author": {"kind": "person", "displayName": None},
                "note": None,
                "lastPublishedAt": None,
                "isPublished": False,
                "isLatestDraft": False,
            },
            {
                "id": str(s2),
                "revision": 3,
                "kind": "save",
                "createdAt": iso_utc(_snapshot_created_at(session, s2)),
                "author": {"kind": "person", "displayName": "Former Lead"},
                "note": "Former lead save",
                "lastPublishedAt": None,
                "isPublished": False,
                "isLatestDraft": False,
            },
            {
                "id": str(s1),
                "revision": 1,
                "kind": "create",
                "createdAt": iso_utc(_snapshot_created_at(session, s1)),
                "author": {"kind": "person", "displayName": "Assigned Lead"},
                "note": "Created roadmap",
                "lastPublishedAt": iso_utc(pub1_at),
                "isPublished": False,
                "isLatestDraft": False,
            },
        ]
        session.commit()

    return SnapshotsApiFixture(
        alpha=alpha,
        beta=beta,
        admin=admin,
        lead=lead,
        other_lead=other_lead,
        viewer=viewer,
        multi_ab=multi_ab,
        active=active,
        unpublished=unpublished,
        retired=retired,
        other_tenant_roadmap=other_tenant_roadmap,
        expected_active=expected_active,
        member_emails=member_emails,
    )


@pytest.fixture
def app(database_url: str) -> FastAPI:
    return create_app(make_settings(database_url))


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


def _get(
    app: FastAPI,
    client: TestClient,
    person_id: uuid.UUID,
    roadmap_id: uuid.UUID,
    *,
    query: str = "",
) -> httpx2.Response:
    principal = make_principal(person_id)
    app.dependency_overrides[get_current_principal] = lambda: principal
    suffix = f"?{query}" if query else ""
    return client.get(f"/api/v1/tenants/alpha/roadmaps/{roadmap_id}/snapshots{suffix}")


def test_every_member_lists_snapshots_in_wire_contract_without_leaking_emails_or_actor_ref(
    app: FastAPI, client: TestClient, env: SnapshotsApiFixture
) -> None:
    """STY-223 S2 (`STY-184` D4, D5, D8, D9): exact wire shape, headers, no emails or actor_ref."""
    for caller in (env.admin, env.lead, env.other_lead, env.viewer):
        with statements_run(app.state.engine) as statements:
            response = _get(app, client, caller, env.active)
        assert response.status_code == 200, response.text
        for name, value in RESPONSE_HEADERS.items():
            assert response.headers.get(name) == value
        assert not [name for name in response.headers if name.startswith("access-control-")]
        assert response.json() == {"snapshots": env.expected_active, "nextBeforeRevision": None}
        # Never leaks member emails, raw `actor_ref`, `personId`, or touches `identities`.
        for email in env.member_emails:
            assert email not in response.text
        assert JOB_ACTOR_REF not in response.text
        assert "personId" not in response.text
        assert not [stmt for stmt in statements if "identities" in stmt]
        assert not [stmt for stmt in statements if ROW_LOCK.search(stmt)]

    # Page 2+ keeps `isLatestDraft` and `isPublished` accurate from roadmap-level state.
    page_1 = _get(app, client, env.viewer, env.active, query="limit=2")
    assert page_1.status_code == 200
    assert page_1.json() == {"snapshots": env.expected_active[:2], "nextBeforeRevision": 5}
    page_2 = _get(app, client, env.viewer, env.active, query="limit=2&beforeRevision=5")
    assert page_2.status_code == 200
    assert page_2.json() == {"snapshots": env.expected_active[2:4], "nextBeforeRevision": 3}
    page_3 = _get(app, client, env.viewer, env.active, query="limit=2&beforeRevision=3")
    assert page_3.status_code == 200
    assert page_3.json() == {"snapshots": env.expected_active[4:], "nextBeforeRevision": None}


@pytest.mark.parametrize("query", ["", "publishedOnly=true"])
@pytest.mark.parametrize(
    ("caller", "roadmap", "expected"),
    [
        ("admin", "retired", 200),
        ("lead", "retired", 200),
        ("other_lead", "retired", 404),
        ("viewer", "retired", 404),
        ("admin", "other_tenant_roadmap", 404),
        ("multi_ab", "other_tenant_roadmap", 404),
        ("admin", "unknown", 404),
    ],
)
def test_retired_unknown_and_other_tenant_visibility_checked_before_snapshot_lookup(  # noqa: PLR0913, PLR0917
    app: FastAPI,
    client: TestClient,
    env: SnapshotsApiFixture,
    caller: str,
    roadmap: str,
    expected: int,
    query: str,
) -> None:
    """STY-223 S2 (`STY-184` D4): retired visibility runs before any snapshot list query."""
    roadmap_id = uuid.uuid7() if roadmap == "unknown" else getattr(env, roadmap)

    with statements_run(app.state.engine) as statements:
        response = _get(app, client, getattr(env, caller), roadmap_id, query=query)

    assert response.status_code == expected, response.text
    if expected == 404:
        assert response.json() == NOT_FOUND
        # Must not run `RoadmapSnapshotsRepository.list_snapshots` when refused (`STY-184` D4).
        assert not [stmt for stmt in statements if "latest_publications" in stmt]
    else:
        body = response.json()
        assert body["nextBeforeRevision"] is None
        if query == "publishedOnly=true":
            # Retired roadmap had one ended publication of rev 1; `isPublished` is False.
            assert len(body["snapshots"]) == 1
            assert body["snapshots"][0]["revision"] == 1
            assert body["snapshots"][0]["isPublished"] is False
            assert body["snapshots"][0]["isLatestDraft"] is False
            assert body["snapshots"][0]["lastPublishedAt"] is not None
        else:
            # Includes the `'retire'` snapshot as latest draft and rev 1 with `lastPublishedAt`.
            assert [s["kind"] for s in body["snapshots"]] == ["retire", "import"]
            assert body["snapshots"][0]["isLatestDraft"] is True
            assert body["snapshots"][0]["isPublished"] is False


@dataclass(frozen=True)
class PublishedHistoryFixture:
    roadmap_id: uuid.UUID
    november: uuid.UUID
    december: uuid.UUID
    nov_repub_at: datetime
    expected_desc: tuple[tuple[uuid.UUID, int, datetime, int], ...]
    interim_ids: frozenset[uuid.UUID]


def _seed_twelve_published_versions(
    worker_database: str, tenant_id: uuid.UUID
) -> PublishedHistoryFixture:
    """Seeds 12 published versions + interim saves, republishing November after December."""
    with harness.admin_session(worker_database) as session:
        roadmap_id = seeding.roadmap(session, tenant_id, "monthly").id
        published_order: list[tuple[uuid.UUID, int, datetime, int]] = []
        interim_ids: set[uuid.UUID] = set()

        november = seeding.snapshot_at(session, roadmap_id, 1)
        seeding.publish_snapshot(
            session, tenant_id, roadmap_id, november, "pub-nov-first", published_at=SEED_TIME
        )

        for idx in range(2, 13):
            seeding.save(session, tenant_id, roadmap_id, f"interim-save-{idx}")
            interim_rev = _latest_revision(session, roadmap_id)
            interim_ids.add(seeding.snapshot_at(session, roadmap_id, interim_rev))

            seeding.save(session, tenant_id, roadmap_id, f"release-{idx}")
            snap_rev = _latest_revision(session, roadmap_id)
            snap_id = seeding.snapshot_at(session, roadmap_id, snap_rev)
            at = SEED_TIME + timedelta(days=idx)
            pub = seeding.publish_snapshot(
                session, tenant_id, roadmap_id, snap_id, f"pub-release-{idx}", published_at=at
            )
            pub_rev = session.scalars(
                select(ChangeSet.revision).where(ChangeSet.id == pub.published_by_change_set_id)
            ).one()
            published_order.append((snap_id, snap_rev, at, pub_rev))

        december = published_order[-1][0]
        nov_repub_at = SEED_TIME + timedelta(days=40)
        nov_pub = seeding.publish_snapshot(
            session, tenant_id, roadmap_id, november, "pub-nov-republish", published_at=nov_repub_at
        )
        nov_pub_rev = session.scalars(
            select(ChangeSet.revision).where(ChangeSet.id == nov_pub.published_by_change_set_id)
        ).one()
        published_order.append((november, 1, nov_repub_at, nov_pub_rev))
        session.commit()

    return PublishedHistoryFixture(
        roadmap_id=roadmap_id,
        november=november,
        december=december,
        nov_repub_at=nov_repub_at,
        expected_desc=tuple(reversed(published_order)),
        interim_ids=frozenset(interim_ids),
    )


def _latest_revision(session: Session, roadmap_id: uuid.UUID) -> int:
    return session.scalars(
        select(ChangeSet.revision)
        .where(ChangeSet.scope == "roadmap", ChangeSet.scope_id == roadmap_id)
        .order_by(ChangeSet.revision.desc())
        .limit(1)
    ).one()


def test_published_only_pages_distinct_versions_republishes_without_duplicates_and_agrees(
    app: FastAPI, client: TestClient, env: SnapshotsApiFixture, worker_database: str
) -> None:
    """STY-223 S5 (`STY-184` D9, D10): >10 published versions, republish, unpublish, agreement."""
    empty = _get(app, client, env.viewer, env.unpublished, query="publishedOnly=true&limit=10")
    assert (empty.status_code, empty.json()) == (
        200,
        {"snapshots": [], "nextBeforeRevision": None},
    )

    seeded = _seed_twelve_published_versions(worker_database, env.alpha)
    expected_desc = seeded.expected_desc
    assert (expected_desc[0][0], expected_desc[1][0]) == (seeded.november, seeded.december)

    # Page 1 (`publishedOnly=true&limit=10`): 10 distinct versions, November before December.
    p1 = _get(app, client, env.viewer, seeded.roadmap_id, query="publishedOnly=true&limit=10")
    assert p1.status_code == 200, p1.text
    p1_body = p1.json()
    assert len(p1_body["snapshots"]) == 10
    assert [s["id"] for s in p1_body["snapshots"]] == [str(e[0]) for e in expected_desc[:10]]
    assert [s["revision"] for s in p1_body["snapshots"]] == [e[1] for e in expected_desc[:10]]
    assert [s["lastPublishedAt"] for s in p1_body["snapshots"]] == [
        iso_utc(e[2]) for e in expected_desc[:10]
    ]
    assert [s["isPublished"] for s in p1_body["snapshots"]] == [True, *([False] * 9)]
    assert [s["isLatestDraft"] for s in p1_body["snapshots"]] == [False, True, *([False] * 8)]
    assert p1_body["nextBeforeRevision"] == expected_desc[9][3]
    assert p1_body["nextBeforeRevision"] != expected_desc[9][1]

    # Page 2: remaining 2 distinct versions, zero duplicates, zero never-published saves.
    p2 = _get(
        app,
        client,
        env.viewer,
        seeded.roadmap_id,
        query=f"publishedOnly=true&limit=10&beforeRevision={p1_body['nextBeforeRevision']}",
    )
    assert p2.status_code == 200, p2.text
    p2_body = p2.json()
    assert len(p2_body["snapshots"]) == 2
    assert p2_body["nextBeforeRevision"] is None
    assert [s["id"] for s in p2_body["snapshots"]] == [str(e[0]) for e in expected_desc[10:]]
    assert all(
        s["isPublished"] is False and s["isLatestDraft"] is False for s in p2_body["snapshots"]
    )

    all_pub = [*p1_body["snapshots"], *p2_body["snapshots"]]
    assert len({s["id"] for s in all_pub}) == 12
    assert {s["id"] for s in all_pub}.isdisjoint({str(i) for i in seeded.interim_ids})

    # Agreement with `publishedOnly=false` and `GET …/roadmaps` (`RoadmapResponse`).
    all_list = _get(app, client, env.viewer, seeded.roadmap_id, query="limit=100").json()[
        "snapshots"
    ]
    all_by_id = {s["id"]: s for s in all_list}
    for pub_item in all_pub:
        assert all_by_id[pub_item["id"]] == pub_item
    for interim_id in seeded.interim_ids:
        assert all_by_id[str(interim_id)]["lastPublishedAt"] is None
        assert all_by_id[str(interim_id)]["isPublished"] is False

    roadmaps_res = client.get("/api/v1/tenants/alpha/roadmaps")
    assert roadmaps_res.status_code == 200
    rm = next(r for r in roadmaps_res.json()["roadmaps"] if r["id"] == str(seeded.roadmap_id))
    assert rm["latestSnapshot"]["id"] == str(seeded.december)
    assert rm["publication"] == {
        "snapshotId": str(seeded.november),
        "revision": 1,
        "publishedAt": iso_utc(seeded.nov_repub_at),
    }

    # Unpublish clears `isPublished` while preserving all 12 versions and `lastPublishedAt`.
    with harness.admin_session(worker_database) as session:
        seeding.unpublish(
            session,
            env.alpha,
            seeded.roadmap_id,
            "unpub-monthly",
            ended_at=SEED_TIME + timedelta(days=41),
        )
        session.commit()

    u1 = _get(
        app, client, env.viewer, seeded.roadmap_id, query="publishedOnly=true&limit=10"
    ).json()
    u2 = _get(
        app,
        client,
        env.viewer,
        seeded.roadmap_id,
        query=f"publishedOnly=true&limit=10&beforeRevision={u1['nextBeforeRevision']}",
    ).json()
    after_unpub = [*u1["snapshots"], *u2["snapshots"]]
    assert [s["id"] for s in after_unpub] == [s["id"] for s in all_pub]
    assert [s["revision"] for s in after_unpub] == [s["revision"] for s in all_pub]
    assert [s["lastPublishedAt"] for s in after_unpub] == [s["lastPublishedAt"] for s in all_pub]
    assert all(s["isPublished"] is False for s in after_unpub)
    assert (u1["nextBeforeRevision"], u2["nextBeforeRevision"]) == (
        p1_body["nextBeforeRevision"],
        None,
    )


def test_is_latest_draft_stays_accurate_when_latest_draft_lands_on_page_2_of_published_only(
    app: FastAPI, client: TestClient, env: SnapshotsApiFixture, worker_database: str
) -> None:
    """`isLatestDraft` comes from roadmap-level latest snapshot, not page-1 position."""
    with harness.admin_session(worker_database) as session:
        roadmap_id = seeding.roadmap(session, env.alpha, "page2-latest").id
        s1 = seeding.snapshot_at(session, roadmap_id, 1)
        seeding.save(session, env.alpha, roadmap_id, "s2")
        s2 = seeding.snapshot_at(session, roadmap_id, 2)
        # Publish S2 (latest draft) first, then S1 second so S2 lands on page 2 with limit=1.
        seeding.publish_snapshot(
            session,
            env.alpha,
            roadmap_id,
            s2,
            "pub-s2",
            published_at=SEED_TIME + timedelta(hours=1),
        )
        seeding.publish_snapshot(
            session,
            env.alpha,
            roadmap_id,
            s1,
            "pub-s1",
            published_at=SEED_TIME + timedelta(hours=2),
        )
        session.commit()

    p1 = _get(app, client, env.viewer, roadmap_id, query="publishedOnly=true&limit=1").json()
    assert len(p1["snapshots"]) == 1
    assert (
        p1["snapshots"][0]["id"],
        p1["snapshots"][0]["isPublished"],
        p1["snapshots"][0]["isLatestDraft"],
    ) == (
        str(s1),
        True,
        False,
    )
    p2 = _get(
        app,
        client,
        env.viewer,
        roadmap_id,
        query=f"publishedOnly=true&limit=1&beforeRevision={p1['nextBeforeRevision']}",
    ).json()
    assert len(p2["snapshots"]) == 1
    assert (
        p2["snapshots"][0]["id"],
        p2["snapshots"][0]["isPublished"],
        p2["snapshots"][0]["isLatestDraft"],
    ) == (
        str(s2),
        False,
        True,
    )
    assert p2["nextBeforeRevision"] is None


def test_list_snapshots_reads_markers_and_rows_from_one_read_only_snapshot(
    database_url: str,
    engine: Engine,
    sessions: sessionmaker[Session],
    env: SnapshotsApiFixture,
    worker_database: str,
) -> None:
    """`STY-184` D4: `begin_one_snapshot` (`REPEATABLE READ READ ONLY`), no locks, clean pool."""
    app = create_app(make_settings(database_url))
    app.state.engine.dispose()
    app.state.engine = engine
    app.state.sessions = sessions

    modes: list[tuple[str, str]] = []
    mutated: list[bool] = []

    def save_and_publish_between_reads(connection: Connection) -> None:
        modes.append(transaction_mode(connection))
        with harness.admin_session(worker_database) as session:
            seeding.save(session, env.alpha, env.active, "concurrent-save")
            seeding.publish(session, env.alpha, env.active, "concurrent-publish")
            session.commit()
        mutated.append(True)

    with TestClient(app) as test_client:
        with (
            statements_run(engine) as statements,
            before_first(engine, "latest_publications", save_and_publish_between_reads),
        ):
            during = _get(app, test_client, env.viewer, env.active)
        after = _get(app, test_client, env.viewer, env.active)

    assert mutated == [True]
    assert modes == [("repeatable read", "on")]
    assert not [stmt for stmt in statements if ROW_LOCK.search(stmt)]
    # Pre-commit snapshot: still 5 rows with original markers, no half-seen save/publish.
    assert during.status_code == 200
    assert during.json() == {"snapshots": env.expected_active, "nextBeforeRevision": None}
    # Post-commit snapshot: 6 rows, new rev 8 is both latest draft and actively published.
    assert after.status_code == 200
    after_snaps = after.json()["snapshots"]
    assert len(after_snaps) == 6
    assert (
        after_snaps[0]["revision"],
        after_snaps[0]["isPublished"],
        after_snaps[0]["isLatestDraft"],
    ) == (8, True, True)
    assert all(not s["isPublished"] and not s["isLatestDraft"] for s in after_snaps[1:])
    # Pooled connection returns to default read-write READ COMMITTED.
    with engine.connect() as connection:
        assert transaction_mode(connection) == ("read committed", "off")


@pytest.mark.parametrize(
    ("query", "expected_error_type"),
    [
        ("limit=0", "greater_than_equal"),
        ("limit=-1", "greater_than_equal"),
        ("limit=101", "less_than_equal"),
        ("limit=abc", "int_parsing"),
        ("limit=1.5", "int_parsing"),
        ("beforeRevision=0", "greater_than_equal"),
        ("beforeRevision=-5", "greater_than_equal"),
        (f"beforeRevision={2**53}", "less_than_equal"),
        ("beforeRevision=notanint", "int_parsing"),
        ("publishedOnly=maybe", "bool_parsing"),
        ("before_revision=5", "extra_forbidden"),
        ("published_only=true", "extra_forbidden"),
        (f"unexpectedKey={PLANTED}", "extra_forbidden"),
    ],
)
def test_strict_query_validation_refuses_out_of_bounds_snake_case_and_unknown_params(
    app: FastAPI,
    client: TestClient,
    env: SnapshotsApiFixture,
    query: str,
    expected_error_type: str,
) -> None:
    """`STY-184` D4, D9: strict `ApiRequestModel` `Query()` bounds and `extra_forbidden`."""
    response = _get(app, client, env.viewer, env.active, query=query)

    assert response.status_code == 422, response.text
    body = response.json()
    assert body["code"] == "request.invalid"
    assert any(err["type"] == expected_error_type for err in body["params"]["errors"]), body
    assert PLANTED not in response.text
    assert "unexpectedKey" not in response.text


@pytest.mark.parametrize(
    ("query", "expected_count"),
    [
        ("limit=1", 1),
        ("limit=100", 5),
        ("beforeRevision=1", 0),
        (f"beforeRevision={2**53 - 1}", 5),
        ("publishedOnly=false", 5),
        ("publishedOnly=true", 2),
    ],
)
def test_valid_query_boundary_values_are_accepted(
    app: FastAPI,
    client: TestClient,
    env: SnapshotsApiFixture,
    query: str,
    expected_count: int,
) -> None:
    response = _get(app, client, env.viewer, env.active, query=query)

    assert response.status_code == 200, response.text
    assert len(response.json()["snapshots"]) == expected_count
