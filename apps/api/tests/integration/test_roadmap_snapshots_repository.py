"""STY-223 S2/S5 (`STY-184` D4, D5, D7, D8, D9, D10): `RoadmapSnapshotsRepository`.

Over real PostgreSQL 18 as `roadmaps_app`: pages stored snapshots in save-revision order
(`published_only=False`, walking `uq_change_sets_roadmap_revision`, unfiltered by
`schema_version`) or distinct published versions by latest publish change-set revision
(`published_only=True`, deduplicating per snapshot before applying the cursor so a
republished version never recurs on a later page), preserving `last_published_at` across
unpublishing, attributing authors via `LEFT OUTER JOIN people` without ever touching
`identities` or dropping an unseen person's snapshot, and enforcing tenant isolation and
forced RLS fail-closed reads.
"""

import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import Connection, Engine, event, select, text
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import ShippedRoleKey
from roadmaps_api.database import session_info
from roadmaps_api.models import ChangeSet, Roadmap, Snapshot
from roadmaps_api.repositories.roadmap_snapshots import (
    ReadSnapshot,
    ReadStoredSnapshot,
    RoadmapSnapshotsRepository,
    SnapshotAuthor,
)
from roadmaps_api.repositories.snapshot_lists import SnapshotListsRepository
from tests import harness, seeding
from tests.seeding import SEED_TIME, TEST_SEED
from tests.support import statements_run
from tools.seed.factories import (
    ChangeSetRequest,
    RoadmapInput,
    create_roadmap,
    person_roadmap_change_set,
)


@dataclass(frozen=True)
class HistoryFixture:
    tenant_a: uuid.UUID
    tenant_b: uuid.UUID
    caller: uuid.UUID
    roadmap_a: uuid.UUID
    never_published: uuid.UUID
    roadmap_b: uuid.UUID
    expected_all: tuple[ReadSnapshot, ...]
    expected_published_order: tuple[uuid.UUID, ...]
    publish_revisions: dict[uuid.UUID, int]


def _seed_authors_and_history(worker_database: str) -> HistoryFixture:
    with harness.admin_session(worker_database) as session:
        tenant_a = seeding.tenant(session, "alpha").id
        tenant_b = seeding.tenant(session, "beta").id
        caller = seeding.person(session, "Caller Lead")[0].id
        former_lead = seeding.person(session, "Former Lead")[0].id
        outsider = seeding.person(session, "Tenant B Only Person")[0].id

        with seeding.access_change_set(session, tenant_a, "members-a"):
            roles_a = seeding.shipped_roles(session, tenant_a)
            seeding.membership(session, tenant_a, caller, roles_a[ShippedRoleKey.PRODUCT_LEAD].id)
            seeding.membership(
                session,
                tenant_a,
                former_lead,
                roles_a[ShippedRoleKey.PRODUCT_LEAD].id,
                ended_at=SEED_TIME + timedelta(hours=1),
            )
        with seeding.access_change_set(session, tenant_b, "members-b"):
            roles_b = seeding.shipped_roles(session, tenant_b)
            seeding.membership(session, tenant_b, outsider, roles_b[ShippedRoleKey.ADMIN].id)

        # Rev 1: created by an active person (`create`) with a note.
        roadmap_a = uuid.uuid7()
        with person_roadmap_change_set(
            session,
            tenant_a,
            caller,
            roadmap_a,
            ChangeSetRequest.seeded(TEST_SEED, "create-a", note="Initial creation"),
            kind="create",
        ):
            create_roadmap(
                session,
                RoadmapInput(
                    tenant_id=tenant_a,
                    roadmap_id=roadmap_a,
                    short_name="Alpha",
                    slug="alpha",
                    title_en="Alpha roadmap",
                    created_at=SEED_TIME,
                ),
            )
        s1 = seeding.snapshot_at(session, roadmap_a, 1)

        # Rev 2: publish S1 (no snapshot).
        pub1_at = SEED_TIME + timedelta(days=1)
        seeding.publish_snapshot(session, tenant_a, roadmap_a, s1, "pub-1", published_at=pub1_at)

        # Rev 3: save by former (ended) tenant member — `people` RLS still admits them.
        with person_roadmap_change_set(
            session,
            tenant_a,
            former_lead,
            roadmap_a,
            ChangeSetRequest.seeded(TEST_SEED, "save-former", note="Former member edit"),
            kind="save",
        ):
            session.get_one(Roadmap, roadmap_a).title_en = "Former edit"
            session.flush()
        s2 = seeding.snapshot_at(session, roadmap_a, 3)

        # Rev 4: save by a person with NO membership in tenant_a — unseen under `people` RLS.
        s3, rev3 = seeding.save_as(
            session,
            tenant_a,
            roadmap_a,
            "save-unseen-person",
            actor_kind="person",
            actor_person_id=outsider,
            note=None,
        )
        assert rev3 == 4

        # Rev 5: save by a `platform_job` actor with non-blank `actor_ref`.
        s4, rev4 = seeding.save_as(
            session,
            tenant_a,
            roadmap_a,
            "save-job",
            actor_kind="platform_job",
            actor_ref="platform-exec-secret-99",
            note="Backfill note",
        )
        assert rev4 == 5

        # Rev 6: publish S4 (no snapshot).
        pub2_at = SEED_TIME + timedelta(days=2)
        seeding.publish_snapshot(session, tenant_a, roadmap_a, s4, "pub-2", published_at=pub2_at)

        # Rev 7: save by a `system` actor.
        with seeding.roadmap_change_set(
            session, tenant_a, roadmap_a, "save-system", kind="save", note="System save"
        ):
            session.get_one(Roadmap, roadmap_a).title_en = "System edit"
            session.flush()
        s5 = seeding.snapshot_at(session, roadmap_a, 7)

        # Rev 8: republish S1 (moving S1 ahead of S4 in published-only order!).
        pub3_at = SEED_TIME + timedelta(days=3)
        seeding.publish_snapshot(session, tenant_a, roadmap_a, s1, "pub-3", published_at=pub3_at)

        # Never-published roadmap in tenant A, and another tenant's published roadmap.
        never_published = seeding.roadmap(session, tenant_a, "draft-only").id
        roadmap_b = seeding.roadmap(session, tenant_b, "beta-rm", published=True).id

        expected_all = (
            ReadSnapshot(
                id=s5,
                revision=7,
                kind="save",
                created_at=seeding.snapshot_created_at(session, s5),
                author=SnapshotAuthor(kind="system", display_name=None),
                note="System save",
                last_published_at=None,
            ),
            ReadSnapshot(
                id=s4,
                revision=5,
                kind="save",
                created_at=seeding.snapshot_created_at(session, s4),
                author=SnapshotAuthor(kind="platform_job", display_name=None),
                note="Backfill note",
                last_published_at=pub2_at,
            ),
            ReadSnapshot(
                id=s3,
                revision=4,
                kind="save",
                created_at=seeding.snapshot_created_at(session, s3),
                author=SnapshotAuthor(kind="person", display_name=None),
                note=None,
                last_published_at=None,
            ),
            ReadSnapshot(
                id=s2,
                revision=3,
                kind="save",
                created_at=seeding.snapshot_created_at(session, s2),
                author=SnapshotAuthor(kind="person", display_name="Former Lead"),
                note="Former member edit",
                last_published_at=None,
            ),
            ReadSnapshot(
                id=s1,
                revision=1,
                kind="create",
                created_at=seeding.snapshot_created_at(session, s1),
                author=SnapshotAuthor(kind="person", display_name="Caller Lead"),
                note="Initial creation",
                last_published_at=pub3_at,
            ),
        )
        session.commit()

    return HistoryFixture(
        tenant_a=tenant_a,
        tenant_b=tenant_b,
        caller=caller,
        roadmap_a=roadmap_a,
        never_published=never_published,
        roadmap_b=roadmap_b,
        expected_all=expected_all,
        expected_published_order=(s1, s4),
        publish_revisions={s1: 8, s4: 6},
    )


def test_list_all_snapshots_returns_metadata_authors_and_walks_revision_index(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    engine: Engine,
    sessions: sessionmaker[Session],
    worker_database: str,
) -> None:
    """STY-223 S2 (`STY-184` D4, D5, D7, D8): newest revision first, all author kinds, indexed."""
    env = _seed_authors_and_history(worker_database)
    captured: list[tuple[str, Mapping[str, Any]]] = []

    def capture(
        _connection: Connection,
        _cursor: object,
        statement: str,
        parameters: object,
        _context: object,
        _executemany: bool,  # noqa: FBT001 - SQLAlchemy event signature
    ) -> None:
        if "FROM change_sets" in statement and isinstance(parameters, Mapping):
            captured.append((statement, parameters))

    with (
        sessions(info=session_info(tenant_id=env.tenant_a, person_id=env.caller)) as session,
        statements_run(engine) as statements,
    ):
        repo = RoadmapSnapshotsRepository(session, env.tenant_a)
        event.listen(engine, "before_cursor_execute", capture)
        try:
            full = repo.list_snapshots(env.roadmap_a, limit=50)
        finally:
            event.remove(engine, "before_cursor_execute", capture)
        # Exact boundary: 5 rows with limit=5 returns next_before_revision=None.
        exact = repo.list_snapshots(env.roadmap_a, limit=5)
        # Keyset pagination in pages of 2.
        page_1 = repo.list_snapshots(env.roadmap_a, limit=2)
        assert page_1.next_before_revision == 5
        page_2 = repo.list_snapshots(
            env.roadmap_a, limit=2, before_revision=page_1.next_before_revision
        )
        assert page_2.next_before_revision == 3
        page_3 = repo.list_snapshots(
            env.roadmap_a, limit=2, before_revision=page_2.next_before_revision
        )
        assert page_3.next_before_revision is None
        before_first_rev = repo.list_snapshots(env.roadmap_a, limit=10, before_revision=1)

        # Prove the exact query walks `uq_change_sets_roadmap_revision` backwards (seqscan
        # disabled because tiny test tables fit in one heap page).
        assert len(captured) == 1
        explain_sql, explain_params = captured[0]
        session.execute(text("SET LOCAL enable_seqscan = off"))
        plan = "\n".join(
            session.connection()
            .exec_driver_sql(f"EXPLAIN {explain_sql}", explain_params)
            .scalars()
            .all()
        )

    assert full.snapshots == env.expected_all
    assert full.next_before_revision is None
    assert exact.snapshots == env.expected_all
    assert exact.next_before_revision is None
    assert (*page_1.snapshots, *page_2.snapshots, *page_3.snapshots) == env.expected_all
    assert before_first_rev.snapshots == ()
    assert before_first_rev.next_before_revision is None
    # Never reads `identities` (emails) and never filters by `schema_version` (`STY-184` D7).
    assert not [stmt for stmt in statements if "identities" in stmt]
    assert not [stmt for stmt in statements if "schema_version" in stmt]
    assert "uq_change_sets_roadmap_revision" in plan


@dataclass(frozen=True)
class PublishedOrderSeed:
    tenant: uuid.UUID
    caller: uuid.UUID
    roadmap_id: uuid.UUID
    never_published_id: uuid.UUID
    expected_desc: tuple[tuple[uuid.UUID, int, datetime, int], ...]
    never_published_snapshots: frozenset[uuid.UUID]


def _seed_published_history(worker_database: str) -> PublishedOrderSeed:
    """Seeds 12 published versions + interim saves, republishing November (S1) after S12."""
    with harness.admin_session(worker_database) as session:
        tenant = seeding.tenant(session, "alpha").id
        caller = seeding.person(session, "Lead")[0].id
        with seeding.access_change_set(session, tenant, "members"):
            roles = seeding.shipped_roles(session, tenant)
            seeding.membership(session, tenant, caller, roles[ShippedRoleKey.PRODUCT_LEAD].id)

        roadmap_id = seeding.roadmap(session, tenant, "history").id
        never_published_id = seeding.roadmap(session, tenant, "never-published").id
        published_snapshots: list[tuple[uuid.UUID, int, datetime, int]] = []
        never_published_snapshots: set[uuid.UUID] = set()

        s1 = seeding.snapshot_at(session, roadmap_id, 1)
        seeding.publish_snapshot(
            session, tenant, roadmap_id, s1, "pub-nov-1", published_at=SEED_TIME + timedelta(days=1)
        )
        for idx in range(2, 13):
            if idx % 2 == 0:
                interim_id, _ = seeding.save(session, tenant, roadmap_id, f"interim-{idx}")
                never_published_snapshots.add(interim_id)
            snap_id, snap_rev = seeding.save(session, tenant, roadmap_id, f"pub-snap-{idx}")
            at = SEED_TIME + timedelta(days=idx)
            pub = seeding.publish_snapshot(
                session, tenant, roadmap_id, snap_id, f"pub-{idx}", published_at=at
            )
            pub_rev = session.scalars(
                select(ChangeSet.revision).where(ChangeSet.id == pub.published_by_change_set_id)
            ).one()
            published_snapshots.append((snap_id, snap_rev, at, pub_rev))

        nov_repub_at = SEED_TIME + timedelta(days=30)
        nov_repub = seeding.publish_snapshot(
            session, tenant, roadmap_id, s1, "pub-nov-again", published_at=nov_repub_at
        )
        nov_repub_rev = session.scalars(
            select(ChangeSet.revision).where(ChangeSet.id == nov_repub.published_by_change_set_id)
        ).one()
        published_snapshots.append((s1, 1, nov_repub_at, nov_repub_rev))
        session.commit()

    return PublishedOrderSeed(
        tenant=tenant,
        caller=caller,
        roadmap_id=roadmap_id,
        never_published_id=never_published_id,
        expected_desc=tuple(reversed(published_snapshots)),
        never_published_snapshots=frozenset(never_published_snapshots),
    )


def test_list_published_only_deduplicates_before_cursor_and_survives_unpublish(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    sessions: sessionmaker[Session],
    worker_database: str,
) -> None:
    """STY-223 S5 (`STY-184` D9, D10): >10 published versions, republish, cursor, unpublish."""
    seeded = _seed_published_history(worker_database)
    expected_desc = seeded.expected_desc
    assert len(expected_desc) == 12

    with sessions(info=session_info(tenant_id=seeded.tenant, person_id=seeded.caller)) as session:
        repo = RoadmapSnapshotsRepository(session, seeded.tenant)

        empty = repo.list_snapshots(seeded.never_published_id, limit=10, published_only=True)
        assert (empty.snapshots, empty.next_before_revision) == ((), None)

        page_1 = repo.list_snapshots(seeded.roadmap_id, limit=10, published_only=True)
        assert len(page_1.snapshots) == 10
        assert [s.id for s in page_1.snapshots] == [e[0] for e in expected_desc[:10]]
        assert [s.revision for s in page_1.snapshots] == [e[1] for e in expected_desc[:10]]
        assert [s.last_published_at for s in page_1.snapshots] == [e[2] for e in expected_desc[:10]]
        tenth_snap_rev, tenth_pub_rev = expected_desc[9][1], expected_desc[9][3]
        assert tenth_pub_rev != tenth_snap_rev
        assert page_1.next_before_revision == tenth_pub_rev

        page_2 = repo.list_snapshots(
            seeded.roadmap_id,
            limit=10,
            before_revision=page_1.next_before_revision,
            published_only=True,
        )
        assert len(page_2.snapshots) == 2
        assert page_2.next_before_revision is None
        assert [s.id for s in page_2.snapshots] == [e[0] for e in expected_desc[10:]]
        assert [s.revision for s in page_2.snapshots] == [e[1] for e in expected_desc[10:]]
        assert [s.last_published_at for s in page_2.snapshots] == [e[2] for e in expected_desc[10:]]

        all_published_ids = [s.id for s in (*page_1.snapshots, *page_2.snapshots)]
        assert len(all_published_ids) == len(set(all_published_ids)) == 12
        assert set(all_published_ids).isdisjoint(seeded.never_published_snapshots)

        all_mode = repo.list_snapshots(seeded.roadmap_id, limit=100, published_only=False)
        by_id = {s.id: s for s in all_mode.snapshots}
        for published_item in (*page_1.snapshots, *page_2.snapshots):
            assert by_id[published_item.id] == published_item
        for interim_id in seeded.never_published_snapshots:
            assert by_id[interim_id].last_published_at is None

    with harness.admin_session(worker_database) as session:
        seeding.unpublish(
            session,
            seeded.tenant,
            seeded.roadmap_id,
            "unpublish-all",
            ended_at=SEED_TIME + timedelta(days=31),
        )
        session.commit()

    with sessions(info=session_info(tenant_id=seeded.tenant, person_id=seeded.caller)) as session:
        repo = RoadmapSnapshotsRepository(session, seeded.tenant)
        after_unpub_1 = repo.list_snapshots(seeded.roadmap_id, limit=10, published_only=True)
        after_unpub_2 = repo.list_snapshots(
            seeded.roadmap_id,
            limit=10,
            before_revision=after_unpub_1.next_before_revision,
            published_only=True,
        )
        assert (after_unpub_1, after_unpub_2) == (page_1, page_2)


def test_repository_enforces_tenant_isolation_and_fails_closed_without_rls_tenant(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    sessions: sessionmaker[Session],
    worker_database: str,
) -> None:
    """Another tenant's roadmap and an unset `app.tenant_id` session return empty pages."""
    env = _seed_authors_and_history(worker_database)

    with sessions(info=session_info(tenant_id=env.tenant_a, person_id=env.caller)) as session:
        repo = RoadmapSnapshotsRepository(session, env.tenant_a)
        for published_only in (False, True):
            cross = repo.list_snapshots(env.roadmap_b, limit=50, published_only=published_only)
            assert (cross.snapshots, cross.next_before_revision) == ((), None)

    with sessions(info=session_info(person_id=env.caller)) as session:
        repo = RoadmapSnapshotsRepository(session, env.tenant_a)
        for published_only in (False, True):
            unset = repo.list_snapshots(env.roadmap_a, limit=50, published_only=published_only)
            assert (unset.snapshots, unset.next_before_revision) == ((), None)


def test_get_snapshot_returns_matching_metadata_and_refuses_foreign_or_lists_snapshots(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    engine: Engine,
    sessions: sessionmaker[Session],
    worker_database: str,
) -> None:
    """STY-184 S3/S5: `get_snapshot` agrees with `list_snapshots`, keeps non-v2, isolates scope."""
    env = _seed_authors_and_history(worker_database)
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.tenant_a, "lists-a"):
            seeding.family(session, env.tenant_a, "Alpha Family")
        lists_snapshot_id = session.scalars(
            select(Snapshot.id).where(Snapshot.tenant_id == env.tenant_a, Snapshot.scope == "lists")
        ).one()
        other_roadmap_snapshot = seeding.snapshot_at(session, env.never_published, 1)
        other_tenant_snapshot = seeding.snapshot_at(session, env.roadmap_b, 1)
        session.commit()

    with (
        sessions(info=session_info(tenant_id=env.tenant_a, person_id=env.caller)) as session,
        statements_run(engine) as statements,
    ):
        repo = RoadmapSnapshotsRepository(session, env.tenant_a)
        for expected in env.expected_all:
            stored = repo.get_snapshot(env.roadmap_a, expected.id)
            assert isinstance(stored, ReadStoredSnapshot)
            assert stored.snapshot == expected
            assert (stored.tenant_id, stored.roadmap_id, stored.schema_version) == (
                env.tenant_a,
                env.roadmap_a,
                2,
            )
            assert stored.content["short_name"] == "Alpha"
            assert stored.content["items"] == []

        # Unknown, another roadmap's, another tenant's, and a `'lists'` snapshot all return None.
        for rejected in (
            uuid.uuid7(),
            other_roadmap_snapshot,
            other_tenant_snapshot,
            lists_snapshot_id,
        ):
            assert repo.get_snapshot(env.roadmap_a, rejected) is None
        assert repo.get_snapshot(env.roadmap_b, other_tenant_snapshot) is None

    assert not [stmt for stmt in statements if "identities" in stmt]

    # Unpublishing preserves `last_published_at` on `get_snapshot` (S5 agreement).
    with harness.admin_session(worker_database) as session:
        seeding.unpublish(
            session,
            env.tenant_a,
            env.roadmap_a,
            "unpub-single",
            ended_at=SEED_TIME + timedelta(days=4),
        )
        session.commit()

    # Non-v2 `schema_version` stays visible to the repo so the service answers `409`, not `404`.
    s1 = env.expected_all[-1]
    with harness.admin(worker_database) as connection:
        connection.execute("SET session_replication_role = replica")
        connection.execute("UPDATE public.snapshots SET schema_version = 1 WHERE id = %s", (s1.id,))

    with sessions(info=session_info(tenant_id=env.tenant_a, person_id=env.caller)) as session:
        stored_s1 = RoadmapSnapshotsRepository(session, env.tenant_a).get_snapshot(
            env.roadmap_a, s1.id
        )
        assert stored_s1 is not None
        assert stored_s1.snapshot == s1
        assert stored_s1.schema_version == 1

    # Unset `app.tenant_id` fails closed under forced RLS.
    with sessions(info=session_info(person_id=env.caller)) as session:
        assert (
            RoadmapSnapshotsRepository(session, env.tenant_a).get_snapshot(env.roadmap_a, s1.id)
            is None
        )


def test_snapshot_lists_repository_resolves_active_and_retired_entries_in_public_order(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    engine: Engine,
    sessions: sessionmaker[Session],
    worker_database: str,
) -> None:
    """STY-184 D6: shared list-by-ID lookup includes retired rows, isolates tenants and orders."""
    with harness.admin_session(worker_database) as session:
        tenant_a = seeding.tenant(session, "alpha").id
        tenant_b = seeding.tenant(session, "beta").id
        caller = seeding.person(session, "Member")[0].id
        with seeding.access_change_set(session, tenant_a, "members-a"):
            roles = seeding.shipped_roles(session, tenant_a)
            seeding.membership(session, tenant_a, caller, roles[ShippedRoleKey.VIEWER].id)
        with seeding.lists_change_set(session, tenant_a, "lists-a"):
            fam_active_id = seeding.family(session, tenant_a, "Active Family").id
            fam_retired = seeding.family(session, tenant_a, "Retired Family")
            fam_retired.retired_at = SEED_TIME
            fam_retired_id = fam_retired.id
            cat_active_id = seeding.category(session, tenant_a, "Active Cat", position=1).id
            cat_retired = seeding.category(session, tenant_a, "Retired Cat", position=2)
            cat_retired.retired_at = SEED_TIME
            cat_retired_id = cat_retired.id
            tag_ids_a = {
                name: seeding.tag(
                    session,
                    tenant_a,
                    name,
                    retired_at=SEED_TIME if name == "Legacy" else None,
                ).id
                for name in ("zeta", "Éclair", "Ehealth", "e-health", "Alpha", "Legacy")
            }
            org_ids_a = {
                code: seeding.organisation(
                    session,
                    tenant_a,
                    code,
                    national=code == "z9",
                    retired_at=SEED_TIME if code == "old" else None,
                ).id
                for code in ("b2", "B1", "a3", "z9", "old")
            }
            session.flush()
        with seeding.lists_change_set(session, tenant_b, "lists-b"):
            fam_b_id = seeding.family(session, tenant_b, "Beta Family").id
            cat_b_id = seeding.category(session, tenant_b, "Beta Cat").id
            tag_b_id = seeding.tag(session, tenant_b, "Beta Tag").id
            org_b_id = seeding.organisation(session, tenant_b, "b9").id
        session.commit()

    with sessions(info=session_info(tenant_id=tenant_a, person_id=caller)) as session:
        repo = SnapshotListsRepository(session, tenant_a)
        with statements_run(engine) as empty_stmts:
            assert (
                repo.families(()),
                repo.categories(()),
                repo.tags(()),
                repo.organisations(()),
            ) == ((), (), (), ())
        assert empty_stmts == []

        family_ids = {f.id for f in repo.families({fam_active_id, fam_retired_id, fam_b_id})}
        category_ids = {c.id for c in repo.categories({cat_active_id, cat_retired_id, cat_b_id})}
        tag_names = [t.name_en for t in repo.tags({*tag_ids_a.values(), tag_b_id})]
        org_codes = [o.code for o in repo.organisations({*org_ids_a.values(), org_b_id})]

    assert family_ids == {fam_active_id, fam_retired_id}
    assert category_ids == {cat_active_id, cat_retired_id}
    assert tag_names == ["Alpha", "e-health", "Ehealth", "Legacy", "zeta", "Éclair"]
    assert org_codes == ["z9", "B1", "a3", "b2", "old"]

    # Unset `app.tenant_id` fails closed under forced RLS.
    with sessions(info=session_info(person_id=caller)) as session:
        repo = SnapshotListsRepository(session, tenant_a)
        assert list(repo.families({fam_active_id})) == []
        assert list(repo.categories({cat_active_id})) == []
        assert list(repo.tags({tag_ids_a["Alpha"]})) == []
        assert list(repo.organisations({org_ids_a["z9"]})) == []
