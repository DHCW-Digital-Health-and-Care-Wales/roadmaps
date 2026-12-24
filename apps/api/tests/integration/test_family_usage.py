"""STY-273 S6: `GET …/families/{familyId}/usage` names the roadmaps a family's change shows on.

Through the real app over real PostgreSQL 18 as `roadmaps_app`. Which members reach the
route is `test_authorisation.py`'s.
"""

import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from functools import partial

import httpx2
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from roadmaps_api.app import create_app
from roadmaps_api.authz import ShippedRoleKey, get_current_principal
from roadmaps_api.models import Family, Roadmap
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import make_principal, make_settings

type ReadUsage = Callable[[uuid.UUID], httpx2.Response]


@dataclass(frozen=True)
class UsageFixture:
    admin: uuid.UUID
    alpha: uuid.UUID
    family: uuid.UUID
    other_tenant_family: uuid.UUID
    # In both lists; its shared draft alone; two whose drafts have moved to another family.
    in_both: uuid.UUID
    draft_only: uuid.UUID
    published_only: tuple[uuid.UUID, uuid.UUID]


def _move(session: Session, tenant_id: uuid.UUID, roadmap: Roadmap, family_id: uuid.UUID) -> None:
    """Moves the roadmap's shared draft to the family, storing a snapshot that names it."""
    with seeding.roadmap_change_set(
        session, tenant_id, roadmap.id, f"move:{roadmap.slug}", kind="save"
    ):
        session.refresh(roadmap)
        roadmap.family_id = family_id
        session.flush()


@pytest.fixture
def usage_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> UsageFixture:
    # Made out of id order, so the answer's order is the query's.
    in_both, draft_only, moved, moved_too = sorted(uuid.uuid7() for _ in range(4))
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        admin = seeding.person(session, "Admin")[0].id
        with seeding.access_change_set(session, alpha, "members"):
            roles = seeding.shipped_roles(session, alpha)
            seeding.membership(session, alpha, admin, roles[ShippedRoleKey.ADMIN].id)
        with seeding.lists_change_set(session, alpha, "lists"):
            family = seeding.family(session, alpha, "Nursing").id
            other = seeding.family(session, alpha, "Diagnostics").id
        with seeding.lists_change_set(session, beta, "lists"):
            other_tenant_family = seeding.family(session, beta, "Beta family").id
        roadmap = partial(seeding.roadmap, session, alpha, family_id=family)

        for slug, roadmap_id in (("moved-too", moved_too), ("moved", moved)):
            _move(session, alpha, roadmap(slug, published=True, roadmap_id=roadmap_id), other)
        roadmap("draft", roadmap_id=draft_only)
        roadmap("both", published=True, roadmap_id=in_both)
        _add_roadmaps_that_do_not_count(session, alpha, admin, family=family, other=other)
        session.commit()
    return UsageFixture(
        admin=admin,
        alpha=alpha,
        family=family,
        other_tenant_family=other_tenant_family,
        in_both=in_both,
        draft_only=draft_only,
        published_only=(moved, moved_too),
    )


def _add_roadmaps_that_do_not_count(
    session: Session, tenant_id: uuid.UUID, admin: uuid.UUID, *, family: uuid.UUID, other: uuid.UUID
) -> None:
    roadmap = partial(seeding.roadmap, session, tenant_id, family_id=family)
    # Only an older snapshot, which no publication ever pinned, names the family.
    published_since = roadmap("published-since")
    _move(session, tenant_id, published_since, other)
    seeding.publish(session, tenant_id, published_since.id, "published-since")
    # The publication that names it has ended: published again without it, or unpublished.
    published_again = roadmap("published-again", published=True)
    _move(session, tenant_id, published_again, other)
    seeding.publish(session, tenant_id, published_again.id, "published-again")
    unpublished = roadmap("unpublished", published=True)
    _move(session, tenant_id, unpublished, other)
    seeding.unpublish(session, tenant_id, unpublished.id, "unpublished")
    seeding.retire(session, tenant_id, roadmap("retired", published=True).id, "retired")
    # Chosen in a private scratch alone.
    elsewhere = seeding.roadmap(session, tenant_id, "scratch", family_id=other)
    scratch = seeding.scratch(tenant_id, elsewhere.id, admin)
    scratch.payload = {"roadmap": {"familyId": {"base": str(other), "value": str(family)}}}
    session.add(scratch)
    session.flush()


@pytest.fixture
def read_usage(database_url: str, usage_env: UsageFixture) -> Iterator[ReadUsage]:
    app = create_app(make_settings(database_url))
    principal = make_principal(usage_env.admin)
    app.dependency_overrides[get_current_principal] = lambda: principal
    with TestClient(app) as client:
        yield lambda of: client.get(f"/api/v1/tenants/alpha/families/{of}/usage")


def test_a_family_s_usage_is_the_drafts_and_the_publications_that_name_it_now(
    usage_env: UsageFixture, read_usage: ReadUsage, worker_database: str
) -> None:
    response = read_usage(usage_env.family)

    assert response.status_code == 200, response.text
    assert response.headers["Cache-Control"] == "no-store"
    in_both, draft_only = str(usage_env.in_both), str(usage_env.draft_only)
    assert response.json() == {
        "draftRoadmapIds": [in_both, draft_only],
        "publishedRoadmapIds": [in_both, *map(str, usage_env.published_only)],
    }

    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, usage_env.alpha, "retire"):
            session.get_one(Family, usage_env.family).retired_at = SEED_TIME
            session.flush()
        session.commit()

    retired = read_usage(usage_env.family)

    assert (retired.status_code, retired.json()) == (200, response.json())


def test_the_usage_of_a_family_the_tenant_does_not_have_is_not_found(
    usage_env: UsageFixture, read_usage: ReadUsage
) -> None:
    for family_id in (uuid.uuid7(), usage_env.other_tenant_family):
        response = read_usage(family_id)

        assert (response.status_code, response.json()["code"]) == (404, "request.not_found")
