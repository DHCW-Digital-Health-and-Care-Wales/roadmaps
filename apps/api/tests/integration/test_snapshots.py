"""STY-127 S1, STY-135 S4, CHO-134 S1: append-only snapshots, built by sign-off routines.

Proves against real PostgreSQL 18 that each `'roadmap'` change set signed off, and each
`'lists'` one that wrote more than tags, by a person or internally, stores one snapshot
built from its own tenant's working rows alone: `schema_version = 4` of its families,
categories and organisations, each entry as its change summary records it, and never its
tags (CHO-134 S1), and `2` of a roadmap, naming its family and
category by key, never by name or colour, without the interim `published`, and with its own
items alone in their page's order, each naming its tags and organisations by key, beside
the tenant's lists revision; that `roadmaps_app`
reads only its tenant's snapshots; and that nobody updates, deletes or truncates one, so one
of an earlier version stays as stored.
"""

import hashlib
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Any

import psycopg
import pytest
from sqlalchemy import select, text
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.database import session_info
from roadmaps_api.models import (
    Category,
    ChangeSet,
    ChangeSetSignoff,
    ChangeSummary,
    Family,
    Organisation,
    Roadmap,
    RoadmapItem,
    Snapshot,
    Tag,
    TenantScope,
)
from roadmaps_api.repositories.change_set import (
    ListsChangeSetRepository,
    RoadmapChangeSetRepository,
)
from tests import harness, seeding

HASH_ONE = hashlib.sha256(b"snapshot-payload-1").digest()
RETIRED_AT = datetime(2026, 12, 4, 9, 30, 0, 123456, tzinfo=UTC)
RETIRED_AT_JSON = "2026-12-04T09:30:00.123456Z"
SIGN_OFF_ROADMAP_INTERNAL = b"SELECT public.sign_off_roadmap_change_set_internal(%s, %s)"
OPEN_ROADMAP_INTERNAL = (
    b"SELECT change_set_id FROM public.open_roadmap_change_set_internal("
    b" %s, %s, 'import', 'system', NULL, 'test', %s, %s, NULL, NULL)"
)


@dataclass(frozen=True)
class SnapshotsFixture:
    tenant_a: uuid.UUID
    tenant_b: uuid.UUID
    person_a: uuid.UUID
    family_a: uuid.UUID
    category_a: uuid.UUID
    organisation_a: uuid.UUID
    tag_a: uuid.UUID
    family_b: uuid.UUID
    organisation_b: uuid.UUID
    tag_b: uuid.UUID
    lists_b_change_set: uuid.UUID
    roadmap_b: uuid.UUID


@pytest.fixture
def snapshots_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> SnapshotsFixture:
    with harness.admin_session(worker_database) as session:
        tenant_a = seeding.tenant(session, "alpha").id
        tenant_b = seeding.tenant(session, "beta").id
        person_a = seeding.person(session, "Alice")[0].id
        with seeding.lists_change_set(session, tenant_a, "lists-a"):
            family_a = seeding.family(session, tenant_a, "Single Record", name_cy="Cofnod").id
            category_a = seeding.category(
                session, tenant_a, "GP & Community Services", position=2
            ).id
            organisation_a = seeding.organisation(
                session,
                tenant_a,
                "National",
                abbreviation_cy="Cenedlaethol",
                short_name_cy="Cymru gyfan",
                name_cy="Cymru gyfan (cenedlaethol)",
                national=True,
            ).id
            tag_a = seeding.tag(session, tenant_a, "Accessibility", name_cy="Hygyrchedd").id
        # The same names in another tenant, which no snapshot of tenant A may hold.
        with seeding.lists_change_set(session, tenant_b, "lists-b") as lists_b_change_set:
            family_b = seeding.family(session, tenant_b, "Single Record").id
            seeding.category(session, tenant_b, "GP & Community Services")
            organisation_b = seeding.organisation(session, tenant_b, "National").id
            tag_b = seeding.tag(session, tenant_b, "Accessibility").id
        roadmap_b = seeding.roadmap(session, tenant_b, "theatres", family_id=family_b).id
        session.commit()
    return SnapshotsFixture(
        tenant_a=tenant_a,
        tenant_b=tenant_b,
        person_a=person_a,
        family_a=family_a,
        category_a=category_a,
        organisation_a=organisation_a,
        tag_a=tag_a,
        family_b=family_b,
        organisation_b=organisation_b,
        tag_b=tag_b,
        lists_b_change_set=lists_b_change_set,
        roadmap_b=roadmap_b,
    )


def _person_session(
    sessions: sessionmaker[Session], tenant_id: uuid.UUID, person_id: uuid.UUID
) -> Session:
    return sessions(info=session_info(tenant_id=tenant_id, person_id=person_id))


def _snapshot(worker_database: str, change_set_id: uuid.UUID) -> Snapshot:
    with harness.admin_session(worker_database) as session:
        snapshot = session.scalars(
            select(Snapshot).where(Snapshot.change_set_id == change_set_id)
        ).one()
        session.expunge(snapshot)
        return snapshot


def _roadmap_content(**fields: object) -> dict[str, Any]:
    """A version 2 roadmap snapshot's content: no `published`, and its items (STY-135 S4)."""
    return {
        "short_name": None,
        "slug": None,
        "title_en": None,
        "title_cy": None,
        "family_id": None,
        "category_id": None,
        "status_label_en": None,
        "status_label_cy": None,
        "product_lead": None,
        "last_updated": None,
        "vision_en": None,
        "vision_cy": None,
        "service_description_en": None,
        "service_description_cy": None,
        "retired_at": None,
        "items": [],
        **fields,
    }


def test_a_lists_sign_off_snapshots_its_own_tenant_s_lists_active_and_retired(
    sessions: sessionmaker[Session],
    snapshots_env: SnapshotsFixture,
    worker_database: str,
) -> None:
    env = snapshots_env
    # A person retires a category and adds a family in tenant A.
    with _person_session(sessions, env.tenant_a, env.person_a) as session:
        repo = ListsChangeSetRepository(session, env.tenant_a)
        opened = repo.open(idempotency_key="lists-change", request_hash=HASH_ONE)
        category = session.get_one(Category, env.category_a)
        category.retired_at = RETIRED_AT
        added = Family(tenant_id=env.tenant_a, name_en="Medicines", colour="#00ff00")
        session.add(added)
        session.get_one(Tag, env.tag_a).retired_at = RETIRED_AT
        session.add(Tag(tenant_id=env.tenant_a, name_en="Data sharing", name_cy="Rhannu data"))
        added_organisation = Organisation(
            tenant_id=env.tenant_a,
            key="dhcw",
            short_name_en="DHCW",
            name_en="DHCW full",
        )
        session.add(added_organisation)
        session.flush()
        added_id = added.id
        added_organisation_id = added_organisation.id
        repo.sign_off(opened.change_set_id)
        session.commit()

    snapshot = _snapshot(worker_database, opened.change_set_id)
    assert (
        snapshot.tenant_id,
        snapshot.scope,
        snapshot.scope_id,
        snapshot.schema_version,
        snapshot.lists_revision,
    ) == (env.tenant_a, "lists", None, 4, None)
    families = {
        env.family_a: {
            "id": str(env.family_a),
            "name_en": "Single Record",
            "name_cy": "Cofnod",
            "colour": "#12a3c9",
            "retired_at": None,
        },
        added_id: {
            "id": str(added_id),
            "name_en": "Medicines",
            "name_cy": None,
            "colour": "#00ff00",
            "retired_at": None,
        },
    }
    organisations = {
        env.organisation_a: {
            "id": str(env.organisation_a),
            "key": "national",
            "abbreviation_en": "National",
            "abbreviation_cy": "Cenedlaethol",
            "short_name_en": "National short",
            "short_name_cy": "Cymru gyfan",
            "name_en": "National organisation",
            "name_cy": "Cymru gyfan (cenedlaethol)",
            "national": True,
            "retired_at": None,
        },
        added_organisation_id: {
            "id": str(added_organisation_id),
            "key": "dhcw",
            "abbreviation_en": None,
            "abbreviation_cy": None,
            "short_name_en": "DHCW",
            "short_name_cy": None,
            "name_en": "DHCW full",
            "name_cy": None,
            "national": False,
            "retired_at": None,
        },
    }
    # Never the tags the change set also wrote, which its summaries alone record.
    assert snapshot.content == {
        # Each list ordered by key.
        "families": [families[family_id] for family_id in sorted(families)],
        "categories": [
            {
                "id": str(env.category_a),
                "key": "gp-community-services",
                "position": 2,
                "name_en": "GP & Community Services",
                "name_cy": None,
                "retired_at": RETIRED_AT_JSON,
            }
        ],
        "organisations": [organisations[key] for key in sorted(organisations)],
    }
    with harness.admin_session(worker_database) as session:
        tag_summaries = session.execute(
            select(ChangeSummary.action, ChangeSummary.field)
            .where(
                ChangeSummary.change_set_id == opened.change_set_id,
                ChangeSummary.entity_type == "tag",
            )
            .order_by(ChangeSummary.action)
        ).all()
    assert tag_summaries == [("added", None), ("changed", "retired_at")]

    # The internal sign-off, run with no tenant setting, held tenant B's to tenant B.
    internal = _snapshot(worker_database, env.lists_b_change_set)
    assert internal.tenant_id == env.tenant_b
    assert [entry["id"] for entry in internal.content["families"]] == [str(env.family_b)]
    assert internal.schema_version == 4
    assert {key: len(entries) for key, entries in internal.content.items()} == {
        "families": 1,
        "categories": 1,
        "organisations": 1,
    }
    for entry_id in (env.category_a, env.organisation_a):
        assert str(entry_id) not in str(internal.content)


def test_a_lists_snapshot_holds_what_the_summary_of_each_entry_added_records(
    snapshots_env: SnapshotsFixture, worker_database: str
) -> None:
    # One change set added an entry to each list, so a column given to the snapshot or the
    # summary alone fails here (CHO-134 D2).
    change_set_id = snapshots_env.lists_b_change_set
    snapshot = _snapshot(worker_database, change_set_id)
    with harness.admin_session(worker_database) as session:
        added = {
            summary.entity_type: {**summary.new_value, "id": str(summary.entity_id)}
            for summary in session.scalars(
                select(ChangeSummary).where(ChangeSummary.change_set_id == change_set_id)
            )
            if summary.new_value is not None
        }
    assert snapshot.content == {
        "families": [added["family"]],
        "categories": [added["category"]],
        "organisations": [added["organisation"]],
    }


def _write_nothing(_session: Session, _env: SnapshotsFixture) -> None:
    """Leaves the change set empty."""


def _add_a_tag(session: Session, env: SnapshotsFixture) -> None:
    seeding.tag(session, env.tenant_a, "Data sharing")


def _retire_a_tag(session: Session, env: SnapshotsFixture) -> None:
    session.get_one(Tag, env.tag_a).retired_at = RETIRED_AT


def _retire_a_family(session: Session, env: SnapshotsFixture) -> None:
    session.get_one(Family, env.family_a).retired_at = RETIRED_AT


def _retire_a_category(session: Session, env: SnapshotsFixture) -> None:
    session.get_one(Category, env.category_a).retired_at = RETIRED_AT


def _retire_an_organisation(session: Session, env: SnapshotsFixture) -> None:
    session.get_one(Organisation, env.organisation_a).retired_at = RETIRED_AT


@pytest.mark.parametrize(
    ("write", "snapshots"),
    [
        (_write_nothing, 0),
        (_add_a_tag, 0),
        (_retire_a_tag, 0),
        (_retire_a_family, 1),
        (_retire_a_category, 1),
        (_retire_an_organisation, 1),
    ],
)
def test_a_lists_sign_off_stores_a_snapshot_only_when_more_than_tags_changed(
    snapshots_env: SnapshotsFixture,
    worker_database: str,
    write: Callable[[Session, SnapshotsFixture], None],
    snapshots: int,
) -> None:
    tenant_id = snapshots_env.tenant_a
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, tenant_id, "lists-change") as change_set_id:
            write(session, snapshots_env)
            session.flush()
        session.commit()

    with harness.admin_session(worker_database) as session:
        stored = session.scalars(
            select(Snapshot.id).where(Snapshot.change_set_id == change_set_id)
        ).all()
        assert len(stored) == snapshots
        # Signed off either way, and the lists moved on by one from the fixture's revision.
        assert session.get(ChangeSetSignoff, (tenant_id, change_set_id)) is not None
        assert session.get_one(TenantScope, (tenant_id, "lists")).revision == 2


def test_a_roadmap_sign_off_snapshots_the_roadmap_naming_its_lists_by_key(
    sessions: sessionmaker[Session],
    snapshots_env: SnapshotsFixture,
    worker_database: str,
) -> None:
    env = snapshots_env
    new_id = uuid.uuid7()
    # A person creates a roadmap in tenant A, written against the tenant's lists
    # revision 1, then retires it under another time zone.
    with _person_session(sessions, env.tenant_a, env.person_a) as session:
        repo = RoadmapChangeSetRepository(session, env.tenant_a, roadmap_id=new_id, kind="create")
        created = repo.open(idempotency_key="create", request_hash=HASH_ONE)
        session.add(
            Roadmap(
                id=new_id,
                tenant_id=env.tenant_a,
                short_name="NHS App",
                slug="nhs-app",
                title_en="NHS Wales App",
                title_cy="Ap GIG Cymru",
                family_id=env.family_a,
                category_id=env.category_a,
                last_updated=date(2025, 1, 14),
                revision=created.revision,
            )
        )
        session.flush()
        repo.sign_off(created.change_set_id)
        session.commit()
    with _person_session(sessions, env.tenant_a, env.person_a) as session:
        session.execute(text("SET LOCAL TimeZone = 'Pacific/Auckland'"))
        repo = RoadmapChangeSetRepository(session, env.tenant_a, roadmap_id=new_id, kind="retire")
        retired = repo.open(idempotency_key="retire", request_hash=HASH_ONE)
        session.get_one(Roadmap, new_id).retired_at = RETIRED_AT
        session.flush()
        repo.sign_off(retired.change_set_id)
        session.commit()

    content = _roadmap_content(
        short_name="NHS App",
        slug="nhs-app",
        title_en="NHS Wales App",
        title_cy="Ap GIG Cymru",
        family_id=str(env.family_a),
        category_id=str(env.category_a),
        last_updated="2025-01-14",
    )
    for change_set_id, expected in (
        (created.change_set_id, content),
        (retired.change_set_id, {**content, "retired_at": RETIRED_AT_JSON}),
    ):
        snapshot = _snapshot(worker_database, change_set_id)
        assert (
            snapshot.tenant_id,
            snapshot.scope,
            snapshot.scope_id,
            snapshot.schema_version,
            snapshot.lists_revision,
        ) == (env.tenant_a, "roadmap", new_id, 2, 1)
        assert snapshot.content == expected

    # The internal import in tenant B, its lists by key alone.
    with harness.admin_session(worker_database) as session:
        import_id = session.scalars(
            select(ChangeSet.id).where(
                ChangeSet.tenant_id == env.tenant_b, ChangeSet.scope_id == env.roadmap_b
            )
        ).one()
    imported = _snapshot(worker_database, import_id)
    assert (imported.tenant_id, imported.scope_id, imported.lists_revision) == (
        env.tenant_b,
        env.roadmap_b,
        1,
    )
    assert imported.content == _roadmap_content(
        short_name="Theatres",
        slug="theatres",
        title_en="Theatres roadmap",
        family_id=str(env.family_b),
    )


def _item_entry(
    item: RoadmapItem, tag_ids: list[uuid.UUID], organisation_ids: list[uuid.UUID]
) -> dict[str, Any]:
    """An item as a version 2 roadmap snapshot holds it, its links by key and in key order."""
    return {
        "id": str(item.id),
        "placement": item.placement,
        "position": item.position,
        "title_en": item.title_en,
        "title_cy": item.title_cy,
        "description_en": item.description_en,
        "description_cy": item.description_cy,
        "expected_outcome_en": item.expected_outcome_en,
        "expected_outcome_cy": item.expected_outcome_cy,
        "phase_en": item.phase_en,
        "phase_cy": item.phase_cy,
        "details_en": item.details_en,
        "details_cy": item.details_cy,
        "tag_ids": [str(key) for key in sorted(tag_ids)],
        "organisation_ids": [str(key) for key in sorted(organisation_ids)],
    }


def test_a_roadmap_snapshot_holds_its_own_items_in_page_order_naming_links_by_key(
    sessions: sessionmaker[Session],
    snapshots_env: SnapshotsFixture,
    worker_database: str,
) -> None:
    env = snapshots_env
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.tenant_a, "lists-more"):
            tag_a2 = seeding.tag(session, env.tenant_a, "Data sharing").id
            organisation_a2 = seeding.organisation(session, env.tenant_a, "DHCW").id
        roadmap_id = seeding.roadmap(session, env.tenant_a, "nhs-app").id
        other_id = seeding.roadmap(session, env.tenant_a, "portal").id
        tags = [tag_a2, env.tag_a]
        organisations = [organisation_a2, env.organisation_a]
        # Every field an item has, Welsh beside English.
        every_field = {"title_cy": "Hwyrach"} | {
            f"{field}_{language}": field.title() + ("" if language == "en" else " Cymraeg")
            for field in ("description", "expected_outcome", "phase", "details")
            for language in ("en", "cy")
        }
        # Written out of their page's order, each placement's positions too.
        with seeding.roadmap_change_set(session, env.tenant_a, roadmap_id, "items", kind="save"):
            placed = [
                (
                    seeding.roadmap_item(
                        session,
                        env.tenant_a,
                        roadmap_id,
                        placement,
                        position,
                        tag_ids=tag_ids,
                        organisation_ids=organisation_ids,
                        **fields,
                    ),
                    tag_ids,
                    organisation_ids,
                )
                for placement, position, tag_ids, organisation_ids, fields in (
                    ("not-doing", 1, [], [], {}),
                    ("later", 1, tags, organisations, every_field),
                    ("now", 2, [], [], {}),
                    ("delivered-this-year", 3, [], [env.organisation_a], {}),
                    ("now", 1, [tag_a2], [], {}),
                    ("next", 1, [], [], {}),
                    ("recently-delivered", 1, [], [], {}),
                )
            ]
            # The page's order: each placement in turn, by position within it.
            page_order = (6, 4, 2, 5, 1, 3, 0)
            expected = [_item_entry(*placed[index]) for index in page_order]
        # Items linking the same entries on another roadmap of the tenant and on one of
        # another tenant's, which no snapshot of this roadmap may hold.
        with seeding.roadmap_change_set(session, env.tenant_a, other_id, "other", kind="save"):
            other_item = seeding.roadmap_item(
                session,
                env.tenant_a,
                other_id,
                "now",
                1,
                tag_ids=tags,
                organisation_ids=organisations,
            ).id
        with seeding.roadmap_change_set(session, env.tenant_b, env.roadmap_b, "b", kind="save"):
            tenant_b_item = seeding.roadmap_item(
                session,
                env.tenant_b,
                env.roadmap_b,
                "now",
                1,
                tag_ids=[env.tag_b],
                organisation_ids=[env.organisation_b],
            ).id
        session.commit()

    with _person_session(sessions, env.tenant_a, env.person_a) as session:
        repo = RoadmapChangeSetRepository(session, env.tenant_a, roadmap_id=roadmap_id, kind="save")
        saved = repo.open(idempotency_key="save", request_hash=HASH_ONE)
        repo.sign_off(saved.change_set_id)
        session.commit()

    snapshot = _snapshot(worker_database, saved.change_set_id)
    assert (snapshot.scope_id, snapshot.schema_version) == (roadmap_id, 2)
    assert set(snapshot.content) == set(_roadmap_content())
    assert snapshot.content["items"] == expected
    assert [item["placement"] for item in snapshot.content["items"]] == [
        "recently-delivered",
        "now",
        "now",
        "next",
        "later",
        "delivered-this-year",
        "not-doing",
    ]
    held = str(snapshot.content)
    for absent in (other_item, tenant_b_item, env.tag_b, env.organisation_b):
        assert str(absent) not in held
    # The other roadmaps' own snapshots hold their own items alone.
    with harness.admin_session(worker_database) as session:
        other_snapshots = {
            (snapshot.scope_id, tuple(item["id"] for item in snapshot.content["items"]))
            for snapshot in session.scalars(
                select(Snapshot).where(
                    Snapshot.scope_id.in_([other_id, env.roadmap_b]), Snapshot.schema_version == 2
                )
            )
        }
    assert other_snapshots == {
        (other_id, ()),
        (other_id, (str(other_item),)),
        (env.roadmap_b, ()),
        (env.roadmap_b, (str(tenant_b_item),)),
    }


def test_a_roadmap_sign_off_needs_its_tenant_s_lists_scope(
    snapshots_env: SnapshotsFixture, worker_admin: psycopg.Connection
) -> None:
    # A tenant without its lists scope's row, as no seeded tenant is: raw SQL on a
    # transaction the test rolls back.
    new_id = uuid.uuid7()
    with worker_admin.transaction(force_rollback=True):
        worker_admin.execute(
            b"DELETE FROM public.tenant_scopes WHERE tenant_id = %s AND scope = 'lists'",
            (snapshots_env.tenant_a,),
        )
        [(change_set_id,)] = worker_admin.execute(
            OPEN_ROADMAP_INTERNAL, (snapshots_env.tenant_a, new_id, "no-lists", HASH_ONE)
        ).fetchall()
        worker_admin.execute(
            b"INSERT INTO public.roadmaps (id, tenant_id, short_name, slug, title_en, revision)"
            b" VALUES (%s, %s, 'New', 'new', 'New roadmap', 1)",
            (new_id, snapshots_env.tenant_a),
        )
        with pytest.raises(psycopg.errors.NoDataFound) as missing:
            worker_admin.execute(SIGN_OFF_ROADMAP_INTERNAL, (snapshots_env.tenant_a, change_set_id))
    assert missing.value.diag.message_primary == "lists scope lock row not found"


def test_the_app_reads_its_tenant_s_snapshots_and_nobody_rewrites_one(
    sessions: sessionmaker[Session],
    snapshots_env: SnapshotsFixture,
    worker_admin: psycopg.Connection,
) -> None:
    env = snapshots_env
    with sessions(info=session_info(person_id=env.person_a)) as session:
        assert list(session.scalars(select(Snapshot))) == []
    with _person_session(sessions, env.tenant_a, env.person_a) as session:
        assert {snapshot.scope for snapshot in session.scalars(select(Snapshot))} == {"lists"}
        assert all(
            snapshot.tenant_id == env.tenant_a for snapshot in session.scalars(select(Snapshot))
        )
    with _person_session(sessions, env.tenant_b, env.person_a) as session:
        assert {snapshot.scope for snapshot in session.scalars(select(Snapshot))} == {
            "lists",
            "roadmap",
        }
        # Its only privilege is `SELECT` (`test_schema_and_privileges.py`).

    # Even the superuser: raw SQL on transactions the test rolls back.
    for statement in (
        b"UPDATE public.snapshots SET content = '{}'",
        b"DELETE FROM public.snapshots",
        # With the publications that pin them, which a plain TRUNCATE refuses first.
        b"TRUNCATE public.snapshots CASCADE",
    ):
        with (
            worker_admin.transaction(force_rollback=True),
            pytest.raises(psycopg.errors.RaiseException) as immutable,
        ):
            worker_admin.execute(statement)
        assert immutable.value.diag.message_primary == "history and audit records are immutable"
