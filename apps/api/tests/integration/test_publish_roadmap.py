"""STY-141 S1-S3: `POST …/roadmaps/{roadmapId}/publish` and `…/unpublish`.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected. Which roles reach the routes (a Viewer answered 403), their
same-origin and person guards and the cross-tenant sweep are `test_authorisation.py`'s;
which callers may change one roadmap is `test_edit_rights.py`'s, each route wired to it
once here; what the database holds a publication to is `test_publications.py`'s.
"""

import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import datetime
from typing import Final, Literal

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Connection, Engine, delete, select
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.app import create_app
from roadmaps_api.authz import PERSON_ASSERTION_HEADER, ShippedRoleKey, get_current_principal
from roadmaps_api.models import (
    ChangeSet,
    ChangeSetSignoff,
    Publication,
    Roadmap,
    RoadmapScratch,
    Snapshot,
)
from roadmaps_api.repositories.publications import PublicationsRepository
from tests import harness, seeding
from tests.support import (
    RESPONSE_HEADERS,
    SAME_ORIGIN_HEADERS,
    before_first,
    make_principal,
    make_settings,
    transaction_mode,
)
from tools.seed.factories import latest_roadmap_snapshot_id

ROADMAPS: Final = "/api/v1/tenants/alpha/roadmaps"
NOT_FOUND: Final = {
    "detail": "Nothing is found at this path.",
    "code": "request.not_found",
    "params": {},
}
SUBMITTED: Final = "SUBMITTED-VALUE"
type Action = Literal["publish", "unpublish"]
ACTIONS: Final[tuple[Action, ...]] = ("publish", "unpublish")


@dataclass(frozen=True)
class PublishFixture:
    alpha: uuid.UUID
    admin: uuid.UUID
    lead: uuid.UUID
    other_lead: uuid.UUID
    # Unpublished, saved once after its import: two snapshots, the latest its save's.
    draft: uuid.UUID
    # Published at its latest snapshot.
    published: uuid.UUID
    retired: uuid.UUID
    other_tenant_roadmap: uuid.UUID

    def named(self, name: str) -> uuid.UUID:
        return getattr(self, name)


def _publish_now(session: Session, tenant_id: uuid.UUID, roadmap_id: uuid.UUID, key: str) -> None:
    """The roadmap's latest snapshot published at `clock_timestamp()`, as the app does.

    Not `seeding.publish`, which publishes at `SEED_TIME`: a publication committed while a
    request waits must start after that request's transaction did.
    """
    with seeding.roadmap_change_set(
        session, tenant_id, roadmap_id, key, kind="publish"
    ) as change_set_id:
        publications = PublicationsRepository(session, tenant_id, roadmap_id)
        if (active := publications.active()) is not None:
            publications.end(active.id, change_set_id=change_set_id)
        publications.publish(publications.latest_snapshot_id(), change_set_id=change_set_id)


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
        seeding.save(session, alpha, draft, "draft-save")
        published = seeding.roadmap(session, alpha, "published", published=True).id
        retired = seeding.roadmap(session, alpha, "retired").id
        seeding.retire(session, alpha, retired, "retire")
        other_tenant_roadmap = seeding.roadmap(session, beta, "other").id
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
            admin=admin,
            lead=lead,
            other_lead=other_lead,
            draft=draft,
            published=published,
            retired=retired,
            other_tenant_roadmap=other_tenant_roadmap,
        )


@pytest.fixture
def app(database_url: str) -> FastAPI:
    return create_app(make_settings(database_url))


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


def _as(app: FastAPI, person_id: uuid.UUID) -> dict[str, str]:
    """Signs the person in and returns their write's guard headers."""
    principal = make_principal(person_id)
    app.dependency_overrides[get_current_principal] = lambda: principal
    return {**SAME_ORIGIN_HEADERS, PERSON_ASSERTION_HEADER: str(person_id)}


type Post = Callable[..., httpx2.Response]


@pytest.fixture
def post(app: FastAPI, client: TestClient, env: PublishFixture) -> Post:
    """POSTs the action on the roadmap, bodyless, as the Admin unless another is given.

    Each call takes a new idempotency key unless one is given.
    """

    def _post(
        action: Action,
        roadmap_id: uuid.UUID | str,
        *,
        person_id: uuid.UUID | None = None,
        key: uuid.UUID | None = None,
    ) -> httpx2.Response:
        headers = _as(app, person_id or env.admin) | {"Idempotency-Key": str(key or uuid.uuid4())}
        return client.post(f"{ROADMAPS}/{roadmap_id}/{action}", headers=headers)

    return _post


def _change_set_ids(worker_database: str) -> list[uuid.UUID]:
    return [change_set.id for change_set in _change_sets(worker_database)]


def _change_sets(worker_database: str) -> list[ChangeSet]:
    """The change sets people made, oldest first."""
    with harness.admin_session(worker_database) as session:
        return list(
            session.scalars(
                select(ChangeSet).where(ChangeSet.actor_kind == "person").order_by(ChangeSet.id)
            )
        )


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
) -> uuid.UUID:
    with harness.admin_session(worker_database) as session:
        return latest_roadmap_snapshot_id(session, tenant_id, roadmap_id)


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
    env: PublishFixture,
    *,
    published: bool,
    has_unpublished_changes: bool = False,
) -> None:
    body = response.json()
    roadmap_id = uuid.UUID(body["id"])
    assert "published" not in body
    latest = _latest_snapshot(worker_database, env.alpha, roadmap_id)
    assert body["latestSnapshot"] == {
        "id": str(latest),
        "revision": _snapshot_revision(worker_database, latest),
    }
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


def _in_admin_session(worker_database: str, write: Callable[[Session], None]) -> None:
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


# S1: publishing pins the latest snapshot, superseding an older publication.


def test_an_admin_publishes_a_roadmap_s_latest_snapshot_in_a_publish_change_set(
    post: Post, env: PublishFixture, worker_database: str
) -> None:
    latest = _latest_snapshot(worker_database, env.alpha, env.draft)

    response = post("publish", env.draft)

    _assert_answers(
        response,
        env.draft,
        revision=3,
        canEdit=True,
        canPublish=True,
        hasScratch=False,
    )
    # `roadmaps.revision` (3) > `latestSnapshot.revision` (2), yet `hasUnpublishedChanges` is False.
    _assert_status(
        response,
        worker_database,
        env,
        published=True,
        has_unpublished_changes=False,
    )
    assert response.json()["latestSnapshot"] == {"id": str(latest), "revision": 2}
    assert response.json()["publication"]["revision"] == 2
    [change_set] = _change_sets(worker_database)
    assert (change_set.scope_id, change_set.kind, change_set.actor_person_id) == (
        env.draft,
        "publish",
        env.admin,
    )
    assert (change_set.base_revision, change_set.revision) == (2, 3)
    assert _signed_off(worker_database, change_set.id)
    [publication] = _publications(worker_database, env.draft)
    assert (publication.snapshot_id, publication.published_by_change_set_id) == (
        latest,
        change_set.id,
    )
    assert publication.ended_at is None
    assert _revision(worker_database, env.draft) == 3


def test_publishing_after_a_newer_save_ends_the_older_publication_before_adding_its_own(
    post: Post, env: PublishFixture, worker_database: str
) -> None:
    _in_admin_session(worker_database, lambda s: seeding.save(s, env.alpha, env.published, "newer"))
    latest = _latest_snapshot(worker_database, env.alpha, env.published)

    response = post("publish", env.published, person_id=env.lead)

    _assert_answers(response, env.published, revision=4, canEdit=True)
    _assert_status(
        response,
        worker_database,
        env,
        published=True,
        has_unpublished_changes=False,
    )
    [change_set] = _change_sets(worker_database)
    older, newer = _publications(worker_database, env.published)
    assert older.snapshot_id != latest
    assert (older.ended_by_change_set_id, newer.published_by_change_set_id) == (
        change_set.id,
        change_set.id,
    )
    assert older.ended_at is not None
    assert older.ended_at >= older.published_at
    assert (newer.snapshot_id, newer.ended_at) == (latest, None)


# S2: unpublishing ends the active publication.


def test_an_assigned_lead_unpublishes_a_roadmap_ending_its_publication(
    post: Post, env: PublishFixture, worker_database: str
) -> None:
    response = post("unpublish", env.published, person_id=env.lead)

    _assert_answers(
        response,
        env.published,
        revision=3,
        canEdit=True,
        canPublish=True,
        hasScratch=False,
    )
    _assert_status(
        response,
        worker_database,
        env,
        published=False,
        has_unpublished_changes=False,
    )
    [change_set] = _change_sets(worker_database)
    assert (change_set.kind, change_set.actor_person_id) == ("unpublish", env.lead)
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
            _publish_now(session, env.alpha, env.draft, "concurrent")
            if action == "publish":
                # A newer draft, so this request's publication supersedes the one above.
                seeding.save(session, env.alpha, env.draft, "concurrent-save")

        _in_admin_session(worker_database, concurrently)

    with before_first(app.state.engine, OPEN, publish_first) as ran:
        response = post(action, env.draft)

    assert len(ran) == 1
    _assert_answers(response, env.draft)
    _assert_status(
        response,
        worker_database,
        env,
        published=action == "publish",
        has_unpublished_changes=False,
    )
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


# S1, S2: a call already made keeps no change set.


@pytest.mark.parametrize(("action", "roadmap"), [("publish", "published"), ("unpublish", "draft")])
def test_a_call_already_made_keeps_no_change_set_and_its_key_is_judged_afresh(
    post: Post, env: PublishFixture, worker_database: str, action: Action, roadmap: str
) -> None:
    roadmap_id = env.named(roadmap)
    published = action == "publish"
    before = (_revision(worker_database, roadmap_id), _publications(worker_database, roadmap_id))
    key = uuid.uuid4()

    response = post(action, roadmap_id, key=key)

    _assert_answers(response, roadmap_id, revision=before[0], canEdit=True)
    _assert_status(
        response,
        worker_database,
        env,
        published=published,
        has_unpublished_changes=False,
    )
    assert _change_sets(worker_database) == []
    after = (_revision(worker_database, roadmap_id), _publications(worker_database, roadmap_id))
    assert [(p.id, p.ended_at) for p in after[1]] == [(p.id, p.ended_at) for p in before[1]]
    assert after[0] == before[0]

    # Made needed since, the same key now changes the roadmap.
    if action == "publish":
        _in_admin_session(worker_database, lambda s: seeding.save(s, env.alpha, roadmap_id, "s"))
    else:
        _in_admin_session(worker_database, lambda s: _publish_now(s, env.alpha, roadmap_id, "s"))
    again = post(action, roadmap_id, key=key)

    _assert_answers(again, roadmap_id)
    _assert_status(
        again,
        worker_database,
        env,
        published=published,
        has_unpublished_changes=False,
    )
    [change_set] = _change_sets(worker_database)
    assert (change_set.kind, change_set.idempotency_key) == (action, str(key))


# S3: idempotent replay.


@pytest.mark.parametrize(("action", "roadmap"), [("publish", "draft"), ("unpublish", "published")])
def test_an_exact_replay_writes_nothing_and_answers_the_roadmap_as_it_is_now(
    post: Post, env: PublishFixture, worker_database: str, action: Action, roadmap: str
) -> None:
    """Replayed after a change the call would act on, so only a replay leaves it be."""
    roadmap_id = env.named(roadmap)
    key = uuid.uuid4()
    first = post(action, roadmap_id, person_id=env.lead, key=key)
    assert first.status_code == 200, first.text
    # A newer draft a publish would pin, or a publication an unpublish would end.
    if action == "publish":
        _in_admin_session(worker_database, lambda s: seeding.save(s, env.alpha, roadmap_id, "s"))
    else:
        _in_admin_session(worker_database, lambda s: _publish_now(s, env.alpha, roadmap_id, "s"))
    publications = [(p.id, p.ended_at) for p in _publications(worker_database, roadmap_id)]

    replay = post(action, roadmap_id, person_id=env.lead, key=key)

    _assert_answers(
        replay,
        roadmap_id,
        revision=first.json()["revision"] + 1,
        canEdit=True,
    )
    # After `publish` + newer `save`, the draft runs ahead of the active publication
    # (`hasUnpublishedChanges: True`); after `unpublish` + newer `publish`, the active
    # publication pins the latest snapshot (`hasUnpublishedChanges: False`).
    _assert_status(
        replay,
        worker_database,
        env,
        published=True,
        has_unpublished_changes=action == "publish",
    )
    assert len(_change_sets(worker_database)) == 1
    assert [(p.id, p.ended_at) for p in _publications(worker_database, roadmap_id)] == publications


def test_a_replay_on_a_roadmap_since_retired_answers_not_found(
    post: Post, env: PublishFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    assert post("publish", env.draft, key=key).status_code == 200
    _in_admin_session(worker_database, lambda s: seeding.retire(s, env.alpha, env.draft, "since"))

    replay = post("publish", env.draft, key=key)

    assert (replay.status_code, replay.json()) == (404, NOT_FOUND)


def test_a_replay_by_a_lead_since_unassigned_answers_forbidden(
    post: Post, env: PublishFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    assert post("publish", env.draft, person_id=env.lead, key=key).status_code == 200
    _in_admin_session(worker_database, lambda s: seeding.unassign(s, env.alpha, env.lead, "since"))

    replay = post("publish", env.draft, person_id=env.lead, key=key)

    assert (replay.status_code, replay.json()["code"]) == (403, "authz.forbidden")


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
    assert post("publish", env.draft, key=key).status_code == 200
    before = (_revision(worker_database, env.published), _change_set_ids(worker_database))

    response = post(
        second_action,
        env.named(second_roadmap),
        person_id=env.named(second_person),
        key=key,
    )

    assert (response.status_code, response.json()["code"]) == (409, "request.idempotency_conflict")
    assert (_revision(worker_database, env.published), _change_set_ids(worker_database)) == before


# S3: refusal order: a roadmap not found before a caller who may not change it, both
# before the open. Every caller against every missing, retired and other tenant's roadmap
# is `test_edit_rights.py`'s; the two routes share the check, each wired to it once below.


@pytest.mark.parametrize(
    ("roadmap", "person"),
    [("retired", "other_lead"), ("other_tenant_roadmap", "admin")],
    ids=["retired, to a lead not assigned", "another tenant's, to an admin"],
)
def test_a_retired_or_other_tenant_s_roadmap_answers_not_found(
    post: Post, env: PublishFixture, worker_database: str, roadmap: str, person: str
) -> None:
    response = post("publish", env.named(roadmap), person_id=env.named(person))

    assert (response.status_code, response.json()) == (404, NOT_FOUND)
    assert _change_sets(worker_database) == []


def test_a_lead_not_assigned_to_an_active_roadmap_is_forbidden_and_nothing_is_kept(
    post: Post, env: PublishFixture, worker_database: str
) -> None:
    before = _revision(worker_database, env.draft)

    response = post("publish", env.draft, person_id=env.other_lead)

    assert (response.status_code, response.json()["code"]) == (403, "authz.forbidden")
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
    roadmap: str,
    person: str,
    status: int,
) -> None:
    response = post("unpublish", env.named(roadmap), person_id=env.named(person))

    assert response.status_code == status
    assert _change_sets(worker_database) == []


def test_a_lead_not_assigned_is_forbidden_before_any_key_is_looked_up(
    post: Post, env: PublishFixture, worker_database: str
) -> None:
    """A key someone else committed answers `403`, never `409`: no key is probed."""
    key = uuid.uuid4()
    assert post("publish", env.draft, key=key).status_code == 200

    response = post("publish", env.draft, person_id=env.other_lead, key=key)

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
        response = post("publish", env.draft, person_id=env.lead)

    assert len(ran) == 1
    assert (response.status_code, response.json()["code"]) == (status, code)
    assert _change_sets(worker_database) == []


# S3: the request itself.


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

    response = client.post(f"{ROADMAPS}/{env.draft}/{action}", headers=headers)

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

    def call(person_id: uuid.UUID, key: uuid.UUID | None = None) -> httpx2.Response:
        headers = _as(app, person_id) | {"Idempotency-Key": str(key or uuid.uuid4())}
        return client.post(f"{ROADMAPS}/{roadmap_id}/{action}", headers=headers)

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
        headers = _as(app, env.admin) | {"Idempotency-Key": str(uuid.uuid4())}
        flipped = client.post(f"{ROADMAPS}/{roadmap_id}/{other_action}", headers=headers)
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
