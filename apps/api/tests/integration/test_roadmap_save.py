"""STY-147 S1-S4: the save of a scratch into its roadmap's draft, and its TM-40 guard.

`RoadmapSaveService` over real PostgreSQL 18 as `roadmaps_app`, each caller a
`TenantContext` of their tenant and person, their scratch written as `PUT …/scratch`
writes it. What the merge decides for each case is `tests/test_roadmap_merge.py`'s; here,
that a save reads its scratch at the version given and its draft under the roadmap's lock,
writes the merge whole in one `'save'` change set or nothing, and refuses as `STY-154`'s
route answers. The route, its wire contract and the role matrix are `STY-154`'s.
"""

import logging
import threading
import uuid
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor, wait
from dataclasses import dataclass
from datetime import date
from typing import Any, Final

import psycopg
import pytest
from psycopg import sql
from sqlalchemy import Connection, Engine, create_engine, select, text
from sqlalchemy.exc import DataError, ProgrammingError
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import SHIPPED_ROLES, Permission, ShippedRoleKey, TenantContext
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
    RoadmapScratchPayload,
)
from roadmaps_api.services.lists import RoadmapTag
from roadmaps_api.services.roadmap_save import (
    ChoicesNotListedError,
    RoadmapSaveConflictError,
    RoadmapSaveService,
    SaveConflicts,
    SaveItemConflict,
    SaveRemovalConflict,
    ScratchVersionConflictError,
    UnlistedChoices,
    UnlistedItemChoices,
)
from roadmaps_api.services.roadmap_scratches import RoadmapScratchesService
from roadmaps_api.services.roadmaps import RoadmapItemEntry, RoadmapsService, RoadmapSummary
from tests import harness, seeding
from tests.seeding import SEED_TIME, UNKNOWN_ROADMAP
from tests.support import before_first

ADMIN: Final = SHIPPED_ROLES[ShippedRoleKey.ADMIN]
LEAD: Final = SHIPPED_ROLES[ShippedRoleKey.PRODUCT_LEAD]
VIEWER: Final = SHIPPED_ROLES[ShippedRoleKey.VIEWER]
LAST_UPDATED: Final = date(2026, 11, 1)
DETAILS: Final = "Plan\n- Build\n-- Test"
DETAILS_CY: Final = "Cynllun\n- Adeiladu"


@pytest.fixture
def engine(database_url: str) -> Iterator[Engine]:
    """Connections enough for a save, a write landing during it and a co-lead's save."""
    engine = create_engine(database_url, pool_size=3, max_overflow=0)
    yield engine
    engine.dispose()


@dataclass(frozen=True)
class SaveFixture:
    alpha: uuid.UUID
    beta: uuid.UUID
    people: dict[str, uuid.UUID]
    roadmap: uuid.UUID
    retired: uuid.UUID
    # Items of the roadmap by name; "other" is another roadmap's of alpha, "beta" beta's.
    items: dict[str, uuid.UUID]
    # List entries by name: the roadmap's, new ones, retired ones and beta's.
    entries: dict[str, uuid.UUID]

    def item(self, name: str) -> uuid.UUID:
        return self.items[name]

    def entry(self, name: str) -> uuid.UUID:
        return self.entries[name]


def _seed_lists(session: Session, alpha: uuid.UUID, beta: uuid.UUID) -> dict[str, uuid.UUID]:
    with seeding.lists_change_set(session, alpha, "lists"):
        entries = {
            "family": seeding.family(session, alpha, "Family").id,
            "new_family": seeding.family(session, alpha, "New family").id,
            "retired_family": seeding.family(session, alpha, "Retired family").id,
            "category": seeding.category(session, alpha, "Category").id,
            "new_category": seeding.category(session, alpha, "New category").id,
            "retired_category": seeding.category(session, alpha, "Retired category").id,
            "tag": seeding.tag(session, alpha, "Alpha tag", name_cy="Tag alffa").id,
            "new_tag": seeding.tag(session, alpha, "Beta tag").id,
            "retired_tag": seeding.tag(session, alpha, "Old tag", retired_at=SEED_TIME).id,
            "organisation": seeding.organisation(session, alpha, "ORG").id,
            "new_organisation": seeding.organisation(session, alpha, "NEW").id,
            "retired_organisation": seeding.organisation(
                session, alpha, "OLD", retired_at=SEED_TIME
            ).id,
        }
        session.get_one(Family, entries["retired_family"]).retired_at = SEED_TIME
        session.get_one(Category, entries["retired_category"]).retired_at = SEED_TIME
        session.flush()
    with seeding.lists_change_set(session, beta, "beta-lists"):
        entries["beta_tag"] = seeding.tag(session, beta, "Beta's tag").id
    return entries


def _seed_items(
    session: Session, alpha: uuid.UUID, roadmap: uuid.UUID, entries: dict[str, uuid.UUID]
) -> dict[str, uuid.UUID]:
    with seeding.roadmap_change_set(session, alpha, roadmap, "items", kind="save"):
        row = session.get_one(Roadmap, roadmap)
        row.status_label_en, row.status_label_cy = "Live", "Byw"
        row.vision_en, row.vision_cy = "Vision", "Gweledigaeth"
        row.service_description_en, row.service_description_cy = "Service", "Gwasanaeth"
        row.product_lead = "Ann"
        row.last_updated = LAST_UPDATED
        session.flush()
        place = seeding.roadmap_item
        return {
            "first": place(
                session,
                alpha,
                roadmap,
                "now",
                1,
                title_en="First",
                tag_ids=[entries["tag"]],
                organisation_ids=[entries["organisation"]],
                title_cy="Cyntaf",
                description_en="Description",
                description_cy="Disgrifiad",
                expected_outcome_en="Outcome",
                expected_outcome_cy="Canlyniad",
                phase_en="Alpha",
                phase_cy="Alffa",
                details_en=DETAILS,
                details_cy=DETAILS_CY,
            ).id,
            "second": place(session, alpha, roadmap, "now", 2, title_en="Second").id,
            "third": place(session, alpha, roadmap, "now", 3, title_en="Third").id,
            "next": place(
                session,
                alpha,
                roadmap,
                "next",
                1,
                title_en="Next",
                description_en="Soon",
                description_cy="Cyn bo hir",
            ).id,
            "later": place(session, alpha, roadmap, "later", 1, title_en="Later").id,
            "gone": place(session, alpha, roadmap, "later", 2, title_en="Gone").id,
        }


@pytest.fixture
def save_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> SaveFixture:
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        people = {
            name: seeding.person(session, name)[0].id
            for name in ("admin", "lead", "co_lead", "unassigned", "ended", "viewer")
        }
        entries = _seed_lists(session, alpha, beta)
        roadmap = seeding.roadmap(
            session,
            alpha,
            "roadmap",
            title_cy="Map",
            family_id=entries["family"],
            category_id=entries["category"],
        ).id
        items = _seed_items(session, alpha, roadmap, entries)
        other = seeding.roadmap(session, alpha, "other").id
        with seeding.roadmap_change_set(session, alpha, other, "other-items", kind="save"):
            items["other"] = seeding.roadmap_item(session, alpha, other, "now", 1).id
        beta_roadmap = seeding.roadmap(session, beta, "beta").id
        with seeding.roadmap_change_set(session, beta, beta_roadmap, "beta-items", kind="save"):
            items["beta"] = seeding.roadmap_item(session, beta, beta_roadmap, "now", 1).id
        retired = seeding.roadmap(session, alpha, "retired").id
        with seeding.access_change_set(session, alpha, "assign"):
            for name in ("lead", "co_lead", "ended"):
                for roadmap_id in (roadmap, retired):
                    seeding.roadmap_assignment(session, alpha, roadmap_id, people[name])
        seeding.unassign(session, alpha, people["ended"], "unassign")
        seeding.retire(session, alpha, retired, "retire")
        session.commit()
    return SaveFixture(
        alpha=alpha,
        beta=beta,
        people=people,
        roadmap=roadmap,
        retired=retired,
        items=items,
        entries=entries,
    )


def _as(
    sessions: sessionmaker[Session],
    env: SaveFixture,
    person: str,
    permissions: frozenset[Permission] = LEAD,
) -> TenantContext:
    return TenantContext(
        tenant_id=env.alpha,
        tenant_slug="alpha",
        person_id=env.people[person],
        role_id=uuid.uuid7(),
        permissions=permissions,
        _sessions=sessions,
    )


def _put(caller: TenantContext, roadmap_id: uuid.UUID, edits: dict[str, Any]) -> uuid.UUID:
    """Writes the caller's scratch as `PUT …/scratch` does; its new version."""
    return (
        RoadmapScratchesService()
        .put_scratch(
            caller,
            roadmap_id,
            base_revision=1,
            scratch=RoadmapScratchPayload.model_validate(edits),
        )
        .version
    )


def _save(
    caller: TenantContext,
    roadmap_id: uuid.UUID,
    version: uuid.UUID,
    key: uuid.UUID | None = None,
) -> RoadmapSummary:
    return RoadmapSaveService().save_roadmap(
        caller,
        idempotency_key=key or uuid.uuid4(),
        roadmap_id=roadmap_id,
        scratch_version=version,
    )


def _edit(base: Any, value: Any) -> dict[str, Any]:  # noqa: ANN401 - any field's values
    return {"base": base, "value": value}


def _ids(*ids: uuid.UUID) -> list[str]:
    return [str(entry_id) for entry_id in ids]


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
    items = RoadmapsService().list_roadmap_items(_as(sessions, env, "lead"), env.roadmap).items
    return {entry.id: entry for entry in items}


# S1 and S3: a clean save writes every edit in one change set and deletes the scratch.


def test_a_save_writes_its_merge_in_one_change_set_and_deletes_the_scratch(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    env = save_env
    lead = _as(sessions, env, "lead")
    new_item = uuid.uuid7()
    version = _put(
        lead,
        env.roadmap,
        {
            "roadmap": {
                "title": _edit("Roadmap roadmap", "Saved roadmap"),
                "statusLabel": _edit("Live", "Beta"),
                "productLead": _edit("Ann", "Bea"),
                "familyId": _edit(str(env.entry("family")), str(env.entry("new_family"))),
                "categoryId": _edit(str(env.entry("category")), None),
                "lastUpdated": {"base": "2026-11-01", "value": "2026-12-01"},
            },
            "items": [
                {
                    "itemId": str(env.item("first")),
                    "fields": {
                        "title": _edit("First", "First saved"),
                        "tagIds": _edit(_ids(env.entry("tag")), _ids(env.entry("new_tag"))),
                        "organisationIds": _edit(
                            _ids(env.entry("organisation")),
                            _ids(env.entry("organisation"), env.entry("new_organisation")),
                        ),
                        "details": _edit(DETAILS, "Plan\r\n- Ship"),
                    },
                },
                {
                    "itemId": str(env.item("next")),
                    "fields": {"placement": _edit("next", "now")},
                },
            ],
            "newItems": [
                {
                    "id": str(new_item),
                    "title": " New ",
                    "placement": "later",
                    "phase": "Discovery",
                    "tagIds": _ids(env.entry("tag")),
                    "organisationIds": _ids(env.entry("new_organisation")),
                }
            ],
            "orders": [
                {
                    "placement": "now",
                    "base": _ids(env.item("first"), env.item("second"), env.item("third")),
                    "items": _ids(env.item("third"), env.item("first"), env.item("second")),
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
    lead = _as(sessions, env, "lead")
    version = _put(
        lead,
        env.roadmap,
        {
            "roadmap": {
                "statusLabel": _edit("Live", None),
                "vision": _edit("Vision", None),
                "serviceDescription": _edit("Service", None),
            },
            "items": [
                {
                    "itemId": str(env.item("first")),
                    "fields": {
                        "description": _edit("Description", None),
                        "expectedOutcome": _edit("Outcome", None),
                        "phase": _edit("Alpha", None),
                        "details": _edit(DETAILS, None),
                        "title": _edit("First", "First edited"),
                        "organisationIds": _edit(_ids(env.entry("organisation")), []),
                    },
                },
                {
                    "itemId": str(env.item("next")),
                    "fields": {"description": _edit("Soon", "Sooner")},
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
    lead = _as(sessions, env, "lead")
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.alpha, "many-tags"):
            tags = _ids(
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
        _put(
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
        _put(
            lead,
            env.roadmap,
            {
                "items": [
                    {"itemId": str(item_id), "fields": {"tagIds": _edit(tags, [])}}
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
    lead = _as(sessions, env, "lead")
    version = _put(lead, env.roadmap, {"roadmap": {"title": _edit("Roadmap roadmap", "Saved")}})
    key = uuid.uuid4()
    saved = _save(lead, env.roadmap, version, key)
    written = _written(worker_database, env.roadmap)

    assert _save(lead, env.roadmap, version, key) == saved
    assert _written(worker_database, env.roadmap) == written
    # The key with another version, or from another person, is another request.
    for caller, other_version in (
        (lead, uuid.uuid7()),
        (_as(sessions, env, "co_lead"), version),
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
        _save(_as(sessions, env, "admin", ADMIN), env.roadmap, version, key)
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
    caller = _as(sessions, env, person, permissions)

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
    """Checked again once the open holds the roadmap (STY-141 D3), with no `Roadmap` read."""
    env = save_env
    lead = _as(sessions, env, "lead")
    version = _put(lead, env.roadmap, {"roadmap": {"title": _edit("Roadmap roadmap", "Saved")}})

    def commit_change(_connection: Connection) -> None:
        with harness.admin_session(worker_database) as session:
            if change == "retire":
                seeding.retire(session, env.alpha, env.roadmap, "retire-meanwhile")
            else:
                seeding.unassign(session, env.alpha, env.people["lead"], "unassign-meanwhile")
            session.commit()

    with (
        before_first(engine, "open_roadmap_change_set", commit_change) as triggered,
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
    lead = _as(sessions, env, "lead")
    before = _written(worker_database, env.roadmap)
    with pytest.raises(ScratchVersionConflictError):
        _save(lead, env.roadmap, uuid.uuid7())

    version = _put(lead, env.roadmap, {"roadmap": {"title": _edit("Roadmap roadmap", "Saved")}})
    with pytest.raises(ScratchVersionConflictError):
        _save(lead, env.roadmap, uuid.uuid7())

    assert _written(worker_database, env.roadmap) == before
    assert _scratch_version(worker_database, env, "lead") == version


def test_a_stale_tab_s_version_is_refused_after_another_tab_saved_and_wrote_anew(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    """Two tabs of one person: a scratch deleted and written again never repeats a version."""
    env = save_env
    lead = _as(sessions, env, "lead")
    tab_a = _put(lead, env.roadmap, {"roadmap": {"title": _edit("Roadmap roadmap", "A")}})
    tab_b = _put(lead, env.roadmap, {"roadmap": {"title": _edit("Roadmap roadmap", "B")}})
    _save(lead, env.roadmap, tab_b)
    fresh = _put(lead, env.roadmap, {"roadmap": {"vision": _edit("Vision", "Later")}})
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
    lead = _as(sessions, env, "lead")
    version = _put(lead, env.roadmap, {"roadmap": {"title": _edit("Roadmap roadmap", "Saved")}})
    before = _written(worker_database, env.roadmap)
    rewritten: list[uuid.UUID] = []

    def put_again(_connection: Connection) -> None:
        edits = {"roadmap": {"title": _edit("Roadmap roadmap", "Newer")}}
        rewritten.append(_put(lead, env.roadmap, edits))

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
    lead = _as(sessions, env, "lead")
    edits = {"roadmap": {"title": _edit("Older title", "Roadmap roadmap")}}
    version = _put(lead, env.roadmap, edits)
    before = _written(worker_database, env.roadmap)
    key = uuid.uuid4()

    current = _save(lead, env.roadmap, version, key)

    assert (current.title.en, current.revision, current.can_edit) == (
        "Roadmap roadmap",
        before.revision,
        True,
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
    lead = _as(sessions, env, "lead")
    edits = {"roadmap": {"title": _edit("Older title", "Roadmap roadmap")}}
    version = _put(lead, env.roadmap, edits)
    rewritten: list[uuid.UUID] = []

    with before_first(
        engine,
        "DELETE FROM roadmap_scratches",
        lambda _connection: rewritten.append(_put(lead, env.roadmap, edits)),
    ) as triggered:
        _save(lead, env.roadmap, version)

    assert triggered
    assert _scratch_version(worker_database, env, "lead") == rewritten[0]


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
                            "title": "New",
                            "placement": "now",
                            "details": "x" * (ROADMAP_ITEM_DETAILS_MAX_LENGTH + 1),
                        }
                    ]
                }
            },
            "payload",
        ),
        ({"payload": {"roadmap": {"lastUpdated": _edit(None, "2999-01-01")}}}, "payload"),
        ({"payload": {"items": "not a list"}}, "payload"),
    ],
    ids=["another schema version", "details too long", "a date past today", "not its shape"],
)
def test_a_scratch_the_save_cannot_read_is_refused_as_one_to_write_again(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    save_env: SaveFixture,
    worker_database: str,
    caplog: pytest.LogCaptureFixture,
    change: dict[str, Any],
    reason: str,
) -> None:
    env = save_env
    lead = _as(sessions, env, "lead")
    version = _put(lead, env.roadmap, {"roadmap": {"title": _edit("Roadmap roadmap", "Saved")}})
    with harness.admin_session(worker_database) as session:
        scratch = session.scalars(
            select(RoadmapScratch).where(RoadmapScratch.roadmap_id == env.roadmap)
        ).one()
        for column, value in change.items():
            setattr(scratch, column, value)
        session.commit()
    before = _written(worker_database, env.roadmap)

    with (
        caplog.at_level(logging.WARNING, logger="roadmaps_api.services.roadmap_save"),
        pytest.raises(ScratchVersionConflictError),
    ):
        _save(lead, env.roadmap, version)

    assert _written(worker_database, env.roadmap) == before
    (record,) = caplog.records
    assert (record.getMessage(), record.__dict__["reason"]) == (
        "roadmap_save.scratch_unreadable",
        reason,
    )
    assert "x" * 100 not in caplog.text


# S2: list entries a save newly chooses, and those it keeps.


def test_a_newly_chosen_entry_not_listed_refuses_the_whole_save(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    env = save_env
    lead = _as(sessions, env, "lead")
    new_item = uuid.uuid7()
    unknown = uuid.uuid7()
    version = _put(
        lead,
        env.roadmap,
        {
            "roadmap": {
                "title": _edit("Roadmap roadmap", "Saved"),
                "familyId": _edit(str(env.entry("family")), str(env.entry("retired_family"))),
                "categoryId": _edit(str(env.entry("category")), str(unknown)),
            },
            "items": [
                {
                    "itemId": str(env.item("first")),
                    "fields": {
                        "tagIds": _edit(
                            _ids(env.entry("tag")),
                            _ids(env.entry("tag"), env.entry("retired_tag")),
                        ),
                        "organisationIds": _edit(
                            _ids(env.entry("organisation")),
                            _ids(env.entry("new_organisation")),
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
                    "tagIds": _ids(env.entry("new_tag"), env.entry("beta_tag")),
                    "organisationIds": _ids(env.entry("retired_organisation")),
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


def test_entries_retired_since_they_were_chosen_are_kept_by_a_save(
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
    lead = _as(sessions, env, "lead")
    version = _put(
        lead,
        env.roadmap,
        {
            "roadmap": {"title": _edit("Roadmap roadmap", "Saved")},
            "items": [
                {
                    "itemId": str(env.item("first")),
                    "fields": {
                        "title": _edit("First", "Kept"),
                        "tagIds": _edit(
                            _ids(env.entry("tag")), _ids(env.entry("tag"), env.entry("new_tag"))
                        ),
                    },
                }
            ],
        },
    )

    saved = _save(lead, env.roadmap, version)

    assert (saved.family and saved.family.id, saved.category and saved.category.id) == (
        env.entry("family"),
        env.entry("category"),
    )
    first = _entries(sessions, env)[env.item("first")]
    assert [tag.id for tag in first.tags] == [env.entry("tag"), env.entry("new_tag")]
    assert first.organisation_ids == (env.entry("organisation"),)


# S2: a new item's id held elsewhere (TM-40).


def _new_item_scratch(env: SaveFixture, item_id: uuid.UUID) -> dict[str, Any]:
    """A new item with `item_id`, beside a conflict and an entry not listed it never meets."""
    return {
        "roadmap": {
            "title": _edit("Not the title", "Saved"),
            "familyId": _edit(str(env.entry("family")), str(env.entry("retired_family"))),
        },
        "newItems": [{"id": str(item_id), "title": "New", "placement": "now"}],
    }


def test_a_new_item_id_held_elsewhere_answers_alike_in_either_tenant_before_any_other_check(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    env = save_env
    lead = _as(sessions, env, "lead")
    before = _written(worker_database, env.roadmap)
    answers = []
    for holder in ("other", "beta"):
        version = _put(lead, env.roadmap, _new_item_scratch(env, env.item(holder)))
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
    lead = _as(sessions, env, "lead")
    version = _put(
        lead,
        env.roadmap,
        {
            "roadmap": {"title": _edit("Roadmap roadmap", "Saved")},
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
    lead = _as(sessions, env, "lead")
    raced = uuid.uuid7()
    version = _put(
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
            ask(session, env.roadmap, ids)
            for ids in (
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


def _co_lead_edits(env: SaveFixture) -> dict[str, Any]:
    return {
        "roadmap": {"title": _edit("Roadmap roadmap", "Co title")},
        "items": [
            {
                "itemId": str(env.item("first")),
                "fields": {
                    "title": _edit("First", "Co first"),
                    "tagIds": _edit(
                        _ids(env.entry("tag")), _ids(env.entry("tag"), env.entry("new_tag"))
                    ),
                    "organisationIds": _edit(
                        _ids(env.entry("organisation")), _ids(env.entry("new_organisation"))
                    ),
                },
            },
            {"itemId": str(env.item("next")), "fields": {"description": _edit("Soon", "Sooner")}},
        ],
        "orders": [
            {
                "placement": "now",
                "base": _ids(env.item("first"), env.item("second"), env.item("third")),
                "items": _ids(env.item("third"), env.item("first"), env.item("second")),
            }
        ],
        "removals": [
            {
                "itemId": str(env.item(name)),
                "baseline": {"placement": "later", "title": {"en": title}},
            }
            for name, title in (("later", "Later"), ("gone", "Gone"))
        ],
    }


def _lead_edits(env: SaveFixture) -> dict[str, Any]:
    """Each edit in conflict with the co-lead's, from the base both loaded."""
    return {
        "roadmap": {"title": _edit("Roadmap roadmap", "Lead title")},
        "items": [
            {
                "itemId": str(env.item("first")),
                "fields": {
                    "title": _edit("First", "Lead first"),
                    "tagIds": _edit(_ids(env.entry("tag")), []),
                    "organisationIds": _edit(_ids(env.entry("organisation")), []),
                },
            },
            {"itemId": str(env.item("later")), "fields": {"title": _edit("Later", "Lead later")}},
        ],
        "orders": [
            {
                "placement": "now",
                "base": _ids(env.item("first"), env.item("second"), env.item("third")),
                "items": _ids(env.item("second"), env.item("first"), env.item("third")),
            }
        ],
        "removals": [
            {
                "itemId": str(env.item("next")),
                "baseline": {
                    "placement": "next",
                    "title": {"en": "Next"},
                    "description": {"en": "Soon"},
                },
            },
            # Removed by the co-lead already: done, not missing.
            {
                "itemId": str(env.item("gone")),
                "baseline": {"placement": "later", "title": {"en": "Gone"}},
            },
        ],
    }


def test_a_save_in_conflict_with_a_co_lead_s_writes_nothing_and_answers_the_draft_s_values(
    sessions: sessionmaker[Session], save_env: SaveFixture, worker_database: str
) -> None:
    env = save_env
    lead = _as(sessions, env, "lead")
    co_lead = _as(sessions, env, "co_lead")
    version = _put(lead, env.roadmap, _lead_edits(env))
    _save(co_lead, env.roadmap, _put(co_lead, env.roadmap, _co_lead_edits(env)))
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
        "lead": {"roadmap": {"title": _edit("Roadmap roadmap", "Lead title")}},
        "co_lead": {
            "roadmap": {
                "title" if overlapping else "vision": _edit(
                    "Roadmap roadmap" if overlapping else "Vision", "Co value"
                )
            }
        },
    }
    callers = {name: _as(sessions, env, name) for name in edits}
    versions = {name: _put(callers[name], env.roadmap, edits[name]) for name in edits}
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
    lead = _as(sessions, env, "lead")
    version = _put(
        lead,
        env.roadmap,
        {
            "roadmap": {
                "familyId": _edit(str(env.entry("family")), str(env.entry("new_family"))),
                "categoryId": _edit(str(env.entry("category")), str(env.entry("new_category"))),
            },
            "newItems": [
                {
                    "id": str(uuid.uuid7()),
                    "title": "New",
                    "placement": "now",
                    "tagIds": _ids(env.entry("new_tag")),
                    "organisationIds": _ids(env.entry("new_organisation")),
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
