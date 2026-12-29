"""STY-288: `GET …/roadmaps/{roadmapId}/product-details/history`.

Through the real app over PostgreSQL, whose triggers write the `change_summaries` it reads.
`test_authorisation.py` holds the role matrix, and `test_roadmap_item_history.py` how a
history's saves are described; here is what counts as a change to the product details.
"""

import uuid
from contextlib import AbstractContextManager
from datetime import date
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Connection

from roadmaps_api.models import Category, ChangeSummary, Family, Roadmap
from tests import harness, seeding
from tests.roadmap_histories import (
    JOB_ACTOR_REF,
    HistoryCaller,
    HistoryFixture,
    seed_history_fixture,
)
from tests.support import before_first, statements_run
from tools.seed.factories import RoadmapInput, create_roadmap


@pytest.fixture
def env(database_url: str, worker_database: str) -> HistoryFixture:  # noqa: ARG001 - empties the tables
    return seed_history_fixture(worker_database)


@pytest.fixture
def caller(app: FastAPI, client: TestClient, env: HistoryFixture) -> HistoryCaller:
    return HistoryCaller(app, client, env)


def _path(roadmap: uuid.UUID) -> str:
    return f"{roadmap}/product-details/history"


def _edited(**changes: Any) -> dict[str, Any]:  # noqa: ANN401 - wire values
    return {
        "kind": "edited",
        "texts": [],
        "family": None,
        "category": None,
        "productLead": None,
        **changes,
    }


def _text(
    field: str, language: str, before: str | None, after: str | None, *, had_welsh: bool = True
) -> dict[str, Any]:
    return {
        "field": field,
        "language": language,
        "before": before,
        "after": after,
        "hadWelsh": had_welsh,
    }


def test_a_history_lists_each_save_that_changed_the_product_details(
    caller: HistoryCaller, env: HistoryFixture, worker_database: str
) -> None:
    """S5: every field a comparison counts, back to creation, and no other save or field."""
    roadmap = uuid.uuid7()
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.alpha, "choices"):
            old_family = seeding.family(session, env.alpha, "Old family").id
            new_family = seeding.family(session, env.alpha, "New family").id
            category = seeding.category(session, env.alpha, "Category").id
        with seeding.roadmap_change_set(session, env.alpha, roadmap, "create"):
            create_roadmap(
                session,
                RoadmapInput(
                    tenant_id=env.alpha,
                    roadmap_id=roadmap,
                    short_name="Short name",
                    slug="slug",
                    title_en="Title",
                    title_cy="Teitl",
                    family_id=old_family,
                    status_label_en="Live",
                    product_lead="Ann",
                    last_updated=date(2026, 1, 1),
                    vision_en="Vision",
                    vision_cy="Gweledigaeth",
                    created_at=seeding.SEED_TIME,
                ),
            )
        row = session.get_one(Roadmap, roadmap)

        def save(by: str = "lead", note: str | None = None) -> AbstractContextManager[None]:
            return env.save(session, by=by, roadmap=roadmap, note=note)

        with save(note="Agreed in planning"):
            row.vision_en, row.last_updated = "New vision", date(2026, 2, 1)
        with save("admin"):
            row.family_id = new_family
        with save():
            row.last_updated = date(2026, 3, 1)
        with save():
            row.product_lead = "Bob"
        # Nor are these the product details' changes: an item's, another roadmap's, a
        # publication's.
        with save():
            env.add_item(session, roadmap=roadmap, title_en="Item")
        with env.save(session):
            session.get_one(Roadmap, env.roadmap).title_en = "Elsewhere"
        seeding.publish(session, env.alpha, roadmap, "publish")
        with save():
            row.title_en, row.title_cy = "New title", "Teitl newydd"
            row.status_label_en, row.status_label_cy = "Beta", "Beta cy"
            row.vision_en = row.vision_cy = None
            row.service_description_en = "Service"
            row.service_description_cy = "Gwasanaeth"
            row.family_id, row.category_id, row.product_lead = None, category, None
        seeding.retire(session, env.alpha, roadmap, "retire")
        with seeding.lists_change_set(session, env.alpha, "rename"):
            session.get_one(Family, old_family).name_cy = "Hen deulu"
            session.get_one(Category, category).name_en = "Renamed"
        session.commit()

    response = caller.get(_path(roadmap), by="admin")

    assert response.status_code == 200, response.text
    body = response.json()
    colour = "#12a3c9"
    old = {
        "id": str(old_family),
        "name": {"en": "Old family", "cy": "Hen deulu"},
        "colour": colour,
    }
    new = {"id": str(new_family), "name": {"en": "New family", "cy": None}, "colour": colour}
    renamed = {"id": str(category), "name": {"en": "Renamed", "cy": None}, "retiredAt": None}
    assert body["nextBeforeRevision"] is None
    assert [save["change"] for save in body["saves"]] == [
        _edited(
            texts=[
                _text("title", "en", "Title", "New title"),
                _text("title", "cy", "Teitl", "Teitl newydd"),
                _text("statusLabel", "en", "Live", "Beta"),
                _text("statusLabel", "cy", None, "Beta cy"),
                _text("vision", "en", "New vision", None),
                _text("vision", "cy", "Gweledigaeth", None),
                _text("serviceDescription", "en", None, "Service"),
                _text("serviceDescription", "cy", None, "Gwasanaeth"),
            ],
            family={"before": new, "after": None},
            category={"before": None, "after": renamed},
            productLead={"before": "Bob", "after": None},
        ),
        _edited(productLead={"before": "Ann", "after": "Bob"}),
        _edited(family={"before": old, "after": new}),
        _edited(texts=[_text("vision", "en", "Vision", "New vision")]),
        {
            "kind": "created",
            "details": {
                "title": {"en": "Title", "cy": "Teitl"},
                "family": old,
                "category": None,
                "statusLabel": {"en": "Live", "cy": None},
                "productLead": "Ann",
                "vision": {"en": "Vision", "cy": "Gweledigaeth"},
                "serviceDescription": None,
            },
        },
    ]
    listed = {
        snapshot["id"]: snapshot
        for snapshot in caller.get(f"{roadmap}/snapshots", by="admin").json()["snapshots"]
    }
    snapshots = [save["snapshot"] for save in body["saves"]]
    assert snapshots == [listed[snapshot["id"]] for snapshot in snapshots]
    assert [(s["author"]["displayName"], s["note"]) for s in snapshots[:-1]] == [
        ("lead", None),
        ("lead", None),
        ("admin", None),
        ("lead", "Agreed in planning"),
    ]
    assert not [email for email in env.emails if email in response.text]


def test_a_history_leaves_out_the_published_flag_kept_before_publications(
    caller: HistoryCaller, env: HistoryFixture, worker_database: str
) -> None:
    """S5: a save's row for `published`, as migration `0011` stopped writing."""
    with harness.admin_session(worker_database) as session:
        with seeding.roadmap_change_set(
            session, env.alpha, env.roadmap, "legacy", kind="save"
        ) as change_set_id:
            session.add(
                ChangeSummary(
                    tenant_id=env.alpha,
                    change_set_id=change_set_id,
                    entity_type="roadmap",
                    entity_id=env.roadmap,
                    action="changed",
                    field="published",
                    old_value=False,
                    new_value=True,
                )
            )
            session.flush()
        session.commit()

    assert [save["change"]["kind"] for save in caller.all_saves(_path(env.roadmap))] == ["created"]


@pytest.mark.parametrize("limit", [100, 1])
def test_a_changed_text_says_whether_it_had_welsh_before_or_after_the_save(
    caller: HistoryCaller, env: HistoryFixture, worker_database: str, limit: int
) -> None:
    """S5: from its Welsh in that save, else before it, back to creation.

    Whether the save that says so is on the same page or an older one.
    """
    with harness.admin_session(worker_database) as session:
        roadmap = seeding.roadmap(session, env.alpha, "bilingual", title_cy="0 cy").id
        row = session.get_one(Roadmap, roadmap)

        def edit(**columns: str | None) -> None:
            with env.save(session, roadmap=roadmap):
                for column, value in columns.items():
                    setattr(row, column, value)

        edit(title_en="1")
        edit(title_en="2", title_cy=None)
        # The Welsh of another text is not this one's.
        edit(title_en="3", vision_en="3", vision_cy="3 cy")
        edit(title_en="4")
        edit(title_en="5", title_cy="5 cy")
        edit(title_en="6")
        session.commit()

    texts = [
        (text["language"], text["after"], text["hadWelsh"])
        for save in reversed(caller.all_saves(_path(roadmap), limit=limit))
        for text in save["change"].get("texts", [])
        if text["field"] == "title"
    ]

    assert texts == [
        ("en", "1", True),
        ("en", "2", True),
        ("cy", None, True),
        ("en", "3", False),
        ("en", "4", False),
        ("en", "5", True),
        ("cy", "5 cy", True),
        ("en", "6", True),
    ]


def test_a_long_history_comes_a_page_at_a_time(
    caller: HistoryCaller, env: HistoryFixture, worker_database: str
) -> None:
    """S3: each save once, though someone saves between pages and as one is read."""

    def rename(_connection: Connection | None = None) -> None:
        with harness.admin_session(worker_database) as session:
            row = session.get_one(Roadmap, env.roadmap)
            with env.save(session):
                row.title_en += "+"
            session.commit()

    for position in range(1, 4):
        rename()
        with harness.admin_session(worker_database) as session:
            with env.save(session):
                env.add_item(session, position=position)
            session.commit()
    path = _path(env.roadmap)
    expected = [save["snapshot"]["id"] for save in caller.all_saves(path)]
    assert len(expected) == 4

    # Once the page's transaction has read the roadmap: it sees none of a later save.
    with before_first(caller.app.state.engine, "change_summaries", rename) as met:
        page = caller.get(f"{path}?limit=2").json()
    assert met
    pages = [page]
    while (cursor := page["nextBeforeRevision"]) is not None:
        rename()
        page = caller.get(f"{path}?limit=2&beforeRevision={cursor}").json()
        pages.append(page)

    assert [len(page["saves"]) for page in pages] == [2, 2]
    assert [save["snapshot"]["id"] for page in pages for save in page["saves"]] == expected
    # Older than the save that created it: an empty page.
    assert caller.get(f"{path}?beforeRevision=1").json() == {
        "saves": [],
        "nextBeforeRevision": None,
    }


def test_a_history_gives_a_job_s_save_no_reference_to_it(
    caller: HistoryCaller, env: HistoryFixture, worker_database: str
) -> None:
    """S4: a job's save says only that a job made it."""
    with harness.admin_session(worker_database) as session:
        with env.job_save(session):
            session.get_one(Roadmap, env.roadmap).product_lead = "Ann"
        session.commit()

    response = caller.get(_path(env.roadmap))

    assert response.json()["saves"][0]["snapshot"]["author"] == {
        "kind": "platform_job",
        "displayName": None,
    }
    assert JOB_ACTOR_REF not in response.text


def test_a_retired_roadmap_hides_its_history_from_who_may_not_edit_it(
    caller: HistoryCaller, env: HistoryFixture, worker_database: str
) -> None:
    """S4: `404` before the history is looked up."""
    with harness.admin_session(worker_database) as session:
        seeding.retire(session, env.alpha, env.roadmap, "retire")
        session.commit()

    for by in ("admin", "lead"):
        assert caller.get(_path(env.roadmap), by=by).status_code == 200
    for by in ("other_lead", "viewer"):
        with statements_run(caller.app.state.engine) as statements:
            response = caller.get(_path(env.roadmap), by=by)
        assert (response.status_code, response.json()["code"]) == (404, "request.not_found")
        assert not [statement for statement in statements if "change_summaries" in statement]
