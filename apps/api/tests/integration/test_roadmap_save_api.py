"""STY-154, STY-148, STY-221: `POST …/save` and `…/save-and-publish`, and each refusal's wire.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected, each scratch written by `PUT …/scratch`. What the save decides for
each case (its lock, its merge, its writes, who may save which roadmap) is
`test_roadmap_save.py`'s, and what publishing adds `test_save_and_publish.py`'s; here, that
each route asks it in its mode and answers each outcome on the wire, one refusal of each
kind. Which roles reach each route, its same-origin and person guards and the cross-tenant
sweep are `test_authorisation.py`'s.
"""

import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Final

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from roadmaps_api.app import create_app
from roadmaps_api.authz import PERSON_ASSERTION_HEADER, get_current_principal
from roadmaps_api.models import NOTE_MAX_LENGTH, ChangeSet, Publication, RoadmapScratch
from roadmaps_api.repositories.publications import latest_roadmap_snapshot_select
from tests import harness
from tests.roadmap_saves import (
    LAST_UPDATED,
    SaveFixture,
    co_lead_edits,
    edit,
    ids,
    lead_edits,
    seed_save_fixture,
)
from tests.support import (
    PLANTED,
    RESPONSE_HEADERS,
    SAME_ORIGIN_HEADERS,
    Lines,
    make_principal,
    make_settings,
)

_OMIT: Final = object()

SCRATCH_VERSION_CONFLICT: Final = {
    "detail": "The pending edits are not at the expected version.",
    "code": "scratch.version_conflict",
    "params": {},
}
SCRATCH_UNREADABLE: Final = {
    "detail": "The pending edits could not be read.",
    "code": "scratch.unreadable",
    "params": {},
}
IDEMPOTENCY_CONFLICT: Final = {
    "detail": "This request's key or id was already used for another request.",
    "code": "request.idempotency_conflict",
    "params": {},
}


@pytest.fixture
def env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> SaveFixture:
    return seed_save_fixture(worker_database)


@dataclass(frozen=True)
class Api:
    """Alpha's routes, each called as one of the scenario's people."""

    app: FastAPI
    client: TestClient
    env: SaveFixture

    def sign_in_as(self, person: str) -> dict[str, str]:
        """Signs the person in; their write's guard headers."""
        person_id = self.env.people[person]
        principal = make_principal(person_id)
        self.app.dependency_overrides[get_current_principal] = lambda: principal
        return {**SAME_ORIGIN_HEADERS, PERSON_ASSERTION_HEADER: str(person_id)}

    def put_scratch(
        self,
        person: str,
        edits: dict[str, Any],
        *,
        expected_version: uuid.UUID | None = None,
    ) -> uuid.UUID:
        """Writes the person's scratch of the roadmap; its version."""
        response = self.client.put(
            f"/api/v1/tenants/alpha/roadmaps/{self.env.roadmap}/scratch",
            headers=self.sign_in_as(person),
            json={
                "baseRevision": 1,
                "expectedVersion": None if expected_version is None else str(expected_version),
                **edits,
            },
        )
        assert response.status_code == 200, response.text
        return uuid.UUID(response.json()["version"])

    def save(  # noqa: PLR0913 - a route, its roadmap, key, republish flag and note
        self,
        person: str,
        version: uuid.UUID,
        *,
        key: uuid.UUID | None = None,
        roadmap_id: uuid.UUID | None = None,
        route: str = "save",
        republish: bool | None = None,
        note: object = _OMIT,
    ) -> httpx2.Response:
        """Saves the scratch at `version`, through `route`: `save` or `save-and-publish`."""
        republishing = {} if republish is None else {"republishIfPublished": republish}
        noted = {} if note is _OMIT else {"note": note}
        return self.client.post(
            f"/api/v1/tenants/alpha/roadmaps/{roadmap_id or self.env.roadmap}/{route}",
            headers=self.sign_in_as(person) | {"Idempotency-Key": str(key or uuid.uuid4())},
            json={"scratchVersion": str(version), **republishing, **noted},
        )

    def publish(self, person: str = "admin") -> None:
        """Publishes the roadmap's latest snapshot through `POST …/publish`."""
        current = self.roadmap(person)
        expected = None if current["publication"] is None else current["publication"]["snapshotId"]
        response = self.client.post(
            f"/api/v1/tenants/alpha/roadmaps/{self.env.roadmap}/publish",
            headers=self.sign_in_as(person) | {"Idempotency-Key": str(uuid.uuid4())},
            json={
                "snapshotId": current["latestSnapshot"]["id"],
                "expectedPublishedSnapshotId": expected,
            },
        )
        assert response.status_code == 200, response.text

    def snapshots(self, person: str) -> list[dict[str, Any]]:
        """The roadmap's snapshots as `GET …/snapshots` answers them."""
        response = self.client.get(
            f"/api/v1/tenants/alpha/roadmaps/{self.env.roadmap}/snapshots",
            headers=self.sign_in_as(person),
        )
        assert response.status_code == 200, response.text
        return list(response.json()["snapshots"])

    def roadmap(self, person: str) -> dict[str, Any]:
        """The roadmap as the list answers it."""
        response = self.client.get(
            "/api/v1/tenants/alpha/roadmaps", headers=self.sign_in_as(person)
        )
        [roadmap] = [r for r in response.json()["roadmaps"] if r["id"] == str(self.env.roadmap)]
        return roadmap

    def items(self, person: str) -> dict[str, dict[str, Any]]:
        """The roadmap's items as their list answers them, by id."""
        response = self.client.get(
            f"/api/v1/tenants/alpha/roadmaps/{self.env.roadmap}/items",
            headers=self.sign_in_as(person),
        )
        return {item["id"]: item for item in response.json()["items"]}


@pytest.fixture
def api(database_url: str, env: SaveFixture) -> Iterator[Api]:
    app = create_app(make_settings(database_url))
    with TestClient(app) as client:
        yield Api(app, client, env)


def _scratch_versions(database: str, env: SaveFixture) -> dict[str, uuid.UUID]:
    """Each person's scratch of the roadmap, by name."""
    names = {person_id: name for name, person_id in env.people.items()}
    with harness.admin_session(database) as session:
        rows = session.execute(
            select(RoadmapScratch.person_id, RoadmapScratch.version).where(
                RoadmapScratch.roadmap_id == env.roadmap
            )
        )
        return {names[person_id]: version for person_id, version in rows}


def _change_sets(database: str) -> int:
    with harness.admin_session(database) as session:
        return session.scalar(select(func.count()).select_from(ChangeSet)) or 0


def _active_publication(database: str, env: SaveFixture) -> Publication | None:
    """The roadmap's active publication row, if it is published."""
    with harness.admin_session(database) as session:
        pub = session.scalars(
            select(Publication).where(
                Publication.roadmap_id == env.roadmap, Publication.ended_at.is_(None)
            )
        ).one_or_none()
        if pub is not None:
            session.expunge(pub)
        return pub


def _active_snapshot(database: str, env: SaveFixture) -> uuid.UUID | None:
    """The snapshot the roadmap's active publication pins, if it is published."""
    pub = _active_publication(database, env)
    return None if pub is None else pub.snapshot_id


def _latest_snapshot(database: str, env: SaveFixture) -> tuple[uuid.UUID, int]:
    """The roadmap's latest saved snapshot id and its change-set revision."""
    with harness.admin_session(database) as session:
        snapshot_id, revision = session.execute(
            latest_roadmap_snapshot_select(env.alpha, env.roadmap)
        ).one()
        return snapshot_id, revision


@pytest.mark.parametrize("caller", ["admin", "lead"])
def test_a_save_answers_the_roadmap_saved_and_a_replay_answers_it_again(
    api: Api, env: SaveFixture, worker_database: str, caller: str
) -> None:
    version = api.put_scratch(
        caller, {"roadmap": {"title": edit("Roadmap roadmap", "  Saved title  ")}}
    )
    key = uuid.uuid4()

    response = api.save(caller, version, key=key)

    assert response.status_code == 200, response.text
    assert RESPONSE_HEADERS.items() <= response.headers.items()
    saved = response.json()
    assert saved == api.roadmap(caller)
    assert saved["title"] == {"en": "Saved title", "cy": "Map"}
    assert saved["hasScratch"] is False
    latest_id, latest_rev = _latest_snapshot(worker_database, env)
    assert saved["latestSnapshot"] == {"id": str(latest_id), "revision": latest_rev}
    assert saved["publication"] is None
    assert saved["hasUnpublishedChanges"] is False
    assert _scratch_versions(worker_database, env) == {}
    change_sets = _change_sets(worker_database)

    # The scratch the save deleted is not looked for by an exact replay.
    replayed = api.save(caller, version, key=key)
    assert (replayed.status_code, replayed.json()) == (200, saved)
    assert _change_sets(worker_database) == change_sets
    # The key with another version is another request.
    reused = api.save(caller, uuid.uuid7(), key=key)
    assert (reused.status_code, reused.json()) == (409, IDEMPOTENCY_CONFLICT)


def test_save_and_publish_answers_the_roadmap_published_and_a_replay_answers_it_again(
    api: Api, env: SaveFixture, worker_database: str
) -> None:
    version = api.put_scratch("lead", {"roadmap": {"title": edit("Roadmap roadmap", "Saved")}})
    key = uuid.uuid4()

    response = api.save("lead", version, key=key, route="save-and-publish")

    assert response.status_code == 200, response.text
    assert RESPONSE_HEADERS.items() <= response.headers.items()
    published = response.json()
    assert published == api.roadmap("lead")
    latest_id, latest_rev = _latest_snapshot(worker_database, env)
    active_pub = _active_publication(worker_database, env)
    assert active_pub is not None
    assert (
        published["title"]["en"],
        published["latestSnapshot"],
        published["hasUnpublishedChanges"],
        published["hasScratch"],
    ) == (
        "Saved",
        {"id": str(latest_id), "revision": latest_rev},
        False,
        False,
    )
    assert published["publication"] is not None
    assert (
        published["publication"]["snapshotId"],
        published["publication"]["revision"],
        datetime.fromisoformat(published["publication"]["publishedAt"]),
    ) == (str(active_pub.snapshot_id), latest_rev, active_pub.published_at)
    assert published["revision"] > latest_rev
    change_sets = _change_sets(worker_database)

    replayed = api.save("lead", version, key=key, route="save-and-publish")
    assert (replayed.status_code, replayed.json()) == (200, published)
    # The key on `POST …/save` is another request (D3).
    reused = api.save("lead", version, key=key)
    assert (reused.status_code, reused.json()) == (409, IDEMPOTENCY_CONFLICT)
    assert _change_sets(worker_database) == change_sets


@pytest.mark.parametrize(("republish", "republished"), [(True, True), (None, False)])
def test_a_save_republishes_a_published_roadmap_only_when_asked(
    api: Api,
    env: SaveFixture,
    worker_database: str,
    republish: bool | None,  # noqa: FBT001 - a parameter
    republished: bool,  # noqa: FBT001 - a parameter
) -> None:
    api.publish()
    pinned = _active_snapshot(worker_database, env)
    version = api.put_scratch("lead", {"roadmap": {"title": edit("Roadmap roadmap", "Saved")}})

    response = api.save("lead", version, republish=republish)

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["publication"] is not None
    assert body["hasUnpublishedChanges"] is (not republished)
    assert (_active_snapshot(worker_database, env) != pinned) is republished
    if republished:
        assert body["publication"]["snapshotId"] == body["latestSnapshot"]["id"]
        assert body["publication"]["revision"] == body["latestSnapshot"]["revision"]
        assert body["revision"] > body["latestSnapshot"]["revision"]
    else:
        assert body["publication"]["snapshotId"] == str(pinned)
        assert body["latestSnapshot"]["id"] != str(pinned)
        assert body["latestSnapshot"]["revision"] > body["publication"]["revision"]
        # A converged no-op save on the same draft keeps `hasUnpublishedChanges: True`.
        noop_version = api.put_scratch("lead", {"roadmap": {"title": edit("Older title", "Saved")}})
        converged = api.save("lead", noop_version)
        assert converged.status_code == 200, converged.text
        assert converged.json() == body


def test_save_and_publish_answers_a_save_s_refusals_as_a_save_does(
    api: Api, env: SaveFixture, worker_database: str
) -> None:
    version = api.put_scratch("lead", {"roadmap": {"title": edit("Roadmap roadmap", "Saved")}})

    response = api.save("lead", uuid.uuid7(), route="save-and-publish")

    assert (response.status_code, response.json()) == (409, SCRATCH_VERSION_CONFLICT)
    assert _scratch_versions(worker_database, env) == {"lead": version}
    assert _active_snapshot(worker_database, env) is None


def test_a_scratch_missing_or_at_another_version_answers_a_version_conflict(
    api: Api, env: SaveFixture, worker_database: str
) -> None:
    missing = api.save("lead", uuid.uuid7())
    version = api.put_scratch("lead", {"roadmap": {"title": edit("Roadmap roadmap", "Saved")}})

    other_version = api.save("lead", uuid.uuid7())

    assert (missing.status_code, missing.json()) == (409, SCRATCH_VERSION_CONFLICT)
    assert (other_version.status_code, other_version.json()) == (409, SCRATCH_VERSION_CONFLICT)
    assert _scratch_versions(worker_database, env) == {"lead": version}


def test_a_save_in_conflict_answers_the_draft_s_values_alone(
    api: Api, env: SaveFixture, worker_database: str
) -> None:
    """All five kinds of conflict, and a value of each type a field holds, on the wire."""
    co_lead = co_lead_edits(env)
    co_lead["roadmap"] |= {
        "familyId": edit(str(env.entry("family")), str(env.entry("new_family"))),
        "lastUpdated": edit(LAST_UPDATED.isoformat(), "2026-12-01"),
        "vision": edit("Vision", None),
    }
    lead = lead_edits(env)
    lead["roadmap"] |= {
        "familyId": edit(str(env.entry("family")), None),
        "lastUpdated": edit(LAST_UPDATED.isoformat(), "2026-12-02"),
        "vision": edit("Vision", "Lead vision"),
    }
    version = api.put_scratch("lead", lead)
    assert api.save("co_lead", api.put_scratch("co_lead", co_lead)).status_code == 200
    items = api.items("lead")
    change_sets = _change_sets(worker_database)

    response = api.save("lead", version)

    def title(name: str) -> dict[str, Any]:
        return {"itemId": str(env.item(name)), "title": items[str(env.item(name))]["title"]}

    assert response.status_code == 409, response.text
    assert response.json() == {
        "detail": "This roadmap was changed by someone else.",
        "code": "roadmap.conflict",
        "params": {
            "roadmapConflicts": [
                {"field": "title", "current": "Co title"},
                {"field": "vision", "current": None},
                {"field": "familyId", "current": str(env.entry("new_family"))},
                {"field": "lastUpdated", "current": "2026-12-01"},
            ],
            "itemConflicts": [
                {"itemId": str(env.item("first")), "field": "title", "current": "Co first"},
                {
                    "itemId": str(env.item("first")),
                    "field": "tagIds",
                    "current": [
                        {
                            "id": str(env.entry("tag")),
                            "name": {"en": "Alpha tag", "cy": "Tag alffa"},
                        },
                        {"id": str(env.entry("new_tag")), "name": {"en": "Beta tag", "cy": None}},
                    ],
                },
                {
                    "itemId": str(env.item("first")),
                    "field": "organisationIds",
                    "current": ids(env.entry("new_organisation")),
                },
            ],
            "orderConflicts": [
                {"placement": "now", "current": [title("third"), title("first"), title("second")]}
            ],
            "removalConflicts": [
                {"itemId": str(env.item("next")), "current": items[str(env.item("next"))]}
            ],
            "missingItemIds": ids(env.item("later")),
        },
    }
    for submitted in ("Lead title", "Lead first", "Lead later", "Lead vision", "2026-12-02"):
        assert submitted not in response.text
    assert _change_sets(worker_database) == change_sets
    assert _scratch_versions(worker_database, env) == {"lead": version}


def test_a_newly_chosen_entry_not_listed_answers_each_field_and_item_naming_it(
    api: Api, env: SaveFixture, worker_database: str
) -> None:
    new_item = uuid.uuid7()
    version = api.put_scratch(
        "lead",
        {
            "roadmap": {
                "familyId": edit(str(env.entry("family")), str(env.entry("retired_family")))
            },
            "items": [
                {
                    "itemId": str(env.item("first")),
                    "fields": {
                        "tagIds": edit(
                            ids(env.entry("tag")), ids(env.entry("tag"), env.entry("retired_tag"))
                        )
                    },
                }
            ],
            "newItems": [
                {
                    "id": str(new_item),
                    "title": "New",
                    "placement": "now",
                    "organisationIds": ids(env.entry("retired_organisation")),
                }
            ],
        },
    )
    change_sets = _change_sets(worker_database)

    response = api.save("lead", version)

    assert (response.status_code, response.json()) == (
        409,
        {
            "detail": "A chosen family, category, tag or organisation is no longer listed.",
            "code": "roadmap.choice_not_listed",
            "params": {
                "fields": ["familyId"],
                "items": [
                    {
                        "itemId": str(env.item("first")),
                        "tagIds": ids(env.entry("retired_tag")),
                        "organisationIds": [],
                    },
                    {
                        "itemId": str(new_item),
                        "tagIds": [],
                        "organisationIds": ids(env.entry("retired_organisation")),
                    },
                ],
            },
        },
    )
    assert _change_sets(worker_database) == change_sets
    assert _scratch_versions(worker_database, env) == {"lead": version}


@pytest.mark.parametrize(
    ("caller", "roadmap", "status", "code"),
    [
        ("unassigned", "roadmap", 403, "authz.forbidden"),
        ("lead", "retired", 404, "request.not_found"),
    ],
    ids=["a lead not assigned", "a roadmap retired"],
)
def test_a_caller_who_may_not_save_or_a_roadmap_not_there_is_refused(  # noqa: PLR0913, PLR0917
    api: Api,
    env: SaveFixture,
    worker_database: str,
    lines: Lines,
    caller: str,
    roadmap: str,
    status: int,
    code: str,
) -> None:
    roadmap_id = {"roadmap": env.roadmap, "retired": env.retired}
    change_sets = _change_sets(worker_database)

    response = api.save(caller, uuid.uuid7(), roadmap_id=roadmap_id[roadmap], note=PLANTED)

    assert (response.status_code, response.json()["code"]) == (status, code)
    assert PLANTED not in response.text
    assert PLANTED not in str(lines.read())
    assert _change_sets(worker_database) == change_sets


@pytest.mark.parametrize(
    ("headers", "body", "expected"),
    [
        (
            {"Idempotency-Key": "a key"},
            {"scratchVersion": str(uuid.uuid7())},
            (["header", "Idempotency-Key"], "uuid_parsing"),
        ),
        (
            # A lax boolean would take "true" as a republish (STY-148).
            {"Idempotency-Key": str(uuid.uuid4())},
            {"scratchVersion": str(uuid.uuid7()), "republishIfPublished": "true"},
            (["body", "republishIfPublished"], "bool_type"),
        ),
    ],
    ids=["a key no UUID", "a republish as text"],
)
def test_a_key_or_flag_out_of_shape_is_refused_before_the_save(
    api: Api,
    env: SaveFixture,
    headers: dict[str, str],
    body: dict[str, Any],
    expected: tuple[list[str], str],
) -> None:
    response = api.client.post(
        f"/api/v1/tenants/alpha/roadmaps/{env.roadmap}/save",
        headers=api.sign_in_as("lead") | headers,
        json=body,
    )

    assert (response.status_code, response.json()["code"]) == (422, "request.invalid")
    [error] = response.json()["params"]["errors"]
    assert (error["loc"], error["type"]) == expected
    assert "a key" not in response.text


def test_save_and_publish_takes_no_republish_flag(api: Api, env: SaveFixture) -> None:
    """It always publishes: the flag is another route's, refused as an unknown key."""
    response = api.client.post(
        f"/api/v1/tenants/alpha/roadmaps/{env.roadmap}/save-and-publish",
        headers=api.sign_in_as("lead") | {"Idempotency-Key": str(uuid.uuid4())},
        json={"scratchVersion": str(uuid.uuid7()), "republishIfPublished": False},
    )

    assert (response.status_code, response.json()["code"]) == (422, "request.invalid")
    [error] = response.json()["params"]["errors"]
    assert (error["loc"], error["type"]) == (["body"], "extra_forbidden")


@pytest.mark.parametrize("route", ["save", "save-and-publish"])
@pytest.mark.parametrize(
    ("change", "reason"),
    [
        ({"schema_version": 99}, "schema_version"),
        ({"payload": {"items": "PLANTED-UNREADABLE"}}, "payload"),
    ],
    ids=["schema_version", "payload"],
)
def test_both_save_routes_answer_409_scratch_unreadable_and_log_safe_ids(  # noqa: PLR0913, PLR0917
    api: Api,
    env: SaveFixture,
    worker_database: str,
    lines: Lines,
    route: str,
    change: dict[str, Any],
    reason: str,
) -> None:
    """STY-183 D3: both Save routes share the stored reader and answer `scratch.unreadable`."""
    version = api.put_scratch("lead", {"roadmap": {"title": edit("Roadmap roadmap", "Saved")}})
    with harness.admin_session(worker_database) as session:
        scratch = session.scalars(
            select(RoadmapScratch).where(
                RoadmapScratch.roadmap_id == env.roadmap,
                RoadmapScratch.person_id == env.people["lead"],
            )
        ).one()
        for column, value in change.items():
            setattr(scratch, column, value)
        session.commit()
    change_sets = _change_sets(worker_database)

    response = api.save("lead", version, route=route)

    assert (response.status_code, response.json()) == (409, SCRATCH_UNREADABLE)
    assert "PLANTED-UNREADABLE" not in response.text
    assert _change_sets(worker_database) == change_sets
    assert _active_snapshot(worker_database, env) is None
    assert _scratch_versions(worker_database, env) == {"lead": version}
    logged = lines.read()
    [event_line] = [line for line in logged if line.get("message") == "roadmap_scratch.unreadable"]
    assert (
        event_line["tenant_id"],
        event_line["person_id"],
        event_line["roadmap_id"],
        event_line["reason"],
    ) == (str(env.alpha), str(env.people["lead"]), str(env.roadmap), reason)
    assert "PLANTED-UNREADABLE" not in str(logged)


@pytest.mark.parametrize("route", ["save", "save-and-publish"])
def test_save_routes_report_caller_scratch_presence_on_write_converged_and_replay(
    api: Api, route: str
) -> None:
    """STY-183 S5/D7: write, converged save and replay report only the caller's own scratch."""
    # Co-lead holds a scratch throughout; it must never mark lead's responses.
    api.put_scratch("co_lead", {"roadmap": {"vision": edit("Vision", "Co vision")}})

    # Converged save (nothing new to write): deletes lead's scratch before reading presence.
    converged_version = api.put_scratch(
        "lead", {"roadmap": {"title": edit("Older title", "Roadmap roadmap")}}
    )
    converged = api.save("lead", converged_version, route=route)
    assert (
        converged.status_code,
        converged.json()["hasScratch"],
        converged.json()["publication"] is not None,
        converged.json()["hasUnpublishedChanges"],
    ) == (200, False, route == "save-and-publish", False)

    # Writing save deletes lead's scratch -> False; replaying after a new scratch -> True.
    write_version = api.put_scratch(
        "lead", {"roadmap": {"title": edit("Roadmap roadmap", "Saved title")}}
    )
    key = uuid.uuid4()
    saved = api.save("lead", write_version, key=key, route=route)
    assert (saved.status_code, saved.json()["hasScratch"]) == (200, False)
    replay_clean = api.save("lead", write_version, key=key, route=route)
    assert (replay_clean.status_code, replay_clean.json()["hasScratch"]) == (200, False)

    api.put_scratch("lead", {"roadmap": {"title": edit("Saved title", "Next draft")}})
    replay_with_scratch = api.save("lead", write_version, key=key, route=route)
    assert (replay_with_scratch.status_code, replay_with_scratch.json()["hasScratch"]) == (
        200,
        True,
    )


# STY-224 S3, D1, D2 (`STY-185` D4, D6, D7): optional save notes on the wire, in
# `GET …/snapshots`, across convergence and replay, and kept out of logs and error `params`.


def _person_change_sets(database: str, env: SaveFixture) -> list[tuple[str, str | None]]:
    with harness.admin_session(database) as session:
        rows = session.execute(
            select(ChangeSet.kind, ChangeSet.note)
            .where(ChangeSet.scope_id == env.roadmap, ChangeSet.actor_kind == "person")
            .order_by(ChangeSet.revision)
        )
        return [(kind, note) for kind, note in rows]


@pytest.mark.parametrize(
    ("route", "republish", "publishes"),
    [("save", None, False), ("save", True, True), ("save-and-publish", None, True)],
    ids=["save", "save with republishIfPublished", "save-and-publish"],
)
def test_save_routes_trim_note_show_it_in_snapshots_and_hash_it_for_replay(  # noqa: PLR0913, PLR0917
    api: Api,
    env: SaveFixture,
    worker_database: str,
    lines: Lines,
    route: str,
    republish: bool | None,  # noqa: FBT001 - a parameter
    publishes: bool,  # noqa: FBT001 - a parameter
) -> None:
    if republish:
        api.publish()
    version = api.put_scratch("lead", {"roadmap": {"title": edit("Roadmap roadmap", "Saved")}})
    key = uuid.uuid4()
    raw_note = f" \t{PLANTED} — clinical review\n "
    trimmed_note = f"{PLANTED} — clinical review"

    response = api.save("lead", version, key=key, route=route, republish=republish, note=raw_note)

    assert response.status_code == 200, response.text
    saved = response.json()
    latest_snapshot = api.snapshots("viewer")[0]
    assert latest_snapshot["id"] == saved["latestSnapshot"]["id"]
    assert latest_snapshot["note"] == trimmed_note
    assert latest_snapshot["isPublished"] is publishes

    expected_tail = (
        [("save", trimmed_note), ("publish", None)] if publishes else [("save", trimmed_note)]
    )
    assert _person_change_sets(worker_database, env)[-len(expected_tail) :] == expected_tail

    # Replaying with equivalent trimmed text succeeds; changing or dropping the note conflicts.
    replayed = api.save(
        "lead", version, key=key, route=route, republish=republish, note=trimmed_note
    )
    assert (replayed.status_code, replayed.json()) == (200, saved)
    for other_note in ("Another note", None, _OMIT):
        reused = api.save(
            "lead", version, key=key, route=route, republish=republish, note=other_note
        )
        assert (reused.status_code, reused.json()) == (409, IDEMPOTENCY_CONFLICT)

    # Note never enters structured logs.
    assert PLANTED not in str(lines.read())


@pytest.mark.parametrize("route", ["save", "save-and-publish"])
@pytest.mark.parametrize(
    ("first_note", "replay_note"),
    [(_OMIT, None), (None, _OMIT)],
    ids=["omitted then null", "null then omitted"],
)
def test_omitted_and_null_notes_store_none_and_hash_identically(
    api: Api,
    route: str,
    first_note: object,
    replay_note: object,
) -> None:
    version = api.put_scratch("lead", {"roadmap": {"title": edit("Roadmap roadmap", "Saved")}})
    key = uuid.uuid4()

    first = api.save("lead", version, key=key, route=route, note=first_note)
    assert first.status_code == 200, first.text
    assert api.snapshots("viewer")[0]["note"] is None

    replayed = api.save("lead", version, key=key, route=route, note=replay_note)
    assert (replayed.status_code, replayed.json()) == (200, first.json())

    with_note = api.save("lead", version, key=key, route=route, note="Added on retry")
    assert (with_note.status_code, with_note.json()) == (409, IDEMPOTENCY_CONFLICT)


@pytest.mark.parametrize(
    ("route", "republish", "published_older"),
    [
        ("save-and-publish", None, False),
        ("save", True, True),
    ],
    ids=["save-and-publish unpublished", "save republishIfPublished published at older snapshot"],
)
def test_publish_only_convergence_keeps_note_on_publish_without_creating_snapshot(  # noqa: PLR0913, PLR0917
    api: Api,
    env: SaveFixture,
    worker_database: str,
    route: str,
    republish: bool | None,  # noqa: FBT001 - a parameter
    published_older: bool,  # noqa: FBT001 - a parameter
) -> None:
    if published_older:
        api.publish()
        vision = {"roadmap": {"vision": edit("Vision", "Ahead vision")}}
        co_saved = api.save("co_lead", api.put_scratch("co_lead", vision))
        assert co_saved.status_code == 200, co_saved.text
        version = api.put_scratch("lead", vision)
    else:
        version = api.put_scratch(
            "lead", {"roadmap": {"title": edit("Older title", "Roadmap roadmap")}}
        )
    before_snapshots = api.snapshots("viewer")
    before_count = _change_sets(worker_database)
    key = uuid.uuid4()

    response = api.save(
        "lead",
        version,
        key=key,
        route=route,
        republish=republish,
        note="  Publishing converged draft  ",
    )

    assert response.status_code == 200, response.text
    assert _change_sets(worker_database) == before_count + 1
    assert _person_change_sets(worker_database, env)[-1] == (
        "publish",
        "Publishing converged draft",
    )
    after_snapshots = api.snapshots("viewer")
    assert [snap["id"] for snap in after_snapshots] == [snap["id"] for snap in before_snapshots]
    assert after_snapshots[0]["note"] == before_snapshots[0]["note"]
    assert after_snapshots[0]["isPublished"] is True

    replayed = api.save(
        "lead",
        version,
        key=key,
        route=route,
        republish=republish,
        note="Publishing converged draft",
    )
    assert (replayed.status_code, replayed.json()) == (200, response.json())
    conflicted = api.save(
        "lead", version, key=key, route=route, republish=republish, note="Other note"
    )
    assert (conflicted.status_code, conflicted.json()) == (409, IDEMPOTENCY_CONFLICT)


@pytest.mark.parametrize("route", ["save", "save-and-publish"])
def test_full_convergent_noop_with_note_creates_no_snapshot_or_change_set(
    api: Api,
    worker_database: str,
    route: str,
) -> None:
    if route == "save-and-publish":
        api.publish()
    version = api.put_scratch(
        "lead", {"roadmap": {"title": edit("Older title", "Roadmap roadmap")}}
    )
    before_snapshots = api.snapshots("viewer")
    before_count = _change_sets(worker_database)
    key = uuid.uuid4()

    response = api.save("lead", version, key=key, route=route, note="Should not persist")

    assert response.status_code == 200, response.text
    assert _change_sets(worker_database) == before_count
    assert api.snapshots("viewer") == before_snapshots
    # Key was not persisted; retry meets the deleted scratch as a fresh call.
    retried = api.save("lead", version, key=key, route=route, note="Should not persist")
    assert (retried.status_code, retried.json()) == (409, SCRATCH_VERSION_CONFLICT)


@pytest.mark.parametrize("route", ["save", "save-and-publish"])
@pytest.mark.parametrize(
    ("note", "error_type"),
    [
        (" \t\n\u3000 ", "too_short"),
        (f"{PLANTED}{'x' * NOTE_MAX_LENGTH}", "too_long"),
        (f"{PLANTED}\u0000", "text_not_storable"),
    ],
    ids=["blank-only", "over-length", "nul"],
)
def test_invalid_note_answers_422_without_echoing_or_logging_note(  # noqa: PLR0913, PLR0917
    api: Api,
    worker_database: str,
    lines: Lines,
    route: str,
    note: str,
    error_type: str,
) -> None:
    before_count = _change_sets(worker_database)

    response = api.save("lead", uuid.uuid7(), route=route, note=note)

    assert (response.status_code, response.json()["code"]) == (422, "request.invalid")
    assert response.json()["params"] == {"errors": [{"loc": ["body", "note"], "type": error_type}]}
    assert PLANTED not in response.text
    assert PLANTED not in str(lines.read())
    assert _change_sets(worker_database) == before_count


@pytest.mark.parametrize("route", ["save", "save-and-publish"])
def test_note_never_leaks_into_conflict_errors_or_logs(
    api: Api,
    env: SaveFixture,
    worker_database: str,
    lines: Lines,
    route: str,
) -> None:
    """STY-224 D2 (`STY-185` D7): `note` stays out of error `params` and structured logs."""
    # 1. `409 scratch.version_conflict`
    version_conflict = api.save("lead", uuid.uuid7(), route=route, note=PLANTED)
    assert (version_conflict.status_code, version_conflict.json()) == (
        409,
        SCRATCH_VERSION_CONFLICT,
    )
    assert PLANTED not in version_conflict.text

    # 2. `409 roadmap.conflict`
    lead_version = api.put_scratch(
        "lead", {"roadmap": {"title": edit("Roadmap roadmap", "Lead title")}}
    )
    co_saved = api.save(
        "co_lead",
        api.put_scratch("co_lead", {"roadmap": {"title": edit("Roadmap roadmap", "Co title")}}),
    )
    assert co_saved.status_code == 200
    save_conflict = api.save("lead", lead_version, route=route, note=PLANTED)
    assert (save_conflict.status_code, save_conflict.json()["code"]) == (409, "roadmap.conflict")
    assert PLANTED not in save_conflict.text

    # 3. `409 request.idempotency_conflict` when reusing a key with a planted note
    key = uuid.uuid4()
    clean_version = api.put_scratch(
        "lead",
        {"roadmap": {"vision": edit("Vision", "Updated vision")}},
        expected_version=lead_version,
    )
    first = api.save("lead", clean_version, key=key, route=route, note="Initial note")
    assert first.status_code == 200
    key_conflict = api.save("lead", clean_version, key=key, route=route, note=PLANTED)
    assert (key_conflict.status_code, key_conflict.json()) == (409, IDEMPOTENCY_CONFLICT)
    assert PLANTED not in key_conflict.text

    # 4. `409 roadmap.choice_not_listed`
    unlisted_version = api.put_scratch(
        "lead",
        {"roadmap": {"familyId": edit(str(env.entry("family")), str(env.entry("retired_family")))}},
    )
    choice_conflict = api.save("lead", unlisted_version, route=route, note=PLANTED)
    assert (choice_conflict.status_code, choice_conflict.json()["code"]) == (
        409,
        "roadmap.choice_not_listed",
    )
    assert PLANTED not in choice_conflict.text

    # 5. `409 scratch.unreadable`
    corrupt_version = api.put_scratch(
        "lead",
        {"roadmap": {"vision": edit("Updated vision", "Corrupt")}},
        expected_version=unlisted_version,
    )
    with harness.admin_session(worker_database) as session:
        scratch = session.scalars(
            select(RoadmapScratch).where(
                RoadmapScratch.roadmap_id == env.roadmap,
                RoadmapScratch.person_id == env.people["lead"],
            )
        ).one()
        scratch.schema_version = 99
        session.commit()
    unreadable = api.save("lead", corrupt_version, route=route, note=PLANTED)
    assert (unreadable.status_code, unreadable.json()) == (409, SCRATCH_UNREADABLE)
    assert PLANTED not in unreadable.text

    assert PLANTED not in str(lines.read())


@pytest.mark.parametrize(
    ("route", "republish", "published"),
    [("save-and-publish", None, False), ("save", True, True)],
    ids=["save-and-publish", "save republishIfPublished"],
)
def test_publish_paths_refuse_unreadable_snapshot_with_409_preserving_scratch(  # noqa: PLR0913, PLR0917
    api: Api,
    env: SaveFixture,
    worker_database: str,
    lines: Lines,
    route: str,
    republish: bool | None,  # noqa: FBT001 - a parameter
    published: bool,  # noqa: FBT001 - a parameter
) -> None:
    """STY-185 D5: HTTP wiring for `409 roadmap.snapshot_unreadable` on save-publish routes."""
    if published:
        api.publish()
    latest_id = uuid.UUID(api.roadmap("lead")["latestSnapshot"]["id"])
    with harness.admin(worker_database) as connection:
        connection.execute("SET session_replication_role = replica")
        connection.execute(
            "UPDATE public.snapshots SET schema_version = 1 WHERE id = %s",
            (latest_id,),
        )
    version = api.put_scratch(
        "lead", {"roadmap": {"title": edit("Older title", "Roadmap roadmap")}}
    )
    before_count = _change_sets(worker_database)

    response = api.save("lead", version, route=route, republish=republish, note=PLANTED)

    assert (response.status_code, response.json()) == (
        409,
        {
            "detail": "This saved snapshot could not be read.",
            "code": "roadmap.snapshot_unreadable",
            "params": {},
        },
    )
    assert PLANTED not in response.text
    assert PLANTED not in str(lines.read())
    assert _change_sets(worker_database) == before_count
    assert _scratch_versions(worker_database, env) == {"lead": version}
