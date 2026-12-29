"""A roadmap whose people's saves make a history, and a reader of it (STY-281, STY-288).

`test_roadmap_item_history.py` reads an item's and `test_product_details_history.py` the
product details', each through its route over PostgreSQL, whose triggers write the
`change_summaries` they read.
"""

import itertools
import uuid
from collections.abc import Generator, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from typing import Any, Final

import httpx2
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from roadmaps_api.authz import ShippedRoleKey, get_current_principal
from tests import harness, seeding
from tests.seeding import TEST_SEED
from tests.support import make_principal
from tools.seed.factories import (
    ChangeSetRequest,
    internal_roadmap_change_set,
    person_roadmap_change_set,
)

JOB_ACTOR_REF: Final = "platform-job-exec-281"


@dataclass(frozen=True)
class HistoryFixture:
    alpha: uuid.UUID
    people: dict[str, uuid.UUID]
    emails: tuple[str, ...]
    roadmap: uuid.UUID
    other: uuid.UUID
    tag: uuid.UUID
    organisation: uuid.UUID
    _keys: Iterator[int] = field(default_factory=itertools.count)

    def _request(self, note: str | None = None) -> ChangeSetRequest:
        return ChangeSetRequest.seeded(TEST_SEED, f"save-{next(self._keys)}", note=note)

    @contextmanager
    def save(
        self,
        session: Session,
        *,
        by: str = "lead",
        roadmap: uuid.UUID | None = None,
        note: str | None = None,
    ) -> Generator[None]:
        """A `'save'` by the person, of the writes in its block."""
        with person_roadmap_change_set(
            session,
            self.alpha,
            self.people[by],
            roadmap or self.roadmap,
            self._request(note),
            kind="save",
        ):
            yield
            session.flush()

    @contextmanager
    def job_save(self, session: Session, *, roadmap: uuid.UUID | None = None) -> Generator[None]:
        """A `'save'` by a platform job, `JOB_ACTOR_REF`, of the writes in its block."""
        with internal_roadmap_change_set(
            session,
            self.alpha,
            roadmap or self.roadmap,
            self._request(),
            kind="save",
            actor_kind="platform_job",
            actor_ref=JOB_ACTOR_REF,
        ):
            yield
            session.flush()

    def add_item(
        self,
        session: Session,
        placement: str = "now",
        position: int = 1,
        *,
        roadmap: uuid.UUID | None = None,
        **fields: Any,  # noqa: ANN401 - any of `seeding.roadmap_item`'s
    ) -> uuid.UUID:
        return seeding.roadmap_item(
            session, self.alpha, roadmap or self.roadmap, placement, position, **fields
        ).id


def seed_history_fixture(worker_database: str) -> HistoryFixture:
    """Alpha's two roadmaps, its lists and people: `lead` leads the first, `other_lead` none."""
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        roles = {
            "admin": ShippedRoleKey.ADMIN,
            "lead": ShippedRoleKey.PRODUCT_LEAD,
            "other_lead": ShippedRoleKey.PRODUCT_LEAD,
            "viewer": ShippedRoleKey.VIEWER,
        }
        seeded = {name: seeding.person(session, name) for name in roles}
        people = {name: person.id for name, (person, _identity) in seeded.items()}
        roadmap = seeding.roadmap(session, alpha, "roadmap").id
        other = seeding.roadmap(session, alpha, "other").id
        with seeding.access_change_set(session, alpha, "access"):
            shipped = seeding.shipped_roles(session, alpha)
            for name, role in roles.items():
                seeding.membership(session, alpha, people[name], shipped[role].id)
            seeding.roadmap_assignment(session, alpha, roadmap, people["lead"])
        with seeding.lists_change_set(session, alpha, "lists"):
            tag = seeding.tag(session, alpha, "Old name").id
            organisation = seeding.organisation(session, alpha, "ORG").id
        emails = tuple(identity.email for _person, identity in seeded.values())
        session.commit()
    return HistoryFixture(
        alpha=alpha,
        people=people,
        emails=emails,
        roadmap=roadmap,
        other=other,
        tag=tag,
        organisation=organisation,
    )


@dataclass(frozen=True)
class HistoryCaller:
    """Reads alpha's API as one of its people."""

    app: FastAPI
    client: TestClient
    env: HistoryFixture

    def get(self, path: str, *, by: str = "viewer") -> httpx2.Response:
        """`path` under alpha's roadmaps."""
        principal = make_principal(self.env.people[by])
        self.app.dependency_overrides[get_current_principal] = lambda: principal
        return self.client.get(f"/api/v1/tenants/alpha/roadmaps/{path}")

    def all_saves(self, path: str, *, limit: int = 100) -> list[dict[str, Any]]:
        """The whole history at `path`, `limit` saves to a page."""
        saves: list[dict[str, Any]] = []
        cursor = ""
        while True:
            response = self.get(f"{path}?limit={limit}{cursor}")
            assert response.status_code == 200, response.text
            page = response.json()
            saves += page["saves"]
            if page["nextBeforeRevision"] is None:
                return saves
            cursor = f"&beforeRevision={page['nextBeforeRevision']}"
