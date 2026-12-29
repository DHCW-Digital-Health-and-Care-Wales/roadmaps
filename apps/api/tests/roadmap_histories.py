"""A roadmap whose people's saves make a history, and a reader of it (STY-281, STY-288).

`test_roadmap_item_history.py` reads an item's and `test_product_details_history.py` the
product details', each through its route over PostgreSQL, whose triggers write the
`change_summaries` they read.
"""

import itertools
import uuid
from collections.abc import Callable, Generator, Iterator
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
from tests.support import before_first, make_principal, statements_run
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

    def assert_each_save_once(self, path: str, save_again: Callable[[], None]) -> None:
        """S3: two saves to a page, though someone saves between pages and as one is read."""
        expected = [save["snapshot"]["id"] for save in self.all_saves(path)]
        # Once the page's transaction has read the roadmap: it sees none of a later save.
        with before_first(
            self.app.state.engine, "change_summaries", lambda _connection: save_again()
        ) as met:
            page = self.get(f"{path}?limit=2").json()
        assert met
        pages = [page]
        while (cursor := page["nextBeforeRevision"]) is not None:
            save_again()
            page = self.get(f"{path}?limit=2&beforeRevision={cursor}").json()
            pages.append(page)

        assert len(pages) > 1
        assert all(len(page["saves"]) == 2 for page in pages[:-1])
        assert [save["snapshot"]["id"] for page in pages for save in page["saves"]] == expected
        # Older than every save: an empty page, not a `404`.
        assert self.get(f"{path}?beforeRevision=1").json() == {
            "saves": [],
            "nextBeforeRevision": None,
        }

    def assert_hidden_unless_editable(self, path: str) -> None:
        """S4: a retired roadmap's history is `404` before it is looked up."""
        for by in ("admin", "lead"):
            assert self.get(path, by=by).status_code == 200
        for by in ("other_lead", "viewer"):
            with statements_run(self.app.state.engine) as statements:
                response = self.get(path, by=by)
            assert (response.status_code, response.json()["code"]) == (404, "request.not_found")
            assert not [statement for statement in statements if "change_summaries" in statement]
