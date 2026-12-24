"""STY-147 S1-S4: the save of a scratch into its roadmap's draft, and its TM-40 guard.

`RoadmapSaveService` over real PostgreSQL 18 as `roadmaps_app`, each caller a
`TenantContext` of their tenant and person, their scratch written as `PUT …/scratch`
writes it. What the merge decides for each case is `tests/test_roadmap_merge.py`'s; here,
that a save reads its scratch at the version given and its draft under the roadmap's lock,
writes the merge whole in one `'save'` change set or nothing, and refuses as `STY-154`'s
route answers. The route, its wire contract and the role matrix are `STY-154`'s.
"""

import threading
import uuid
from collections.abc import Callable, Iterator
from concurrent.futures import Future, ThreadPoolExecutor, wait
from dataclasses import dataclass
from datetime import date
from functools import partial
from typing import Any

import psycopg
import pytest
from psycopg import sql
from sqlalchemy import Connection, Engine, create_engine, select, text
from sqlalchemy.exc import DataError, ProgrammingError
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import Permission, TenantContext
from roadmaps_api.database import session_info
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import (
    ROADMAP_ITEM_DETAILS_MAX_LENGTH,
    Category,
    ChangeSet,
    ChangeSummary,
    Family,
    ItemOrganisation,
    ItemTag,
    Organisation,
    Publication,
    Roadmap,
    RoadmapItem,
    RoadmapScratch,
    Snapshot,
    Tag,
)
from roadmaps_api.repositories.change_set import (
    PersonRoadmapChangeKind,
    RoadmapChangeSetRepository,
)
from roadmaps_api.roadmap_merge import OrderConflict, OrderConflictItem, RoadmapFieldConflict
from roadmaps_api.scratch_payload import (
    SCRATCH_MAX_ITEMS,
    SCRATCH_MAX_LINKS,
)
from roadmaps_api.services.categories import CategoriesService
from roadmaps_api.services.lists import RoadmapTag
from roadmaps_api.services.organisations import OrganisationsService
from roadmaps_api.services.roadmap_save import (
    PublishMode,
    RoadmapSaveConflictError,
    RoadmapSaveService,
    SaveConflicts,
    SaveItemConflict,
    SaveRemovalConflict,
    ScratchVersionConflictError,
)
from roadmaps_api.services.roadmap_scratches import RoadmapScratchesService
from roadmaps_api.services.roadmaps import (
    ChoicesNotListedError,
    NewRoadmap,
    RoadmapItemEntry,
    RoadmapsService,
    RoadmapSummary,
    UnlistedChoices,
    UnlistedItemChoices,
)
from tests import harness, seeding
from tests.roadmap_saves import (
    ADMIN,
    DETAILS,
    DETAILS_CY,
    LEAD,
    VIEWER,
    SaveFixture,
    as_caller,
    co_lead_edits,
    edit,
    first_removal,
    ids,
    lead_edits,
    put_scratch,
    seed_save_fixture,
)
from tests.seeding import SEED_TIME, UNKNOWN_ROADMAP
from tests.support import Lines, after_first, before_first, until_a_lock_waits


@pytest.fixture
def engine(database_url: str) -> Iterator[Engine]:
    """Connections enough for a save, a write landing during it and a co-lead's save."""
    engine = create_engine(database_url, pool_size=3, max_overflow=0)
    yield engine
    engine.dispose()


@pytest.fixture
def save_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> SaveFixture:
    return seed_save_fixture(worker_database)


def _save(  # noqa: PLR0913 - mirrors RoadmapSaveService.save_roadmap
    caller: TenantContext,
    roadmap_id: uuid.UUID,
    version: uuid.UUID,
    key: uuid.UUID | None = None,
    *,
    publish: PublishMode = PublishMode.NONE,
    note: str | None = None,
) -> RoadmapSummary:
    return RoadmapSaveService().save_roadmap(
        caller,
        idempotency_key=key or uuid.uuid4(),
        roadmap_id=roadmap_id,
        scratch_version=version,
        publish=publish,
        note=note,
    )


@dataclass(frozen=True)
class Written:
    """What the roadmap's draft and history hold: compared whole before and after a refusal."""

    revision: int
    save_change_sets: int
    items: list[tuple[Any, ...]]
    tags: set[tuple[uuid.UUID, uuid.UUID]]
    organisations: set[tuple[uuid.UUID, uuid.UUID]]


def _written(database: str, roadmap_id: uuid.UUID) -> Written:
    with harness.admin_session(database) as session:
        return Written(
            revision=session.scalars(
                select(Roadmap.revision).where(Roadmap.id == roadmap_id)
            ).one(),
            save_change_sets=len(_save_change_sets(session, roadmap_id)),
            items=[
                (item.id, item.placement, item.position, item.title_en, item.description_en)
                for item in session.scalars(
                    select(RoadmapItem)
                    .where(RoadmapItem.roadmap_id == roadmap_id)
                    .order_by(RoadmapItem.id)
                )
            ],
            tags=set(
                session.execute(
                    select(ItemTag.item_id, ItemTag.tag_id).where(ItemTag.roadmap_id == roadmap_id)
                )
            ),
            organisations=set(
                session.execute(
                    select(ItemOrganisation.item_id, ItemOrganisation.organisation_id).where(
                        ItemOrganisation.roadmap_id == roadmap_id
                    )
                )
            ),
        )


def _save_change_sets(session: Session, roadmap_id: uuid.UUID) -> list[ChangeSet]:
    return list(
        session.scalars(
            select(ChangeSet)
            .where(
                ChangeSet.scope_id == roadmap_id,
                ChangeSet.kind == "save",
                ChangeSet.actor_kind == "person",
            )
            .order_by(ChangeSet.revision)
        )
    )


def _scratch_version(database: str, env: SaveFixture, person: str) -> uuid.UUID | None:
    with harness.admin_session(database) as session:
        return session.scalars(
            select(RoadmapScratch.version).where(
                RoadmapScratch.roadmap_id == env.roadmap,
                RoadmapScratch.person_id == env.people[person],
            )
        ).one_or_none()


def _entries(
    sessions: sessionmaker[Session], env: SaveFixture
) -> dict[uuid.UUID, RoadmapItemEntry]:
    items = (
        RoadmapsService().list_roadmap_items(as_caller(sessions, env, "lead"), env.roadmap).items
    )
    return {entry.id: entry for entry in items}


# S1 and S3: a clean save writes every edit in one change set and deletes the scratch.


def test_a_save_writes_its_merge_in_one_change_set_and_deletes_the_scratch(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    env = save_env
    lead = as_caller(sessions, env, "lead")
    new_item = uuid.uuid7()
    version = put_scratch(
        lead,
        env.roadmap,
        {
            "roadmap": {
                "title": edit("Roadmap roadmap", "Saved roadmap"),
                "statusLabel": edit("Live", "Beta"),
                "productLead": edit("Ann", "Bea"),
                "familyId": edit(str(env.entry("family")), str(env.entry("new_family"))),
                "categoryId": edit(str(env.entry("category")), None),
                "lastUpdated": {"base": "2026-11-01", "value": "2026-12-01"},
            },
            "items": [
                {
                    "itemId": str(env.item("first")),
                    "fields": {
                        "title": edit("First", "First saved"),
                        "tagIds": edit(ids(env.entry("tag")), ids(env.entry("new_tag"))),
                        "organisationIds": edit(
                            ids(env.entry("organisation")),
                            ids(env.entry("organisation"), env.entry("new_organisation")),
                        ),
                        "details": edit(DETAILS, "Plan\r\n- Ship"),
                    },
                },
                {
                    "itemId": str(env.item("next")),
                    "fields": {"placement": edit("next", "now")},
                },
            ],
            "newItems": [
                {
                    "id": str(new_item),
                    "title": " New ",
                    "placement": "later",
                    "phase": "Discovery",
                    "tagIds": ids(env.entry("tag")),
                    "organisationIds": ids(env.entry("new_organisation")),
                }
            ],
            "orders": [
                {
                    "placement": "now",
                    "base": ids(env.item("first"), env.item("second"), env.item("third")),
                    "items": ids(env.item("third"), env.item("first"), env.item("second")),
                }
            ],
            "removals": [
                {
                    "itemId": str(env.item("gone")),
                    "baseline": {"placement": "later", "title": {"en": "Gone"}},
                }
            ],
        },
    )
    before = _written(worker_database, env.roadmap)

    saved = _save(lead, env.roadmap, version)

    assert (saved.title.en, saved.revision, saved.can_edit) == (
        "Saved roadmap",
        before.revision + 1,
        True,
    )
    assert saved.status_label == LocalisedText(en="Beta", cy="Byw")
    assert (saved.family and saved.family.id, saved.category) == (env.entry("new_family"), None)
    assert (saved.product_lead, saved.last_updated) == ("Bea", date(2026, 12, 1))
    entries = _entries(sessions, env)
    placed = sorted((entry.placement, entry.position, entry.title.en) for entry in entries.values())
    # Dense from 1 in each placement whose items changed; "Next" moved after the order's.
    assert placed == [
        ("later", 1, "Later"),
        ("later", 2, "New"),
        ("now", 1, "Third"),
        ("now", 2, "First saved"),
        ("now", 3, "Second"),
        ("now", 4, "Next"),
    ]
    first = entries[env.item("first")]
    assert (first.title, first.details) == (
        LocalisedText(en="First saved", cy="Cyntaf"),
        LocalisedText(en="Plan\n- Ship", cy=DETAILS_CY),
    )
    assert [tag.id for tag in first.tags] == [env.entry("new_tag")]
    assert set(first.organisation_ids) == {
        env.entry("organisation"),
        env.entry("new_organisation"),
    }
    added = entries[new_item]
    assert (added.phase, [tag.id for tag in added.tags], added.organisation_ids) == (
        LocalisedText(en="Discovery", cy=None),
        [env.entry("tag")],
        (env.entry("new_organisation"),),
    )
    assert env.item("gone") not in entries
    with harness.admin_session(worker_database) as session:
        (change_set,) = _save_change_sets(session, env.roadmap)
        assert (change_set.revision, change_set.actor_person_id) == (
            saved.revision,
            env.people["lead"],
        )
        snapshot = session.scalars(
            select(Snapshot).where(Snapshot.change_set_id == change_set.id)
        ).one()
        assert snapshot.schema_version == 2
        assert len(snapshot.content["items"]) == len(entries)
        summaries = session.scalars(
            select(ChangeSummary).where(ChangeSummary.change_set_id == change_set.id)
        ).all()
        assert {summary.entity_type for summary in summaries} >= {
            "roadmap",
            "roadmap_item",
            "item_tag",
            "item_organisation",
        }
    assert _scratch_version(worker_database, env, "lead") is None


def test_clearing_an_optional_english_field_clears_its_welsh_and_editing_it_keeps_it(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    env = save_env
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(
        lead,
        env.roadmap,
        {
            "roadmap": {
                "statusLabel": edit("Live", None),
                "vision": edit("Vision", None),
                "serviceDescription": edit("Service", None),
            },
            "items": [
                {
                    "itemId": str(env.item("first")),
                    "fields": {
                        "description": edit("Description", None),
                        "expectedOutcome": edit("Outcome", None),
                        "phase": edit("Alpha", None),
                        "details": edit(DETAILS, None),
                        "title": edit("First", "First edited"),
                        "organisationIds": edit(ids(env.entry("organisation")), []),
                    },
                },
                {
                    "itemId": str(env.item("next")),
                    "fields": {"description": edit("Soon", "Sooner")},
                },
            ],
        },
    )

    _save(lead, env.roadmap, version)

    with harness.admin_session(worker_database) as session:
        roadmap = session.get_one(Roadmap, env.roadmap)
        item = session.get_one(RoadmapItem, env.item("first"))
        edited = session.get_one(RoadmapItem, env.item("next"))
        assert [
            (roadmap.status_label_en, roadmap.status_label_cy),
            (roadmap.vision_en, roadmap.vision_cy),
            (roadmap.service_description_en, roadmap.service_description_cy),
            (item.description_en, item.description_cy),
            (item.expected_outcome_en, item.expected_outcome_cy),
            (item.phase_en, item.phase_cy),
            (item.details_en, item.details_cy),
        ] == [(None, None)] * 7
        # A field edited, not cleared, keeps its Welsh.
        assert (edited.description_en, edited.description_cy) == ("Sooner", "Cyn bo hir")
        assert (item.title_en, item.title_cy) == ("First edited", "Cyntaf")
        assert not session.scalars(
            select(ItemOrganisation).where(ItemOrganisation.item_id == env.item("first"))
        ).all()


def test_a_save_adds_and_takes_away_more_links_than_a_statement_has_parameters(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    """A bounded scratch may change links past the 65,535 parameters a statement binds."""
    env = save_env
    lead = as_caller(sessions, env, "lead")
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.alpha, "many-tags"):
            tags = ids(
                *(
                    seeding.tag(session, env.alpha, f"Tag {number}").id
                    for number in range(SCRATCH_MAX_LINKS)
                )
            )
        session.commit()
    # Past 65,535 parameters taking away two per link, so adding four per link too.
    new_items = [uuid.uuid7() for _ in range(330)]

    def linked() -> int:
        with harness.admin_session(worker_database) as session:
            return len(
                session.scalars(select(ItemTag.tag_id).where(ItemTag.item_id.in_(new_items))).all()
            )

    _save(
        lead,
        env.roadmap,
        put_scratch(
            lead,
            env.roadmap,
            {
                "newItems": [
                    {"id": str(item_id), "title": "New", "placement": "later", "tagIds": tags}
                    for item_id in new_items
                ]
            },
        ),
    )
    assert linked() == len(new_items) * SCRATCH_MAX_LINKS

    _save(
        lead,
        env.roadmap,
        put_scratch(
            lead,
            env.roadmap,
            {
                "items": [
                    {"itemId": str(item_id), "fields": {"tagIds": edit(tags, [])}}
                    for item_id in new_items
                ]
            },
        ),
    )
    assert linked() == 0


# S1: replay, the scratch's version and the convergent no-op.


def test_a_replay_answers_after_the_scratch_is_gone_until_the_caller_loses_the_roadmap(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    env = save_env
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(
        lead, env.roadmap, {"roadmap": {"title": edit("Roadmap roadmap", "Saved")}}
    )
    key = uuid.uuid4()
    saved = _save(lead, env.roadmap, version, key)
    written = _written(worker_database, env.roadmap)

    assert _save(lead, env.roadmap, version, key) == saved
    assert _written(worker_database, env.roadmap) == written
    # The key with another version, or from another person, is another request.
    for caller, other_version in (
        (lead, uuid.uuid7()),
        (as_caller(sessions, env, "co_lead"), version),
    ):
        with pytest.raises(ApiError) as reused:
            _save(caller, env.roadmap, other_version, key)
        assert reused.value.code is ErrorCode.IDEMPOTENCY_CONFLICT

    with harness.admin_session(worker_database) as session:
        seeding.unassign(session, env.alpha, env.people["lead"], "unassign-lead")
        session.commit()
    with pytest.raises(ApiError) as forbidden:
        _save(lead, env.roadmap, version, key)
    assert forbidden.value.code is ErrorCode.FORBIDDEN

    with harness.admin_session(worker_database) as session:
        seeding.retire(session, env.alpha, env.roadmap, "retire-roadmap")
        session.commit()
    with pytest.raises(ApiError) as missing:
        _save(as_caller(sessions, env, "admin", ADMIN), env.roadmap, version, key)
    assert missing.value.code is ErrorCode.NOT_FOUND


@pytest.mark.parametrize(
    ("person", "permissions", "roadmap", "code"),
    [
        ("admin", ADMIN, "unknown", ErrorCode.NOT_FOUND),
        ("admin", ADMIN, "retired", ErrorCode.NOT_FOUND),
        ("lead", LEAD, "retired", ErrorCode.NOT_FOUND),
        ("unassigned", LEAD, "roadmap", ErrorCode.FORBIDDEN),
        ("ended", LEAD, "roadmap", ErrorCode.FORBIDDEN),
        ("viewer", VIEWER, "roadmap", ErrorCode.FORBIDDEN),
    ],
)
def test_a_roadmap_missing_retired_or_not_the_caller_s_is_refused_before_its_lock(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    save_env: SaveFixture,
    worker_database: str,
    person: str,
    permissions: frozenset[Permission],
    roadmap: str,
    code: ErrorCode,
) -> None:
    """Refused while another transaction holds the roadmap: the save never waited for it."""
    env = save_env
    roadmap_id = {"unknown": UNKNOWN_ROADMAP, "retired": env.retired, "roadmap": env.roadmap}
    before = _written(worker_database, env.roadmap)
    caller = as_caller(sessions, env, person, permissions)

    with ThreadPoolExecutor(max_workers=1) as pool:
        with harness.admin(worker_database) as holder, holder.transaction():
            holder.execute(
                "SELECT 1 FROM public.roadmaps WHERE id = %s FOR UPDATE", (roadmap_id[roadmap],)
            )
            saving = pool.submit(_save, caller, roadmap_id[roadmap], uuid.uuid7())
            # Generous for a loaded host: a save that waited for the lock never returns here.
            done, _ = wait([saving], timeout=20.0)
        assert done, "the save waited for the roadmap's lock"
        with pytest.raises(ApiError) as refused:
            saving.result()

    assert refused.value.code is code
    assert _written(worker_database, env.roadmap) == before


@pytest.mark.parametrize(
    ("change", "code"),
    [("retire", ErrorCode.NOT_FOUND), ("unassign", ErrorCode.FORBIDDEN)],
)
def test_a_roadmap_retired_or_unassigned_before_the_lock_is_refused_under_it(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    engine: Engine,
    save_env: SaveFixture,
    worker_database: str,
    change: str,
    code: ErrorCode,
) -> None:
    """Checked again once the save holds the roadmap's lock (STY-141 D3), with no `Roadmap` read."""
    env = save_env
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(
        lead, env.roadmap, {"roadmap": {"title": edit("Roadmap roadmap", "Saved")}}
    )

    def commit_change(_connection: Connection) -> None:
        with harness.admin_session(worker_database) as session:
            if change == "retire":
                seeding.retire(session, env.alpha, env.roadmap, "retire-meanwhile")
            else:
                seeding.unassign(session, env.alpha, env.people["lead"], "unassign-meanwhile")
            session.commit()

    with (
        before_first(engine, "pg_advisory_xact_lock", commit_change) as triggered,
        pytest.raises(ApiError) as refused,
    ):
        _save(lead, env.roadmap, version)

    assert triggered
    assert refused.value.code is code
    assert _written(worker_database, env.roadmap).save_change_sets == 0
    assert _scratch_version(worker_database, env, "lead") == version


def test_a_scratch_missing_or_at_another_version_is_refused_writing_nothing(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    env = save_env
    lead = as_caller(sessions, env, "lead")
    before = _written(worker_database, env.roadmap)
    with pytest.raises(ScratchVersionConflictError):
        _save(lead, env.roadmap, uuid.uuid7())

    version = put_scratch(
        lead, env.roadmap, {"roadmap": {"title": edit("Roadmap roadmap", "Saved")}}
    )
    with pytest.raises(ScratchVersionConflictError):
        _save(lead, env.roadmap, uuid.uuid7())

    assert _written(worker_database, env.roadmap) == before
    assert _scratch_version(worker_database, env, "lead") == version


def test_a_stale_tab_s_version_is_refused_after_another_tab_saved_and_wrote_anew(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    """Two tabs of one person: a scratch deleted and written again never repeats a version."""
    env = save_env
    lead = as_caller(sessions, env, "lead")
    tab_a = put_scratch(lead, env.roadmap, {"roadmap": {"title": edit("Roadmap roadmap", "A")}})
    tab_b = put_scratch(
        lead,
        env.roadmap,
        {"roadmap": {"title": edit("Roadmap roadmap", "B")}},
        expected_version=tab_a,
    )
    _save(lead, env.roadmap, tab_b)
    fresh = put_scratch(lead, env.roadmap, {"roadmap": {"vision": edit("Vision", "Later")}})
    saved = _written(worker_database, env.roadmap)

    with pytest.raises(ScratchVersionConflictError):
        _save(lead, env.roadmap, tab_a)

    assert len({tab_a, tab_b, fresh}) == 3
    assert _written(worker_database, env.roadmap) == saved
    assert _scratch_version(worker_database, env, "lead") == fresh


def test_a_scratch_written_while_saving_stays_and_refuses_the_save(
    sessions: sessionmaker[Session],
    engine: Engine,
    save_env: SaveFixture,
    worker_database: str,
) -> None:
    env = save_env
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(
        lead, env.roadmap, {"roadmap": {"title": edit("Roadmap roadmap", "Saved")}}
    )
    before = _written(worker_database, env.roadmap)
    rewritten: list[uuid.UUID] = []

    def put_again(_connection: Connection) -> None:
        edits = {"roadmap": {"title": edit("Roadmap roadmap", "Newer")}}
        rewritten.append(put_scratch(lead, env.roadmap, edits, expected_version=version))

    with (
        before_first(engine, "DELETE FROM roadmap_scratches", put_again) as triggered,
        pytest.raises(ScratchVersionConflictError),
    ):
        _save(lead, env.roadmap, version)

    assert triggered
    assert _written(worker_database, env.roadmap) == before
    assert _scratch_version(worker_database, env, "lead") == rewritten[0]


def test_a_save_the_draft_holds_already_keeps_no_change_set_and_deletes_the_scratch(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    """Edited from another base to what the draft holds now: converged (STY-141 D3)."""
    env = save_env
    lead = as_caller(sessions, env, "lead")
    edits = {"roadmap": {"title": edit("Older title", "Roadmap roadmap")}}
    version = put_scratch(lead, env.roadmap, edits)
    before = _written(worker_database, env.roadmap)
    key = uuid.uuid4()

    current = _save(lead, env.roadmap, version, key)

    assert (current.title.en, current.revision, current.can_edit, current.has_scratch) == (
        "Roadmap roadmap",
        before.revision,
        True,
        False,
    )
    assert _written(worker_database, env.roadmap) == before
    assert _scratch_version(worker_database, env, "lead") is None
    # No change set kept, so the key is judged afresh: the scratch is gone.
    with pytest.raises(ScratchVersionConflictError):
        _save(lead, env.roadmap, version, key)


def test_a_converged_save_leaves_a_scratch_written_meanwhile(
    sessions: sessionmaker[Session],
    engine: Engine,
    save_env: SaveFixture,
    worker_database: str,
) -> None:
    env = save_env
    lead = as_caller(sessions, env, "lead")
    edits = {"roadmap": {"title": edit("Older title", "Roadmap roadmap")}}
    version = put_scratch(lead, env.roadmap, edits)
    rewritten: list[uuid.UUID] = []

    with before_first(
        engine,
        "DELETE FROM roadmap_scratches",
        lambda _connection: rewritten.append(
            put_scratch(lead, env.roadmap, edits, expected_version=version)
        ),
    ) as triggered:
        current = _save(lead, env.roadmap, version)

    assert triggered
    assert current.has_scratch is True
    assert _scratch_version(worker_database, env, "lead") == rewritten[0]


@pytest.mark.parametrize("conditional", [False, True], ids=["unconditional", "expectedVersion"])
def test_a_discard_committing_before_a_writing_save_deletes_rolls_the_save_back(
    sessions: sessionmaker[Session],
    engine: Engine,
    save_env: SaveFixture,
    worker_database: str,
    *,
    conditional: bool,
) -> None:
    """STY-220 S3 / STY-183 D5 race order 1: DELETE commits after Save's read."""
    env = save_env
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(
        lead, env.roadmap, {"roadmap": {"title": edit("Roadmap roadmap", "Saved")}}
    )
    before = _written(worker_database, env.roadmap)

    def discard(_connection: Connection) -> None:
        RoadmapScratchesService().delete_scratch(
            lead, env.roadmap, expected_version=version if conditional else None
        )

    with (
        before_first(engine, "DELETE FROM roadmap_scratches", discard) as triggered,
        pytest.raises(ScratchVersionConflictError),
    ):
        _save(lead, env.roadmap, version)

    assert triggered
    assert _written(worker_database, env.roadmap) == before
    assert _scratch_version(worker_database, env, "lead") is None


@pytest.mark.parametrize("conditional", [False, True], ids=["unconditional", "expectedVersion"])
def test_a_writing_save_deleting_first_commits_and_a_concurrent_discard_converges(
    sessions: sessionmaker[Session],
    engine: Engine,
    save_env: SaveFixture,
    worker_database: str,
    *,
    conditional: bool,
) -> None:
    """STY-220 S3 / STY-183 D5 race order 2: Save's delete holds the row lock until commit."""
    env = save_env
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(
        lead, env.roadmap, {"roadmap": {"title": edit("Roadmap roadmap", "Saved")}}
    )
    before = _written(worker_database, env.roadmap)
    queued: list[Future[object]] = []

    def run_discard() -> object:
        RoadmapScratchesService().delete_scratch(
            lead,
            env.roadmap,
            expected_version=version if conditional else None,
        )
        return None

    def start_discard(_connection: Connection) -> None:
        queued.append(pool.submit(run_discard))
        until_a_lock_waits(
            worker_database,
            queued[0],
            failure="DELETE …/scratch never waited for Save's scratch row lock",
        )

    with (
        ThreadPoolExecutor(max_workers=1) as pool,
        after_first(engine, "DELETE FROM roadmap_scratches", start_discard) as triggered,
    ):
        saved = _save(lead, env.roadmap, version)
        assert triggered
        assert queued[0].result(timeout=20.0) is None

    assert (saved.title.en, saved.revision) == ("Saved", before.revision + 1)
    assert _written(worker_database, env.roadmap).save_change_sets == before.save_change_sets + 1
    assert _scratch_version(worker_database, env, "lead") is None


def test_a_converging_save_still_succeeds_when_a_concurrent_discard_commits_first(
    sessions: sessionmaker[Session],
    engine: Engine,
    save_env: SaveFixture,
    worker_database: str,
) -> None:
    """STY-183 D5: a converging Save's scratch delete stays best-effort `200`."""
    env = save_env
    lead = as_caller(sessions, env, "lead")
    edits = {"roadmap": {"title": edit("Older title", "Roadmap roadmap")}}
    version = put_scratch(lead, env.roadmap, edits)
    before = _written(worker_database, env.roadmap)

    with before_first(
        engine,
        "DELETE FROM roadmap_scratches",
        lambda _connection: RoadmapScratchesService().delete_scratch(
            lead, env.roadmap, expected_version=version
        ),
    ) as triggered:
        current = _save(lead, env.roadmap, version)

    assert triggered
    assert (current.title.en, current.revision, current.has_scratch) == (
        "Roadmap roadmap",
        before.revision,
        False,
    )
    assert _written(worker_database, env.roadmap) == before
    assert _scratch_version(worker_database, env, "lead") is None


@pytest.mark.parametrize(
    ("change", "reason"),
    [
        ({"schema_version": 2}, "schema_version"),
        # Details past their bound, refused before their pattern is tried.
        (
            {
                "payload": {
                    "newItems": [
                        {
                            "id": str(uuid.uuid7()),
                            "title": "PLANTED-SECRET-TITLE",
                            "placement": "now",
                            "details": "x" * (ROADMAP_ITEM_DETAILS_MAX_LENGTH + 1),
                        }
                    ]
                }
            },
            "payload",
        ),
        ({"payload": {"roadmap": {"lastUpdated": edit(None, "2999-01-01")}}}, "payload"),
        ({"payload": {"items": "PLANTED-SECRET-VALUE"}}, "payload"),
    ],
    ids=["another schema version", "details too long", "a date past today", "not its shape"],
)
def test_a_scratch_the_save_cannot_read_answers_scratch_unreadable_and_logs_safe_ids(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    save_env: SaveFixture,
    worker_database: str,
    lines: Lines,
    change: dict[str, Any],
    reason: str,
) -> None:
    """STY-183 D3: unreadable rows answer `409 scratch.unreadable` and log parsed row UUIDs only."""
    env = save_env
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(
        lead, env.roadmap, {"roadmap": {"title": edit("Roadmap roadmap", "Saved")}}
    )
    with harness.admin_session(worker_database) as session:
        scratch = session.scalars(
            select(RoadmapScratch).where(RoadmapScratch.roadmap_id == env.roadmap)
        ).one()
        for column, value in change.items():
            setattr(scratch, column, value)
        session.commit()
    before = _written(worker_database, env.roadmap)

    with pytest.raises(ApiError) as refused:
        _save(lead, env.roadmap, version)

    assert (refused.value.code, refused.value.params) == (ErrorCode.SCRATCH_UNREADABLE, {})
    assert _written(worker_database, env.roadmap) == before
    assert _scratch_version(worker_database, env, "lead") == version
    logged = lines.read()
    unreadable_lines = [
        line for line in logged if line.get("message") == "roadmap_scratch.unreadable"
    ]
    assert len(unreadable_lines) == 1
    event_line = unreadable_lines[0]
    assert (
        event_line["level"],
        event_line["tenant_id"],
        event_line["person_id"],
        event_line["roadmap_id"],
        event_line["reason"],
    ) == ("warning", str(env.alpha), str(env.people["lead"]), str(env.roadmap), reason)
    raw = str(logged)
    assert "PLANTED-SECRET" not in raw
    assert "x" * 100 not in raw


@pytest.mark.parametrize(
    "publish",
    [PublishMode.NONE, PublishMode.ALWAYS],
    ids=["save", "save_and_publish"],
)
def test_save_ignores_dormant_edits_and_pending_tags_beneath_a_removal_and_writes_no_tags(
    sessions: sessionmaker[Session],
    save_env: SaveFixture,
    worker_database: str,
    publish: PublishMode,
) -> None:
    """STY-221 S4 / STY-183 D6: removed items suppress dormant edits and pending tags."""
    env = save_env
    lead = as_caller(sessions, env, "lead")
    pending_removed = uuid.uuid7()
    pending_unused = uuid.uuid7()
    with harness.admin_session(worker_database) as session:
        tags_before = list(session.scalars(select(Tag.id).order_by(Tag.id)))
        lists_cs_before = list(
            session.scalars(select(ChangeSet.id).where(ChangeSet.scope == "lists"))
        )

    version = put_scratch(
        lead,
        env.roadmap,
        {
            "items": [
                {
                    "itemId": str(env.item("first")),
                    "fields": {
                        "title": edit("First", "Edited before removal"),
                        "tagIds": edit(
                            ids(env.entry("tag")), ids(env.entry("tag"), pending_removed)
                        ),
                    },
                }
            ],
            "removals": [first_removal(env)],
            "newTags": [
                {"id": str(pending_removed), "name": {"en": "Only on removed item"}},
                {"id": str(pending_unused), "name": {"en": "Unused pending tag"}},
            ],
        },
    )

    saved = _save(lead, env.roadmap, version, publish=publish)

    assert env.item("first") not in _entries(sessions, env)
    assert _scratch_version(worker_database, env, "lead") is None
    assert (saved.publication is not None) is (publish is PublishMode.ALWAYS)
    assert saved.has_unpublished_changes is False
    if saved.publication is not None:
        assert saved.publication.snapshot_id == saved.latest_snapshot.id
    with harness.admin_session(worker_database) as session:
        assert list(session.scalars(select(Tag.id).order_by(Tag.id))) == tags_before
        assert (
            list(session.scalars(select(ChangeSet.id).where(ChangeSet.scope == "lists")))
            == lists_cs_before
        )
        active_pub = session.scalars(
            select(Publication.id).where(
                Publication.roadmap_id == env.roadmap,
                Publication.ended_at.is_(None),
            )
        ).one_or_none()
        assert (active_pub is not None) is (publish is PublishMode.ALWAYS)


@pytest.mark.parametrize(
    "publish",
    [PublishMode.NONE, PublishMode.ALWAYS],
    ids=["save", "save_and_publish"],
)
def test_save_refuses_unresolved_pending_tags_only_on_non_removed_items_and_new_items(
    sessions: sessionmaker[Session],
    save_env: SaveFixture,
    worker_database: str,
    publish: PublishMode,
) -> None:
    """STY-221 S4 / STY-183 D6: pending tags on active/new items refuse `choice_not_listed`."""
    env = save_env
    lead = as_caller(sessions, env, "lead")
    pending_active = uuid.uuid7()
    pending_new = uuid.uuid7()
    pending_removed = uuid.uuid7()
    new_item = uuid.uuid7()

    version = put_scratch(
        lead,
        env.roadmap,
        {
            "items": [
                {
                    "itemId": str(env.item("first")),
                    "fields": {
                        "tagIds": edit(ids(env.entry("tag")), ids(env.entry("tag"), pending_active))
                    },
                },
                {
                    "itemId": str(env.item("second")),
                    "fields": {"tagIds": edit([], ids(pending_removed))},
                },
            ],
            "newItems": [
                {
                    "id": str(new_item),
                    "title": "New with pending tag",
                    "placement": "later",
                    "tagIds": ids(pending_new),
                }
            ],
            "removals": [
                {
                    "itemId": str(env.item("second")),
                    "baseline": {
                        "placement": "now",
                        "title": {"en": "Second", "cy": None},
                    },
                }
            ],
            "newTags": [
                {"id": str(pending_active), "name": {"en": "Pending Active"}},
                {"id": str(pending_new), "name": {"en": "Pending New"}},
                {"id": str(pending_removed), "name": {"en": "Pending Removed"}},
            ],
        },
    )
    before = _written(worker_database, env.roadmap)

    with pytest.raises(ChoicesNotListedError) as refused:
        _save(lead, env.roadmap, version, publish=publish)

    assert refused.value.unlisted == UnlistedChoices(
        fields=(),
        items=(
            UnlistedItemChoices(env.item("first"), tag_ids=(pending_active,), organisation_ids=()),
            UnlistedItemChoices(new_item, tag_ids=(pending_new,), organisation_ids=()),
        ),
    )
    assert _written(worker_database, env.roadmap) == before
    assert _scratch_version(worker_database, env, "lead") == version
    with harness.admin_session(worker_database) as session:
        assert (
            session.scalars(
                select(Publication.id).where(
                    Publication.roadmap_id == env.roadmap,
                    Publication.ended_at.is_(None),
                )
            ).one_or_none()
            is None
        )


# S2: list entries a save newly chooses, and those it keeps.


def test_a_newly_chosen_entry_not_listed_refuses_the_whole_save(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    env = save_env
    lead = as_caller(sessions, env, "lead")
    new_item = uuid.uuid7()
    unknown = uuid.uuid7()
    version = put_scratch(
        lead,
        env.roadmap,
        {
            "roadmap": {
                "title": edit("Roadmap roadmap", "Saved"),
                "familyId": edit(str(env.entry("family")), str(env.entry("retired_family"))),
                "categoryId": edit(str(env.entry("category")), str(unknown)),
            },
            "items": [
                {
                    "itemId": str(env.item("first")),
                    "fields": {
                        "tagIds": edit(
                            ids(env.entry("tag")),
                            ids(env.entry("tag"), env.entry("retired_tag")),
                        ),
                        "organisationIds": edit(
                            ids(env.entry("organisation")),
                            ids(env.entry("new_organisation")),
                        ),
                    },
                }
            ],
            "newItems": [
                {
                    "id": str(new_item),
                    "title": "New",
                    "placement": "now",
                    # Another tenant's tag is no more listed than an unknown one (TM-40).
                    "tagIds": ids(env.entry("new_tag"), env.entry("beta_tag")),
                    "organisationIds": ids(env.entry("retired_organisation")),
                }
            ],
        },
    )
    before = _written(worker_database, env.roadmap)

    with pytest.raises(ChoicesNotListedError) as refused:
        _save(lead, env.roadmap, version)

    assert refused.value.unlisted == UnlistedChoices(
        fields=("familyId", "categoryId"),
        items=(
            UnlistedItemChoices(
                env.item("first"), tag_ids=(env.entry("retired_tag"),), organisation_ids=()
            ),
            UnlistedItemChoices(
                new_item,
                tag_ids=(env.entry("beta_tag"),),
                organisation_ids=(env.entry("retired_organisation"),),
            ),
        ),
    )
    assert _written(worker_database, env.roadmap) == before
    assert _scratch_version(worker_database, env, "lead") == version


def test_entries_retired_since_they_were_chosen_are_kept_until_a_save_lets_them_go(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    env = save_env
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.alpha, "retire-entries"):
            for model, name in (
                (Family, "family"),
                (Category, "category"),
                (Tag, "tag"),
                (Organisation, "organisation"),
            ):
                session.get_one(model, env.entry(name)).retired_at = SEED_TIME
            session.flush()
        session.commit()
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(
        lead,
        env.roadmap,
        {
            "roadmap": {"title": edit("Roadmap roadmap", "Saved")},
            "items": [
                {
                    "itemId": str(env.item("first")),
                    "fields": {
                        "title": edit("First", "Kept"),
                        "tagIds": edit(
                            ids(env.entry("tag")), ids(env.entry("tag"), env.entry("new_tag"))
                        ),
                    },
                }
            ],
        },
    )

    saved = _save(lead, env.roadmap, version)

    assert saved.family
    assert saved.family.id == env.entry("family")
    assert saved.category
    assert (saved.category.id, saved.category.retired_at) == (env.entry("category"), SEED_TIME)
    first = _entries(sessions, env)[env.item("first")]
    assert [tag.id for tag in first.tags] == [env.entry("tag"), env.entry("new_tag")]
    assert first.organisation_ids == (env.entry("organisation"),)

    def choosing(category: tuple[Any, Any], organisations: tuple[Any, Any]) -> uuid.UUID:
        fields = {"organisationIds": edit(*organisations)}
        edits = {
            "roadmap": {"categoryId": edit(*category)},
            "items": [{"itemId": str(env.item("first")), "fields": fields}],
        }
        return put_scratch(lead, env.roadmap, edits)

    # Let go of, neither is a choice any longer (STY-244 S2).
    category_id, organisation_ids = str(env.entry("category")), ids(env.entry("organisation"))
    let_go = _save(lead, env.roadmap, choosing((category_id, None), (organisation_ids, [])))

    assert let_go.category is None
    assert _entries(sessions, env)[env.item("first")].organisation_ids == ()
    with pytest.raises(ChoicesNotListedError) as refused:
        _save(lead, env.roadmap, choosing((None, category_id), ([], organisation_ids)))
    assert refused.value.unlisted == UnlistedChoices(
        fields=("categoryId",),
        items=(
            UnlistedItemChoices(
                env.item("first"), tag_ids=(), organisation_ids=(env.entry("organisation"),)
            ),
        ),
    )


# STY-244 S2: a category or organisation retired while a roadmap write newly chooses it.

type PreparedWrite = Callable[[TenantContext, SaveFixture], Callable[[], RoadmapSummary]]


def _creating(lead: TenantContext, env: SaveFixture) -> Callable[[], RoadmapSummary]:
    roadmap = NewRoadmap(
        id=uuid.uuid7(),
        short_name="Raced",
        title=LocalisedText(en="Raced", cy=None),
        family_id=None,
        category_id=env.entry("new_category"),
        product_lead=None,
    )
    return lambda: RoadmapsService().create_roadmap(
        lead, idempotency_key=uuid.uuid4(), roadmap=roadmap
    )


def _saving(
    lead: TenantContext, env: SaveFixture, publish: PublishMode = PublishMode.NONE
) -> Callable[[], RoadmapSummary]:
    organisation, new_organisation = env.entry("organisation"), env.entry("new_organisation")
    edits = {
        "roadmap": {"categoryId": edit(str(env.entry("category")), str(env.entry("new_category")))},
        "items": [
            {
                "itemId": str(env.item("first")),
                "fields": {
                    "organisationIds": edit(ids(organisation), ids(organisation, new_organisation))
                },
            }
        ],
    }
    version = put_scratch(lead, env.roadmap, edits)
    return lambda: _save(lead, env.roadmap, version, publish=publish)


# Each write, and the entry it newly chooses that is retired meanwhile.
retirement_races = pytest.mark.parametrize(
    ("prepare", "model"),
    [
        (_creating, Category),
        (_saving, Category),
        (_saving, Organisation),
        (partial(_saving, publish=PublishMode.ALWAYS), Category),
        (partial(_saving, publish=PublishMode.ALWAYS), Organisation),
    ],
    ids=[
        "create, category",
        "save, category",
        "save, organisation",
        "save and publish, category",
        "save and publish, organisation",
    ],
)


class _RetirementFailedError(Exception):
    """Ends a retirement's transaction before it commits."""


@dataclass(frozen=True)
class RetirementRace:
    """A retirement of the new category or organisation, and a write that chooses it."""

    engine: Engine
    database: str
    env: SaveFixture
    admin: TenantContext
    model: type[Category | Organisation]

    @property
    def entry(self) -> uuid.UUID:
        name = "new_category" if self.model is Category else "new_organisation"
        return self.env.entry(name)

    def retire(self) -> None:
        key = uuid.uuid4()
        if self.model is Category:
            CategoriesService().set_category_retired(
                self.admin, idempotency_key=key, category_id=self.entry, retired=True
            )
        else:
            OrganisationsService().set_organisation_retired(
                self.admin, idempotency_key=key, organisation_id=self.entry, retired=True
            )

    def queue_behind(
        self,
        first: Callable[[], object],
        holding: str,
        second: Callable[[], object],
        *,
        failing: bool = False,
    ) -> Future[object]:
        """Starts `second` just before `first` sends `holding`, and sees it wait for a lock.

        `first` then ends, or, `failing`, rolls back, which lets `second` run to its end.
        """
        queued: list[Future[object]] = []

        def start_second(_connection: Connection) -> None:
            queued.append(pool.submit(second))
            until_a_lock_waits(self.database, queued[0], failure="the second never waited")
            if failing:
                raise _RetirementFailedError

        with ThreadPoolExecutor(max_workers=1) as pool:
            with before_first(self.engine, holding, start_second):
                if failing:
                    with pytest.raises(_RetirementFailedError):
                        first()
                else:
                    first()
            queued[0].exception(timeout=20.0)
        return queued[0]

    def outcome(self) -> tuple[bool, int]:
        """Whether the entry is retired, and how many roadmaps or items have it."""
        with harness.admin_session(self.database) as session:
            retired = session.get_one(self.model, self.entry).retired_at is not None
        if self.model is Category:
            return retired, harness.count_rows(
                self.database, Roadmap, Roadmap.category_id == self.entry
            )
        return retired, harness.count_rows(
            self.database, ItemOrganisation, ItemOrganisation.organisation_id == self.entry
        )


@pytest.fixture
def retirement_race(
    sessions: sessionmaker[Session],
    engine: Engine,
    save_env: SaveFixture,
    worker_database: str,
    model: type[Category | Organisation],
) -> RetirementRace:
    admin = as_caller(sessions, save_env, "admin", ADMIN)
    return RetirementRace(engine, worker_database, save_env, admin, model)


@retirement_races
def test_a_write_queued_behind_the_retirement_of_what_it_chooses_is_refused(
    sessions: sessionmaker[Session], retirement_race: RetirementRace, prepare: PreparedWrite
) -> None:
    race, env = retirement_race, retirement_race.env
    write = prepare(as_caller(sessions, env, "lead"), env)

    written = race.queue_behind(race.retire, "sign_off_lists_change_set", write)

    refused = written.exception()
    assert isinstance(refused, ChoicesNotListedError)
    unlisted_item = UnlistedItemChoices(
        env.item("first"), tag_ids=(), organisation_ids=(race.entry,)
    )
    assert refused.unlisted == (
        UnlistedChoices(fields=("categoryId",), items=())
        if race.model is Category
        else UnlistedChoices(fields=(), items=(unlisted_item,))
    )
    assert race.outcome() == (True, 0)


@retirement_races
def test_a_write_queued_behind_a_retirement_that_rolls_back_is_made(
    sessions: sessionmaker[Session], retirement_race: RetirementRace, prepare: PreparedWrite
) -> None:
    race = retirement_race
    write = prepare(as_caller(sessions, race.env, "lead"), race.env)

    written = race.queue_behind(race.retire, "sign_off_lists_change_set", write, failing=True)

    written.result()
    assert race.outcome() == (False, 1)


@retirement_races
def test_a_retirement_queued_behind_a_write_that_chose_the_entry_leaves_it_there(
    sessions: sessionmaker[Session], retirement_race: RetirementRace, prepare: PreparedWrite
) -> None:
    race = retirement_race
    write = prepare(as_caller(sessions, race.env, "lead"), race.env)

    retired = race.queue_behind(write, "sign_off_roadmap_change_set", race.retire)

    retired.result()
    assert race.outcome() == (True, 1)


# S2: a new item's id held elsewhere (TM-40).


def _new_item_scratch(env: SaveFixture, item_id: uuid.UUID) -> dict[str, Any]:
    """A new item with `item_id`, beside a conflict and an entry not listed it never meets."""
    return {
        "roadmap": {
            "title": edit("Not the title", "Saved"),
            "familyId": edit(str(env.entry("family")), str(env.entry("retired_family"))),
        },
        "newItems": [{"id": str(item_id), "title": "New", "placement": "now"}],
    }


def test_a_new_item_id_held_elsewhere_answers_alike_in_either_tenant_before_any_other_check(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    env = save_env
    lead = as_caller(sessions, env, "lead")
    before = _written(worker_database, env.roadmap)
    answers = []
    version: uuid.UUID | None = None
    for holder in ("other", "beta"):
        version = put_scratch(
            lead, env.roadmap, _new_item_scratch(env, env.item(holder)), expected_version=version
        )
        with pytest.raises(ApiError) as refused:
            _save(lead, env.roadmap, version)
        answers.append((refused.value.code, refused.value.params, str(refused.value)))

    assert answers[0] == answers[1]
    assert answers[0][0] is ErrorCode.IDEMPOTENCY_CONFLICT
    assert _written(worker_database, env.roadmap) == before


def test_a_new_item_id_this_roadmap_holds_is_saved_already(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    """ADR-012 _STY-045_: a retried save names its new items again."""
    env = save_env
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(
        lead,
        env.roadmap,
        {
            "roadmap": {"title": edit("Roadmap roadmap", "Saved")},
            "newItems": [{"id": str(env.item("second")), "title": "Again", "placement": "next"}],
        },
    )
    before = _written(worker_database, env.roadmap)

    _save(lead, env.roadmap, version)

    assert _written(worker_database, env.roadmap).items == before.items


@pytest.mark.parametrize("holder", ["other", "beta"], ids=["this tenant", "another tenant"])
def test_a_new_item_id_another_roadmap_takes_while_saving_answers_as_one_held_before(
    sessions: sessionmaker[Session],
    engine: Engine,
    save_env: SaveFixture,
    worker_database: str,
    holder: str,
) -> None:
    env = save_env
    lead = as_caller(sessions, env, "lead")
    raced = uuid.uuid7()
    version = put_scratch(
        lead,
        env.roadmap,
        {"newItems": [{"id": str(raced), "title": "New", "placement": "now"}]},
    )
    before = _written(worker_database, env.roadmap)

    def take_it(_connection: Connection) -> None:
        """Another roadmap, of the holder's tenant, takes the id after the check."""
        with harness.admin_session(worker_database) as session:
            tenant, roadmap = session.execute(
                select(RoadmapItem.tenant_id, RoadmapItem.roadmap_id).where(
                    RoadmapItem.id == env.item(holder)
                )
            ).one()
            with seeding.roadmap_change_set(session, tenant, roadmap, "race", kind="save"):
                session.add(
                    RoadmapItem(
                        id=raced,
                        tenant_id=tenant,
                        roadmap_id=roadmap,
                        placement="next",
                        position=1,
                        title_en="Raced",
                    )
                )
                session.flush()
            session.commit()

    with (
        before_first(engine, "INSERT INTO roadmap_items", take_it) as triggered,
        pytest.raises(ApiError) as refused,
    ):
        _save(lead, env.roadmap, version)

    assert triggered
    assert refused.value.code is ErrorCode.IDEMPOTENCY_CONFLICT
    assert _written(worker_database, env.roadmap) == before


def test_the_item_id_check_answers_yes_or_no_only_under_the_roadmap_s_open_save(
    sessions: sessionmaker[Session], save_env: SaveFixture
) -> None:
    env = save_env
    check = text("SELECT public.roadmap_item_ids_taken_elsewhere(:roadmap_id, :item_ids)")
    info = session_info(tenant_id=env.alpha, person_id=env.people["lead"])

    def ask(session: Session, roadmap_id: uuid.UUID | None, item_ids: object) -> object:
        return session.scalar(check, {"roadmap_id": roadmap_id, "item_ids": item_ids})

    def open_(session: Session, kind: PersonRoadmapChangeKind = "save") -> uuid.UUID:
        return (
            RoadmapChangeSetRepository(session, env.alpha, roadmap_id=env.roadmap, kind=kind)
            .open(idempotency_key=str(uuid.uuid4()), request_hash=b"\0" * 32)
            .change_set_id
        )

    def signed_off(session: Session) -> None:
        RoadmapChangeSetRepository(
            session, env.alpha, roadmap_id=env.roadmap, kind="save"
        ).sign_off(open_(session))

    def as_beta(session: Session) -> None:
        open_(session)
        session.execute(
            text("SELECT set_config('app.tenant_id', :beta, true)"), {"beta": str(env.beta)}
        )

    # With no change set open, under one of the roadmap's that is not a save's, after the
    # save's is signed off, and asked as another tenant.
    for prepare in (
        lambda _session: None,
        lambda session: open_(session, "publish"),
        signed_off,
        as_beta,
    ):
        with sessions(info=info) as session:
            prepare(session)
            with pytest.raises(ProgrammingError) as closed:
                ask(session, env.roadmap, [env.item("other")])
            assert isinstance(closed.value.orig, psycopg.errors.RaiseException)
            assert closed.value.orig.diag.message_primary == "roadmap change set is not open"

    with sessions(info=info) as session:
        open_(session, "save")
        assert [
            ask(session, env.roadmap, item_ids)
            for item_ids in (
                [],
                [env.item("first"), uuid.uuid7()],
                [env.item("other")],
                [uuid.uuid7(), env.item("beta")],
                [uuid.uuid7()] * SCRATCH_MAX_ITEMS,
            )
        ] == [False, False, True, True, False]
        # Asked of another roadmap, whose change set is not open here.
        with pytest.raises(ProgrammingError):
            ask(session, env.item("other"), [uuid.uuid7()])

    for asking, roadmap_id, item_ids, message in (
        (session_info(person_id=env.people["lead"]), env.roadmap, [], "tenant context is required"),
        (info, None, [], "roadmap identifier is required"),
        (info, env.roadmap, None, "item identifiers are invalid"),
        (info, env.roadmap, [None], "item identifiers are invalid"),
        (
            info,
            env.roadmap,
            [uuid.uuid7()] * (SCRATCH_MAX_ITEMS + 1),
            "item identifiers are invalid",
        ),
    ):
        with sessions(info=asking) as session, pytest.raises(DataError) as invalid:
            ask(session, roadmap_id, item_ids)
        assert isinstance(invalid.value.orig, psycopg.errors.InvalidParameterValue)
        assert invalid.value.orig.diag.message_primary == message


# S3 and S4: co-leads saving the same base.


def test_a_save_in_conflict_with_a_co_lead_s_writes_nothing_and_answers_the_draft_s_values(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    env = save_env
    lead = as_caller(sessions, env, "lead")
    co_lead = as_caller(sessions, env, "co_lead")
    version = put_scratch(lead, env.roadmap, lead_edits(env))
    _save(co_lead, env.roadmap, put_scratch(co_lead, env.roadmap, co_lead_edits(env)))
    entries = _entries(sessions, env)
    before = _written(worker_database, env.roadmap)

    with pytest.raises(RoadmapSaveConflictError) as refused:
        _save(lead, env.roadmap, version)

    assert refused.value.conflicts == SaveConflicts(
        roadmap_conflicts=(RoadmapFieldConflict("title", "Co title"),),
        item_conflicts=(
            SaveItemConflict(env.item("first"), "title", "Co first"),
            SaveItemConflict(
                env.item("first"),
                "tagIds",
                (
                    RoadmapTag(env.entry("tag"), LocalisedText(en="Alpha tag", cy="Tag alffa")),
                    RoadmapTag(env.entry("new_tag"), LocalisedText(en="Beta tag", cy=None)),
                ),
            ),
            SaveItemConflict(
                env.item("first"), "organisationIds", (env.entry("new_organisation"),)
            ),
        ),
        order_conflicts=(
            OrderConflict(
                "now",
                tuple(
                    OrderConflictItem(env.item(name), entries[env.item(name)].title)
                    for name in ("third", "first", "second")
                ),
            ),
        ),
        removal_conflicts=(SaveRemovalConflict(env.item("next"), entries[env.item("next")]),),
        missing_item_ids=(env.item("later"),),
    )
    assert _written(worker_database, env.roadmap) == before
    assert _scratch_version(worker_database, env, "lead") == version


@pytest.mark.parametrize("overlapping", [False, True], ids=["apart", "overlapping"])
def test_co_leads_saving_at_once_queue_on_the_roadmap_and_merge_or_refuse(
    sessions: sessionmaker[Session],
    save_env: SaveFixture,
    worker_database: str,
    overlapping: bool,  # noqa: FBT001 - a parameter
) -> None:
    env = save_env
    edits = {
        "lead": {"roadmap": {"title": edit("Roadmap roadmap", "Lead title")}},
        "co_lead": {
            "roadmap": {
                "title" if overlapping else "vision": edit(
                    "Roadmap roadmap" if overlapping else "Vision", "Co value"
                )
            }
        },
    }
    callers = {name: as_caller(sessions, env, name) for name in edits}
    versions = {name: put_scratch(callers[name], env.roadmap, edits[name]) for name in edits}
    before = _written(worker_database, env.roadmap)
    barrier = threading.Barrier(len(edits))

    def run(name: str) -> object:
        barrier.wait(timeout=5.0)
        try:
            return _save(callers[name], env.roadmap, versions[name])
        except RoadmapSaveConflictError as refused:
            return refused

    with ThreadPoolExecutor(max_workers=len(edits)) as pool:
        outcomes = list(pool.map(run, edits))

    refusals = [outcome for outcome in outcomes if isinstance(outcome, RoadmapSaveConflictError)]
    assert len(refusals) == (1 if overlapping else 0)
    after = _written(worker_database, env.roadmap)
    assert after.save_change_sets == before.save_change_sets + 2 - len(refusals)
    assert after.revision == before.revision + 2 - len(refusals)
    with harness.admin_session(worker_database) as session:
        roadmap = session.get_one(Roadmap, env.roadmap)
        if not overlapping:
            assert (roadmap.title_en, roadmap.vision_en) == ("Lead title", "Co value")
        snapshots = session.scalars(
            select(Snapshot.schema_version).where(
                Snapshot.change_set_id.in_(
                    [change_set.id for change_set in _save_change_sets(session, env.roadmap)]
                )
            )
        ).all()
    assert snapshots == [2] * after.save_change_sets


def test_a_save_holds_every_entry_it_newly_chooses_against_retirement(
    sessions: sessionmaker[Session],
    engine: Engine,
    save_env: SaveFixture,
    worker_database: str,
) -> None:
    """`FOR SHARE`: retiring an entry the save chose waits for it to commit.

    Probed as a retirement locks the row, `FOR NO KEY UPDATE`, which the `FOR KEY SHARE`
    a foreign key's check takes lets through.
    """
    env = save_env
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(
        lead,
        env.roadmap,
        {
            "roadmap": {
                "familyId": edit(str(env.entry("family")), str(env.entry("new_family"))),
                "categoryId": edit(str(env.entry("category")), str(env.entry("new_category"))),
            },
            "newItems": [
                {
                    "id": str(uuid.uuid7()),
                    "title": "New",
                    "placement": "now",
                    "tagIds": ids(env.entry("new_tag")),
                    "organisationIds": ids(env.entry("new_organisation")),
                }
            ],
        },
    )
    held: list[str] = []

    def probe(_connection: Connection) -> None:
        with harness.admin(worker_database) as other:
            other.execute(b"SET lock_timeout = '100ms'")
            for table, name in (
                ("families", "new_family"),
                ("categories", "new_category"),
                ("tags", "new_tag"),
                ("organisations", "new_organisation"),
            ):
                try:
                    other.execute(
                        sql.SQL("SELECT 1 FROM public.{} WHERE id = %s FOR NO KEY UPDATE").format(
                            sql.Identifier(table)
                        ),
                        (env.entry(name),),
                    )
                except psycopg.errors.LockNotAvailable:
                    held.append(table)

    with before_first(engine, "INSERT INTO roadmap_items", probe) as triggered:
        _save(lead, env.roadmap, version)

    assert triggered
    assert held == ["families", "categories", "tags", "organisations"]


# STY-224 S3: optional save note storage, convergence and idempotency hash (`PublishMode.NONE`).


def test_a_save_stores_note_and_hashes_it_into_idempotency(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    env = save_env
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(
        lead, env.roadmap, {"roadmap": {"title": edit("Roadmap roadmap", "Noted title")}}
    )
    key = uuid.uuid4()

    saved = _save(lead, env.roadmap, version, key, note="Explained Q1 horizon change")

    with harness.admin_session(worker_database) as session:
        [change_set] = _save_change_sets(session, env.roadmap)
        assert change_set.note == "Explained Q1 horizon change"

    # Exact retry with the same key and note replays.
    assert _save(lead, env.roadmap, version, key, note="Explained Q1 horizon change") == saved
    # Reusing the key with a different note or without a note is another request.
    for other_note in ("Different note", None):
        with pytest.raises(ApiError) as reused:
            _save(lead, env.roadmap, version, key, note=other_note)
        assert reused.value.code is ErrorCode.IDEMPOTENCY_CONFLICT

    # Saving without a note stores `None` and refuses a retry carrying a note.
    version_two = put_scratch(
        lead, env.roadmap, {"roadmap": {"title": edit("Noted title", "Unnoted title")}}
    )
    key_two = uuid.uuid4()
    saved_two = _save(lead, env.roadmap, version_two, key_two)
    with harness.admin_session(worker_database) as session:
        assert _save_change_sets(session, env.roadmap)[-1].note is None
    assert _save(lead, env.roadmap, version_two, key_two, note=None) == saved_two
    with pytest.raises(ApiError) as added_note:
        _save(lead, env.roadmap, version_two, key_two, note="Added on retry")
    assert added_note.value.code is ErrorCode.IDEMPOTENCY_CONFLICT


def test_a_converged_save_with_a_note_keeps_no_change_set_and_drops_the_note(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    env = save_env
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(
        lead, env.roadmap, {"roadmap": {"title": edit("Older title", "Roadmap roadmap")}}
    )
    before = _written(worker_database, env.roadmap)
    key = uuid.uuid4()

    current = _save(lead, env.roadmap, version, key, note="Would be empty")

    assert current.revision == before.revision
    assert _written(worker_database, env.roadmap) == before
    assert _scratch_version(worker_database, env, "lead") is None
    # No change set kept, so the key is not persisted and is judged afresh.
    with pytest.raises(ScratchVersionConflictError):
        _save(lead, env.roadmap, version, key, note="Would be empty")
