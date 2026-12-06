"""STY-141 S1-S3: `POST …/roadmaps/{roadmapId}/publish` and `…/unpublish`.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected. Which roles reach the routes (a Viewer answered 403), their
same-origin and person guards and the cross-tenant sweep are `test_authorisation.py`'s;
which callers may change one roadmap rests on the roadmap and its assignments, so it is
here; what the database holds a publication to is `test_publications.py`'s.
"""

import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from typing import Final, Literal

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Connection, event, func, insert, select, update
from sqlalchemy.orm import Session

from roadmaps_api.app import create_app
from roadmaps_api.authz import PERSON_ASSERTION_HEADER, ShippedRoleKey, get_current_principal
from roadmaps_api.models import ChangeSet, ChangeSetSignoff, Publication, Roadmap, RoadmapAssignment
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import RESPONSE_HEADERS, SAME_ORIGIN_HEADERS, make_principal, make_settings
from tools.seed.factories import latest_roadmap_snapshot_id

ROADMAPS: Final = "/api/v1/tenants/alpha/roadmaps"
NOT_FOUND: Final = {
    "detail": "Nothing is found at this path.",
    "code": "request.not_found",
    "params": {},
}
SUBMITTED: Final = "SUBMITTED-VALUE"
# No roadmap's id in any tenant.
UNKNOWN_ROADMAP: Final = uuid.UUID("01950000-0000-7000-8000-0000000000ee")

type Action = Literal["publish", "unpublish"]
ACTIONS: Final[tuple[Action, ...]] = ("publish", "unpublish")


@dataclass(frozen=True)
class PublishFixture:
    alpha: uuid.UUID
    admin: uuid.UUID
    lead: uuid.UUID
    other_lead: uuid.UUID
    ended_lead: uuid.UUID
    # Unpublished, saved once after its import: two snapshots, the latest its save's.
    draft: uuid.UUID
    # Published at its latest snapshot.
    published: uuid.UUID
    retired: uuid.UUID
    other_tenant_roadmap: uuid.UUID

    def person(self, name: str) -> uuid.UUID:
        return getattr(self, name)

    def roadmap(self, name: str) -> uuid.UUID:
        return UNKNOWN_ROADMAP if name == "unknown" else getattr(self, name)


def _save(session: Session, tenant_id: uuid.UUID, roadmap_id: uuid.UUID, key: str) -> None:
    """A newer draft snapshot of the roadmap, in a `'system'` `'save'` change set."""
    with seeding.roadmap_change_set(session, tenant_id, roadmap_id, key, kind="save"):
        session.get_one(Roadmap, roadmap_id).title_en = f"Saved {key}"
        session.flush()


def _retire(session: Session, tenant_id: uuid.UUID, roadmap_id: uuid.UUID, key: str) -> None:
    """The roadmap retired, its active publication ended in the same change set."""
    with seeding.roadmap_change_set(
        session, tenant_id, roadmap_id, key, kind="retire"
    ) as change_set_id:
        session.execute(
            update(Publication)
            .where(Publication.roadmap_id == roadmap_id, Publication.ended_at.is_(None))
            .values(ended_at=func.now(), ended_by_change_set_id=change_set_id)
        )
        session.get_one(Roadmap, roadmap_id).retired_at = SEED_TIME
        session.flush()


def _unassign(session: Session, tenant_id: uuid.UUID, person_id: uuid.UUID, key: str) -> None:
    with seeding.access_change_set(session, tenant_id, key):
        for assignment in session.scalars(
            select(RoadmapAssignment).where(
                RoadmapAssignment.person_id == person_id, RoadmapAssignment.ended_at.is_(None)
            )
        ):
            assignment.ended_at = SEED_TIME
        session.flush()


def _publish_now(session: Session, tenant_id: uuid.UUID, roadmap_id: uuid.UUID, key: str) -> None:
    """The roadmap's latest snapshot published at the database's `now()`, as the app does."""
    with seeding.roadmap_change_set(
        session, tenant_id, roadmap_id, key, kind="publish"
    ) as change_set_id:
        session.execute(
            update(Publication)
            .where(Publication.roadmap_id == roadmap_id, Publication.ended_at.is_(None))
            .values(ended_at=func.now(), ended_by_change_set_id=change_set_id)
        )
        session.execute(
            insert(Publication).values(
                tenant_id=tenant_id,
                roadmap_id=roadmap_id,
                snapshot_id=latest_roadmap_snapshot_id(session, tenant_id, roadmap_id),
                published_by_change_set_id=change_set_id,
            )
        )


@pytest.fixture
def env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> PublishFixture:
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        admin, lead, other_lead, ended_lead, viewer = (
            seeding.person(session, name)[0].id
            for name in ("Admin", "Lead", "Other Lead", "Ended Lead", "Viewer")
        )
        draft = seeding.roadmap(session, alpha, "draft").id
        _save(session, alpha, draft, "draft-save")
        published = seeding.roadmap(session, alpha, "published", published=True).id
        retired = seeding.roadmap(session, alpha, "retired").id
        _retire(session, alpha, retired, "retire")
        other_tenant_roadmap = seeding.roadmap(session, beta, "other").id
        with seeding.access_change_set(session, alpha, "members"):
            roles = seeding.shipped_roles(session, alpha)
            for person_id, role_key in (
                (admin, ShippedRoleKey.ADMIN),
                (lead, ShippedRoleKey.PRODUCT_LEAD),
                (other_lead, ShippedRoleKey.PRODUCT_LEAD),
                (ended_lead, ShippedRoleKey.PRODUCT_LEAD),
                (viewer, ShippedRoleKey.VIEWER),
            ):
                seeding.membership(session, alpha, person_id, roles[role_key].id)
            for roadmap_id in (draft, published, retired):
                seeding.roadmap_assignment(session, alpha, roadmap_id, lead)
                seeding.roadmap_assignment(session, alpha, roadmap_id, ended_lead)
        _unassign(session, alpha, ended_lead, "unassign")
        session.commit()
        return PublishFixture(
            alpha=alpha,
            admin=admin,
            lead=lead,
            other_lead=other_lead,
            ended_lead=ended_lead,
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
        roadmap_id: uuid.UUID,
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

    _assert_answers(response, env.draft, published=True, revision=3, canEdit=True, canPublish=True)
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
    _in_admin_session(worker_database, lambda s: _save(s, env.alpha, env.published, "newer"))
    latest = _latest_snapshot(worker_database, env.alpha, env.published)

    response = post("publish", env.published, person_id=env.lead)

    _assert_answers(response, env.published, published=True, revision=4, canEdit=True)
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
        response, env.published, published=False, revision=3, canEdit=True, canPublish=True
    )
    [change_set] = _change_sets(worker_database)
    assert (change_set.kind, change_set.actor_person_id) == ("unpublish", env.lead)
    assert _signed_off(worker_database, change_set.id)
    [publication] = _publications(worker_database, env.published)
    assert publication.ended_by_change_set_id == change_set.id
    assert publication.ended_at is not None


# Ending a publication committed after the request's transaction began, while the request
# waited for the roadmap: `now()` would be before that publication's `published_at`.


@pytest.mark.parametrize("action", ACTIONS)
def test_a_publication_committed_after_the_request_began_is_ended_after_it_started(
    app: FastAPI, post: Post, env: PublishFixture, worker_database: str, action: Action
) -> None:
    committed: list[str] = []

    def publish_first(_connection: Connection, *args: object) -> None:
        if committed or "open_roadmap_change_set" not in str(args[1]):
            return

        def concurrently(session: Session) -> None:
            _publish_now(session, env.alpha, env.draft, "concurrent")
            if action == "publish":
                # A newer draft, so this request's publication supersedes the one above.
                _save(session, env.alpha, env.draft, "concurrent-save")

        _in_admin_session(worker_database, concurrently)
        committed.append(action)

    event.listen(app.state.engine, "before_cursor_execute", publish_first)
    try:
        response = post(action, env.draft)
    finally:
        event.remove(app.state.engine, "before_cursor_execute", publish_first)

    assert committed == [action]
    _assert_answers(response, env.draft, published=action == "publish")
    [change_set] = _change_sets(worker_database)
    [ended] = [p for p in _publications(worker_database, env.draft) if p.ended_at is not None]
    assert ended.ended_by_change_set_id == change_set.id
    assert ended.ended_at is not None
    assert ended.ended_at >= ended.published_at


# S1, S2: a call already made keeps no change set.


@pytest.mark.parametrize(("action", "roadmap"), [("publish", "published"), ("unpublish", "draft")])
def test_a_call_already_made_keeps_no_change_set_and_its_key_is_judged_afresh(
    post: Post, env: PublishFixture, worker_database: str, action: Action, roadmap: str
) -> None:
    roadmap_id = env.roadmap(roadmap)
    published = action == "publish"
    before = (_revision(worker_database, roadmap_id), _publications(worker_database, roadmap_id))
    key = uuid.uuid4()

    response = post(action, roadmap_id, key=key)

    _assert_answers(response, roadmap_id, published=published, revision=before[0], canEdit=True)
    assert _change_sets(worker_database) == []
    after = (_revision(worker_database, roadmap_id), _publications(worker_database, roadmap_id))
    assert [(p.id, p.ended_at) for p in after[1]] == [(p.id, p.ended_at) for p in before[1]]
    assert after[0] == before[0]

    # Made needed since, the same key now changes the roadmap.
    if action == "publish":
        _in_admin_session(worker_database, lambda s: _save(s, env.alpha, roadmap_id, "since"))
    else:
        _in_admin_session(worker_database, lambda s: _publish_now(s, env.alpha, roadmap_id, "s"))
    again = post(action, roadmap_id, key=key)

    _assert_answers(again, roadmap_id, published=published)
    [change_set] = _change_sets(worker_database)
    assert (change_set.kind, change_set.idempotency_key) == (action, str(key))


# S3: idempotent replay.


@pytest.mark.parametrize(("action", "roadmap"), [("publish", "draft"), ("unpublish", "published")])
def test_an_exact_replay_writes_nothing_and_answers_the_roadmap_as_it_is_now(
    post: Post, env: PublishFixture, worker_database: str, action: Action, roadmap: str
) -> None:
    roadmap_id = env.roadmap(roadmap)
    key = uuid.uuid4()
    first = post(action, roadmap_id, person_id=env.lead, key=key)
    _in_admin_session(worker_database, lambda s: _save(s, env.alpha, roadmap_id, "after"))

    replay = post(action, roadmap_id, person_id=env.lead, key=key)

    assert first.status_code == 200, first.text
    _assert_answers(
        replay,
        roadmap_id,
        published=first.json()["published"],
        revision=first.json()["revision"] + 1,
        canEdit=True,
    )
    assert len(_change_sets(worker_database)) == 1


@pytest.mark.parametrize("action", ACTIONS)
def test_a_replay_on_a_roadmap_since_retired_answers_not_found(
    post: Post, env: PublishFixture, worker_database: str, action: Action
) -> None:
    roadmap_id = env.draft if action == "publish" else env.published
    key = uuid.uuid4()
    assert post(action, roadmap_id, key=key).status_code == 200
    _in_admin_session(worker_database, lambda s: _retire(s, env.alpha, roadmap_id, "since"))

    replay = post(action, roadmap_id, key=key)

    assert (replay.status_code, replay.json()) == (404, NOT_FOUND)


@pytest.mark.parametrize("action", ACTIONS)
def test_a_replay_by_a_lead_since_unassigned_answers_forbidden(
    post: Post, env: PublishFixture, worker_database: str, action: Action
) -> None:
    roadmap_id = env.draft if action == "publish" else env.published
    key = uuid.uuid4()
    assert post(action, roadmap_id, person_id=env.lead, key=key).status_code == 200
    _in_admin_session(worker_database, lambda s: _unassign(s, env.alpha, env.lead, "since"))

    replay = post(action, roadmap_id, person_id=env.lead, key=key)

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
        env.roadmap(second_roadmap),
        person_id=env.person(second_person),
        key=key,
    )

    assert (response.status_code, response.json()["code"]) == (409, "request.idempotency_conflict")
    assert (_revision(worker_database, env.published), _change_set_ids(worker_database)) == before


# S3: refusal order: a roadmap not found before a caller who may not change it.


@pytest.mark.parametrize("action", ACTIONS)
@pytest.mark.parametrize("roadmap", ["retired", "unknown", "other_tenant_roadmap"])
@pytest.mark.parametrize("person", ["admin", "lead", "other_lead", "ended_lead"])
def test_a_retired_or_missing_roadmap_answers_not_found_to_every_caller(  # noqa: PLR0913, PLR0917
    post: Post,
    env: PublishFixture,
    worker_database: str,
    action: Action,
    roadmap: str,
    person: str,
) -> None:
    response = post(action, env.roadmap(roadmap), person_id=env.person(person))

    assert (response.status_code, response.json()) == (404, NOT_FOUND)
    assert _change_sets(worker_database) == []


@pytest.mark.parametrize("action", ACTIONS)
@pytest.mark.parametrize("person", ["other_lead", "ended_lead"])
def test_a_lead_not_assigned_to_an_active_roadmap_is_forbidden_and_nothing_is_kept(
    post: Post, env: PublishFixture, worker_database: str, action: Action, person: str
) -> None:
    roadmap_id = env.draft if action == "publish" else env.published
    before = _revision(worker_database, roadmap_id)

    response = post(action, roadmap_id, person_id=env.person(person))

    assert (response.status_code, response.json()["code"]) == (403, "authz.forbidden")
    assert _change_sets(worker_database) == []
    assert _revision(worker_database, roadmap_id) == before


@pytest.mark.parametrize("action", ACTIONS)
@pytest.mark.parametrize(
    ("change", "status", "code"),
    [("retire", 404, "request.not_found"), ("unassign", 403, "authz.forbidden")],
)
def test_a_retirement_or_unassignment_committed_before_the_lock_is_seen_under_it(  # noqa: PLR0913, PLR0917
    app: FastAPI,
    post: Post,
    env: PublishFixture,
    worker_database: str,
    action: Action,
    change: str,
    status: int,
    code: str,
) -> None:
    """Checked before the open and again once it holds the roadmap, catching what came between."""
    committed: list[str] = []

    def change_first(_connection: Connection, *args: object) -> None:
        if committed or "open_roadmap_change_set" not in str(args[1]):
            return

        def concurrently(session: Session) -> None:
            if change == "retire":
                _retire(session, env.alpha, env.draft, "concurrent")
            else:
                _unassign(session, env.alpha, env.lead, "concurrent")

        _in_admin_session(worker_database, concurrently)
        committed.append(change)

    if action == "unpublish":
        _in_admin_session(worker_database, lambda s: _publish_now(s, env.alpha, env.draft, "pub"))
    event.listen(app.state.engine, "before_cursor_execute", change_first)
    try:
        response = post(action, env.draft, person_id=env.lead)
    finally:
        event.remove(app.state.engine, "before_cursor_execute", change_first)

    assert committed == [change]
    assert (response.status_code, response.json()["code"]) == (status, code)
    assert _change_sets(worker_database) == []


# S3: the request itself.


@pytest.mark.parametrize("action", ACTIONS)
@pytest.mark.parametrize(("key", "error_type"), [(None, "missing"), (SUBMITTED, "uuid_parsing")])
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


@pytest.mark.parametrize("action", ACTIONS)
@pytest.mark.parametrize(
    "extra",
    [{"Content-Type": "text/plain"}, {}],
    ids=["not-json", "body-without-type"],
)
def test_a_body_that_is_not_json_is_refused(  # noqa: PLR0913, PLR0917
    app: FastAPI,
    client: TestClient,
    env: PublishFixture,
    worker_database: str,
    action: Action,
    extra: dict[str, str],
) -> None:
    headers = _as(app, env.admin) | {"Idempotency-Key": str(uuid.uuid4())} | extra

    response = client.post(f"{ROADMAPS}/{env.draft}/{action}", headers=headers, content=b"x")

    assert (response.status_code, response.json()["code"]) == (
        415,
        "request.unsupported_media_type",
    )
    assert _change_sets(worker_database) == []


def test_a_malformed_roadmap_id_is_refused(post: Post) -> None:
    response = post("publish", SUBMITTED)  # type: ignore[arg-type]

    assert (response.status_code, response.json()["params"]["errors"]) == (
        422,
        [{"loc": ["path", "roadmapId"], "type": "uuid_parsing"}],
    )
    assert SUBMITTED not in response.text
