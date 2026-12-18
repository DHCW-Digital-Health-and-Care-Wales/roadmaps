"""STY-223 S2/S4/S5 (`STY-184` D4, D5, D7, D8, D9, D10): `GET …/roadmaps/{roadmapId}/snapshots`.

Through the real FastAPI app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected. Role matrix, read-only GET sweep and cross-tenant slug sweeps live in
`test_authorisation.py`; full author attribution (ended/unseen person under `people` RLS)
and S5's 12-version deduplicating cursor live at the repository seam in
`test_roadmap_snapshots_repository.py`. Here we prove the HTTP wire contract and headers,
non-disclosure of emails and raw `actor_ref`, retired-roadmap visibility checked before any
snapshot query, `isPublished`/`isLatestDraft` markers across pages (including unpublishing
and agreement with `GET …/roadmaps`), `begin_one_snapshot` single-snapshot consistency, and
strict query parameter validation.
"""

import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Final, LiteralString

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Connection, Engine, select
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.app import create_app
from roadmaps_api.authz import ShippedRoleKey, get_current_principal
from roadmaps_api.models import Category, ChangeSet, Family, Organisation, Roadmap, Snapshot, Tag
from tests import harness, seeding
from tests.seeding import SEED_TIME, TEST_SEED
from tests.support import (
    PLANTED,
    RESPONSE_HEADERS,
    ROW_LOCK,
    Lines,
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
                "Multi Tenant",
            )
        ]
        admin, lead, other_lead, viewer, multi_ab = (p.id for p, _ident in people)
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
        with seeding.access_change_set(session, beta, "members-b"):
            roles_b = seeding.shipped_roles(session, beta)
            seeding.membership(session, beta, multi_ab, roles_b[ShippedRoleKey.VIEWER].id)

        # Active roadmap covering person/platform_job/system wire shapes, notes, and draft-ahead.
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

        s2, rev2 = seeding.save_as(
            session,
            alpha,
            active,
            "save-job",
            actor_kind="platform_job",
            actor_ref=JOB_ACTOR_REF,
            note="Automated migration note",
        )
        assert rev2 == 3
        pub2_at = SEED_TIME + timedelta(days=2)
        seeding.publish_snapshot(session, alpha, active, s2, "pub-active-2", published_at=pub2_at)

        s3, rev3 = seeding.save(session, alpha, active, "save-system")
        assert rev3 == 5

        unpublished = seeding.roadmap(session, alpha, "never-published").id
        retired = seeding.roadmap(session, alpha, "retired-rm", published=True).id
        seeding.retire(session, alpha, retired, "retire-rm")
        other_tenant_roadmap = seeding.roadmap(session, beta, "beta-rm", published=True).id

        with seeding.access_change_set(session, alpha, "assignments-a"):
            seeding.roadmap_assignment(session, alpha, active, lead)
            seeding.roadmap_assignment(session, alpha, retired, lead)

        expected_active = [
            {
                "id": str(s3),
                "revision": 5,
                "kind": "save",
                "createdAt": iso_utc(seeding.snapshot_created_at(session, s3)),
                "author": {"kind": "system", "displayName": None},
                "note": None,
                "lastPublishedAt": None,
                "isPublished": False,
                "isLatestDraft": True,
            },
            {
                "id": str(s2),
                "revision": 3,
                "kind": "save",
                "createdAt": iso_utc(seeding.snapshot_created_at(session, s2)),
                "author": {"kind": "platform_job", "displayName": None},
                "note": "Automated migration note",
                "lastPublishedAt": iso_utc(pub2_at),
                "isPublished": True,
                "isLatestDraft": False,
            },
            {
                "id": str(s1),
                "revision": 1,
                "kind": "create",
                "createdAt": iso_utc(seeding.snapshot_created_at(session, s1)),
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


def _get_snapshot(
    app: FastAPI,
    client: TestClient,
    person_id: uuid.UUID,
    roadmap_id: uuid.UUID,
    snapshot_id: uuid.UUID,
) -> httpx2.Response:
    principal = make_principal(person_id)
    app.dependency_overrides[get_current_principal] = lambda: principal
    return client.get(f"/api/v1/tenants/alpha/roadmaps/{roadmap_id}/snapshots/{snapshot_id}")


def _snapshot_metadata_fields(detail: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in detail.items() if k not in {"roadmap", "items"}}


def _assert_detail_metadata_agrees(
    app: FastAPI,
    client: TestClient,
    caller: uuid.UUID,
    roadmap_id: uuid.UUID,
    expected_items: list[dict[str, Any]],
) -> None:
    for list_item in expected_items:
        detail = _get_snapshot(app, client, caller, roadmap_id, uuid.UUID(list_item["id"]))
        assert detail.status_code == 200, detail.text
        assert _snapshot_metadata_fields(detail.json()) == list_item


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
    assert page_1.json() == {"snapshots": env.expected_active[:2], "nextBeforeRevision": 3}
    page_2 = _get(app, client, env.viewer, env.active, query="limit=2&beforeRevision=3")
    assert page_2.status_code == 200
    assert page_2.json() == {"snapshots": env.expected_active[2:], "nextBeforeRevision": None}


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


def test_published_only_markers_unpublish_and_roadmaps_agreement(
    app: FastAPI, client: TestClient, env: SnapshotsApiFixture, worker_database: str
) -> None:
    """STY-223 S5 (`STY-184` D9, D10): HTTP markers across pages, unpublish, and RoadmapResponse."""
    empty = _get(app, client, env.viewer, env.unpublished, query="publishedOnly=true&limit=10")
    assert (empty.status_code, empty.json()) == (
        200,
        {"snapshots": [], "nextBeforeRevision": None},
    )

    with harness.admin_session(worker_database) as session:
        roadmap_id = seeding.roadmap(session, env.alpha, "published-markers").id
        november = seeding.snapshot_at(session, roadmap_id, 1)
        seeding.publish_snapshot(
            session, env.alpha, roadmap_id, november, "pub-nov-1", published_at=SEED_TIME
        )
        interim, _ = seeding.save(session, env.alpha, roadmap_id, "interim")
        december, dec_rev = seeding.save(session, env.alpha, roadmap_id, "december")
        dec_at = SEED_TIME + timedelta(days=1)
        seeding.publish_snapshot(
            session, env.alpha, roadmap_id, december, "pub-dec", published_at=dec_at
        )
        nov_repub_at = SEED_TIME + timedelta(days=2)
        nov_repub = seeding.publish_snapshot(
            session, env.alpha, roadmap_id, november, "pub-nov-2", published_at=nov_repub_at
        )
        nov_repub_rev = session.scalars(
            select(ChangeSet.revision).where(ChangeSet.id == nov_repub.published_by_change_set_id)
        ).one()
        session.commit()

    # Page 1: republished November is active publication; page 2: December is latest draft.
    p1 = _get(app, client, env.viewer, roadmap_id, query="publishedOnly=true&limit=1")
    assert p1.status_code == 200, p1.text
    p1_body = p1.json()
    assert len(p1_body["snapshots"]) == 1
    p1_item = p1_body["snapshots"][0]
    assert (
        p1_item["id"],
        p1_item["revision"],
        p1_item["lastPublishedAt"],
        p1_item["isPublished"],
        p1_item["isLatestDraft"],
    ) == (str(november), 1, iso_utc(nov_repub_at), True, False)
    assert p1_body["nextBeforeRevision"] == nov_repub_rev
    assert nov_repub_rev != 1

    p2 = _get(
        app,
        client,
        env.viewer,
        roadmap_id,
        query=f"publishedOnly=true&limit=1&beforeRevision={p1_body['nextBeforeRevision']}",
    )
    assert p2.status_code == 200, p2.text
    p2_body = p2.json()
    assert len(p2_body["snapshots"]) == 1
    p2_item = p2_body["snapshots"][0]
    assert (
        p2_item["id"],
        p2_item["revision"],
        p2_item["lastPublishedAt"],
        p2_item["isPublished"],
        p2_item["isLatestDraft"],
        p2_body["nextBeforeRevision"],
    ) == (str(december), dec_rev, iso_utc(dec_at), False, True, None)

    # Agreement with `publishedOnly=false` and `GET …/roadmaps` (`RoadmapResponse`).
    all_items = _get(app, client, env.viewer, roadmap_id, query="limit=10").json()["snapshots"]
    all_by_id = {item["id"]: item for item in all_items}
    assert (all_by_id[str(november)], all_by_id[str(december)]) == (p1_item, p2_item)
    assert (all_by_id[str(interim)]["lastPublishedAt"], all_by_id[str(interim)]["isPublished"]) == (
        None,
        False,
    )

    roadmaps_res = client.get("/api/v1/tenants/alpha/roadmaps")
    assert roadmaps_res.status_code == 200
    rm = next(r for r in roadmaps_res.json()["roadmaps"] if r["id"] == str(roadmap_id))
    assert rm["latestSnapshot"] == {"id": str(december), "revision": dec_rev}
    assert rm["publication"] == {
        "snapshotId": str(november),
        "revision": 1,
        "publishedAt": iso_utc(nov_repub_at),
    }

    # Unpublish clears `isPublished` while keeping distinct versions, `lastPublishedAt`, and order.
    with harness.admin_session(worker_database) as session:
        seeding.unpublish(
            session,
            env.alpha,
            roadmap_id,
            "unpub-markers",
            ended_at=SEED_TIME + timedelta(days=3),
        )
        session.commit()

    after_unpub = _get(app, client, env.viewer, roadmap_id, query="publishedOnly=true&limit=10")
    assert after_unpub.status_code == 200
    after_items = after_unpub.json()["snapshots"]
    assert [item["id"] for item in after_items] == [str(november), str(december)]
    assert [item["lastPublishedAt"] for item in after_items] == [
        iso_utc(nov_repub_at),
        iso_utc(dec_at),
    ]
    assert [item["isPublished"] for item in after_items] == [False, False]
    assert [item["isLatestDraft"] for item in after_items] == [False, True]

    # STY-184 S5: single-snapshot read agrees with both list modes after unpublish too.
    _assert_detail_metadata_agrees(
        app, client, env.viewer, roadmap_id, [*after_items, all_by_id[str(interim)]]
    )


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
    # Pre-commit snapshot: still 3 rows with original markers, no half-seen save/publish.
    assert during.status_code == 200
    assert during.json() == {"snapshots": env.expected_active, "nextBeforeRevision": None}
    # Post-commit snapshot: 4 rows, new rev 6 is both latest draft and actively published.
    assert after.status_code == 200
    after_snaps = after.json()["snapshots"]
    assert len(after_snaps) == 4
    assert (
        after_snaps[0]["revision"],
        after_snaps[0]["isPublished"],
        after_snaps[0]["isLatestDraft"],
    ) == (6, True, True)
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
        ("limit=100", 3),
        ("beforeRevision=1", 0),
        (f"beforeRevision={2**53 - 1}", 3),
        ("publishedOnly=false", 3),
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


@dataclass(frozen=True)
class _PreviewSeed:
    roadmap_id: uuid.UUID
    s1: uuid.UUID
    s2: uuid.UUID
    s3: uuid.UUID
    expected_s2: dict[str, Any]


def _seed_preview_roadmap(worker_database: str, env: SnapshotsApiFixture) -> _PreviewSeed:
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.alpha, "preview-lists-1"):
            digital = seeding.family(session, env.alpha, "Digital", name_cy="Digidol")
            community = seeding.category(session, env.alpha, "Community", position=2)
            tags = {
                name: seeding.tag(session, env.alpha, name, name_cy=f"{name} cy")
                for name in ("zeta", "Éclair", "Ehealth", "e-health", "Alpha", "Legacy")
            }
            orgs = {
                code: seeding.organisation(session, env.alpha, code, national=code == "z9")
                for code in ("b2", "B1", "a3", "z9", "old")
            }
            digital_id, community_id = digital.id, community.id
            tag_ids = {name: row.id for name, row in tags.items()}
            org_ids = {code: row.id for code, row in orgs.items()}

        roadmap_id = uuid.uuid7()
        with person_roadmap_change_set(
            session,
            env.alpha,
            env.lead,
            roadmap_id,
            ChangeSetRequest.seeded(TEST_SEED, "preview-create", note="Initial preview"),
            kind="create",
        ):
            create_roadmap(
                session,
                RoadmapInput(
                    tenant_id=env.alpha,
                    roadmap_id=roadmap_id,
                    short_name="NHS App",
                    slug="nhs-app",
                    title_en="NHS App",
                    family_id=digital_id,
                    category_id=community_id,
                    created_at=SEED_TIME,
                ),
            )
        s1 = seeding.snapshot_at(session, roadmap_id, 1)

        with person_roadmap_change_set(
            session,
            env.alpha,
            env.lead,
            roadmap_id,
            ChangeSetRequest.seeded(TEST_SEED, "preview-save", note="Filled items"),
            kind="save",
        ):
            rm = session.get_one(Roadmap, roadmap_id)
            rm.title_cy = "Ap GIG"
            rm.status_label_en, rm.status_label_cy = "Live", "Byw"
            rm.product_lead = "A Product Lead"
            rm.last_updated = date(2026, 11, 1)
            rm.vision_en = "A vision"
            rm.service_description_en, rm.service_description_cy = "A service", "Gwasanaeth"
            session.flush()
            later_1 = seeding.roadmap_item(session, env.alpha, roadmap_id, "later", 1).id
            now_2 = seeding.roadmap_item(
                session, env.alpha, roadmap_id, "now", 2, details_en="Outline\n- Nested"
            ).id
            now_1 = seeding.roadmap_item(
                session,
                env.alpha,
                roadmap_id,
                "now",
                1,
                title_cy="Nawr 1",
                description_en="Described",
                expected_outcome_en="Outcome",
                expected_outcome_cy="Canlyniad",
                phase_en="Beta",
                tag_ids=[tag_ids[n] for n in ("zeta", "Éclair", "Ehealth", "e-health", "Alpha")],
                organisation_ids=[org_ids[c] for c in ("b2", "B1", "a3", "z9")],
            ).id
            recent_1 = seeding.roadmap_item(
                session,
                env.alpha,
                roadmap_id,
                "recently-delivered",
                1,
                tag_ids=[tag_ids["Legacy"]],
                organisation_ids=[org_ids["old"]],
            ).id
        s2 = seeding.snapshot_at(session, roadmap_id, 2)
        pub_at = SEED_TIME + timedelta(days=1)
        seeding.publish_snapshot(
            session, env.alpha, roadmap_id, s2, "preview-pub", published_at=pub_at
        )

        s3, rev3 = seeding.save_as(
            session,
            env.alpha,
            roadmap_id,
            "preview-latest",
            actor_kind="platform_job",
            actor_ref=JOB_ACTOR_REF,
            note="Draft ahead",
        )
        assert rev3 == 4

        # Live renames and retirements after snapshot capture must appear on preview (D6).
        with seeding.lists_change_set(session, env.alpha, "preview-lists-2"):
            session.get_one(Family, digital_id).name_en = "Digital services"
            cat_row = session.get_one(Category, community_id)
            cat_row.name_en = "Community care"
            cat_row.retired_at = SEED_TIME
            session.get_one(Tag, tag_ids["zeta"]).name_cy = "Zeta newydd"
            session.get_one(Tag, tag_ids["Legacy"]).retired_at = SEED_TIME
            session.get_one(Organisation, org_ids["a3"]).name_en = "A3 renamed"
            session.get_one(Organisation, org_ids["old"]).retired_at = SEED_TIME
            session.flush()

        s2_created = iso_utc(seeding.snapshot_created_at(session, s2))
        session.commit()

    def _org(code: str, *, name: str | None = None, national: bool = False) -> dict[str, Any]:
        return {
            "id": str(org_ids[code]),
            "code": code,
            "shortName": f"{code} short",
            "name": {"en": name or f"{code} organisation", "cy": None},
            "national": national,
        }

    expected_s2 = {
        "id": str(s2),
        "revision": 2,
        "kind": "save",
        "createdAt": s2_created,
        "author": {"kind": "person", "displayName": "Assigned Lead"},
        "note": "Filled items",
        "lastPublishedAt": iso_utc(pub_at),
        "isPublished": True,
        "isLatestDraft": False,
        "roadmap": {
            "shortName": "NHS App",
            "slug": "nhs-app",
            "title": {"en": "NHS App", "cy": "Ap GIG"},
            "family": {
                "id": str(digital_id),
                "name": {"en": "Digital services", "cy": "Digidol"},
                "colour": "#12a3c9",
            },
            "category": {
                "id": str(community_id),
                "name": {"en": "Community care", "cy": None},
            },
            "statusLabel": {"en": "Live", "cy": "Byw"},
            "productLead": "A Product Lead",
            "lastUpdated": "2026-11-01",
            "vision": {"en": "A vision", "cy": None},
            "serviceDescription": {"en": "A service", "cy": "Gwasanaeth"},
        },
        "items": [
            {
                "id": str(recent_1),
                "placement": "recently-delivered",
                "position": 1,
                "title": {"en": "recently-delivered 1", "cy": None},
                "description": None,
                "expectedOutcome": None,
                "phase": None,
                "details": None,
                "tags": [
                    {"id": str(tag_ids["Legacy"]), "name": {"en": "Legacy", "cy": "Legacy cy"}}
                ],
                "organisations": [_org("old")],
            },
            {
                "id": str(now_1),
                "placement": "now",
                "position": 1,
                "title": {"en": "now 1", "cy": "Nawr 1"},
                "description": {"en": "Described", "cy": None},
                "expectedOutcome": {"en": "Outcome", "cy": "Canlyniad"},
                "phase": {"en": "Beta", "cy": None},
                "details": None,
                "tags": [
                    {"id": str(tag_ids["Alpha"]), "name": {"en": "Alpha", "cy": "Alpha cy"}},
                    {
                        "id": str(tag_ids["e-health"]),
                        "name": {"en": "e-health", "cy": "e-health cy"},
                    },
                    {"id": str(tag_ids["Ehealth"]), "name": {"en": "Ehealth", "cy": "Ehealth cy"}},
                    {"id": str(tag_ids["zeta"]), "name": {"en": "zeta", "cy": "Zeta newydd"}},
                    {"id": str(tag_ids["Éclair"]), "name": {"en": "Éclair", "cy": "Éclair cy"}},
                ],
                "organisations": [
                    _org("z9", national=True),
                    _org("B1"),
                    _org("a3", name="A3 renamed"),
                    _org("b2"),
                ],
            },
            {
                "id": str(now_2),
                "placement": "now",
                "position": 2,
                "title": {"en": "now 2", "cy": None},
                "description": None,
                "expectedOutcome": None,
                "phase": None,
                "details": {"en": "Outline\n- Nested", "cy": None},
                "tags": [],
                "organisations": [],
            },
            {
                "id": str(later_1),
                "placement": "later",
                "position": 1,
                "title": {"en": "later 1", "cy": None},
                "description": None,
                "expectedOutcome": None,
                "phase": None,
                "details": None,
                "tags": [],
                "organisations": [],
            },
        ],
    }
    return _PreviewSeed(roadmap_id=roadmap_id, s1=s1, s2=s2, s3=s3, expected_s2=expected_s2)


def test_every_member_reads_single_snapshot_with_resolved_current_lists_and_ordered_items(
    app: FastAPI,
    client: TestClient,
    env: SnapshotsApiFixture,
    worker_database: str,
) -> None:
    """STY-184 S3/S5 (D5, D6, D8, D9): exact detail contract, live/retired lists, page order."""
    seeded = _seed_preview_roadmap(worker_database, env)

    for caller in (env.admin, env.lead, env.other_lead, env.viewer):
        with statements_run(app.state.engine) as statements:
            res = _get_snapshot(app, client, caller, seeded.roadmap_id, seeded.s2)
        assert res.status_code == 200, res.text
        for name, value in RESPONSE_HEADERS.items():
            assert res.headers.get(name) == value
        assert not [name for name in res.headers if name.startswith("access-control-")]
        assert res.json() == seeded.expected_s2
        for email in env.member_emails:
            assert email not in res.text
        assert JOB_ACTOR_REF not in res.text
        assert "personId" not in res.text
        assert "retired" not in res.text.lower()
        assert not [stmt for stmt in statements if "identities" in stmt]
        assert not [stmt for stmt in statements if ROW_LOCK.search(stmt)]

    # Agreement with `GET …/snapshots` across published, latest-draft and earlier snapshots (S5).
    list_all = {
        item["id"]: item
        for item in _get(app, client, env.viewer, seeded.roadmap_id).json()["snapshots"]
    }
    list_pub = {
        item["id"]: item
        for item in _get(
            app, client, env.viewer, seeded.roadmap_id, query="publishedOnly=true"
        ).json()["snapshots"]
    }
    for snap_id in (seeded.s1, seeded.s2, seeded.s3):
        detail_res = _get_snapshot(app, client, env.viewer, seeded.roadmap_id, snap_id)
        assert detail_res.status_code == 200, detail_res.text
        assert JOB_ACTOR_REF not in detail_res.text
        meta = _snapshot_metadata_fields(detail_res.json())
        assert meta == list_all[str(snap_id)]
        if str(snap_id) in list_pub:
            assert meta == list_pub[str(snap_id)]


def test_single_snapshot_checks_retired_visibility_before_lookup_and_isolates_foreign_snapshots(
    app: FastAPI,
    client: TestClient,
    env: SnapshotsApiFixture,
    worker_database: str,
) -> None:
    """STY-184 S3 (D4): retired visibility runs pre-lookup; foreign/lists snapshots answer 404."""
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.alpha, "alpha-lists-for-404"):
            seeding.family(session, env.alpha, "Lists Scope Family")
        lists_snapshot_id = session.scalars(
            select(Snapshot.id).where(Snapshot.tenant_id == env.alpha, Snapshot.scope == "lists")
        ).one()
        retired_retire_snap = seeding.snapshot_at(session, env.retired, 3)
        retired_initial_snap = seeding.snapshot_at(session, env.retired, 1)
        unpublished_snap = seeding.snapshot_at(session, env.unpublished, 1)
        other_tenant_snap = seeding.snapshot_at(session, env.other_tenant_roadmap, 1)
        session.commit()

    # Admin and assigned Lead read retired roadmap's snapshots (omitting `retired_at`, D8).
    for caller in (env.admin, env.lead):
        retire_res = _get_snapshot(app, client, caller, env.retired, retired_retire_snap)
        assert retire_res.status_code == 200, retire_res.text
        retire_body = retire_res.json()
        assert (
            retire_body["kind"],
            retire_body["isPublished"],
            retire_body["isLatestDraft"],
        ) == ("retire", False, True)
        assert "retiredAt" not in retire_body["roadmap"]
        assert "retired_at" not in retire_body["roadmap"]

        initial_res = _get_snapshot(app, client, caller, env.retired, retired_initial_snap)
        assert initial_res.status_code == 200, initial_res.text
        assert initial_res.json()["lastPublishedAt"] is not None
        assert initial_res.json()["isPublished"] is False

    # Viewer and unassigned Lead receive 404 on retired roadmap BEFORE any snapshot detail query.
    for caller in (env.other_lead, env.viewer):
        with statements_run(app.state.engine) as statements:
            refused = _get_snapshot(app, client, caller, env.retired, retired_retire_snap)
        assert (refused.status_code, refused.json()) == (404, NOT_FOUND)
        assert not [stmt for stmt in statements if "latest_publications" in stmt]
        assert not [stmt for stmt in statements if "snapshots.content" in stmt]

    # Foreign/unknown roadmaps also stop before any snapshot detail query.
    for caller, roadmap_id, snap_id in (
        (env.admin, env.other_tenant_roadmap, other_tenant_snap),
        (env.multi_ab, env.other_tenant_roadmap, other_tenant_snap),
        (env.admin, uuid.uuid7(), retired_initial_snap),
    ):
        with statements_run(app.state.engine) as statements:
            refused = _get_snapshot(app, client, caller, roadmap_id, snap_id)
        assert (refused.status_code, refused.json()) == (404, NOT_FOUND)
        assert not [stmt for stmt in statements if "latest_publications" in stmt]
        assert not [stmt for stmt in statements if "snapshots.content" in stmt]

    # Unknown, other-roadmap, other-tenant, and `'lists'` snapshot IDs answer 404 on active roadmap.
    for bad_snapshot in (
        uuid.uuid7(),
        unpublished_snap,
        other_tenant_snap,
        lists_snapshot_id,
    ):
        res = _get_snapshot(app, client, env.admin, env.active, bad_snapshot)
        assert (res.status_code, res.json()) == (404, NOT_FOUND)


UNREADABLE_SNAPSHOTS: Final[dict[str, tuple[LiteralString, str]]] = {
    "pre-v2 schema_version=1": (
        "UPDATE public.snapshots SET schema_version = 1 WHERE id = %s",
        "schema_version",
    ),
    "future schema_version=3": (
        "UPDATE public.snapshots SET schema_version = 3 WHERE id = %s",
        "schema_version",
    ),
    "corrupt JSONB missing short_name": (
        "UPDATE public.snapshots SET content = content - 'short_name' WHERE id = %s",
        "content",
    ),
    "corrupt JSONB missing items[].id": (
        "UPDATE public.snapshots SET content = content #- '{items,0,id}' WHERE id = %s",
        "content",
    ),
    "missing family list entry": (
        (
            "UPDATE public.snapshots"
            " SET content = jsonb_set(content, '{family_id}', to_jsonb(uuidv7()::text))"
            " WHERE id = %s"
        ),
        "list_entry",
    ),
}


@pytest.mark.parametrize("case", UNREADABLE_SNAPSHOTS.values(), ids=UNREADABLE_SNAPSHOTS)
def test_unreadable_snapshot_answers_409_and_logs_ids_and_reason_without_payload_text(  # noqa: PLR0913, PLR0917
    app: FastAPI,
    client: TestClient,
    env: SnapshotsApiFixture,
    worker_database: str,
    lines: Lines,
    case: tuple[LiteralString, str],
) -> None:
    """STY-184 S3 (D7): non-v2, corrupt JSONB and missing list entries -> 409 + clean error log."""
    sql, expected_reason = case
    with harness.admin_session(worker_database) as session:
        roadmap_id = seeding.roadmap(session, env.alpha, "unreadable-case").id
        with seeding.roadmap_change_set(session, env.alpha, roadmap_id, "add-item", kind="save"):
            session.get_one(Roadmap, roadmap_id).title_en = PLANTED
            session.flush()
            seeding.roadmap_item(session, env.alpha, roadmap_id, "now", 1, title_en=PLANTED)
        snapshot_id = seeding.snapshot_at(session, roadmap_id, 2)
        session.commit()

    with harness.admin(worker_database) as connection:
        # The snapshot's immutability trigger refuses writes: a replica session runs no triggers.
        connection.execute("SET session_replication_role = replica")
        connection.execute(sql, (snapshot_id,))

    res = _get_snapshot(app, client, env.viewer, roadmap_id, snapshot_id)

    assert (res.status_code, res.json()) == (
        409,
        {
            "detail": "This saved snapshot could not be read.",
            "code": "roadmap.snapshot_unreadable",
            "params": {},
        },
    )
    assert PLANTED not in res.text
    logged = lines.read()
    [event] = [line for line in logged if line.get("message") == "roadmap_snapshot.unreadable"]
    assert event["level"] == "error"
    assert event["tenant_id"] == str(env.alpha)
    assert event["roadmap_id"] == str(roadmap_id)
    assert event["snapshot_id"] == str(snapshot_id)
    assert event["reason"] == expected_reason
    assert event["code"] == "roadmap.snapshot_unreadable"
    assert all(PLANTED not in str(line) for line in logged)


def test_cross_tenant_list_uuid_in_snapshot_refuses_with_409_and_never_leaks_foreign_name(
    app: FastAPI,
    client: TestClient,
    env: SnapshotsApiFixture,
    worker_database: str,
    lines: Lines,
) -> None:
    """STY-184 D6/D7: a foreign tenant's list UUID in snapshot JSONB fails closed with 409."""
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.beta, "beta-secret-list"):
            foreign_tag_id = seeding.tag(session, env.beta, PLANTED).id
        roadmap_id = seeding.roadmap(session, env.alpha, "foreign-list-case").id
        with seeding.roadmap_change_set(session, env.alpha, roadmap_id, "add-item", kind="save"):
            seeding.roadmap_item(session, env.alpha, roadmap_id, "now", 1)
        snapshot_id = seeding.snapshot_at(session, roadmap_id, 2)
        session.commit()

    with harness.admin(worker_database) as connection:
        connection.execute("SET session_replication_role = replica")
        connection.execute(
            "UPDATE public.snapshots"
            " SET content = jsonb_set(content, '{items,0,tag_ids}', jsonb_build_array(%s::text))"
            " WHERE id = %s",
            (str(foreign_tag_id), snapshot_id),
        )

    res = _get_snapshot(app, client, env.multi_ab, roadmap_id, snapshot_id)

    assert (res.status_code, res.json()["code"]) == (409, "roadmap.snapshot_unreadable")
    assert PLANTED not in res.text
    logged = lines.read()
    [event] = [line for line in logged if line.get("message") == "roadmap_snapshot.unreadable"]
    assert event["reason"] == "list_entry"
    assert all(PLANTED not in str(line) for line in logged)


def test_get_snapshot_reads_markers_content_and_lists_from_one_read_only_snapshot(
    database_url: str,
    engine: Engine,
    sessions: sessionmaker[Session],
    env: SnapshotsApiFixture,
    worker_database: str,
) -> None:
    """STY-184 S3: `begin_one_snapshot` (`REPEATABLE READ READ ONLY`), no half-seen write."""
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.alpha, "iso-lists"):
            family_id = seeding.family(session, env.alpha, "Before Rename").id
        roadmap_id = seeding.roadmap(session, env.alpha, "iso-roadmap", family_id=family_id).id
        snapshot_id = seeding.snapshot_at(session, roadmap_id, 1)
        session.commit()

    app = create_app(make_settings(database_url))
    app.state.engine.dispose()
    app.state.engine = engine
    app.state.sessions = sessions

    modes: list[tuple[str, str]] = []
    mutated: list[bool] = []

    def mutate_between_reads(connection: Connection) -> None:
        modes.append(transaction_mode(connection))
        with harness.admin_session(worker_database) as session:
            with seeding.lists_change_set(session, env.alpha, "iso-lists-rename"):
                session.get_one(Family, family_id).name_en = "After Rename"
                session.flush()
            seeding.save(session, env.alpha, roadmap_id, "iso-save")
            seeding.publish(session, env.alpha, roadmap_id, "iso-publish")
            session.commit()
        mutated.append(True)

    with TestClient(app) as test_client:
        with (
            statements_run(engine) as statements,
            before_first(engine, "FROM families", mutate_between_reads),
        ):
            during = _get_snapshot(app, test_client, env.viewer, roadmap_id, snapshot_id)
        after = _get_snapshot(app, test_client, env.viewer, roadmap_id, snapshot_id)

    assert mutated == [True]
    assert modes == [("repeatable read", "on")]
    assert not [stmt for stmt in statements if ROW_LOCK.search(stmt)]
    # Pre-commit snapshot: original family name AND original markers (latest draft, unpublished).
    assert during.status_code == 200, during.text
    during_body = during.json()
    assert during_body["roadmap"]["family"]["name"]["en"] == "Before Rename"
    assert (during_body["isPublished"], during_body["isLatestDraft"]) == (False, True)
    # Post-commit snapshot: renamed family and updated marker (no longer latest draft).
    assert after.status_code == 200, after.text
    after_body = after.json()
    assert after_body["roadmap"]["family"]["name"]["en"] == "After Rename"
    assert (after_body["isPublished"], after_body["isLatestDraft"]) == (False, False)
    with engine.connect() as connection:
        assert transaction_mode(connection) == ("read committed", "off")
