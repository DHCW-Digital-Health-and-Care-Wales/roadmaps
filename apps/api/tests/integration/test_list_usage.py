"""STY-273 S6, STY-242 S4: `GET …/families/{familyId}/usage` and `…/categories/{categoryId}/usage`.

Each names the roadmaps a change to the entry shows on.

Through the real app over real PostgreSQL 18 as `roadmaps_app`. Which members reach the
routes is `test_authorisation.py`'s.
"""

import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from functools import partial
from typing import Final

import httpx2
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from roadmaps_api.app import create_app
from roadmaps_api.authz import ShippedRoleKey, get_current_principal
from roadmaps_api.models import Category, Family, Roadmap
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import make_principal, make_settings

type ReadUsage = Callable[[uuid.UUID], httpx2.Response]


@dataclass(frozen=True)
class ListUnderTest:
    """One of the lists a roadmap chooses an entry from."""

    path: str
    # The roadmap's column, and its field in a scratch.
    column: str
    field: str
    model: type[Family | Category]
    seed: Callable[[Session, uuid.UUID, str], Family | Category]


LISTS: Final = (
    ListUnderTest("families", "family_id", "familyId", Family, seeding.family),
    ListUnderTest("categories", "category_id", "categoryId", Category, seeding.category),
)


@dataclass(frozen=True)
class UsageFixture:
    of: ListUnderTest
    admin: uuid.UUID
    alpha: uuid.UUID
    entry: uuid.UUID
    # In both lists; its shared draft alone; two whose drafts have moved to another entry.
    in_both: uuid.UUID
    draft_only: uuid.UUID
    published_only: tuple[uuid.UUID, uuid.UUID]


def _move(session: Session, roadmap: Roadmap, column: str, entry_id: uuid.UUID) -> None:
    """Moves the roadmap's shared draft to the entry, storing a snapshot that names it."""
    with seeding.roadmap_change_set(
        session, roadmap.tenant_id, roadmap.id, f"move:{roadmap.slug}", kind="save"
    ):
        session.refresh(roadmap)
        setattr(roadmap, column, entry_id)
        session.flush()


@pytest.fixture(params=LISTS, ids=lambda of: of.path)
def usage_env(
    request: pytest.FixtureRequest,
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> UsageFixture:
    of: ListUnderTest = request.param
    # Made out of id order, so the answer's order is the query's.
    in_both, draft_only, moved, moved_too = sorted(uuid.uuid7() for _ in range(4))
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        admin = seeding.person(session, "Admin")[0].id
        with seeding.access_change_set(session, alpha, "members"):
            roles = seeding.shipped_roles(session, alpha)
            seeding.membership(session, alpha, admin, roles[ShippedRoleKey.ADMIN].id)
        with seeding.lists_change_set(session, alpha, "lists"):
            entry = of.seed(session, alpha, "Nursing").id
            other = of.seed(session, alpha, "Diagnostics").id
        roadmap = partial(seeding.roadmap, session, alpha, **{of.column: entry})
        move = partial(_move, session, column=of.column, entry_id=other)

        for slug, roadmap_id in (("moved-too", moved_too), ("moved", moved)):
            move(roadmap(slug, published=True, roadmap_id=roadmap_id))
        roadmap("draft", roadmap_id=draft_only)
        roadmap("both", published=True, roadmap_id=in_both)
        _add_roadmaps_that_do_not_count(session, alpha, roadmap, move)
        # Chosen in a private scratch alone.
        elsewhere = roadmap("scratch")
        move(elsewhere)
        scratch = seeding.scratch(alpha, elsewhere.id, admin)
        scratch.payload = {"roadmap": {of.field: {"base": str(other), "value": str(entry)}}}
        session.add(scratch)
        session.commit()
    return UsageFixture(
        of=of,
        admin=admin,
        alpha=alpha,
        entry=entry,
        in_both=in_both,
        draft_only=draft_only,
        published_only=(moved, moved_too),
    )


def _add_roadmaps_that_do_not_count(
    session: Session,
    tenant_id: uuid.UUID,
    roadmap: Callable[..., Roadmap],
    move: Callable[[Roadmap], None],
) -> None:
    # Only an older snapshot, which no publication ever pinned, names the entry.
    published_since = roadmap("published-since")
    move(published_since)
    seeding.publish(session, tenant_id, published_since.id, "published-since")
    # The publication that names it has ended: published again without it, or unpublished.
    published_again = roadmap("published-again", published=True)
    move(published_again)
    seeding.publish(session, tenant_id, published_again.id, "published-again")
    unpublished = roadmap("unpublished", published=True)
    move(unpublished)
    seeding.unpublish(session, tenant_id, unpublished.id, "unpublished")
    seeding.retire(session, tenant_id, roadmap("retired", published=True).id, "retired")


@pytest.fixture
def read_usage(database_url: str, usage_env: UsageFixture) -> Iterator[ReadUsage]:
    app = create_app(make_settings(database_url))
    principal = make_principal(usage_env.admin)
    app.dependency_overrides[get_current_principal] = lambda: principal
    with TestClient(app) as client:
        yield lambda entry_id: client.get(
            f"/api/v1/tenants/alpha/{usage_env.of.path}/{entry_id}/usage"
        )


def test_an_entry_s_usage_is_the_drafts_and_the_publications_that_name_it_now(
    usage_env: UsageFixture, read_usage: ReadUsage, worker_database: str
) -> None:
    response = read_usage(usage_env.entry)

    assert response.status_code == 200, response.text
    assert response.headers["Cache-Control"] == "no-store"
    in_both, draft_only = str(usage_env.in_both), str(usage_env.draft_only)
    assert response.json() == {
        "draftRoadmapIds": [in_both, draft_only],
        "publishedRoadmapIds": [in_both, *map(str, usage_env.published_only)],
    }

    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, usage_env.alpha, "retire"):
            session.get_one(usage_env.of.model, usage_env.entry).retired_at = SEED_TIME
            session.flush()
        session.commit()

    retired = read_usage(usage_env.entry)

    assert (retired.status_code, retired.json()) == (200, response.json())

    unknown = read_usage(uuid.uuid7())

    assert (unknown.status_code, unknown.json()["code"]) == (404, "request.not_found")
