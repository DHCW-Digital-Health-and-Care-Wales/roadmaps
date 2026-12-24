"""STY-273 S6, STY-242 S4, STY-243 S3: `GET …/usage` of a family, category or organisation.

Each names the roadmaps a change to the entry shows on; an organisation's also counts the
items, which it is chosen on rather than on their roadmap.

Through the real app over real PostgreSQL 18 as `roadmaps_app`. Which members reach the
routes is `test_authorisation.py`'s.
"""

import uuid
from collections.abc import Callable, Generator, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from functools import partial
from typing import Any, Final

import httpx2
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

from roadmaps_api.app import create_app
from roadmaps_api.authz import ShippedRoleKey, get_current_principal
from roadmaps_api.models import (
    Category,
    Family,
    ItemOrganisation,
    Organisation,
    Publication,
    Roadmap,
    Snapshot,
)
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


@contextmanager
def _reading(database_url: str, person_id: uuid.UUID, path: str) -> Generator[ReadUsage]:
    """Reads the usage of an entry of the list at `path`, as the person."""
    app = create_app(make_settings(database_url))
    principal = make_principal(person_id)
    app.dependency_overrides[get_current_principal] = lambda: principal
    with TestClient(app) as client:
        yield lambda entry_id: client.get(f"/api/v1/tenants/alpha/{path}/{entry_id}/usage")


@pytest.fixture
def read_usage(database_url: str, usage_env: UsageFixture) -> Iterator[ReadUsage]:
    with _reading(database_url, usage_env.admin, usage_env.of.path) as read:
        yield read


def _retire_entry(
    worker_database: str,
    tenant_id: uuid.UUID,
    model: type[Family | Category | Organisation],
    entry_id: uuid.UUID,
) -> None:
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, tenant_id, "retire"):
            session.get_one(model, entry_id).retired_at = SEED_TIME
            session.flush()
        session.commit()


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

    _retire_entry(worker_database, usage_env.alpha, usage_env.of.model, usage_env.entry)

    retired = read_usage(usage_env.entry)

    assert (retired.status_code, retired.json()) == (200, response.json())

    unknown = read_usage(uuid.uuid7())

    assert (unknown.status_code, unknown.json()["code"]) == (404, "request.not_found")


@dataclass
class _ItemsForOrganisation:
    """Roadmaps whose items are for one organisation, made in the session."""

    session: Session
    tenant_id: uuid.UUID
    organisation: uuid.UUID
    other: uuid.UUID

    def roadmap(
        self,
        slug: str,
        *,
        items: int = 1,
        published: bool = False,
        roadmap_id: uuid.UUID | None = None,
    ) -> Roadmap:
        """A roadmap with `items` for the organisation, beside another, and one item without."""
        roadmap = seeding.roadmap(self.session, self.tenant_id, slug, roadmap_id=roadmap_id)
        self.add_items(roadmap, 1, [self.other])
        self.add_items(roadmap, items, [self.other, self.organisation], placement="next")
        if published:
            self.publish(roadmap)
        return roadmap

    def publish(self, roadmap: Roadmap) -> None:
        seeding.publish(self.session, self.tenant_id, roadmap.id, f"publish:{roadmap.slug}")
        self.session.refresh(roadmap)

    def add_items(
        self,
        roadmap: Roadmap,
        count: int,
        organisation_ids: list[uuid.UUID],
        placement: str = "now",
    ) -> None:
        with self._save(roadmap, f"items:{placement}:{roadmap.slug}"):
            for position in range(1, count + 1):
                seeding.roadmap_item(
                    self.session,
                    self.tenant_id,
                    roadmap.id,
                    placement,
                    position,
                    organisation_ids=organisation_ids,
                )

    def take_off(self, roadmap: Roadmap) -> None:
        """Takes the organisation off the shared draft's items, storing a snapshot without it."""
        with self._save(roadmap, f"take-off:{roadmap.slug}"):
            self.session.execute(
                delete(ItemOrganisation).where(
                    ItemOrganisation.roadmap_id == roadmap.id,
                    ItemOrganisation.organisation_id == self.organisation,
                )
            )

    @contextmanager
    def _save(self, roadmap: Roadmap, key: str) -> Generator[None]:
        with seeding.roadmap_change_set(self.session, self.tenant_id, roadmap.id, key, kind="save"):
            yield
        self.session.refresh(roadmap)

    def pinned(self, roadmap: Roadmap) -> Snapshot:
        return self.session.scalars(
            select(Snapshot)
            .join(Publication, Publication.snapshot_id == Snapshot.id)
            .where(Publication.roadmap_id == roadmap.id)
        ).one()


def _misshapen(organisation: str) -> tuple[dict[str, Any], ...]:
    """Snapshots without a list of items that name their organisations, as a v1 one is."""
    return (
        {},
        {"items": None},
        {"items": {"organisation_ids": [organisation]}},
        {"items": [organisation, None, [organisation], {}, {"organisation_ids": organisation}]},
    )


def test_an_organisation_s_usage_also_counts_the_items_for_it(
    database_url: str, worker_database: str
) -> None:
    in_both, draft_only, taken_off, named_twice = sorted(uuid.uuid7() for _ in range(4))
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        admin = seeding.person(session, "Admin")[0].id
        with seeding.access_change_set(session, alpha, "members"):
            roles = seeding.shipped_roles(session, alpha)
            seeding.membership(session, alpha, admin, roles[ShippedRoleKey.ADMIN].id)
        with seeding.lists_change_set(session, alpha, "lists"):
            organisation = seeding.organisation(session, alpha, "HEIW").id
            other = seeding.organisation(session, alpha, "PHW").id
        made = _ItemsForOrganisation(session, alpha, organisation, other)

        # Made out of id order, so the answer's order is the query's.
        twice = made.roadmap("named-twice", published=True, roadmap_id=named_twice)
        made.take_off(twice)
        made.take_off(made.roadmap("taken-off", items=3, published=True, roadmap_id=taken_off))
        made.roadmap("draft", roadmap_id=draft_only)
        # Three items for it in the draft, two of them published.
        both = made.roadmap("both", items=2, published=True, roadmap_id=in_both)
        made.add_items(both, 1, [organisation], placement="later")
        _add_roadmaps_that_do_not_count(session, alpha, made.roadmap, made.take_off)

        # Chosen in a private scratch alone.
        elsewhere = seeding.roadmap(session, alpha, "scratch")
        made.add_items(elsewhere, 1, [other])
        scratch = seeding.scratch(alpha, elsewhere.id, admin)
        change = {"base": [str(other)], "value": [str(organisation)]}
        scratch.payload = {
            "items": [{"itemId": str(uuid.uuid7()), "fields": {"organisationIds": change}}]
        }
        session.add(scratch)

        misshapen = []
        for number, content in enumerate(_misshapen(str(organisation))):
            roadmap = made.roadmap(f"misshapen-{number}", published=True)
            made.take_off(roadmap)
            misshapen.append((made.pinned(roadmap), content))
        # No write stores these: a replica session runs none of the triggers that refuse them.
        session.flush()
        session.execute(text("SET LOCAL session_replication_role = replica"))
        for snapshot, content in misshapen:
            snapshot.content = content
            snapshot.schema_version = 1
        pinned = made.pinned(twice)
        pinned.content = pinned.content | {
            "items": [
                item | {"organisation_ids": item["organisation_ids"] * 2}
                for item in pinned.content["items"]
            ]
        }
        session.commit()

    with _reading(database_url, admin, "organisations") as read:
        response = read(organisation)

        assert response.status_code == 200, response.text
        assert response.headers["Cache-Control"] == "no-store"
        assert response.json() == {
            "draftRoadmapIds": [str(in_both), str(draft_only)],
            "publishedRoadmapIds": [str(in_both), str(taken_off), str(named_twice)],
            "draftItemCount": 3 + 1,
            "publishedItemCount": 2 + 3 + 1,
        }

        _retire_entry(worker_database, alpha, Organisation, organisation)
        retired = read(organisation)
        unknown = read(uuid.uuid7())

    assert (retired.status_code, retired.json()) == (200, response.json())
    assert (unknown.status_code, unknown.json()["code"]) == (404, "request.not_found")
