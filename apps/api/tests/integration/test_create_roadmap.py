"""STY-128 S2-S4: `POST /api/v1/tenants/{tenantSlug}/roadmaps` creates a roadmap.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected. Which members reach the route, and its same-origin and person
guards, are `test_authorisation.py`'s; the short-name rule's cases are
`test_short_name.py`'s, and the wire model's refusals, one per short-name problem among
them, `test_create_roadmap_request.py`'s; how a unique violation is classified is
`test_unique_violations.py`'s.
"""

import hashlib
import json
import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any, Final, Protocol

import httpx2
import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from roadmaps_api.app import create_app
from roadmaps_api.authz import (
    PERSON_ASSERTION_HEADER,
    ShippedRoleKey,
    get_current_principal,
)
from roadmaps_api.models import (
    ChangeSet,
    ChangeSummary,
    Family,
    Publication,
    Roadmap,
    RoadmapAssignment,
    Snapshot,
)
from roadmaps_api.repositories.roadmaps import RoadmapsRepository
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import (
    RESPONSE_HEADERS,
    SAME_ORIGIN_HEADERS,
    make_principal,
    make_settings,
    statements_run,
)
from tools.seed.factories import RoadmapAssignmentInput, create_roadmap_assignment

URL: Final = "/api/v1/tenants/alpha/roadmaps"


@dataclass(frozen=True)
class CreateFixture:
    alpha: uuid.UUID
    admin: uuid.UUID
    lead: uuid.UUID
    other_lead: uuid.UUID
    family: uuid.UUID
    retired_family: uuid.UUID
    category: uuid.UUID
    retired_category: uuid.UUID
    other_tenant_family: uuid.UUID
    other_tenant_category: uuid.UUID
    other_tenant_roadmap: uuid.UUID


@pytest.fixture
def create_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> CreateFixture:
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        admin, lead, other_lead = (
            seeding.person(session, name)[0].id for name in ("Admin", "Lead", "Other Lead")
        )
        with seeding.access_change_set(session, alpha, "members"):
            roles = seeding.shipped_roles(session, alpha)
            seeding.membership(session, alpha, admin, roles[ShippedRoleKey.ADMIN].id)
            for person_id in (lead, other_lead):
                seeding.membership(session, alpha, person_id, roles[ShippedRoleKey.PRODUCT_LEAD].id)
        with seeding.lists_change_set(session, alpha, "lists"):
            family = seeding.family(session, alpha, "Nursing", name_cy="Nyrsio")
            retired_family = seeding.family(session, alpha, "Old family")
            category = seeding.category(session, alpha, "Community")
            retired_category = seeding.category(session, alpha, "Old category")
        with seeding.lists_change_set(session, alpha, "retire-lists"):
            retired_family.retired_at = SEED_TIME
            retired_category.retired_at = SEED_TIME
            session.flush()
        seeding.roadmap(session, alpha, "community-nursing")
        retired = seeding.roadmap(session, alpha, "paper-referrals")
        with seeding.roadmap_change_set(session, alpha, retired.id, "retire", kind="retire"):
            retired.retired_at = SEED_TIME
        with seeding.lists_change_set(session, beta, "beta-lists"):
            other_tenant_family = seeding.family(session, beta, "Nursing").id
            other_tenant_category = seeding.category(session, beta, "Community").id
        other_tenant_roadmap = seeding.roadmap(session, beta, "beta-roadmap").id
        session.commit()
        return CreateFixture(
            alpha=alpha,
            admin=admin,
            lead=lead,
            other_lead=other_lead,
            family=family.id,
            retired_family=retired_family.id,
            category=category.id,
            retired_category=retired_category.id,
            other_tenant_family=other_tenant_family,
            other_tenant_category=other_tenant_category,
            other_tenant_roadmap=other_tenant_roadmap,
        )


@pytest.fixture
def app(database_url: str) -> FastAPI:
    return create_app(make_settings(database_url))


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


def _body(env: CreateFixture, **fields: Any) -> dict[str, Any]:  # noqa: ANN401 - JSON values
    return {
        "id": str(uuid.uuid7()),
        "shortName": "District Nursing",
        "title": {"en": "District Nursing roadmap", "cy": None},
        "familyId": str(env.family),
        "categoryId": str(env.category),
        "productLead": None,
        **fields,
    }


class Post(Protocol):
    def __call__(
        self, person_id: uuid.UUID, body: dict[str, Any], key: uuid.UUID | None = None
    ) -> httpx2.Response: ...


def _as(app: FastAPI, person_id: uuid.UUID) -> dict[str, str]:
    """Signs the person in and returns their write's guard headers."""
    principal = make_principal(person_id)
    app.dependency_overrides[get_current_principal] = lambda: principal
    return {**SAME_ORIGIN_HEADERS, PERSON_ASSERTION_HEADER: str(person_id)}


@pytest.fixture
def post(app: FastAPI, client: TestClient) -> Post:
    """Posts as the person, with a new idempotency key unless one is given."""

    def _post(
        person_id: uuid.UUID, body: dict[str, Any], key: uuid.UUID | None = None
    ) -> httpx2.Response:
        headers = _as(app, person_id) | {
            "Idempotency-Key": str(key or uuid.uuid4()),
            "Content-Type": "application/json",
        }
        # ASCII-escaped, so a body may hold an unpaired surrogate as JSON can.
        return client.post(URL, headers=headers, content=json.dumps(body))

    return _post


def _change_sets(worker_database: str, tenant_id: uuid.UUID) -> list[ChangeSet]:
    with harness.admin_session(worker_database) as session:
        return list(
            session.scalars(
                select(ChangeSet)
                .where(ChangeSet.tenant_id == tenant_id, ChangeSet.actor_kind == "person")
                .order_by(ChangeSet.id)
            )
        )


def _counts(worker_database: str) -> tuple[int, int, int]:
    """How many change sets, roadmaps and assignments every tenant holds."""
    with harness.admin_session(worker_database) as session:
        return (
            session.scalar(select(func.count()).select_from(ChangeSet)) or 0,
            session.scalar(select(func.count()).select_from(Roadmap)) or 0,
            session.scalar(select(func.count()).select_from(RoadmapAssignment)) or 0,
        )


def _request_hash(canonical: dict[str, Any]) -> bytes:
    text = json.dumps(canonical, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    return hashlib.sha256(text.encode()).digest()


# S2: creation, its snapshot and the creator's assignment.


def test_a_product_lead_creates_an_unpublished_roadmap_and_is_assigned_to_it(
    post: Post, create_env: CreateFixture, worker_database: str
) -> None:
    roadmap_id = uuid.uuid7()
    key = uuid.uuid4()
    body = _body(
        create_env,
        id=str(roadmap_id),
        # An accent typed as a mark of its own, joined as the editor joins it.
        shortName="  District Nursing Mo\u0302n ",
        title={"en": " District Nursing roadmap ", "cy": "\u3000Map ffordd Nyrsio Ardal "},
        productLead=" Carys Lewis ",
    )

    response = post(create_env.lead, body, key)

    assert response.status_code == 201, response.text
    assert "location" not in response.headers
    for name, value in RESPONSE_HEADERS.items():
        assert response.headers.get(name) == value
    create, access = _change_sets(worker_database, create_env.alpha)
    with harness.admin_session(worker_database) as session:
        roadmap = session.get_one(Roadmap, roadmap_id)
        publications = session.scalars(select(func.count()).select_from(Publication)).one()
        assignments = list(session.scalars(select(RoadmapAssignment)))
        snapshot = session.scalars(
            select(Snapshot).where(Snapshot.change_set_id == create.id)
        ).one()
        summaries = {
            (summary.change_set_id, summary.entity_type)
            for summary in session.scalars(select(ChangeSummary))
        }
    assert response.json() == {
        "id": str(roadmap_id),
        "slug": "district-nursing-mon",
        "shortName": "District Nursing Môn",
        "title": {"en": "District Nursing roadmap", "cy": "Map ffordd Nyrsio Ardal"},
        "latestSnapshot": {"id": str(snapshot.id), "revision": 1},
        "publication": None,
        "hasUnpublishedChanges": False,
        "family": {
            "id": str(create_env.family),
            "name": {"en": "Nursing", "cy": "Nyrsio"},
            "colour": "#12a3c9",
        },
        "category": {"id": str(create_env.category), "name": {"en": "Community", "cy": None}},
        "statusLabel": None,
        "productLead": "Carys Lewis",
        "lastUpdated": None,
        "vision": None,
        "serviceDescription": None,
        "revision": 1,
        "canEdit": True,
        "canPublish": True,
        "hasScratch": False,
    }

    request_hash = _request_hash(
        {
            "id": str(roadmap_id),
            "shortName": "District Nursing Môn",
            "title": {"en": "District Nursing roadmap", "cy": "Map ffordd Nyrsio Ardal"},
            "familyId": str(create_env.family),
            "categoryId": str(create_env.category),
            "productLead": "Carys Lewis",
        }
    )
    assert (create.scope, create.scope_id, create.kind, create.revision) == (
        "roadmap",
        roadmap_id,
        "create",
        1,
    )
    assert (access.scope, access.kind) == ("access", "access_change")
    assert (create.idempotency_key, access.idempotency_key) == (str(key), f"{key}:access")
    assert create.actor_person_id == access.actor_person_id == create_env.lead
    assert create.request_hash == access.request_hash == request_hash
    assert create.batch_ref is not None
    assert access.batch_ref == create.batch_ref
    # Unpublished: it has no publication (STY-140 S3).
    assert (roadmap.tenant_id, publications, roadmap.revision, roadmap.retired_at) == (
        create_env.alpha,
        0,
        1,
        None,
    )
    assert [(a.roadmap_id, a.person_id, a.ended_at) for a in assignments] == [
        (roadmap_id, create_env.lead, None)
    ]
    assert (snapshot.scope, snapshot.scope_id, snapshot.schema_version) == (
        "roadmap",
        roadmap_id,
        2,
    )
    assert snapshot.content["short_name"] == "District Nursing Môn"
    assert {(create.id, "roadmap"), (access.id, "roadmap_assignment")} <= summaries


def test_an_admin_creates_a_roadmap_unassigned_with_only_what_is_given(
    post: Post, create_env: CreateFixture, worker_database: str
) -> None:
    roadmap_id = uuid.uuid7()
    body = {
        "id": str(roadmap_id),
        "shortName": "Theatre Scheduling",
        "title": {"en": "Theatre Scheduling roadmap"},
        "familyId": None,
        "categoryId": None,
    }

    response = post(create_env.admin, body)

    assert response.status_code == 201, response.text
    [create] = _change_sets(worker_database, create_env.alpha)
    with harness.admin_session(worker_database) as session:
        snapshot_id = session.scalars(
            select(Snapshot.id).where(Snapshot.change_set_id == create.id)
        ).one()
    assert response.json() | {"id": None} == {
        "id": None,
        "slug": "theatre-scheduling",
        "shortName": "Theatre Scheduling",
        "title": {"en": "Theatre Scheduling roadmap", "cy": None},
        "latestSnapshot": {"id": str(snapshot_id), "revision": 1},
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
        "canEdit": True,
        "canPublish": True,
        "hasScratch": False,
    }
    assert (create.kind, create.actor_person_id, create.batch_ref) == (
        "create",
        create_env.admin,
        None,
    )
    assert _counts(worker_database)[2] == 0


@pytest.mark.parametrize(
    ("short_name", "slug"),
    [
        # A hundred astral letters: two hundred UTF-16 units, which the editor would refuse.
        ("\U0001d400" * 100, "a" * 100),
        # A hundred roman numerals eight, each folding to four letters, within the slug's
        # bound (CHO-076 S1).
        ("\u2177" * 100, "viii" * 100),
    ],
    ids=["astral letters", "letters folding to four"],
)
def test_the_longest_values_are_accepted_counting_code_points(
    post: Post, create_env: CreateFixture, short_name: str, slug: str
) -> None:
    body = _body(
        create_env,
        shortName=short_name,
        title={"en": "t" * 300, "cy": "c" * 300},
        productLead="p" * 200,
    )

    response = post(create_env.admin, body)

    assert response.status_code == 201, response.text
    assert response.json()["slug"] == slug


# The statements each kind of creator's transaction runs, in order: a creator holding
# `roadmaps:edit` locks the tenant's access before the roadmap, then each holds their
# membership, then the family and category chosen, `FOR SHARE` (ADR-015 lock order).
LEAD_STATEMENTS: Final = (
    "lock_tenant_scope",
    "open_roadmap_change_set",
    "FOR SHARE",
    "FOR SHARE",
    "FOR SHARE",
    "INSERT INTO roadmaps",
    "sign_off_roadmap_change_set",
    "open_access_change_set",
    "INSERT INTO roadmap_assignments",
    "sign_off_access_change_set",
)
ADMIN_STATEMENTS: Final = (
    "open_roadmap_change_set",
    "FOR SHARE",
    "FOR SHARE",
    "FOR SHARE",
    "INSERT INTO roadmaps",
    "sign_off_roadmap_change_set",
)
MARKERS: Final = frozenset(LEAD_STATEMENTS)


@pytest.mark.parametrize(
    ("creator", "expected"), [("lead", LEAD_STATEMENTS), ("admin", ADMIN_STATEMENTS)]
)
def test_the_writes_run_in_lock_order(
    app: FastAPI,
    post: Post,
    create_env: CreateFixture,
    creator: str,
    expected: tuple[str, ...],
) -> None:
    with statements_run(app.state.engine) as statements:
        response = post(getattr(create_env, creator), _body(create_env))

    assert response.status_code == 201, response.text
    seen = [marker for each in statements for marker in sorted(MARKERS) if marker in each]
    assert tuple(seen) == expected


# S3: replays and conflicts.


def test_an_exact_replay_writes_nothing_and_answers_the_current_roadmap(
    post: Post, create_env: CreateFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    body = _body(create_env)
    roadmap_id = uuid.UUID(body["id"])
    first = post(create_env.lead, body, key)
    assert first.status_code == 201, first.text
    # Since then: its family retired, which a new request could no longer choose, and the
    # roadmap saved.
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, create_env.alpha, "retire-family"):
            session.get_one(Family, create_env.family).retired_at = SEED_TIME
            session.flush()
        with seeding.roadmap_change_set(
            session, create_env.alpha, roadmap_id, "rename", kind="save"
        ) as save_cs:
            session.get_one(Roadmap, roadmap_id).title_en = "Renamed roadmap"
            session.flush()
        saved_snapshot = session.scalars(
            select(Snapshot.id).where(Snapshot.change_set_id == save_cs)
        ).one()
        session.commit()
    before = _counts(worker_database)

    replay = post(create_env.lead, body, key)

    assert replay.status_code == 201, replay.text
    assert replay.json() == first.json() | {
        "title": {"en": "Renamed roadmap", "cy": None},
        "latestSnapshot": {"id": str(saved_snapshot), "revision": 2},
        "revision": 2,
    }
    assert _counts(worker_database) == before


@pytest.mark.parametrize(
    ("creator", "assignment_ended", "expected"),
    [
        ("lead", False, 201),
        ("lead", True, 404),
        ("admin", False, 201),
    ],
    ids=["assigned lead", "lead no longer assigned", "admin"],
)
def test_a_replay_of_a_roadmap_since_retired_answers_only_who_may_see_it(  # noqa: PLR0913, PLR0917
    post: Post,
    create_env: CreateFixture,
    worker_database: str,
    creator: str,
    assignment_ended: bool,  # noqa: FBT001 - parametrised
    expected: int,
) -> None:
    person_id = getattr(create_env, creator)
    key = uuid.uuid4()
    body = _body(create_env)
    roadmap_id = uuid.UUID(body["id"])
    assert post(person_id, body, key).status_code == 201
    with harness.admin_session(worker_database) as session:
        session.add(seeding.scratch(create_env.alpha, roadmap_id, person_id))
        seeding.publish(session, create_env.alpha, roadmap_id, "publish-before-retire")
        seeding.retire(session, create_env.alpha, roadmap_id, "retire-new")
        retire_snapshot = session.scalars(
            select(Snapshot.id)
            .join(ChangeSet, ChangeSet.id == Snapshot.change_set_id)
            .where(
                ChangeSet.scope == "roadmap",
                ChangeSet.scope_id == roadmap_id,
                ChangeSet.revision == 3,
            )
        ).one()
        if assignment_ended:
            with seeding.access_change_set(session, create_env.alpha, "unassign"):
                for assignment in session.scalars(select(RoadmapAssignment)):
                    assignment.ended_at = SEED_TIME
                session.flush()
        session.commit()

    replay = post(person_id, body, key)

    assert replay.status_code == expected, replay.text
    if expected == 404:
        assert replay.json() == {
            "detail": "Nothing is found at this path.",
            "code": "request.not_found",
            "params": {},
        }
    else:
        # Seen, but neither edited nor published until reinstated; retired has no active
        # publication (`hasUnpublishedChanges: False`) and hides `hasScratch` (STY-184 D3).
        assert (
            replay.json()["id"],
            replay.json()["latestSnapshot"],
            replay.json()["publication"],
            replay.json()["hasUnpublishedChanges"],
            replay.json()["canEdit"],
            replay.json()["canPublish"],
            replay.json()["hasScratch"],
        ) == (
            str(roadmap_id),
            {"id": str(retire_snapshot), "revision": 3},
            None,
            False,
            False,
            False,
            False,
        )


def test_a_replay_answers_what_the_creator_may_do_now(
    post: Post, create_env: CreateFixture, worker_database: str
) -> None:
    """STY-137 S1, STY-183 D7: from the caller's edit right at the replay, not at the create."""
    key = uuid.uuid4()
    body = _body(create_env)
    roadmap_id = uuid.UUID(body["id"])
    first = post(create_env.lead, body, key)
    assert (first.json()["canEdit"], first.json()["canPublish"], first.json()["hasScratch"]) == (
        True,
        True,
        False,
    )
    with harness.admin_session(worker_database) as session:
        session.add(seeding.scratch(create_env.alpha, roadmap_id, create_env.lead))
        with seeding.access_change_set(session, create_env.alpha, "unassign"):
            session.scalars(select(RoadmapAssignment)).one().ended_at = SEED_TIME
            session.flush()
        session.commit()

    replay = post(create_env.lead, body, key)

    assert replay.status_code == 201, replay.text
    assert (replay.json()["canEdit"], replay.json()["canPublish"], replay.json()["hasScratch"]) == (
        False,
        False,
        False,
    )


def test_an_exact_replay_reports_only_the_creators_own_scratch_presence(
    post: Post, create_env: CreateFixture, worker_database: str
) -> None:
    """STY-183 S5/D7: `POST /roadmaps` replay reflects only the caller's own scratch."""
    key = uuid.uuid4()
    body = _body(create_env)
    roadmap_id = uuid.UUID(body["id"])
    first = post(create_env.lead, body, key)
    assert (first.status_code, first.json()["hasScratch"]) == (201, False)

    # Another person's scratch never marks the creator's replay.
    with harness.admin_session(worker_database) as session:
        session.add(seeding.scratch(create_env.alpha, roadmap_id, create_env.admin))
        session.commit()
    with_other_scratch = post(create_env.lead, body, key)
    assert (with_other_scratch.status_code, with_other_scratch.json()["hasScratch"]) == (201, False)

    # The creator's own scratch does mark their replay.
    with harness.admin_session(worker_database) as session:
        session.add(seeding.scratch(create_env.alpha, roadmap_id, create_env.lead))
        session.commit()
    with_own_scratch = post(create_env.lead, body, key)
    assert (with_own_scratch.status_code, with_own_scratch.json()["hasScratch"]) == (201, True)


def test_a_replay_answers_an_assigned_lead_again_after_another_assignment(
    post: Post, create_env: CreateFixture, worker_database: str
) -> None:
    """A lead whose first assignment ended and who was assigned again still sees it."""
    key = uuid.uuid4()
    body = _body(create_env)
    roadmap_id = uuid.UUID(body["id"])
    assert post(create_env.lead, body, key).status_code == 201
    with harness.admin_session(worker_database) as session:
        with seeding.roadmap_change_set(
            session, create_env.alpha, roadmap_id, "retire-new", kind="retire"
        ):
            session.get_one(Roadmap, roadmap_id).retired_at = SEED_TIME
            session.flush()
        with seeding.access_change_set(session, create_env.alpha, "reassign"):
            session.scalars(select(RoadmapAssignment)).one().ended_at = SEED_TIME
            session.flush()
            create_roadmap_assignment(
                session,
                RoadmapAssignmentInput(
                    assignment_id=uuid.uuid7(),
                    tenant_id=create_env.alpha,
                    roadmap_id=roadmap_id,
                    person_id=create_env.lead,
                    created_at=SEED_TIME,
                ),
            )
        session.commit()

    assert post(create_env.lead, body, key).status_code == 201


@pytest.mark.parametrize(
    "short_name",
    ["community nursing", "Community-Nursing", "Paper Referrals"],
    ids=["an active roadmap's", "the same slug spelt another way", "a retired roadmap's"],
)
def test_a_short_name_whose_slug_is_in_use_is_refused_and_nothing_is_kept(
    post: Post, create_env: CreateFixture, worker_database: str, short_name: str
) -> None:
    before = _counts(worker_database)

    response = post(create_env.lead, _body(create_env, shortName=short_name))

    assert (response.status_code, response.json()) == (
        409,
        {
            "detail": "This short name is already in use.",
            "code": "roadmap.short_name_taken",
            "params": {},
        },
    )
    assert _counts(worker_database) == before


@pytest.mark.parametrize(
    ("family", "category", "fields"),
    [
        ("unknown", "category", ["familyId"]),
        ("retired_family", "category", ["familyId"]),
        ("other_tenant_family", "category", ["familyId"]),
        ("family", "retired_category", ["categoryId"]),
        ("family", "other_tenant_category", ["categoryId"]),
        ("retired_family", "unknown", ["familyId", "categoryId"]),
    ],
)
def test_an_unlisted_choice_is_refused_naming_its_fields_and_nothing_is_kept(  # noqa: PLR0913, PLR0917
    post: Post,
    create_env: CreateFixture,
    worker_database: str,
    family: str,
    category: str,
    fields: list[str],
) -> None:
    def entry(name: str) -> str:
        return str(uuid.uuid7() if name == "unknown" else getattr(create_env, name))

    before = _counts(worker_database)

    response = post(
        create_env.lead,
        _body(create_env, familyId=entry(family), categoryId=entry(category)),
    )

    assert (response.status_code, response.json()) == (
        409,
        {
            "detail": "A chosen family, category, tag or organisation is no longer listed.",
            "code": "roadmap.choice_not_listed",
            "params": {"fields": fields, "items": []},
        },
    )
    assert _counts(worker_database) == before


IDEMPOTENCY_CONFLICT: Final = {
    "detail": "This request's key or id was already used for another request.",
    "code": "request.idempotency_conflict",
    "params": {},
}


def test_a_reused_key_or_id_is_refused_alike_and_nothing_is_kept(
    post: Post, create_env: CreateFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    body = _body(create_env)
    assert post(create_env.lead, body, key).status_code == 201
    before = _counts(worker_database)
    other = {"shortName": "Other Name"}
    # An id is refused before the choices are checked, so no answer tells whose it is.
    unlisted = other | {"familyId": str(create_env.retired_family)}
    elsewhere = str(create_env.other_tenant_roadmap)

    refusals = {
        "the key with another body": post(create_env.lead, body | other, key),
        "the key by another person": post(create_env.other_lead, body, key),
        "the id under another key": post(create_env.lead, body | other),
        "the id with an unlisted choice": post(create_env.lead, body | unlisted),
        "another tenant's id": post(create_env.lead, _body(create_env, id=elsewhere, **other)),
        "another tenant's id with an unlisted choice": post(
            create_env.lead, _body(create_env, id=elsewhere, **unlisted)
        ),
    }

    answers = {name: (refusal.status_code, refusal.json()) for name, refusal in refusals.items()}
    assert answers == dict.fromkeys(refusals, (409, IDEMPOTENCY_CONFLICT))
    assert _counts(worker_database) == before


# S4: request validation; what the model admits and refuses is
# `tests/test_create_roadmap_request.py`'s.

SUBMITTED: Final = "submitted-value-never-echoed"


@pytest.mark.parametrize(
    ("change", "loc", "error_type"),
    [
        ({"slug": SUBMITTED}, ["body"], "extra_forbidden"),
        ({"shortName": f"{SUBMITTED}!"}, ["body", "shortName"], "short_name_invalid_character"),
    ],
    ids=["a slug", "a short name with an invalid character"],
)
def test_an_invalid_body_is_refused_without_echoing_it(  # noqa: PLR0913, PLR0917
    post: Post,
    create_env: CreateFixture,
    worker_database: str,
    change: dict[str, Any],
    loc: list[str],
    error_type: str,
) -> None:
    body = _body(create_env, **change)

    response = post(create_env.lead, body)

    assert (response.status_code, response.json()["code"]) == (422, "request.invalid")
    assert response.json()["params"]["errors"] == [{"loc": loc, "type": error_type}]
    assert SUBMITTED not in response.text
    assert _change_sets(worker_database, create_env.alpha) == []


@pytest.mark.parametrize(("key", "error_type"), [(None, "missing"), (SUBMITTED, "uuid_parsing")])
def test_a_missing_or_malformed_idempotency_key_is_refused(
    app: FastAPI, client: TestClient, create_env: CreateFixture, key: str | None, error_type: str
) -> None:
    headers = _as(app, create_env.lead)
    if key is not None:
        headers["Idempotency-Key"] = key

    response = client.post(URL, headers=headers, json=_body(create_env))

    assert (response.status_code, response.json()["params"]["errors"]) == (
        422,
        [{"loc": ["header", "Idempotency-Key"], "type": error_type}],
    )
    assert SUBMITTED not in response.text


def test_an_integrity_error_no_conflict_explains_answers_as_the_code_s_fault(
    app: FastAPI, create_env: CreateFixture, monkeypatch: pytest.MonkeyPatch
) -> None:
    def refuse(*_args: object, **_kwargs: object) -> None:
        statement = "INSERT"
        raise IntegrityError(statement, {}, psycopg.errors.CheckViolation())

    monkeypatch.setattr(RoadmapsRepository, "create", refuse)
    headers = _as(app, create_env.lead) | {"Idempotency-Key": str(uuid.uuid4())}

    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.post(URL, headers=headers, json=_body(create_env))

    assert (response.status_code, response.json()["code"]) == (500, "server.internal_error")
