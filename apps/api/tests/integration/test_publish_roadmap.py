"""STY-141 S1-S3 & STY-185 S1-S2: `POST …/roadmaps/{roadmapId}/publish` and `…/unpublish`.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected. Which roles reach the routes (a Viewer answered 403), their
same-origin and person guards and the cross-tenant sweep are `test_authorisation.py`'s;
which callers may change one roadmap is `test_edit_rights.py`'s, each route wired to it
once here; what the database holds a publication to is `test_publications.py`'s; pure
wire-model validation is `test_publish_roadmap_request.py`'s.
"""

import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import date, datetime
from enum import Enum, auto
from typing import Any, Final, Literal, LiteralString

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Connection, Engine, delete, select
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.app import create_app
from roadmaps_api.authz import PERSON_ASSERTION_HEADER, ShippedRoleKey, get_current_principal
from roadmaps_api.models import (
    NOTE_MAX_LENGTH,
    Category,
    ChangeSet,
    ChangeSetSignoff,
    Family,
    Organisation,
    Publication,
    Roadmap,
    RoadmapItem,
    RoadmapScratch,
    Snapshot,
    Tag,
)
from roadmaps_api.repositories.publications import (
    PublicationsRepository,
    latest_roadmap_snapshot_select,
)
from tests import harness, seeding
from tests.support import (
    PLANTED,
    RESPONSE_HEADERS,
    SAME_ORIGIN_HEADERS,
    SAME_ORIGIN_JSON_HEADERS,
    Lines,
    before_first,
    make_principal,
    make_public_settings,
    make_settings,
    transaction_mode,
)

ROADMAPS: Final = "/api/v1/tenants/alpha/roadmaps"
PUBLIC_ROADMAPS: Final = "/api/v1/public/alpha/roadmaps"
NOT_FOUND: Final = {
    "detail": "Nothing is found at this path.",
    "code": "request.not_found",
    "params": {},
}
PUBLICATION_CONFLICT: Final = {
    "detail": "This roadmap's published version was changed by someone else.",
    "code": "roadmap.publication_conflict",
    "params": {},
}
SNAPSHOT_UNREADABLE: Final = {
    "detail": "This saved snapshot could not be read.",
    "code": "roadmap.snapshot_unreadable",
    "params": {},
}
SUBMITTED: Final = "SUBMITTED-VALUE"


class _Auto(Enum):
    AUTO = auto()


_OMIT: Final = object()
_AUTO: Final = _Auto.AUTO
type Action = Literal["publish", "unpublish"]
ACTIONS: Final[tuple[Action, ...]] = ("publish", "unpublish")


@dataclass(frozen=True)
class PublishFixture:
    alpha: uuid.UUID
    beta: uuid.UUID
    admin: uuid.UUID
    lead: uuid.UUID
    other_lead: uuid.UUID
    # Unpublished, saved once after its import: two snapshots (`draft_s1`, `draft_s2`).
    draft: uuid.UUID
    draft_s1: uuid.UUID
    draft_s2: uuid.UUID
    # Published at its latest snapshot (`published_s1`).
    published: uuid.UUID
    published_s1: uuid.UUID
    retired: uuid.UUID
    other_tenant_roadmap: uuid.UUID
    other_tenant_snapshot: uuid.UUID

    def named(self, name: str) -> uuid.UUID:
        return getattr(self, name)


def _publish_snapshot_now(
    session: Session,
    tenant_id: uuid.UUID,
    roadmap_id: uuid.UUID,
    snapshot_id: uuid.UUID,
    key: str,
) -> None:
    """Publishes `snapshot_id` at `clock_timestamp()`, as the app does.

    Not `seeding.publish`, which publishes at `SEED_TIME`: a publication committed while a
    request waits must start after that request's transaction did.
    """
    with seeding.roadmap_change_set(
        session, tenant_id, roadmap_id, key, kind="publish"
    ) as change_set_id:
        publications = PublicationsRepository(session, tenant_id, roadmap_id)
        if (active := publications.active()) is not None:
            publications.end(active.id, change_set_id=change_set_id)
        publications.publish(snapshot_id, change_set_id=change_set_id)


def _publish_now(session: Session, tenant_id: uuid.UUID, roadmap_id: uuid.UUID, key: str) -> None:
    """The roadmap's latest snapshot published at `clock_timestamp()`, as the app does."""
    latest = PublicationsRepository(session, tenant_id, roadmap_id).latest_snapshot_id()
    _publish_snapshot_now(session, tenant_id, roadmap_id, latest, key)


@pytest.fixture
def env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> PublishFixture:
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        admin, lead, other_lead = (
            seeding.person(session, name)[0].id for name in ("Admin", "Lead", "Other Lead")
        )
        draft = seeding.roadmap(session, alpha, "draft").id
        draft_s1 = seeding.snapshot_at(session, draft, 1)
        draft_s2, _ = seeding.save(session, alpha, draft, "draft-save")
        published = seeding.roadmap(session, alpha, "published", published=True).id
        published_s1 = seeding.snapshot_at(session, published, 1)
        retired = seeding.roadmap(session, alpha, "retired").id
        seeding.retire(session, alpha, retired, "retire")
        other_tenant_roadmap = seeding.roadmap(session, beta, "other").id
        other_tenant_snapshot = seeding.snapshot_at(session, other_tenant_roadmap, 1)
        with seeding.access_change_set(session, alpha, "members"):
            roles = seeding.shipped_roles(session, alpha)
            for person_id, role_key in (
                (admin, ShippedRoleKey.ADMIN),
                (lead, ShippedRoleKey.PRODUCT_LEAD),
                (other_lead, ShippedRoleKey.PRODUCT_LEAD),
            ):
                seeding.membership(session, alpha, person_id, roles[role_key].id)
            for roadmap_id in (draft, published, retired):
                seeding.roadmap_assignment(session, alpha, roadmap_id, lead)
        session.commit()
        return PublishFixture(
            alpha=alpha,
            beta=beta,
            admin=admin,
            lead=lead,
            other_lead=other_lead,
            draft=draft,
            draft_s1=draft_s1,
            draft_s2=draft_s2,
            published=published,
            published_s1=published_s1,
            retired=retired,
            other_tenant_roadmap=other_tenant_roadmap,
            other_tenant_snapshot=other_tenant_snapshot,
        )


@pytest.fixture
def app(database_url: str) -> FastAPI:
    return create_app(make_settings(database_url))


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def public_client(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> Iterator[TestClient]:
    public_app = create_app(make_public_settings(harness.site_reader_url(worker_database)))
    try:
        with TestClient(public_app) as test_client:
            yield test_client
    finally:
        public_app.state.engine.dispose()


def _as(app: FastAPI, person_id: uuid.UUID, *, json_headers: bool = True) -> dict[str, str]:
    """Signs the person in and returns their write's guard headers."""
    principal = make_principal(person_id)
    app.dependency_overrides[get_current_principal] = lambda: principal
    base = SAME_ORIGIN_JSON_HEADERS if json_headers else SAME_ORIGIN_HEADERS
    return {**base, PERSON_ASSERTION_HEADER: str(person_id)}


type Post = Callable[..., httpx2.Response]


def _default_publish_body(
    worker_database: str,
    tenant_id: uuid.UUID,
    roadmap_id: uuid.UUID | str,
    *,
    snapshot_id: uuid.UUID | str | None,
    expected: uuid.UUID | str | _Auto | None,
) -> dict[str, Any]:
    resolved_snapshot: uuid.UUID | str = uuid.uuid7() if snapshot_id is None else snapshot_id
    resolved_expected: uuid.UUID | str | None = None if expected is _AUTO else expected
    if isinstance(roadmap_id, uuid.UUID) and (snapshot_id is None or expected is _AUTO):
        with harness.admin_session(worker_database) as session:
            row = session.get(Roadmap, roadmap_id)
            if row is not None and row.tenant_id == tenant_id:
                pubs = PublicationsRepository(session, tenant_id, roadmap_id)
                if snapshot_id is None:
                    resolved_snapshot = pubs.latest_snapshot_id()
                if expected is _AUTO:
                    active = pubs.active()
                    resolved_expected = None if active is None else active.snapshot_id
    return {
        "snapshotId": str(resolved_snapshot),
        "expectedPublishedSnapshotId": (
            None if resolved_expected is None else str(resolved_expected)
        ),
    }


@pytest.fixture
def post(app: FastAPI, client: TestClient, env: PublishFixture, worker_database: str) -> Post:
    """POSTs the action on the roadmap with a JSON body, as the Admin unless another is given.

    Each call takes a new idempotency key unless one is given. On `publish`, omitting
    `snapshot_id` or `expected_published_snapshot_id` fills the roadmap's current latest
    and active publication snapshot IDs so non-body-focused tests stay concise.
    """

    def _post(  # noqa: PLR0913 - test helper mirroring route parameters
        action: Action,
        roadmap_id: uuid.UUID | str,
        *,
        person_id: uuid.UUID | None = None,
        key: uuid.UUID | None = None,
        snapshot_id: uuid.UUID | str | None = None,
        expected_published_snapshot_id: uuid.UUID | str | _Auto | None = _AUTO,
        note: object = _OMIT,
        body: dict[str, Any] | None = None,
    ) -> httpx2.Response:
        headers = _as(app, person_id or env.admin) | {"Idempotency-Key": str(key or uuid.uuid4())}
        if body is not None:
            payload = body
        elif action == "publish":
            payload = _default_publish_body(
                worker_database,
                env.alpha,
                roadmap_id,
                snapshot_id=snapshot_id,
                expected=expected_published_snapshot_id,
            )
            if note is not _OMIT:
                payload["note"] = note
        else:
            payload = {} if note is _OMIT else {"note": note}
        return client.post(f"{ROADMAPS}/{roadmap_id}/{action}", headers=headers, json=payload)

    return _post


def _change_set_ids(worker_database: str) -> list[uuid.UUID]:
    return [change_set.id for change_set in _change_sets(worker_database)]


def _change_sets(worker_database: str) -> list[ChangeSet]:
    """The change sets people made, oldest first."""
    with harness.admin_session(worker_database) as session:
        rows = list(
            session.scalars(
                select(ChangeSet).where(ChangeSet.actor_kind == "person").order_by(ChangeSet.id)
            )
        )
        session.expunge_all()
        return rows


def _publications(worker_database: str, roadmap_id: uuid.UUID) -> list[Publication]:
    """The roadmap's publications, ended or not, by publication time."""
    with harness.admin_session(worker_database) as session:
        rows = list(
            session.scalars(
                select(Publication)
                .where(Publication.roadmap_id == roadmap_id)
                .order_by(Publication.published_at, Publication.id)
            )
        )
        session.expunge_all()
        return rows


def _revision(worker_database: str, roadmap_id: uuid.UUID) -> int:
    with harness.admin_session(worker_database) as session:
        return session.scalars(select(Roadmap.revision).where(Roadmap.id == roadmap_id)).one()


def _latest_snapshot(
    worker_database: str, tenant_id: uuid.UUID, roadmap_id: uuid.UUID
) -> tuple[uuid.UUID, int]:
    with harness.admin_session(worker_database) as session:
        snapshot_id, revision = session.execute(
            latest_roadmap_snapshot_select(tenant_id, roadmap_id)
        ).one()
        return snapshot_id, revision


def _snapshot_revision(worker_database: str, snapshot_id: uuid.UUID) -> int:
    with harness.admin_session(worker_database) as session:
        return session.scalars(
            select(ChangeSet.revision)
            .join(Snapshot, Snapshot.change_set_id == ChangeSet.id)
            .where(Snapshot.id == snapshot_id)
        ).one()


def _assert_status(
    response: httpx2.Response,
    worker_database: str,
    tenant_id: uuid.UUID,
    *,
    published: bool,
    has_unpublished_changes: bool = False,
) -> None:
    body = response.json()
    roadmap_id = uuid.UUID(body["id"])
    latest_id, latest_revision = _latest_snapshot(worker_database, tenant_id, roadmap_id)
    assert body["latestSnapshot"] == {"id": str(latest_id), "revision": latest_revision}
    assert body["hasUnpublishedChanges"] is has_unpublished_changes
    if not published:
        assert body["publication"] is None
        return
    active = next(p for p in _publications(worker_database, roadmap_id) if p.ended_at is None)
    assert body["publication"] is not None
    assert body["publication"]["snapshotId"] == str(active.snapshot_id)
    assert body["publication"]["revision"] == _snapshot_revision(
        worker_database, active.snapshot_id
    )
    assert datetime.fromisoformat(body["publication"]["publishedAt"]) == active.published_at


def _signed_off(worker_database: str, change_set_id: uuid.UUID) -> bool:
    with harness.admin_session(worker_database) as session:
        return (
            session.scalars(
                select(ChangeSetSignoff).where(ChangeSetSignoff.change_set_id == change_set_id)
            ).one_or_none()
            is not None
        )


def _in_admin_session(worker_database: str, write: Callable[[Session], object]) -> None:
    with harness.admin_session(worker_database) as session:
        write(session)
        session.commit()


def _assert_answers(response: httpx2.Response, roadmap_id: uuid.UUID, **fields: object) -> None:
    assert response.status_code == 200, response.text
    for name, value in RESPONSE_HEADERS.items():
        assert response.headers.get(name) == value
    body = response.json()
    assert body["id"] == str(roadmap_id)
    assert {name: body[name] for name in fields} == fields


def _corrupt_snapshot(worker_database: str, sql: LiteralString, params: tuple[object, ...]) -> None:
    """Mutates a stored snapshot directly, bypassing `forbid_immutable_history_mutation`."""
    with harness.admin(worker_database) as connection:
        connection.execute("SET session_replication_role = replica")
        connection.execute(sql, params)


# S1: publishing pins any valid v2 snapshot of the roadmap, including an earlier one.


def test_an_admin_publishes_a_roadmap_s_pinned_snapshot_in_a_publish_change_set(
    post: Post, env: PublishFixture, worker_database: str
) -> None:
    response = post(
        "publish",
        env.draft,
        snapshot_id=env.draft_s2,
        expected_published_snapshot_id=None,
    )

    _assert_answers(
        response,
        env.draft,
        revision=3,
        canEdit=True,
        canPublish=True,
        hasScratch=False,
    )
    # `roadmaps.revision` (3) > `latestSnapshot.revision` (2), yet `hasUnpublishedChanges` is False.
    _assert_status(response, worker_database, env.alpha, published=True)
    assert response.json()["latestSnapshot"] == {"id": str(env.draft_s2), "revision": 2}
    assert response.json()["publication"]["revision"] == 2
    [change_set] = _change_sets(worker_database)
    assert (
        change_set.scope_id,
        change_set.kind,
        change_set.actor_person_id,
        change_set.note,
    ) == (env.draft, "publish", env.admin, None)
    assert (change_set.base_revision, change_set.revision) == (2, 3)
    assert _signed_off(worker_database, change_set.id)
    [publication] = _publications(worker_database, env.draft)
    assert (publication.snapshot_id, publication.published_by_change_set_id) == (
        env.draft_s2,
        change_set.id,
    )
    assert publication.ended_at is None
    assert _revision(worker_database, env.draft) == 3


def test_publishing_after_a_newer_save_ends_the_older_publication_before_adding_its_own(
    post: Post, env: PublishFixture, worker_database: str
) -> None:
    _in_admin_session(worker_database, lambda s: seeding.save(s, env.alpha, env.published, "newer"))
    latest, _ = _latest_snapshot(worker_database, env.alpha, env.published)

    response = post(
        "publish",
        env.published,
        person_id=env.lead,
        snapshot_id=latest,
        expected_published_snapshot_id=env.published_s1,
    )

    _assert_answers(response, env.published, revision=4, canEdit=True)
    _assert_status(response, worker_database, env.alpha, published=True)
    [change_set] = _change_sets(worker_database)
    older, newer = _publications(worker_database, env.published)
    assert older.snapshot_id == env.published_s1
    assert (older.ended_by_change_set_id, newer.published_by_change_set_id) == (
        change_set.id,
        change_set.id,
    )
    assert older.ended_at is not None
    assert older.ended_at >= older.published_at
    assert (newer.snapshot_id, newer.ended_at) == (latest, None)


def _seed_two_version_roadmap(
    worker_database: str, env: PublishFixture
) -> tuple[uuid.UUID, uuid.UUID, uuid.UUID, set[uuid.UUID]]:
    """Seeds a roadmap with distinct v1 and v2 snapshots (titles, dates, items) assigned to lead."""
    with harness.admin_session(worker_database) as session:
        roadmap_id = seeding.roadmap(session, env.alpha, "pinned-flow").id
        with seeding.roadmap_change_set(session, env.alpha, roadmap_id, "v1-save", kind="save"):
            rm = session.get_one(Roadmap, roadmap_id)
            rm.title_en = "Version One"
            rm.last_updated = date(2026, 11, 1)
            session.flush()
            v1_item = seeding.roadmap_item(
                session, env.alpha, roadmap_id, "now", 1, title_en="Item V1"
            )
        s1 = seeding.snapshot_at(session, roadmap_id, 2)
        with seeding.roadmap_change_set(session, env.alpha, roadmap_id, "v2-save", kind="save"):
            rm = session.get_one(Roadmap, roadmap_id)
            rm.title_en = "Version Two"
            rm.last_updated = date(2026, 12, 1)
            session.flush()
            v2_item = seeding.roadmap_item(
                session, env.alpha, roadmap_id, "next", 1, title_en="Item V2"
            )
        s2 = seeding.snapshot_at(session, roadmap_id, 3)
        with seeding.access_change_set(session, env.alpha, "assign-pinned-flow"):
            seeding.roadmap_assignment(session, env.alpha, roadmap_id, env.lead)
        session.commit()
        return roadmap_id, s1, s2, {v1_item.id, v2_item.id}


def _draft_state(
    worker_database: str, roadmap_id: uuid.UUID
) -> tuple[str, date | None, set[uuid.UUID]]:
    with harness.admin_session(worker_database) as session:
        rm = session.get_one(Roadmap, roadmap_id)
        item_ids = set(
            session.scalars(select(RoadmapItem.id).where(RoadmapItem.roadmap_id == roadmap_id))
        )
        return rm.title_en, rm.last_updated, item_ids


def test_publish_pins_s2_then_reverts_to_earlier_s1_and_re_pins_s2_verified_on_public_read(
    post: Post, public_client: TestClient, env: PublishFixture, worker_database: str
) -> None:
    """STY-185 S1: pinning S2, reverting to S1, and re-pinning S2 keeps draft/items/date intact."""
    roadmap_id, s1, s2, expected_item_ids = _seed_two_version_roadmap(worker_database, env)

    def public_pinned() -> dict[str, Any]:
        res = public_client.get(PUBLIC_ROADMAPS)
        assert res.status_code == 200, res.text
        return next(r for r in res.json()["roadmaps"] if r["slug"] == "pinned-flow")

    # 1. Pin latest snapshot S2 with an optional note.
    pub_s2 = post(
        "publish",
        roadmap_id,
        person_id=env.lead,
        snapshot_id=s2,
        expected_published_snapshot_id=None,
        note="  Publish v2  ",
    )
    _assert_answers(
        pub_s2,
        roadmap_id,
        title={"en": "Version Two", "cy": None},
        lastUpdated="2026-12-01",
    )
    _assert_status(
        pub_s2, worker_database, env.alpha, published=True, has_unpublished_changes=False
    )
    assert pub_s2.json()["publication"]["snapshotId"] == str(s2)
    assert pub_s2.json()["publication"]["revision"] == 3
    served_s2 = public_pinned()
    assert (served_s2["title"]["en"], served_s2["lastUpdated"]) == ("Version Two", "2026-12-01")
    assert [i["title"]["en"] for i in served_s2["items"]] == ["Item V1", "Item V2"]

    # 2. Revert publication to earlier S1 without changing draft, items or last_updated.
    #    Even after a co-lead saves draft S3 without publishing, reverting from S2 works (D8).
    _in_admin_session(worker_database, lambda s: seeding.save(s, env.alpha, roadmap_id, "v3-draft"))
    s3, s3_rev = _latest_snapshot(worker_database, env.alpha, roadmap_id)
    draft_before = _draft_state(worker_database, roadmap_id)
    assert draft_before[2] == expected_item_ids

    pub_s1 = post(
        "publish",
        roadmap_id,
        person_id=env.lead,
        snapshot_id=s1,
        expected_published_snapshot_id=s2,
        note="Revert to v1",
    )
    _assert_answers(
        pub_s1,
        roadmap_id,
        title={"en": draft_before[0], "cy": None},
        lastUpdated="2026-12-01",
    )
    _assert_status(pub_s1, worker_database, env.alpha, published=True, has_unpublished_changes=True)
    assert pub_s1.json()["latestSnapshot"] == {"id": str(s3), "revision": s3_rev}
    assert pub_s1.json()["publication"]["snapshotId"] == str(s1)
    assert pub_s1.json()["publication"]["revision"] == 2
    served_s1 = public_pinned()
    assert (served_s1["title"]["en"], served_s1["lastUpdated"]) == ("Version One", "2026-11-01")
    assert [i["title"]["en"] for i in served_s1["items"]] == ["Item V1"]
    assert _draft_state(worker_database, roadmap_id) == draft_before

    # 3. Re-pin S2 (S2 -> S1 -> S2) works cleanly with soft-ended publication history.
    re_s2 = post(
        "publish",
        roadmap_id,
        person_id=env.lead,
        snapshot_id=s2,
        expected_published_snapshot_id=s1,
    )
    _assert_status(re_s2, worker_database, env.alpha, published=True, has_unpublished_changes=True)
    assert re_s2.json()["publication"]["snapshotId"] == str(s2)
    assert public_pinned()["title"]["en"] == "Version Two"

    person_cs = _change_sets(worker_database)
    assert [(cs.kind, cs.note) for cs in person_cs] == [
        ("publish", "Publish v2"),
        ("publish", "Revert to v1"),
        ("publish", None),
    ]
    assert harness.count_rows(worker_database, Snapshot, Snapshot.scope_id == roadmap_id) == 4


def test_publish_allows_earlier_v2_snapshot_naming_still_stored_retired_list_entries(
    post: Post, public_client: TestClient, env: PublishFixture, worker_database: str
) -> None:
    """STY-185 D5: retired tenant list entries stay stored and resolve on publish & public read."""
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.alpha, "retirable-lists"):
            fam = seeding.family(session, env.alpha, "Legacy Family")
            cat = seeding.category(session, env.alpha, "Legacy Category")
            tag = seeding.tag(session, env.alpha, "Legacy Tag")
            org = seeding.organisation(session, env.alpha, "LEG")
        roadmap_id = seeding.roadmap(
            session, env.alpha, "retired-lists-rm", family_id=fam.id, category_id=cat.id
        ).id
        with seeding.roadmap_change_set(session, env.alpha, roadmap_id, "add-item", kind="save"):
            seeding.roadmap_item(
                session,
                env.alpha,
                roadmap_id,
                "now",
                1,
                title_en="Legacy Item",
                tag_ids=[tag.id],
                organisation_ids=[org.id],
            )
        s1 = seeding.snapshot_at(session, roadmap_id, 2)
        with seeding.lists_change_set(session, env.alpha, "retire-all-four"):
            for cls, entry_id in (
                (Family, fam.id),
                (Category, cat.id),
                (Tag, tag.id),
                (Organisation, org.id),
            ):
                session.get_one(cls, entry_id).retired_at = seeding.SEED_TIME
            session.flush()
        seeding.save(session, env.alpha, roadmap_id, "later-draft")
        session.commit()

    response = post(
        "publish",
        roadmap_id,
        snapshot_id=s1,
        expected_published_snapshot_id=None,
    )

    _assert_status(
        response, worker_database, env.alpha, published=True, has_unpublished_changes=True
    )
    pub = public_client.get(PUBLIC_ROADMAPS)
    assert pub.status_code == 200, pub.text
    served = next(r for r in pub.json()["roadmaps"] if r["slug"] == "retired-lists-rm")
    assert served["family"]["name"]["en"] == "Legacy Family"
    assert served["category"]["name"]["en"] == "Legacy Category"
    assert [t["name"]["en"] for t in served["items"][0]["tags"]] == ["Legacy Tag"]
    assert [o["code"] for o in served["items"][0]["organisations"]] == ["LEG"]


# S2: unpublishing ends the active publication and stores optional note.


def test_an_assigned_lead_unpublishes_a_roadmap_ending_its_publication(
    post: Post, env: PublishFixture, worker_database: str
) -> None:
    response = post("unpublish", env.published, person_id=env.lead, note="  Taking offline  ")

    _assert_answers(
        response,
        env.published,
        revision=3,
        canEdit=True,
        canPublish=True,
        hasScratch=False,
    )
    _assert_status(response, worker_database, env.alpha, published=False)
    [change_set] = _change_sets(worker_database)
    assert (change_set.kind, change_set.actor_person_id, change_set.note) == (
        "unpublish",
        env.lead,
        "Taking offline",
    )
    assert _signed_off(worker_database, change_set.id)
    [publication] = _publications(worker_database, env.published)
    assert publication.ended_by_change_set_id == change_set.id
    assert publication.ended_at is not None


# Ending a publication committed after the request's transaction began, while the request
# waited for the roadmap: `now()` would be before that publication's `published_at`, so
# both the ended time and the superseding publication's start time use `clock_timestamp()`
# (STY-141 S1, S2; DEF-053 S1).

OPEN: Final = "open_roadmap_change_set"


@pytest.mark.parametrize("action", ACTIONS)
def test_a_publication_committed_after_the_request_began_is_ended_and_superseded_in_order(
    app: FastAPI, post: Post, env: PublishFixture, worker_database: str, action: Action
) -> None:
    def publish_first(_connection: Connection) -> None:
        def concurrently(session: Session) -> None:
            if action == "publish":
                # Publishes S1 after this transaction started; our request expects S1 and pins S2.
                _publish_snapshot_now(session, env.alpha, env.draft, env.draft_s1, "concurrent")
            else:
                _publish_now(session, env.alpha, env.draft, "concurrent")

        _in_admin_session(worker_database, concurrently)

    with before_first(app.state.engine, OPEN, publish_first) as ran:
        response = (
            post(
                "publish",
                env.draft,
                snapshot_id=env.draft_s2,
                expected_published_snapshot_id=env.draft_s1,
            )
            if action == "publish"
            else post("unpublish", env.draft)
        )

    assert len(ran) == 1
    _assert_answers(response, env.draft)
    _assert_status(response, worker_database, env.alpha, published=action == "publish")
    [change_set] = _change_sets(worker_database)
    publications = _publications(worker_database, env.draft)
    if action == "publish":
        ended, active = publications
        assert ended.ended_at is not None
        assert active.ended_at is None
        assert active.published_by_change_set_id == change_set.id
        assert active.published_at >= ended.ended_at >= ended.published_at
    else:
        [ended] = publications
        assert ended.ended_at is not None
        assert ended.ended_at >= ended.published_at
    assert ended.ended_by_change_set_id == change_set.id


# S2: unknown, foreign-roadmap, foreign-tenant and `'lists'` snapshots answer 404.


@pytest.mark.parametrize(
    "kind",
    ["unknown", "other-roadmap", "other-tenant", "lists-snapshot"],
)
def test_publish_refuses_unknown_foreign_or_lists_snapshot_with_404_writing_nothing(
    post: Post, env: PublishFixture, worker_database: str, lines: Lines, kind: str
) -> None:
    if kind == "lists-snapshot":
        with harness.admin_session(worker_database) as session:
            with seeding.lists_change_set(session, env.alpha, "lists-for-404"):
                seeding.family(session, env.alpha, "Lists Scope Family")
            bad_id = session.scalars(
                select(Snapshot.id).where(
                    Snapshot.tenant_id == env.alpha, Snapshot.scope == "lists"
                )
            ).one()
            session.commit()
    elif kind == "other-roadmap":
        bad_id = env.published_s1
    elif kind == "other-tenant":
        bad_id = env.other_tenant_snapshot
    else:
        bad_id = uuid.uuid7()

    before_rev = _revision(worker_database, env.draft)
    key = uuid.uuid4()

    response = post(
        "publish",
        env.draft,
        key=key,
        snapshot_id=bad_id,
        expected_published_snapshot_id=None,
        note=PLANTED,
    )

    assert (response.status_code, response.json()) == (404, NOT_FOUND)
    assert PLANTED not in response.text
    assert PLANTED not in str(lines.read())
    assert _change_sets(worker_database) == []
    assert _revision(worker_database, env.draft) == before_rev
    assert _publications(worker_database, env.draft) == []
    # Refused write kept no change set: retrying the same key with a valid snapshot succeeds.
    retry = post(
        "publish",
        env.draft,
        key=key,
        snapshot_id=env.draft_s2,
        expected_published_snapshot_id=None,
    )
    assert retry.status_code == 200, retry.text


# S2 / D5: unreadable / non-v2 / unmappable-list snapshots answer 409 and never break public read.


UNREADABLE_CASES: Final[dict[str, tuple[LiteralString, str]]] = {
    "non-v2 schema_version": (
        "UPDATE public.snapshots SET schema_version = 1 WHERE id = %s",
        "schema_version",
    ),
    "corrupt JSONB": (
        "UPDATE public.snapshots SET content = content - 'short_name' WHERE id = %s",
        "content",
    ),
    "missing list entry": (
        (
            "UPDATE public.snapshots"
            " SET content = jsonb_set(content, '{family_id}', to_jsonb(uuidv7()::text))"
            " WHERE id = %s"
        ),
        "list_entry",
    ),
}


@pytest.mark.parametrize("case", UNREADABLE_CASES.values(), ids=UNREADABLE_CASES)
def test_publish_refuses_unreadable_snapshot_with_409_logs_cleanly_and_keeps_public_read_green(  # noqa: PLR0913, PLR0917
    post: Post,
    public_client: TestClient,
    env: PublishFixture,
    worker_database: str,
    lines: Lines,
    case: tuple[LiteralString, str],
) -> None:
    sql, expected_reason = case
    with harness.admin_session(worker_database) as session:
        roadmap_id = seeding.roadmap(session, env.alpha, "guarded-pub", published=True).id
        valid_s1 = seeding.snapshot_at(session, roadmap_id, 1)
        with seeding.roadmap_change_set(session, env.alpha, roadmap_id, "bad-save", kind="save"):
            session.get_one(Roadmap, roadmap_id).title_en = PLANTED
            session.flush()
            seeding.roadmap_item(session, env.alpha, roadmap_id, "now", 1, title_en=PLANTED)
        bad_s2 = seeding.snapshot_at(session, roadmap_id, 3)
        session.commit()

    _corrupt_snapshot(worker_database, sql, (bad_s2,))
    before_rev = _revision(worker_database, roadmap_id)
    key = uuid.uuid4()

    response = post(
        "publish",
        roadmap_id,
        key=key,
        snapshot_id=bad_s2,
        expected_published_snapshot_id=valid_s1,
        note=PLANTED,
    )

    assert (response.status_code, response.json()) == (409, SNAPSHOT_UNREADABLE)
    assert PLANTED not in response.text
    assert _change_sets(worker_database) == []
    assert _revision(worker_database, roadmap_id) == before_rev
    [active] = _publications(worker_database, roadmap_id)
    assert (active.snapshot_id, active.ended_at) == (valid_s1, None)

    logged = lines.read()
    [event] = [line for line in logged if line.get("message") == "roadmap_snapshot.unreadable"]
    assert (
        event["level"],
        event["tenant_id"],
        event["roadmap_id"],
        event["snapshot_id"],
        event["reason"],
        event["code"],
    ) == (
        "error",
        str(env.alpha),
        str(roadmap_id),
        str(bad_s2),
        expected_reason,
        "roadmap.snapshot_unreadable",
    )
    assert all(PLANTED not in str(line) for line in logged)

    # Public read stays 200 serving the valid S1 publication (no tenant-wide 500).
    pub = public_client.get(PUBLIC_ROADMAPS)
    assert pub.status_code == 200, pub.text
    served = next(r for r in pub.json()["roadmaps"] if r["slug"] == "guarded-pub")
    assert served["title"]["en"] == "Guarded-Pub roadmap"


def test_publish_refuses_foreign_tenant_list_uuid_in_snapshot_with_409(
    post: Post, env: PublishFixture, worker_database: str, lines: Lines
) -> None:
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.beta, "beta-tag"):
            foreign_tag_id = seeding.tag(session, env.beta, PLANTED).id
        roadmap_id = seeding.roadmap(session, env.alpha, "foreign-list-pub").id
        with seeding.roadmap_change_set(session, env.alpha, roadmap_id, "item", kind="save"):
            seeding.roadmap_item(session, env.alpha, roadmap_id, "now", 1)
        bad_snap = seeding.snapshot_at(session, roadmap_id, 2)
        session.commit()

    _corrupt_snapshot(
        worker_database,
        "UPDATE public.snapshots"
        " SET content = jsonb_set(content, '{items,0,tag_ids}', jsonb_build_array(%s::text))"
        " WHERE id = %s",
        (str(foreign_tag_id), bad_snap),
    )

    response = post(
        "publish",
        roadmap_id,
        snapshot_id=bad_snap,
        expected_published_snapshot_id=None,
        note=PLANTED,
    )

    assert (response.status_code, response.json()) == (409, SNAPSHOT_UNREADABLE)
    assert PLANTED not in response.text
    logged = lines.read()
    [event] = [line for line in logged if line.get("message") == "roadmap_snapshot.unreadable"]
    assert event["reason"] == "list_entry"
    assert all(PLANTED not in str(line) for line in logged)
    assert _change_sets(worker_database) == []


def test_publish_validates_before_convergent_noop(
    post: Post, env: PublishFixture, worker_database: str
) -> None:
    """STY-185 D5: even if `active.snapshot_id == snapshot_id`, unreadable snapshot answers 409."""
    _corrupt_snapshot(
        worker_database,
        "UPDATE public.snapshots SET schema_version = 1 WHERE id = %s",
        (env.published_s1,),
    )

    response = post(
        "publish",
        env.published,
        snapshot_id=env.published_s1,
        expected_published_snapshot_id=env.published_s1,
    )

    assert (response.status_code, response.json()) == (409, SNAPSHOT_UNREADABLE)
    assert _change_sets(worker_database) == []


# S2 / D8: convergent no-op keeps no change set, drops note, and runs before precondition check.


@pytest.mark.parametrize(("action", "roadmap"), [("publish", "published"), ("unpublish", "draft")])
def test_a_call_already_made_keeps_no_change_set_drops_note_and_judges_key_afresh(
    post: Post, env: PublishFixture, worker_database: str, action: Action, roadmap: str
) -> None:
    roadmap_id = env.named(roadmap)
    published = action == "publish"
    before = (_revision(worker_database, roadmap_id), _publications(worker_database, roadmap_id))
    key = uuid.uuid4()

    # On publish, a stale/null precondition still converges 200 when active pins snapshotId (D8).
    response = (
        post(
            "publish",
            roadmap_id,
            key=key,
            snapshot_id=env.published_s1,
            expected_published_snapshot_id=None,
            note="Dropped no-op note",
        )
        if action == "publish"
        else post("unpublish", roadmap_id, key=key, note="Dropped no-op note")
    )

    _assert_answers(response, roadmap_id, revision=before[0], canEdit=True)
    _assert_status(response, worker_database, env.alpha, published=published)
    assert _change_sets(worker_database) == []
    after = (_revision(worker_database, roadmap_id), _publications(worker_database, roadmap_id))
    assert [(p.id, p.ended_at) for p in after[1]] == [(p.id, p.ended_at) for p in before[1]]
    assert after[0] == before[0]

    # Made needed since, the same key now changes the roadmap cleanly.
    if action == "publish":
        _in_admin_session(worker_database, lambda s: seeding.save(s, env.alpha, roadmap_id, "s"))
        newer, _ = _latest_snapshot(worker_database, env.alpha, roadmap_id)
        again = post(
            "publish",
            roadmap_id,
            key=key,
            snapshot_id=newer,
            expected_published_snapshot_id=env.published_s1,
            note="Committed note",
        )
    else:
        _in_admin_session(worker_database, lambda s: _publish_now(s, env.alpha, roadmap_id, "s"))
        again = post("unpublish", roadmap_id, key=key, note="Committed note")

    _assert_answers(again, roadmap_id)
    _assert_status(again, worker_database, env.alpha, published=published)
    [change_set] = _change_sets(worker_database)
    assert (change_set.kind, change_set.idempotency_key, change_set.note) == (
        action,
        str(key),
        "Committed note",
    )


# S2 / D8: precondition mismatch refuses with `409 roadmap.publication_conflict`.


@pytest.mark.parametrize(
    ("roadmap", "target", "expected_active"),
    [
        ("draft", "draft_s2", "draft_s1"),
        ("published", "newer", None),
        ("published", "newer", "stale"),
    ],
    ids=[
        "unpublished roadmap given UUID precondition",
        "published roadmap given null precondition",
        "published roadmap given stale UUID precondition",
    ],
)
def test_publish_precondition_mismatch_answers_409_writing_nothing(  # noqa: PLR0913, PLR0917
    post: Post,
    env: PublishFixture,
    worker_database: str,
    lines: Lines,
    roadmap: str,
    target: str,
    expected_active: str | None,
) -> None:
    roadmap_id = env.named(roadmap)
    if target == "newer":
        _in_admin_session(
            worker_database, lambda s: seeding.save(s, env.alpha, roadmap_id, "save-for-conflict")
        )
        target_id, _ = _latest_snapshot(worker_database, env.alpha, roadmap_id)
    else:
        target_id = env.named(target)
    if expected_active is None:
        expected_id = None
    elif expected_active == "stale":
        expected_id = uuid.uuid7()
    else:
        expected_id = env.named(expected_active)

    before_rev = _revision(worker_database, roadmap_id)
    before_pubs = [
        (p.id, p.snapshot_id, p.ended_at) for p in _publications(worker_database, roadmap_id)
    ]
    key = uuid.uuid4()

    response = post(
        "publish",
        roadmap_id,
        key=key,
        snapshot_id=target_id,
        expected_published_snapshot_id=expected_id,
        note=PLANTED,
    )

    assert (response.status_code, response.json()) == (409, PUBLICATION_CONFLICT)
    assert PLANTED not in response.text
    assert PLANTED not in str(lines.read())
    assert _change_sets(worker_database) == []
    assert _revision(worker_database, roadmap_id) == before_rev
    assert [
        (p.id, p.snapshot_id, p.ended_at) for p in _publications(worker_database, roadmap_id)
    ] == before_pubs

    # Key was not persisted; retrying with the real active publication succeeds.
    actual_active = next(
        (p.snapshot_id for p in _publications(worker_database, roadmap_id) if p.ended_at is None),
        None,
    )
    retried = post(
        "publish",
        roadmap_id,
        key=key,
        snapshot_id=target_id,
        expected_published_snapshot_id=actual_active,
    )
    assert retried.status_code == 200, retried.text


def test_a_concurrent_co_lead_publication_causes_409_publication_conflict_under_lock(
    app: FastAPI, post: Post, env: PublishFixture, worker_database: str
) -> None:
    """STY-185 D8: silent overwrite of a co-lead's newer publication is blocked under lock."""

    def co_lead_publishes_s2(_connection: Connection) -> None:
        _in_admin_session(
            worker_database,
            lambda s: _publish_snapshot_now(s, env.alpha, env.draft, env.draft_s2, "co-lead-pub"),
        )

    with before_first(app.state.engine, OPEN, co_lead_publishes_s2) as ran:
        response = post(
            "publish",
            env.draft,
            snapshot_id=env.draft_s1,
            expected_published_snapshot_id=None,
        )

    assert len(ran) == 1
    assert (response.status_code, response.json()) == (409, PUBLICATION_CONFLICT)
    assert _change_sets(worker_database) == []
    [active] = _publications(worker_database, env.draft)
    assert (active.snapshot_id, active.ended_at) == (env.draft_s2, None)


# S2: idempotent replay and request_hash conflicts (including snapshotId, precondition, note).


@pytest.mark.parametrize(("action", "roadmap"), [("publish", "draft"), ("unpublish", "published")])
def test_an_exact_replay_writes_nothing_and_answers_the_roadmap_as_it_is_now(
    post: Post, env: PublishFixture, worker_database: str, action: Action, roadmap: str
) -> None:
    """Replayed after a change the call would act on, so only a replay leaves it be."""
    roadmap_id = env.named(roadmap)
    key = uuid.uuid4()
    first = (
        post(
            "publish",
            roadmap_id,
            person_id=env.lead,
            key=key,
            snapshot_id=env.draft_s2,
            expected_published_snapshot_id=None,
            note="  Replay note  ",
        )
        if action == "publish"
        else post("unpublish", roadmap_id, person_id=env.lead, key=key, note="  Replay note  ")
    )
    assert first.status_code == 200, first.text
    # A newer draft, or a publication an unpublish would end.
    if action == "publish":
        _in_admin_session(worker_database, lambda s: seeding.save(s, env.alpha, roadmap_id, "s"))
    else:
        _in_admin_session(worker_database, lambda s: _publish_now(s, env.alpha, roadmap_id, "s"))
    publications = [(p.id, p.ended_at) for p in _publications(worker_database, roadmap_id)]

    replay = (
        post(
            "publish",
            roadmap_id,
            person_id=env.lead,
            key=key,
            snapshot_id=env.draft_s2,
            expected_published_snapshot_id=None,
            note="Replay note",
        )
        if action == "publish"
        else post("unpublish", roadmap_id, person_id=env.lead, key=key, note="Replay note")
    )

    _assert_answers(
        replay,
        roadmap_id,
        revision=first.json()["revision"] + 1,
        canEdit=True,
    )
    _assert_status(
        replay,
        worker_database,
        env.alpha,
        published=True,
        has_unpublished_changes=action == "publish",
    )
    assert len(_change_sets(worker_database)) == 1
    assert [(p.id, p.ended_at) for p in _publications(worker_database, roadmap_id)] == publications


@pytest.mark.parametrize(("action", "roadmap"), [("publish", "draft"), ("unpublish", "published")])
def test_omitted_and_null_notes_hash_identically_for_replay(
    post: Post, env: PublishFixture, worker_database: str, action: Action, roadmap: str
) -> None:
    """STY-185 D4: `note: null` and omitted `note` both normalise to `None` in `request_hash`."""
    roadmap_id = env.named(roadmap)
    key = uuid.uuid4()
    if action == "publish":
        first = post(
            "publish",
            roadmap_id,
            key=key,
            snapshot_id=env.draft_s2,
            expected_published_snapshot_id=None,
            note=None,
        )
        replay = post(
            "publish",
            roadmap_id,
            key=key,
            snapshot_id=env.draft_s2,
            expected_published_snapshot_id=None,
        )
    else:
        first = post("unpublish", roadmap_id, key=key, note=None)
        replay = post("unpublish", roadmap_id, key=key)

    assert (first.status_code, replay.status_code) == (200, 200)
    assert replay.json() == first.json()
    [cs] = _change_sets(worker_database)
    assert cs.note is None


def test_a_replay_on_a_roadmap_since_retired_answers_not_found(
    post: Post, env: PublishFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    assert (
        post(
            "publish",
            env.draft,
            key=key,
            snapshot_id=env.draft_s2,
            expected_published_snapshot_id=None,
        ).status_code
        == 200
    )
    _in_admin_session(worker_database, lambda s: seeding.retire(s, env.alpha, env.draft, "since"))

    replay = post(
        "publish",
        env.draft,
        key=key,
        snapshot_id=env.draft_s2,
        expected_published_snapshot_id=None,
    )

    assert (replay.status_code, replay.json()) == (404, NOT_FOUND)


def test_a_replay_by_a_lead_since_unassigned_answers_forbidden(
    post: Post, env: PublishFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    assert (
        post(
            "publish",
            env.draft,
            person_id=env.lead,
            key=key,
            snapshot_id=env.draft_s2,
            expected_published_snapshot_id=None,
        ).status_code
        == 200
    )
    _in_admin_session(worker_database, lambda s: seeding.unassign(s, env.alpha, env.lead, "since"))

    replay = post(
        "publish",
        env.draft,
        person_id=env.lead,
        key=key,
        snapshot_id=env.draft_s2,
        expected_published_snapshot_id=None,
    )

    assert (replay.status_code, replay.json()["code"]) == (403, "authz.forbidden")


@pytest.mark.parametrize(
    ("case", "kwargs"),
    [
        ("other-snapshot", {"snapshot_id": "draft_s1", "expected": None, "note": "First"}),
        (
            "other-precondition",
            {"snapshot_id": "draft_s2", "expected": "draft_s1", "note": "First"},
        ),
        ("other-note", {"snapshot_id": "draft_s2", "expected": None, "note": PLANTED}),
        ("omitted-note", {"snapshot_id": "draft_s2", "expected": None, "note": _OMIT}),
    ],
    ids=["other-snapshot", "other-precondition", "other-note", "omitted-note"],
)
def test_a_publish_key_reused_with_a_different_payload_answers_409_without_leaking_note(  # noqa: PLR0913, PLR0917
    post: Post,
    env: PublishFixture,
    worker_database: str,
    lines: Lines,
    case: str,  # noqa: ARG001 - pytest id
    kwargs: dict[str, Any],
) -> None:
    key = uuid.uuid4()
    first = post(
        "publish",
        env.draft,
        key=key,
        snapshot_id=env.draft_s2,
        expected_published_snapshot_id=None,
        note="First",
    )
    assert first.status_code == 200
    before = (_revision(worker_database, env.draft), _change_set_ids(worker_database))

    expected = None if kwargs["expected"] is None else env.named(kwargs["expected"])
    response = post(
        "publish",
        env.draft,
        key=key,
        snapshot_id=env.named(kwargs["snapshot_id"]),
        expected_published_snapshot_id=expected,
        note=kwargs["note"],
    )

    assert (response.status_code, response.json()["code"]) == (409, "request.idempotency_conflict")
    assert PLANTED not in response.text
    assert PLANTED not in str(lines.read())
    assert (_revision(worker_database, env.draft), _change_set_ids(worker_database)) == before


def test_an_unpublish_key_reused_with_a_different_note_answers_409_without_leaking_note(
    post: Post, env: PublishFixture, worker_database: str, lines: Lines
) -> None:
    key = uuid.uuid4()
    assert post("unpublish", env.published, key=key, note="First").status_code == 200
    before = (_revision(worker_database, env.published), _change_set_ids(worker_database))

    for other_note in (PLANTED, _OMIT):
        response = post("unpublish", env.published, key=key, note=other_note)
        assert (response.status_code, response.json()["code"]) == (
            409,
            "request.idempotency_conflict",
        )
        assert PLANTED not in response.text
    assert PLANTED not in str(lines.read())
    assert (_revision(worker_database, env.published), _change_set_ids(worker_database)) == before


@pytest.mark.parametrize(
    ("second_action", "second_roadmap", "second_person"),
    [
        pytest.param("unpublish", "draft", "admin", id="other-action"),
        pytest.param("publish", "published", "admin", id="other-roadmap"),
        pytest.param("publish", "draft", "lead", id="other-actor"),
    ],
)
def test_a_key_reused_for_another_call_is_refused_and_nothing_is_kept(  # noqa: PLR0913, PLR0917
    post: Post,
    env: PublishFixture,
    worker_database: str,
    second_action: Action,
    second_roadmap: str,
    second_person: str,
) -> None:
    key = uuid.uuid4()
    assert (
        post(
            "publish",
            env.draft,
            key=key,
            snapshot_id=env.draft_s2,
            expected_published_snapshot_id=None,
        ).status_code
        == 200
    )
    before = (_revision(worker_database, env.published), _change_set_ids(worker_database))

    response = post(
        second_action,
        env.named(second_roadmap),
        person_id=env.named(second_person),
        key=key,
    )

    assert (response.status_code, response.json()["code"]) == (409, "request.idempotency_conflict")
    assert (_revision(worker_database, env.published), _change_set_ids(worker_database)) == before


# Refusal order and non-leakage on 403 / 404.


@pytest.mark.parametrize(
    ("roadmap", "person"),
    [("retired", "other_lead"), ("other_tenant_roadmap", "admin")],
    ids=["retired, to a lead not assigned", "another tenant's, to an admin"],
)
def test_a_retired_or_other_tenant_s_roadmap_answers_not_found(  # noqa: PLR0913, PLR0917
    post: Post, env: PublishFixture, worker_database: str, lines: Lines, roadmap: str, person: str
) -> None:
    response = post("publish", env.named(roadmap), person_id=env.named(person), note=PLANTED)

    assert (response.status_code, response.json()) == (404, NOT_FOUND)
    assert PLANTED not in response.text
    assert PLANTED not in str(lines.read())
    assert _change_sets(worker_database) == []


def test_a_lead_not_assigned_to_an_active_roadmap_is_forbidden_and_nothing_is_kept(
    post: Post, env: PublishFixture, worker_database: str, lines: Lines
) -> None:
    before = _revision(worker_database, env.draft)

    response = post("publish", env.draft, person_id=env.other_lead, note=PLANTED)

    assert (response.status_code, response.json()["code"]) == (403, "authz.forbidden")
    assert PLANTED not in response.text
    assert PLANTED not in str(lines.read())
    assert _change_sets(worker_database) == []
    assert _revision(worker_database, env.draft) == before


@pytest.mark.parametrize(
    ("roadmap", "person", "status"),
    [("retired", "admin", 404), ("published", "other_lead", 403)],
)
def test_unpublishing_refuses_as_publishing_does(  # noqa: PLR0913, PLR0917
    post: Post,
    env: PublishFixture,
    worker_database: str,
    lines: Lines,
    roadmap: str,
    person: str,
    status: int,
) -> None:
    response = post("unpublish", env.named(roadmap), person_id=env.named(person), note=PLANTED)

    assert response.status_code == status
    assert PLANTED not in response.text
    assert PLANTED not in str(lines.read())
    assert _change_sets(worker_database) == []


def test_a_lead_not_assigned_is_forbidden_before_any_key_is_looked_up(
    post: Post, env: PublishFixture, worker_database: str
) -> None:
    """A key someone else committed answers `403`, never `409`: no key is probed."""
    key = uuid.uuid4()
    assert (
        post(
            "publish",
            env.draft,
            key=key,
            snapshot_id=env.draft_s2,
            expected_published_snapshot_id=None,
        ).status_code
        == 200
    )

    response = post(
        "publish",
        env.draft,
        person_id=env.other_lead,
        key=key,
        snapshot_id=env.draft_s2,
        expected_published_snapshot_id=None,
    )

    assert (response.status_code, response.json()["code"]) == (403, "authz.forbidden")
    assert len(_change_sets(worker_database)) == 1


@pytest.mark.parametrize(
    ("change", "status", "code"),
    [("retire", 404, "request.not_found"), ("unassign", 403, "authz.forbidden")],
)
def test_a_retirement_or_unassignment_committed_before_the_lock_is_seen_under_it(  # noqa: PLR0913, PLR0917
    app: FastAPI,
    post: Post,
    env: PublishFixture,
    worker_database: str,
    change: str,
    status: int,
    code: str,
) -> None:
    """Checked before the open and again once it holds the roadmap, catching what came between."""

    def change_first(_connection: Connection) -> None:
        def concurrently(session: Session) -> None:
            if change == "retire":
                seeding.retire(session, env.alpha, env.draft, "concurrent")
            else:
                seeding.unassign(session, env.alpha, env.lead, "concurrent")

        _in_admin_session(worker_database, concurrently)

    with before_first(app.state.engine, OPEN, change_first) as ran:
        response = post(
            "publish",
            env.draft,
            person_id=env.lead,
            snapshot_id=env.draft_s2,
            expected_published_snapshot_id=None,
        )

    assert len(ran) == 1
    assert (response.status_code, response.json()["code"]) == (status, code)
    assert _change_sets(worker_database) == []


# Request validation, media-type guard (STY-105 D8), and 422 non-leakage.


@pytest.mark.parametrize("action", ACTIONS)
@pytest.mark.parametrize(
    "content_type", [None, "text/plain"], ids=["no content-type", "text/plain"]
)
def test_publish_and_unpublish_require_json_media_type(  # noqa: PLR0913, PLR0917
    app: FastAPI,
    client: TestClient,
    env: PublishFixture,
    worker_database: str,
    action: Action,
    content_type: str | None,
) -> None:
    headers = _as(app, env.admin, json_headers=False) | {"Idempotency-Key": str(uuid.uuid4())}
    if content_type is not None:
        headers["Content-Type"] = content_type

    response = client.post(
        f"{ROADMAPS}/{env.draft}/{action}",
        headers=headers,
        content=b"{}" if content_type is not None else b"",
    )

    assert (response.status_code, response.json()["code"]) == (
        415,
        "request.unsupported_media_type",
    )
    assert _change_sets(worker_database) == []


@pytest.mark.parametrize("action", ACTIONS)
def test_publish_and_unpublish_require_a_json_body(
    app: FastAPI,
    client: TestClient,
    env: PublishFixture,
    worker_database: str,
    action: Action,
) -> None:
    headers = _as(app, env.admin) | {"Idempotency-Key": str(uuid.uuid4())}

    response = client.post(f"{ROADMAPS}/{env.draft}/{action}", headers=headers)

    assert (response.status_code, response.json()["code"]) == (422, "request.invalid")
    assert response.json()["params"] == {"errors": [{"loc": ["body"], "type": "missing"}]}
    assert _change_sets(worker_database) == []


@pytest.mark.parametrize("action", ACTIONS)
@pytest.mark.parametrize(
    ("note", "error_type"),
    [
        (" \t\n\u3000 ", "too_short"),
        (f"{PLANTED}{'x' * NOTE_MAX_LENGTH}", "too_long"),
        (f"{PLANTED}\u0000", "text_not_storable"),
    ],
    ids=["blank-only", "over-length", "nul"],
)
def test_invalid_note_answers_422_without_echoing_or_logging_note(  # noqa: PLR0913, PLR0917
    post: Post,
    env: PublishFixture,
    worker_database: str,
    lines: Lines,
    action: Action,
    note: str,
    error_type: str,
) -> None:
    response = post(action, env.draft, note=note)

    assert (response.status_code, response.json()["code"]) == (422, "request.invalid")
    assert response.json()["params"] == {"errors": [{"loc": ["body", "note"], "type": error_type}]}
    assert PLANTED not in response.text
    assert PLANTED not in str(lines.read())
    assert _change_sets(worker_database) == []


@pytest.mark.parametrize("action", ACTIONS)
def test_unknown_body_key_is_refused_without_echoing_the_key(
    post: Post, env: PublishFixture, worker_database: str, action: Action
) -> None:
    base = (
        {"snapshotId": str(env.draft_s2), "expectedPublishedSnapshotId": None}
        if action == "publish"
        else {}
    )
    response = post(action, env.draft, body={**base, SUBMITTED: 1})

    assert (response.status_code, response.json()["code"]) == (422, "request.invalid")
    assert response.json()["params"] == {"errors": [{"loc": ["body"], "type": "extra_forbidden"}]}
    assert SUBMITTED not in response.text
    assert _change_sets(worker_database) == []


@pytest.mark.parametrize(
    ("action", "key", "error_type"),
    [("publish", SUBMITTED, "uuid_parsing"), ("unpublish", None, "missing")],
)
def test_a_missing_or_malformed_idempotency_key_is_refused(  # noqa: PLR0913, PLR0917
    app: FastAPI,
    client: TestClient,
    env: PublishFixture,
    worker_database: str,
    action: Action,
    key: str | None,
    error_type: str,
) -> None:
    headers = _as(app, env.admin)
    if key is not None:
        headers["Idempotency-Key"] = key
    body = (
        {"snapshotId": str(env.draft_s2), "expectedPublishedSnapshotId": None}
        if action == "publish"
        else {}
    )

    response = client.post(f"{ROADMAPS}/{env.draft}/{action}", headers=headers, json=body)

    assert (response.status_code, response.json()["params"]["errors"]) == (
        422,
        [{"loc": ["header", "Idempotency-Key"], "type": error_type}],
    )
    assert SUBMITTED not in response.text
    assert _change_sets(worker_database) == []


def test_a_malformed_roadmap_id_is_refused(post: Post) -> None:
    response = post("publish", SUBMITTED)

    assert (response.status_code, response.json()["params"]["errors"]) == (
        422,
        [{"loc": ["path", "roadmapId"], "type": "uuid_parsing"}],
    )
    assert SUBMITTED not in response.text


@pytest.mark.parametrize(("action", "roadmap"), [("publish", "draft"), ("unpublish", "published")])
def test_publish_and_unpublish_report_only_the_callers_scratch_across_writes_no_ops_and_replays(  # noqa: PLR0913, PLR0917
    database_url: str,
    engine: Engine,
    sessions: sessionmaker[Session],
    env: PublishFixture,
    worker_database: str,
    action: Action,
    roadmap: str,
) -> None:
    """STY-183 S5/D7: write, replay and convergent no-op report only the caller's own scratch."""
    roadmap_id = env.named(roadmap)
    app = create_app(make_settings(database_url))
    app.state.engine.dispose()
    app.state.engine = engine
    app.state.sessions = sessions

    def call(
        person_id: uuid.UUID,
        *,
        call_action: Action = action,
        key: uuid.UUID | None = None,
        expected: uuid.UUID | None = None,
    ) -> httpx2.Response:
        headers = _as(app, person_id) | {"Idempotency-Key": str(key or uuid.uuid4())}
        if call_action == "publish":
            latest, _ = _latest_snapshot(worker_database, env.alpha, roadmap_id)
            payload: dict[str, Any] = {
                "snapshotId": str(latest),
                "expectedPublishedSnapshotId": None if expected is None else str(expected),
            }
        else:
            payload = {}
        return client.post(f"{ROADMAPS}/{roadmap_id}/{call_action}", headers=headers, json=payload)

    # Admin holds a scratch; Lead does not.
    with harness.admin_session(worker_database) as session:
        session.add(seeding.scratch(env.alpha, roadmap_id, env.admin))
        session.commit()
    key = uuid.uuid4()
    no_op_modes: list[tuple[str, str]] = []
    with TestClient(app) as client:
        # Normal write without caller's own scratch (despite Admin's scratch) -> False.
        written = call(env.lead, key=key)
        _assert_answers(written, roadmap_id, hasScratch=False)

        # Lead creates their own scratch: replay and convergent no-op both report True.
        with harness.admin_session(worker_database) as session:
            session.add(seeding.scratch(env.alpha, roadmap_id, env.lead))
            session.commit()
        replayed = call(env.lead, key=key)
        _assert_answers(replayed, roadmap_id, hasScratch=True)
        with before_first(
            engine,
            "FROM roadmap_scratches",
            lambda connection: no_op_modes.append(transaction_mode(connection)),
        ):
            no_op_with_scratch = call(env.lead)
        _assert_answers(no_op_with_scratch, roadmap_id, hasScratch=True)
        assert no_op_modes == [("repeatable read", "on")]

        # Pooled connection returns to default mode after `roll_back_unchanged`'s snapshot.
        with engine.connect() as connection:
            assert transaction_mode(connection) == ("read committed", "off")

        # Removing Lead's scratch leaves Admin's intact: Lead's no-op now reports False,
        # while Admin's normal/no-op call reports True.
        with harness.admin_session(worker_database) as session:
            session.execute(
                delete(RoadmapScratch).where(
                    RoadmapScratch.roadmap_id == roadmap_id,
                    RoadmapScratch.person_id == env.lead,
                )
            )
            session.commit()
        no_op_without_scratch = call(env.lead)
        _assert_answers(no_op_without_scratch, roadmap_id, hasScratch=False)
        admin_no_op = call(env.admin)
        _assert_answers(admin_no_op, roadmap_id, hasScratch=True)

    # Normal write path WITH the caller's own scratch also reports True without deleting it.
    other_action: Action = "unpublish" if action == "publish" else "publish"
    with TestClient(app) as client:
        flipped = call(env.admin, call_action=other_action)
        _assert_answers(flipped, roadmap_id, hasScratch=True)
    assert (
        harness.count_rows(
            worker_database,
            RoadmapScratch,
            RoadmapScratch.roadmap_id == roadmap_id,
            RoadmapScratch.person_id == env.admin,
        )
        == 1
    )
