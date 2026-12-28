"""STY-281: `GET …/roadmaps/{roadmapId}/items/{itemId}/history`.

Through the real app over PostgreSQL, whose triggers write the `change_summaries` it reads.
`test_authorisation.py` holds the role matrix; here are what a history says, whose it is,
its pages, and a retired roadmap refused before its item is looked up.
"""

import uuid
from collections.abc import Generator
from contextlib import contextmanager
from dataclasses import dataclass, field
from typing import Any, Final

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Connection, select
from sqlalchemy.orm import Session

from roadmaps_api.authz import ShippedRoleKey, get_current_principal
from roadmaps_api.models import ItemOrganisation, ItemTag, RoadmapItem, Tag
from tests import harness, seeding
from tests.seeding import SEED_TIME, TEST_SEED
from tests.support import before_first, make_principal, statements_run
from tools.seed.factories import (
    ChangeSetRequest,
    RoadmapItemInput,
    create_roadmap_item,
    internal_roadmap_change_set,
    person_roadmap_change_set,
)

JOB_ACTOR_REF: Final = "platform-job-exec-281"


@dataclass(frozen=True)
class Env:
    alpha: uuid.UUID
    people: dict[str, uuid.UUID]
    emails: tuple[str, ...]
    roadmap: uuid.UUID
    other: uuid.UUID
    tag: uuid.UUID
    organisation: uuid.UUID
    _keys: list[int] = field(default_factory=list)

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
        self._keys.append(1)
        with person_roadmap_change_set(
            session,
            self.alpha,
            self.people[by],
            roadmap or self.roadmap,
            ChangeSetRequest.seeded(TEST_SEED, f"save-{len(self._keys)}", note=note),
            kind="save",
        ):
            yield
            session.flush()

    def add_item(  # noqa: PLR0913 - where the item goes, and what it holds
        self,
        session: Session,
        placement: str = "now",
        position: int = 1,
        *,
        roadmap: uuid.UUID | None = None,
        linked: bool = False,
        title_en: str = "Item",
        **fields: Any,  # noqa: ANN401 - any of `RoadmapItemInput`'s
    ) -> uuid.UUID:
        """A new item, with the tag and the organisation where `linked`."""
        row = create_roadmap_item(
            session,
            RoadmapItemInput(
                tenant_id=self.alpha,
                roadmap_id=roadmap or self.roadmap,
                placement=placement,
                position=position,
                created_at=SEED_TIME,
                title_en=title_en,
                **fields,
            ),
        )
        if linked:
            seeding.item_tag(session, row, self.tag)
            seeding.item_organisation(session, row, self.organisation)
        return row.id


@pytest.fixture
def env(database_url: str, worker_database: str) -> Env:  # noqa: ARG001 - empties the tables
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
    return Env(
        alpha=alpha,
        people=people,
        emails=emails,
        roadmap=roadmap,
        other=other,
        tag=tag,
        organisation=organisation,
    )


@dataclass(frozen=True)
class Caller:
    """Reads alpha's API as one of its people."""

    app: FastAPI
    client: TestClient
    env: Env

    def get(self, path: str, *, by: str = "viewer") -> httpx2.Response:
        principal = make_principal(self.env.people[by])
        self.app.dependency_overrides[get_current_principal] = lambda: principal
        return self.client.get(f"/api/v1/tenants/alpha/roadmaps/{path}")

    def history(
        self,
        item: uuid.UUID,
        query: str = "",
        *,
        roadmap: uuid.UUID | None = None,
        by: str = "viewer",
    ) -> httpx2.Response:
        return self.get(
            f"{roadmap or self.env.roadmap}/items/{item}/history{query}",
            by=by,
        )

    def saves(
        self, item: uuid.UUID, *, roadmap: uuid.UUID | None = None, limit: int = 100
    ) -> list[dict[str, Any]]:
        """The item's whole history, `limit` saves to a page."""
        saves: list[dict[str, Any]] = []
        cursor = ""
        while True:
            response = self.history(item, f"?limit={limit}{cursor}", roadmap=roadmap)
            assert response.status_code == 200, response.text
            page = response.json()
            saves += page["saves"]
            if page["nextBeforeRevision"] is None:
                return saves
            cursor = f"&beforeRevision={page['nextBeforeRevision']}"


@pytest.fixture
def caller(app: FastAPI, client: TestClient, env: Env) -> Caller:
    return Caller(app, client, env)


def _whole(item: uuid.UUID, **fields: Any) -> dict[str, Any]:  # noqa: ANN401 - wire values
    return {
        "id": str(item),
        "position": 1,
        "description": None,
        "expectedOutcome": None,
        "phase": None,
        "details": None,
        "tags": [],
        "organisations": [],
        **fields,
    }


def _edited(**changes: Any) -> dict[str, Any]:  # noqa: ANN401 - wire values
    nothing = {"added": [], "removed": []}
    return {
        "kind": "edited",
        "texts": [],
        "placement": None,
        "tags": nothing,
        "organisations": nothing,
        **changes,
    }


def _text(field: str, before: str | None, after: str | None, **rest: Any) -> dict[str, Any]:  # noqa: ANN401 - wire values
    return {
        "field": field,
        "language": "en",
        "before": before,
        "after": after,
        "hadWelsh": False,
        **rest,
    }


def test_a_history_lists_each_save_that_changed_the_item(
    caller: Caller, env: Env, worker_database: str
) -> None:
    """S1: each save's version, author, note and exact changes; no other save, nor an order."""
    with harness.admin_session(worker_database) as session:
        with env.save(session, by="lead", note="Agreed in planning"):
            item = env.add_item(
                session,
                title_en="Booking",
                title_cy="Archebu",
                details_en="Plan\n- Build",
            )
            seeding.item_organisation(session, session.get_one(RoadmapItem, item), env.organisation)
        row = session.get_one(RoadmapItem, item)
        with env.save(session, by="admin"):
            row.title_en, row.phase_en = "Book online", "Alpha"
        with env.save(session, by="lead"):
            row.placement, row.position = "next", 1
        # Pushed along by another item, which adds nothing to its history.
        with env.save(session, by="lead"):
            row.position = 2
            session.flush()
            env.add_item(session, "next", 1)
        # An edit elsewhere on the roadmap, whose version is then published.
        seeding.save(session, env.alpha, env.roadmap, "title")
        with env.save(session, by="admin"):
            seeding.item_tag(session, row, env.tag)
            row.position = 3
        seeding.publish(session, env.alpha, env.roadmap, "publish")
        with env.save(session, by="lead"):
            session.delete(row)
        with seeding.lists_change_set(session, env.alpha, "rename"):
            session.get_one(Tag, env.tag).name_en = "New name"
        session.commit()

    response = caller.history(item)

    assert response.status_code == 200, response.text
    body = response.json()
    tag = {"id": str(env.tag), "name": {"en": "New name", "cy": None}}
    organisation = {
        "id": str(env.organisation),
        "abbreviation": {"en": "ORG", "cy": None},
        "shortName": {"en": "ORG short", "cy": None},
        "name": {"en": "ORG organisation", "cy": None},
        "national": False,
        "retiredAt": None,
    }
    held = {
        "details": {"en": "Plan\n- Build", "cy": None},
        "organisations": [organisation],
    }
    assert body["nextBeforeRevision"] is None
    assert [save["change"] for save in body["saves"]] == [
        {
            "kind": "removed",
            "item": _whole(
                item,
                placement="next",
                position=3,
                title={"en": "Book online", "cy": "Archebu"},
                phase={"en": "Alpha", "cy": None},
                tags=[tag],
                **held,
            ),
        },
        _edited(tags={"added": [tag], "removed": []}),
        _edited(placement={"before": "now", "after": "next"}),
        _edited(
            texts=[
                _text("title", "Booking", "Book online", hadWelsh=True),
                _text("phase", None, "Alpha"),
            ]
        ),
        {
            "kind": "added",
            "item": _whole(item, placement="now", title={"en": "Booking", "cy": "Archebu"}, **held),
        },
    ]
    snapshots = [save["snapshot"] for save in body["saves"]]
    assert [(s["author"]["displayName"], s["note"]) for s in snapshots] == [
        ("lead", None),
        ("admin", None),
        ("lead", None),
        ("admin", None),
        ("lead", "Agreed in planning"),
    ]
    assert [(s["isLatestDraft"], s["isPublished"]) for s in snapshots] == [
        (True, False),
        (False, True),
        *[(False, False)] * 3,
    ]
    listed = {s["id"]: s for s in caller.get(f"{env.roadmap}/snapshots").json()["snapshots"]}
    assert snapshots == [listed[s["id"]] for s in snapshots]
    assert not [email for email in env.emails if email in response.text]


def test_a_history_gives_a_job_s_save_no_reference_to_it(
    caller: Caller, env: Env, worker_database: str
) -> None:
    """S4: a job's save says only that a job made it."""
    with harness.admin_session(worker_database) as session:
        with internal_roadmap_change_set(
            session,
            env.alpha,
            env.roadmap,
            ChangeSetRequest.seeded(TEST_SEED, "job"),
            kind="save",
            actor_kind="platform_job",
            actor_ref=JOB_ACTOR_REF,
        ):
            item = env.add_item(session)
        session.commit()

    response = caller.history(item)

    [save] = response.json()["saves"]
    assert save["snapshot"]["author"] == {"kind": "platform_job", "displayName": None}
    assert JOB_ACTOR_REF not in response.text


def test_a_tag_or_organisation_taken_away_is_a_change_to_the_item(
    caller: Caller, env: Env, worker_database: str
) -> None:
    with harness.admin_session(worker_database) as session:
        with env.save(session):
            item = env.add_item(session, linked=True)
        with env.save(session):
            session.delete(session.scalars(select(ItemTag)).one())
            session.delete(session.scalars(select(ItemOrganisation)).one())
        session.commit()

    change = caller.saves(item)[0]["change"]

    assert change["kind"] == "edited"
    assert [[entry["id"] for entry in change["tags"][way]] for way in ("added", "removed")] == [
        [],
        [str(env.tag)],
    ]
    assert [
        [entry["id"] for entry in change["organisations"][way]] for way in ("added", "removed")
    ] == [[], [str(env.organisation)]]


@pytest.mark.parametrize("limit", [100, 1])
def test_a_changed_text_says_whether_it_had_welsh_before_or_after_the_save(
    caller: Caller, env: Env, worker_database: str, limit: int
) -> None:
    """S1, D6: from its Welsh in that save, else before it, back to its latest adding.

    Whether the save that says so is on the same page or an older one.
    """
    other_text = {"phase_en": "Alpha", "phase_cy": "Alffa"}
    with harness.admin_session(worker_database) as session:
        item = uuid.uuid7()

        def edit(**columns: str | None) -> None:
            row = session.get_one(RoadmapItem, item)
            with env.save(session):
                for column, value in columns.items():
                    setattr(row, column, value)

        with env.save(session):
            env.add_item(session, item_id=item, description_en="0", description_cy="0 cy")
        edit(description_en="1")
        edit(description_en=None, description_cy=None)
        # The Welsh of another text is not this one's.
        edit(description_en="3", **other_text)
        edit(description_en="4", description_cy="4 cy")
        edit(description_en="5")
        edit(description_cy="6 cy")
        with env.save(session):
            session.delete(session.get_one(RoadmapItem, item))
        with env.save(session):
            env.add_item(session, item_id=item, description_en="8")
        edit(description_en="9")
        with env.save(session):
            session.delete(session.get_one(RoadmapItem, item))
        with env.save(session):
            env.add_item(session, item_id=item, description_en="11", description_cy="11 cy")
        edit(description_en="12")
        session.commit()

    texts = [
        (text["language"], text["before"], text["after"], text["hadWelsh"])
        for save in reversed(caller.saves(item, limit=limit))
        for text in save["change"].get("texts", [])
        if text["field"] == "description"
    ]

    assert texts == [
        ("en", "0", "1", True),
        ("en", "1", None, True),
        ("cy", "0 cy", None, True),
        ("en", None, "3", False),
        ("en", "3", "4", True),
        ("cy", None, "4 cy", True),
        ("en", "4", "5", True),
        ("cy", "4 cy", "6 cy", True),
        ("en", "8", "9", False),
        ("en", "11", "12", True),
    ]


def test_a_history_is_one_roadmap_s_alone(caller: Caller, env: Env, worker_database: str) -> None:
    """S2: an id two roadmaps have held names an item of each, whose Welsh is its own too."""
    item = uuid.uuid7()
    with harness.admin_session(worker_database) as session:
        with env.save(session):
            env.add_item(session, item_id=item, title_en="First", title_cy="Cyntaf")
        with env.save(session):
            session.delete(session.get_one(RoadmapItem, item))
        with env.save(session, roadmap=env.other):
            env.add_item(session, item_id=item, roadmap=env.other, title_en="Second")
            elsewhere = env.add_item(session, "now", 2, roadmap=env.other)
        for title in ("Third", "Fourth"):
            with env.save(session, roadmap=env.other):
                session.get_one(RoadmapItem, item).title_en = title
        session.commit()

    assert [save["change"]["kind"] for save in caller.saves(item)] == ["removed", "added"]
    others = caller.saves(item, roadmap=env.other)
    assert [save["change"].get("texts") for save in others] == [
        [_text("title", "Third", "Fourth")],
        [_text("title", "Second", "Third")],
        None,
    ]
    for never_held in (elsewhere, uuid.uuid7()):
        response = caller.history(never_held)
        assert (response.status_code, response.json()["code"]) == (404, "request.not_found")


def test_a_long_history_comes_a_page_at_a_time(
    caller: Caller, env: Env, worker_database: str
) -> None:
    """S3: each save once, though someone saves between pages and as one is read."""
    with harness.admin_session(worker_database) as session:
        with env.save(session):
            item = env.add_item(session)
        for number in range(1, 5):
            with env.save(session):
                session.get_one(RoadmapItem, item).title_en = f"Title {number}"
            seeding.save(session, env.alpha, env.roadmap, f"elsewhere-{number}")
        session.commit()
    expected = [save["snapshot"]["id"] for save in caller.saves(item)]
    assert len(expected) == 5

    def save_again(_connection: Connection | None = None) -> None:
        with harness.admin_session(worker_database) as session:
            row = session.get_one(RoadmapItem, item)
            with env.save(session):
                row.title_en += "+"
            session.commit()

    # Once the page's transaction has read the roadmap: it sees none of a later save.
    with before_first(caller.app.state.engine, "change_summaries", save_again) as met:
        page = caller.history(item, "?limit=2").json()
    assert met
    pages = [page]
    while (cursor := page["nextBeforeRevision"]) is not None:
        save_again()
        page = caller.history(item, f"?limit=2&beforeRevision={cursor}").json()
        pages.append(page)

    assert [len(page["saves"]) for page in pages] == [2, 2, 1]
    assert [save["snapshot"]["id"] for page in pages for save in page["saves"]] == expected
    # Older than every save of an item the roadmap held: an empty page, not a `404`.
    assert caller.history(item, "?beforeRevision=1").json() == {
        "saves": [],
        "nextBeforeRevision": None,
    }
    assert caller.history(item, "?limit=101").status_code == 422


def test_a_retired_roadmap_hides_its_items_histories_from_who_may_not_edit_it(
    caller: Caller, env: Env, worker_database: str
) -> None:
    """S4: `404` before the item is looked up."""
    with harness.admin_session(worker_database) as session:
        with env.save(session):
            item = env.add_item(session)
        seeding.retire(session, env.alpha, env.roadmap, "retire")
        session.commit()

    for by in ("admin", "lead"):
        assert caller.history(item, by=by).status_code == 200
    for by in ("other_lead", "viewer"):
        with statements_run(caller.app.state.engine) as statements:
            response = caller.history(item, by=by)
        assert (response.status_code, response.json()["code"]) == (404, "request.not_found")
        assert not [statement for statement in statements if "change_summaries" in statement]
