"""STY-116 S1-S2, STY-127 S2: roadmaps, their row-level security and `'roadmap'` change sets.

Proves against real PostgreSQL 18, as `roadmaps_app` unless a case needs the superuser,
that a roadmap's slug stays reserved within its tenant, its family and category belong
to its tenant, tenants are isolated, the app cannot delete a roadmap, rewrite its keys or
forge its revision, and every roadmap write needs an open, unsigned-off `'roadmap'`
change set on that roadmap, signed off before commit, with allow-listed change summaries
and idempotent replays; and that a `'create'` or `'import'` opens only on a new roadmap and
a `'save'` or `'retire'` only on an existing one, after any replay is answered.
"""

import hashlib
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime

import psycopg
import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import DataError, IntegrityError, ProgrammingError
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.database import session_info
from roadmaps_api.models import ChangeSet, Roadmap
from roadmaps_api.repositories.change_set import (
    ListsChangeSetRepository,
    PersonRoadmapChangeKind,
    RoadmapChangeSetRepository,
)
from tests import harness, seeding

HASH_ONE = hashlib.sha256(b"roadmap-payload-1").digest()
HASH_TWO = hashlib.sha256(b"roadmap-payload-2").digest()
ROADMAP_SUMMARY_FIELDS = {
    "short_name",
    "slug",
    "title_en",
    "title_cy",
    "family_id",
    "category_id",
    "status_label_en",
    "status_label_cy",
    "product_lead",
    "last_updated",
    "vision_en",
    "vision_cy",
    "service_description_en",
    "service_description_cy",
    "retired_at",
}
# Tenant, roadmap, kind, idempotency key and request hash, as a `'system'` actor.
_OPEN_ROADMAP_INTERNAL_CALL = (
    "public.open_roadmap_change_set_internal("
    " %s, %s, %s, 'system', NULL, 'test', %s, %s, NULL, NULL)"
)
OPEN_ROADMAP_INTERNAL = f"SELECT change_set_id FROM {_OPEN_ROADMAP_INTERNAL_CALL}"  # noqa: S608 - fixed test constant
OPEN_ROADMAP_INTERNAL_RESULT = (
    f"SELECT change_set_id, revision, is_replay FROM {_OPEN_ROADMAP_INTERNAL_CALL}"  # noqa: S608 - fixed test constant
)
SIGN_OFF_ROADMAP_INTERNAL = b"SELECT public.sign_off_roadmap_change_set_internal(%s, %s)"
INSERT_ROADMAP = (
    "INSERT INTO public.roadmaps (id, tenant_id, short_name, slug, title_en, revision)"
    " VALUES (:id, :tenant_id, 'New', :slug, 'New roadmap', :revision)"
)


@dataclass(frozen=True)
class RoadmapsFixture:
    tenant_a: uuid.UUID
    tenant_b: uuid.UUID
    person_a1: uuid.UUID
    person_a2: uuid.UUID
    family_a: uuid.UUID
    category_a: uuid.UUID
    family_b: uuid.UUID
    category_b: uuid.UUID
    roadmap_a: uuid.UUID
    roadmap_a2: uuid.UUID
    roadmap_b: uuid.UUID


@pytest.fixture
def roadmaps_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> RoadmapsFixture:
    with harness.admin_session(worker_database) as session:
        tenant_a = seeding.tenant(session, "alpha").id
        tenant_b = seeding.tenant(session, "beta").id
        person_a1 = seeding.person(session, "Alice")[0].id
        person_a2 = seeding.person(session, "Aled")[0].id
        with seeding.lists_change_set(session, tenant_a, "lists-a"):
            family_a = seeding.family(session, tenant_a, "Single Record").id
            category_a = seeding.category(session, tenant_a, "GP & Community Services").id
        with seeding.lists_change_set(session, tenant_b, "lists-b"):
            family_b = seeding.family(session, tenant_b, "Single Record").id
            category_b = seeding.category(session, tenant_b, "GP & Community Services").id
        roadmap_a = seeding.roadmap(
            session, tenant_a, "nhs-app", family_id=family_a, category_id=category_a
        ).id
        roadmap_a2 = seeding.roadmap(session, tenant_a, "welsh-portal").id
        # The same slug in another tenant: slugs are reserved within a tenant only.
        roadmap_b = seeding.roadmap(session, tenant_b, "nhs-app", family_id=family_b).id
        session.commit()
    return RoadmapsFixture(
        tenant_a=tenant_a,
        tenant_b=tenant_b,
        person_a1=person_a1,
        person_a2=person_a2,
        family_a=family_a,
        category_a=category_a,
        family_b=family_b,
        category_b=category_b,
        roadmap_a=roadmap_a,
        roadmap_a2=roadmap_a2,
        roadmap_b=roadmap_b,
    )


def _person_session(
    sessions: sessionmaker[Session], tenant_id: uuid.UUID, person_id: uuid.UUID
) -> Session:
    return sessions(info=session_info(tenant_id=tenant_id, person_id=person_id))


def _repo(
    session: Session,
    env: RoadmapsFixture,
    roadmap_id: uuid.UUID,
    kind: PersonRoadmapChangeKind = "save",
) -> RoadmapChangeSetRepository:
    return RoadmapChangeSetRepository(session, env.tenant_a, roadmap_id=roadmap_id, kind=kind)


def _refusal(exc_info: pytest.ExceptionInfo[ProgrammingError]) -> str | None:
    orig = exc_info.value.orig
    assert isinstance(orig, psycopg.errors.RaiseException)
    return orig.diag.message_primary


def test_roadmaps_table_holds_the_story_s_columns_and_no_colour(
    worker_admin: psycopg.Connection,
) -> None:
    # Catalog probe: colour lives on families only (D3); published is interim (D2), frozen
    # until CHO-074 drops it (STY-140 S3).
    columns = set(
        worker_admin.execute(
            "SELECT column_name, data_type, is_nullable FROM information_schema.columns"
            " WHERE table_schema = 'public' AND table_name = 'roadmaps'"
        ).fetchall()
    )
    assert columns == {
        ("id", "uuid", "NO"),
        ("tenant_id", "uuid", "NO"),
        ("short_name", "text", "NO"),
        ("slug", "text", "NO"),
        ("title_en", "text", "NO"),
        ("title_cy", "text", "YES"),
        ("published", "boolean", "NO"),
        ("family_id", "uuid", "YES"),
        ("category_id", "uuid", "YES"),
        ("status_label_en", "text", "YES"),
        ("status_label_cy", "text", "YES"),
        ("product_lead", "text", "YES"),
        ("last_updated", "date", "YES"),
        ("vision_en", "text", "YES"),
        ("vision_cy", "text", "YES"),
        ("service_description_en", "text", "YES"),
        ("service_description_cy", "text", "YES"),
        ("revision", "bigint", "NO"),
        ("retired_at", "timestamp with time zone", "YES"),
        ("created_at", "timestamp with time zone", "NO"),
        ("updated_at", "timestamp with time zone", "NO"),
    }


def test_slugs_stay_reserved_and_lists_belong_to_the_roadmap_s_tenant(
    roadmaps_env: RoadmapsFixture, worker_admin: psycopg.Connection
) -> None:
    # Raw SQL, each in a transaction rolled back under a roadmap change set opened on it:
    # the refused statement is the write under test. A retired roadmap keeps its slug.
    new_id = uuid.uuid7()
    with worker_admin.transaction(force_rollback=True):
        [(retire_id,)] = worker_admin.execute(
            OPEN_ROADMAP_INTERNAL.encode(),
            (roadmaps_env.tenant_a, roadmaps_env.roadmap_a, "retire", "retire", HASH_ONE),
        ).fetchall()
        worker_admin.execute(
            b"UPDATE public.roadmaps SET retired_at = now() WHERE id = %s",
            (roadmaps_env.roadmap_a,),
        )
        worker_admin.execute(SIGN_OFF_ROADMAP_INTERNAL, (roadmaps_env.tenant_a, retire_id))
        worker_admin.execute(
            OPEN_ROADMAP_INTERNAL.encode(),
            (roadmaps_env.tenant_a, new_id, "import", "reuse", HASH_ONE),
        )
        with pytest.raises(psycopg.errors.UniqueViolation) as slug_exc:
            worker_admin.execute(
                b"INSERT INTO public.roadmaps (id, tenant_id, short_name, slug, title_en, revision)"
                b" VALUES (%s, %s, 'Again', 'nhs-app', 'Again', 1)",
                (new_id, roadmaps_env.tenant_a),
            )
    assert slug_exc.value.diag.constraint_name == "uq_roadmaps_tenant_id_slug"

    # Another tenant's family or category is refused by the composite foreign keys.
    for column, list_id, constraint in (
        ("family_id", roadmaps_env.family_b, "fk_roadmaps_tenant_id_family_id_families"),
        ("category_id", roadmaps_env.category_b, "fk_roadmaps_tenant_id_category_id_categories"),
    ):
        with worker_admin.transaction(force_rollback=True):
            worker_admin.execute(
                OPEN_ROADMAP_INTERNAL.encode(),
                (roadmaps_env.tenant_a, roadmaps_env.roadmap_a2, "save", column, HASH_ONE),
            )
            with pytest.raises(psycopg.errors.ForeignKeyViolation) as fk_exc:
                worker_admin.execute(
                    f"UPDATE public.roadmaps SET {column} = %s WHERE id = %s".encode(),  # noqa: S608 - fixed column names
                    (list_id, roadmaps_env.roadmap_a2),
                )
        assert fk_exc.value.diag.constraint_name == constraint


def test_open_write_sign_off_moves_the_roadmap_s_revision_and_records_summaries(
    sessions: sessionmaker[Session], roadmaps_env: RoadmapsFixture
) -> None:
    batch_ref = uuid.uuid4()
    new_id = uuid.uuid7()

    # A new roadmap: base revision 0, inserted at revision 1.
    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        repo = _repo(session, roadmaps_env, new_id, "create")
        created = repo.open(
            idempotency_key="create", request_hash=HASH_ONE, note="New roadmap", batch_ref=batch_ref
        )
        assert (created.revision, created.is_replay) == (1, False)
        session.add(
            Roadmap(
                id=new_id,
                tenant_id=roadmaps_env.tenant_a,
                short_name="Choose Pharmacy",
                slug="choose-pharmacy",
                title_en="Choose Pharmacy roadmap",
                title_cy="Map ffordd Dewis Fferyllfa",
                family_id=roadmaps_env.family_a,
                last_updated=date(2026, 11, 1),
                revision=created.revision,
            )
        )
        session.flush()
        repo.sign_off(created.change_set_id)
        session.commit()

    # An existing roadmap: its row is locked and its revision moved on by the routine.
    retired_at = datetime.now(UTC)
    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a2) as session:
        repo = _repo(session, roadmaps_env, new_id, "retire")
        retired = repo.open(idempotency_key="retire", request_hash=HASH_ONE)
        assert (retired.revision, retired.is_replay) == (2, False)
        roadmap = session.get_one(Roadmap, new_id)
        assert roadmap.revision == 2
        roadmap.retired_at = retired_at
        roadmap.updated_at = retired_at
        roadmap.status_label_en = "Retired"
        session.flush()
        repo.sign_off(retired.change_set_id)
        session.commit()

        assert session.get_one(Roadmap, new_id).revision == 2
        change_sets = session.scalars(
            select(ChangeSet).where(ChangeSet.scope_id == new_id).order_by(ChangeSet.revision)
        ).all()
        assert [
            (
                cs.scope,
                cs.kind,
                cs.actor_kind,
                cs.actor_person_id,
                cs.actor_ref,
                cs.base_revision,
                cs.revision,
                cs.note,
                cs.batch_ref,
            )
            for cs in change_sets
        ] == [
            (
                "roadmap",
                "create",
                "person",
                roadmaps_env.person_a1,
                None,
                0,
                1,
                "New roadmap",
                batch_ref,
            ),
            ("roadmap", "retire", "person", roadmaps_env.person_a2, None, 1, 2, None, None),
        ]

        [added] = repo.summaries_for(created.change_set_id)
        assert (added.entity_type, added.entity_id, added.action) == ("roadmap", new_id, "added")
        assert added.new_value == {
            "short_name": "Choose Pharmacy",
            "slug": "choose-pharmacy",
            "title_en": "Choose Pharmacy roadmap",
            "title_cy": "Map ffordd Dewis Fferyllfa",
            "family_id": str(roadmaps_env.family_a),
            "category_id": None,
            "status_label_en": None,
            "status_label_cy": None,
            "product_lead": None,
            "last_updated": "2026-11-01",
            "vision_en": None,
            "vision_cy": None,
            "service_description_en": None,
            "service_description_cy": None,
            "retired_at": None,
        }
        assert set(added.new_value) == ROADMAP_SUMMARY_FIELDS
        # The routine's revision move and updated_at are not on the allow-list.
        assert {
            (s.action, s.field, s.old_value) for s in repo.summaries_for(retired.change_set_id)
        } == {("changed", "retired_at", None), ("changed", "status_label_en", None)}


def test_guard_refuses_writes_outside_an_open_change_set_on_the_roadmap(
    sessions: sessionmaker[Session],
    roadmaps_env: RoadmapsFixture,
    worker_admin: psycopg.Connection,
) -> None:
    rename = text("UPDATE public.roadmaps SET title_cy = 'Newydd' WHERE id = :id")

    # No change set at all.
    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        with pytest.raises(ProgrammingError) as none_exc:
            session.execute(rename, {"id": roadmaps_env.roadmap_a})
        assert _refusal(none_exc) == "roadmap write requires an open change set"

    # Inside another scope's change set.
    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        ListsChangeSetRepository(session, roadmaps_env.tenant_a).open(
            idempotency_key="lists-1", request_hash=HASH_ONE
        )
        with pytest.raises(ProgrammingError) as scope_exc:
            session.execute(rename, {"id": roadmaps_env.roadmap_a})
        assert _refusal(scope_exc) == "write outside open change set scope"

    # Inside a change set on another roadmap: one roadmap per change set.
    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        _repo(session, roadmaps_env, roadmaps_env.roadmap_a2).open(
            idempotency_key="other", request_hash=HASH_ONE
        )
        with pytest.raises(ProgrammingError) as other_exc:
            session.execute(rename, {"id": roadmaps_env.roadmap_a})
        assert _refusal(other_exc) == "write outside open change set scope"

    # A new roadmap inserted at another revision than its change set's (D6).
    new_id = uuid.uuid7()
    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        _repo(session, roadmaps_env, new_id, "create").open(
            idempotency_key="forge", request_hash=HASH_ONE
        )
        with pytest.raises(ProgrammingError) as insert_exc:
            session.execute(
                text(INSERT_ROADMAP),
                {"id": new_id, "tenant_id": roadmaps_env.tenant_a, "slug": "new", "revision": 7},
            )
        assert _refusal(insert_exc) == "roadmap revision does not match its change set"

    # An update setting the revision: the app holds no UPDATE on the column (D6).
    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        _repo(session, roadmaps_env, roadmaps_env.roadmap_a).open(
            idempotency_key="forge-update", request_hash=HASH_ONE
        )
        with pytest.raises(ProgrammingError) as update_exc:
            session.execute(
                text("UPDATE public.roadmaps SET revision = 9 WHERE id = :id"),
                {"id": roadmaps_env.roadmap_a},
            )
        assert isinstance(update_exc.value.orig, psycopg.errors.InsufficientPrivilege)

    # After sign-off, at once.
    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        repo = _repo(session, roadmaps_env, roadmaps_env.roadmap_a)
        opened = repo.open(idempotency_key="signed", request_hash=HASH_ONE)
        repo.sign_off(opened.change_set_id)
        with pytest.raises(ProgrammingError) as after_exc:
            session.execute(rename, {"id": roadmaps_env.roadmap_a})
        assert _refusal(after_exc) == "write after change set sign-off is forbidden"

    # A second change set while the first is open.
    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        _repo(session, roadmaps_env, roadmaps_env.roadmap_a).open(
            idempotency_key="first", request_hash=HASH_ONE
        )
        with pytest.raises(ProgrammingError) as double_exc:
            _repo(session, roadmaps_env, roadmaps_env.roadmap_a2).open(
                idempotency_key="second", request_hash=HASH_TWO
            )
        assert _refusal(double_exc) == "another change set is already open in this transaction"

    # Opened and written but never signed off: refused at COMMIT by the deferred trigger.
    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        _repo(session, roadmaps_env, roadmaps_env.roadmap_a).open(
            idempotency_key="unsigned", request_hash=HASH_ONE
        )
        session.execute(rename, {"id": roadmaps_env.roadmap_a})
        with pytest.raises(ProgrammingError) as commit_exc:
            session.commit()
        assert _refusal(commit_exc) == "change set was not signed off before commit"

    # Writes a writer RLS does not hold to one tenant could try under tenant A's change set
    # on roadmap A: another tenant's roadmap, moving the roadmap to another tenant or id,
    # or forging its revision. The superuser stands in for that writer; each refused
    # statement is the write under test.
    for statement, params, message in (
        (
            "UPDATE public.roadmaps SET title_cy = 'B' WHERE id = %s",
            (roadmaps_env.roadmap_b,),
            "write outside open change set scope",
        ),
        (
            (
                "UPDATE public.roadmaps SET tenant_id = %s, slug = 'moved', family_id = NULL,"
                " category_id = NULL WHERE id = %s"
            ),
            (roadmaps_env.tenant_b, roadmaps_env.roadmap_a),
            "write outside open change set scope",
        ),
        (
            "UPDATE public.roadmaps SET id = %s WHERE id = %s",
            (uuid.uuid7(), roadmaps_env.roadmap_a),
            "write outside open change set scope",
        ),
        (
            "UPDATE public.roadmaps SET revision = revision + 1 WHERE id = %s",
            (roadmaps_env.roadmap_a,),
            "roadmap revision does not match its change set",
        ),
    ):
        with worker_admin.transaction(force_rollback=True):
            worker_admin.execute(
                OPEN_ROADMAP_INTERNAL.encode(),
                (roadmaps_env.tenant_a, roadmaps_env.roadmap_a, "save", "tenant-a", HASH_ONE),
            )
            with pytest.raises(psycopg.errors.RaiseException) as tenant_exc:
                worker_admin.execute(statement.encode(), params)
        assert tenant_exc.value.diag.message_primary == message, statement


def test_idempotency_replays_the_first_result_and_refuses_any_mismatch(
    sessions: sessionmaker[Session], roadmaps_env: RoadmapsFixture
) -> None:
    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        repo = _repo(session, roadmaps_env, roadmaps_env.roadmap_a)
        first = repo.open(idempotency_key="idem", request_hash=HASH_ONE)
        session.get_one(Roadmap, roadmaps_env.roadmap_a).title_cy = "Ap GIG"
        session.flush()
        repo.sign_off(first.change_set_id)
        session.commit()

    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        replay = _repo(session, roadmaps_env, roadmaps_env.roadmap_a).open(
            idempotency_key="idem", request_hash=HASH_ONE
        )
        assert (replay.change_set_id, replay.revision, replay.is_replay) == (
            first.change_set_id,
            2,
            True,
        )
        assert session.get_one(Roadmap, roadmaps_env.roadmap_a).revision == 2

    # Another request hash, person, roadmap or kind, or the key of another scope's change set.
    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        lists = ListsChangeSetRepository(session, roadmaps_env.tenant_a)
        lists.sign_off(lists.open(idempotency_key="lists-key", request_hash=HASH_ONE).change_set_id)
        session.commit()
    mismatches: tuple[tuple[uuid.UUID, uuid.UUID, PersonRoadmapChangeKind, str, bytes], ...] = (
        (roadmaps_env.person_a1, roadmaps_env.roadmap_a, "save", "idem", HASH_TWO),
        (roadmaps_env.person_a2, roadmaps_env.roadmap_a, "save", "idem", HASH_ONE),
        (roadmaps_env.person_a1, roadmaps_env.roadmap_a2, "save", "idem", HASH_ONE),
        (roadmaps_env.person_a1, roadmaps_env.roadmap_a, "retire", "idem", HASH_ONE),
        (roadmaps_env.person_a1, roadmaps_env.roadmap_a, "save", "lists-key", HASH_ONE),
    )
    for person_id, roadmap_id, kind, key, request_hash in mismatches:
        with _person_session(sessions, roadmaps_env.tenant_a, person_id) as session:
            with pytest.raises(IntegrityError) as conflict:
                _repo(session, roadmaps_env, roadmap_id, kind).open(
                    idempotency_key=key, request_hash=request_hash
                )
            assert isinstance(conflict.value.orig, psycopg.errors.UniqueViolation), key

    # A rolled-back change set leaves nothing, its revision move included.
    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        _repo(session, roadmaps_env, roadmaps_env.roadmap_a).open(
            idempotency_key="retry", request_hash=HASH_ONE
        )
        session.rollback()
    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        repo = _repo(session, roadmaps_env, roadmaps_env.roadmap_a)
        retried = repo.open(idempotency_key="retry", request_hash=HASH_TWO)
        assert (retried.revision, retried.is_replay) == (3, False)
        repo.sign_off(retried.change_set_id)
        session.commit()


def test_rls_isolates_tenants_and_the_app_cannot_delete_rekey_or_forge(
    sessions: sessionmaker[Session], roadmaps_env: RoadmapsFixture
) -> None:
    # Unset tenant: nothing to read, nothing to update.
    with sessions(info=session_info(person_id=roadmaps_env.person_a1)) as session:
        assert list(session.scalars(select(Roadmap))) == []
        update = text("UPDATE public.roadmaps SET title_cy = 'X'")
        assert session.connection().execute(update).rowcount == 0

    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        assert set(session.scalars(select(Roadmap.id))) == {
            roadmaps_env.roadmap_a,
            roadmaps_env.roadmap_a2,
        }
        _repo(session, roadmaps_env, uuid.uuid7(), "create").open(
            idempotency_key="rls", request_hash=HASH_ONE
        )
        # Tenant B's roadmap is invisible to update...
        assert (
            session.connection()
            .execute(
                text("UPDATE public.roadmaps SET title_cy = 'B' WHERE id = :id"),
                {"id": roadmaps_env.roadmap_b},
            )
            .rowcount
            == 0
        )
        # ...and a row for tenant B fails RLS WITH CHECK before any trigger.
        with pytest.raises(ProgrammingError) as insert_exc, session.begin_nested():
            session.execute(
                text(INSERT_ROADMAP),
                {
                    "id": roadmaps_env.roadmap_b,
                    "tenant_id": roadmaps_env.tenant_b,
                    "slug": "elsewhere",
                    "revision": 1,
                },
            )
        assert isinstance(insert_exc.value.orig, psycopg.errors.InsufficientPrivilege)

        for statement in (
            "DELETE FROM public.roadmaps",
            "TRUNCATE public.roadmaps",
            "UPDATE public.roadmaps SET id = uuidv7()",
            "UPDATE public.roadmaps SET tenant_id = :t",
            "UPDATE public.roadmaps SET created_at = now()",
            "UPDATE public.roadmaps SET revision = 1",
            # A slug and short name never change, so an old address is never another's.
            "UPDATE public.roadmaps SET slug = 'renamed'",
            "UPDATE public.roadmaps SET short_name = 'Renamed'",
            (
                "SELECT * FROM public.open_roadmap_change_set_internal("
                " :t, :t, 'import', 'system', NULL, 'forged', 'forged', :h, NULL, NULL)"
            ),
            "SELECT public.sign_off_roadmap_change_set_internal(:t, :t)",
        ):
            with pytest.raises(ProgrammingError) as exc_info, session.begin_nested():
                session.execute(text(statement), {"t": roadmaps_env.tenant_b, "h": HASH_TWO})
            assert isinstance(exc_info.value.orig, psycopg.errors.InsufficientPrivilege), statement
        session.rollback()


def test_routines_refuse_bad_input_with_static_messages(
    sessions: sessionmaker[Session],
    roadmaps_env: RoadmapsFixture,
    worker_admin: psycopg.Connection,
) -> None:
    secret = "SECRET-CALLER-VALUE-116"  # noqa: S105 - planted to assert static SQL exceptions
    with sessions(info=session_info(tenant_id=roadmaps_env.tenant_a)) as session:
        with pytest.raises(DataError) as no_person:
            _repo(session, roadmaps_env, roadmaps_env.roadmap_a).open(
                idempotency_key=secret, request_hash=HASH_ONE, note=secret
            )
        orig = no_person.value.orig
        assert isinstance(orig, psycopg.errors.InvalidParameterValue)
        assert orig.diag.message_primary == "person context is required"
        assert secret not in (orig.diag.message_detail or "")

    with sessions(info=session_info(person_id=roadmaps_env.person_a1)) as session:
        with pytest.raises(DataError) as no_tenant:
            _repo(session, roadmaps_env, roadmaps_env.roadmap_a).open(
                idempotency_key=secret, request_hash=HASH_ONE
            )
        assert isinstance(no_tenant.value.orig, psycopg.errors.InvalidParameterValue)
        assert no_tenant.value.orig.diag.message_primary == "tenant context is required"

    # A person creates, saves, retires, publishes or unpublishes: an import, a kind no story
    # opens yet or another scope's kind is refused.
    for kind in ("import", "reinstate", "list_change"):
        with (
            _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session,
            pytest.raises(DataError) as kind_exc,
        ):
            session.execute(
                text(
                    "SELECT * FROM public.open_roadmap_change_set( :r, :k, 'kind', :h, NULL, NULL)"
                ),
                {"r": roadmaps_env.roadmap_a, "k": kind, "h": HASH_ONE},
            )
        assert isinstance(kind_exc.value.orig, psycopg.errors.InvalidParameterValue)
        assert kind_exc.value.orig.diag.message_primary == "invalid roadmap change set kind"

    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        with pytest.raises(ProgrammingError) as bad_sign_off:
            _repo(session, roadmaps_env, roadmaps_env.roadmap_a).sign_off(uuid.uuid4())
        assert _refusal(bad_sign_off) == "no matching open roadmap change set in this transaction"
    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        with pytest.raises(DataError) as null_sign_off:
            session.execute(text("SELECT public.sign_off_roadmap_change_set(NULL)"))
        assert isinstance(null_sign_off.value.orig, psycopg.errors.InvalidParameterValue)
        assert null_sign_off.value.orig.diag.message_primary == "change set identifier is required"

    # Each malformed internal call is refused with a fixed message naming no input.
    tenant, roadmap = roadmaps_env.tenant_a, roadmaps_env.roadmap_a
    bad_calls: dict[str, tuple[tuple[object, ...], str]] = {
        "no tenant": (
            (None, roadmap, "import", "system", None, "test", secret, HASH_ONE, None),
            "tenant context is required",
        ),
        "no roadmap": (
            (tenant, None, "import", "system", None, "test", secret, HASH_ONE, None),
            "roadmap identifier is required",
        ),
        "a kind of another scope": (
            (tenant, roadmap, "list_change", "system", None, "test", secret, HASH_ONE, None),
            "invalid roadmap change set kind",
        ),
        "a kind no story opens yet": (
            (tenant, roadmap, "reinstate", "system", None, "test", secret, HASH_ONE, None),
            "invalid roadmap change set kind",
        ),
        "person actor with a ref": (
            (
                tenant,
                roadmap,
                "save",
                "person",
                roadmaps_env.person_a1,
                secret,
                secret,
                HASH_ONE,
                None,
            ),
            "invalid change set actor",
        ),
        "system actor without a ref": (
            (tenant, roadmap, "import", "system", None, " ", secret, HASH_ONE, None),
            "invalid change set actor",
        ),
        "unknown actor kind": (
            (tenant, roadmap, "import", "robot", None, "test", secret, HASH_ONE, None),
            "invalid change set actor",
        ),
        "blank idempotency key": (
            (tenant, roadmap, "import", "system", None, "test", " ", HASH_ONE, None),
            "idempotency key is required",
        ),
        "short request hash": (
            (tenant, roadmap, "import", "system", None, "test", secret, b"short", None),
            "request hash must be 32 bytes",
        ),
        "blank note": (
            (tenant, roadmap, "import", "system", None, "test", secret, HASH_ONE, " "),
            "note must not be blank",
        ),
    }
    for case, (params, message) in bad_calls.items():
        with (
            worker_admin.transaction(force_rollback=True),
            pytest.raises(psycopg.errors.InvalidParameterValue) as bad_exc,
        ):
            worker_admin.execute(
                b"SELECT * FROM public.open_roadmap_change_set_internal("
                b"%s, %s, %s, %s, %s, %s, %s, %s, %s, NULL)",
                params,
            )
        assert bad_exc.value.diag.message_primary == message, case
        assert secret not in (bad_exc.value.diag.message_detail or ""), case

    for params in ((None, uuid.uuid4()), (tenant, None)):
        with (
            worker_admin.transaction(force_rollback=True),
            pytest.raises(psycopg.errors.InvalidParameterValue) as sign_off_exc,
        ):
            worker_admin.execute(SIGN_OFF_ROADMAP_INTERNAL, params)
        assert sign_off_exc.value.diag.message_primary == "change set identifier is required"
    with (
        worker_admin.transaction(force_rollback=True),
        pytest.raises(psycopg.errors.RaiseException) as no_open_exc,
    ):
        worker_admin.execute(SIGN_OFF_ROADMAP_INTERNAL, (tenant, uuid.uuid4()))
    assert (
        no_open_exc.value.diag.message_primary
        == "no matching open roadmap change set in this transaction"
    )


def test_a_delete_in_a_roadmap_change_set_is_summarised_but_never_signed_off(
    roadmaps_env: RoadmapsFixture, worker_admin: psycopg.Connection
) -> None:
    # roadmaps_app holds no DELETE. Should the owner delete inside a change set, the
    # triggers guard it and record what was removed, but sign-off then refuses it, since
    # its roadmap is no longer at its revision (D11): a roadmap is retired, never deleted.
    # Raw SQL on a psycopg transaction the test rolls back; the summary is read on it.
    with worker_admin.transaction(force_rollback=True):
        [(change_set_id,)] = worker_admin.execute(
            OPEN_ROADMAP_INTERNAL.encode(),
            (roadmaps_env.tenant_a, roadmaps_env.roadmap_a2, "save", "delete", HASH_ONE),
        ).fetchall()
        worker_admin.execute(
            "DELETE FROM public.roadmaps WHERE id = %s", (roadmaps_env.roadmap_a2,)
        )
        removed = worker_admin.execute(
            "SELECT entity_type, entity_id, action, old_value FROM public.change_summaries"
            " WHERE change_set_id = %s",
            (change_set_id,),
        ).fetchall()
        with pytest.raises(psycopg.errors.RaiseException) as sign_off_exc:
            worker_admin.execute(SIGN_OFF_ROADMAP_INTERNAL, (roadmaps_env.tenant_a, change_set_id))
    assert (
        sign_off_exc.value.diag.message_primary
        == "roadmap change set has no roadmap at its revision"
    )
    assert [(entity, entity_id, action) for entity, entity_id, action, _old in removed] == [
        ("roadmap", roadmaps_env.roadmap_a2, "removed")
    ]
    assert set(removed[0][3]) == ROADMAP_SUMMARY_FIELDS

    # Outside any change set, the guard refuses the delete as it does any write.
    with (
        worker_admin.transaction(force_rollback=True),
        pytest.raises(psycopg.errors.RaiseException) as delete_exc,
    ):
        worker_admin.execute("DELETE FROM public.roadmaps WHERE id = %s", (roadmaps_env.roadmap_a,))
    assert delete_exc.value.diag.message_primary == "roadmap write requires an open change set"


def test_opens_on_one_roadmap_queue_and_its_revision_is_never_reused(
    roadmaps_env: RoadmapsFixture, worker_database: str
) -> None:
    # Two superuser connections stand for two concurrent writers; raw SQL on psycopg
    # transactions, since the lock between them is what is under test.
    new_id = uuid.uuid7()
    tenant = roadmaps_env.tenant_a
    with harness.admin(worker_database) as first, harness.admin(worker_database) as second:
        second.execute(b"SET lock_timeout = '200ms'")
        # An existing roadmap: a second open waits on the first's lock.
        with first.transaction(force_rollback=True):
            first.execute(
                OPEN_ROADMAP_INTERNAL.encode(),
                (tenant, roadmaps_env.roadmap_a, "save", "existing", HASH_ONE),
            )
            with pytest.raises(psycopg.errors.LockNotAvailable), second.transaction():
                second.execute(
                    OPEN_ROADMAP_INTERNAL.encode(),
                    (tenant, roadmaps_env.roadmap_a, "save", "existing-racer", HASH_TWO),
                )
        # A new roadmap, which has no row to lock yet, the same.
        with first.transaction():
            [(created,)] = first.execute(
                OPEN_ROADMAP_INTERNAL.encode(), (tenant, new_id, "import", "create", HASH_ONE)
            ).fetchall()
            with pytest.raises(psycopg.errors.LockNotAvailable), second.transaction():
                second.execute(
                    OPEN_ROADMAP_INTERNAL.encode(), (tenant, new_id, "save", "racer", HASH_TWO)
                )
            first.execute(
                b"INSERT INTO public.roadmaps (id, tenant_id, short_name, slug, title_en, revision)"
                b" VALUES (%s, %s, 'New', 'new', 'New roadmap', 1)",
                (new_id, tenant),
            )
            first.execute(SIGN_OFF_ROADMAP_INTERNAL, (tenant, created))
        # Once it has ended, a retry of its key replays it, and another key opens the next
        # revision.
        with second.transaction(force_rollback=True):
            replayed = second.execute(
                OPEN_ROADMAP_INTERNAL_RESULT.encode(),
                (tenant, new_id, "import", "create", HASH_ONE),
            ).fetchone()
            next_open = second.execute(
                OPEN_ROADMAP_INTERNAL_RESULT.encode(), (tenant, new_id, "save", "racer", HASH_TWO)
            ).fetchone()
    assert replayed == (created, 1, True)
    assert next_open is not None
    assert next_open[1:] == (2, False)


def test_a_change_set_signs_off_only_with_its_roadmap_at_its_revision(
    sessions: sessionmaker[Session],
    roadmaps_env: RoadmapsFixture,
    worker_admin: psycopg.Connection,
) -> None:
    message = "roadmap change set has no roadmap at its revision"
    # A person's change set creating a roadmap, with nothing written.
    with _person_session(sessions, roadmaps_env.tenant_a, roadmaps_env.person_a1) as session:
        repo = _repo(session, roadmaps_env, uuid.uuid7(), "create")
        opened = repo.open(idempotency_key="empty", request_hash=HASH_ONE)
        with pytest.raises(ProgrammingError) as person_exc:
            repo.sign_off(opened.change_set_id)
        assert _refusal(person_exc) == message

    # The same through the internal routine; raw SQL on a transaction the test rolls back.
    with worker_admin.transaction(force_rollback=True):
        [(change_set_id,)] = worker_admin.execute(
            OPEN_ROADMAP_INTERNAL.encode(),
            (roadmaps_env.tenant_a, uuid.uuid7(), "import", "empty", HASH_ONE),
        ).fetchall()
        with pytest.raises(psycopg.errors.RaiseException) as internal_exc:
            worker_admin.execute(SIGN_OFF_ROADMAP_INTERNAL, (roadmaps_env.tenant_a, change_set_id))
    assert internal_exc.value.diag.message_primary == message


def test_no_two_change_sets_on_one_roadmap_share_a_revision(
    roadmaps_env: RoadmapsFixture, worker_admin: psycopg.Connection
) -> None:
    # Whoever writes it: the superuser inserts a second revision 1 on a seeded roadmap,
    # raw SQL on a transaction the test rolls back.
    with (
        worker_admin.transaction(force_rollback=True),
        pytest.raises(psycopg.errors.UniqueViolation) as duplicate_exc,
    ):
        worker_admin.execute(
            b"INSERT INTO public.change_sets (tenant_id, scope, scope_id, kind, actor_kind,"
            b" actor_ref, base_revision, revision, idempotency_key, request_hash)"
            b" VALUES (%s, 'roadmap', %s, 'save', 'system', 'test', 0, 1, 'duplicate', %s)",
            (roadmaps_env.tenant_a, roadmaps_env.roadmap_a, HASH_TWO),
        )
    assert duplicate_exc.value.diag.constraint_name == "uq_change_sets_roadmap_revision"


def test_create_and_import_open_a_new_roadmap_and_save_and_retire_an_existing_one(
    sessions: sessionmaker[Session],
    roadmaps_env: RoadmapsFixture,
    worker_admin: psycopg.Connection,
) -> None:
    env = roadmaps_env
    # An existing roadmap is never created again: as a reused key, naming no constraint,
    # whichever tenant holds it (STY-128 S3).
    for existing in (env.roadmap_a, env.roadmap_b):
        with _person_session(sessions, env.tenant_a, env.person_a1) as session:
            with pytest.raises(IntegrityError) as exists:
                _repo(session, env, existing, "create").open(
                    idempotency_key="again", request_hash=HASH_ONE
                )
            orig = exists.value.orig
            assert isinstance(orig, psycopg.errors.UniqueViolation)
            assert (orig.diag.message_primary, orig.diag.constraint_name) == (
                "roadmap already exists",
                None,
            )
        # Raw SQL on transactions the test rolls back: the internal routine is under test.
        with (
            worker_admin.transaction(force_rollback=True),
            pytest.raises(psycopg.errors.UniqueViolation) as imported,
        ):
            worker_admin.execute(
                OPEN_ROADMAP_INTERNAL.encode(), (env.tenant_a, existing, "import", "im", HASH_ONE)
            )
        assert (imported.value.diag.message_primary, imported.value.diag.constraint_name) == (
            "roadmap already exists",
            None,
        )

    # A missing roadmap is never saved or retired.
    missing = uuid.uuid7()
    for kind in ("save", "retire"):
        with _person_session(sessions, env.tenant_a, env.person_a1) as session:
            with pytest.raises(ProgrammingError) as absent:
                _repo(session, env, missing, kind).open(idempotency_key=kind, request_hash=HASH_ONE)
            assert _refusal(absent) == "roadmap does not exist", kind
        with (
            worker_admin.transaction(force_rollback=True),
            pytest.raises(psycopg.errors.RaiseException) as internal_absent,
        ):
            worker_admin.execute(
                OPEN_ROADMAP_INTERNAL.encode(), (env.tenant_a, missing, kind, kind, HASH_ONE)
            )
        assert internal_absent.value.diag.message_primary == "roadmap does not exist", kind

    # A person creates a new roadmap at revision 1, and a retry of the request replays it
    # once the roadmap exists; anything else under its key, or another key, is refused.
    with _person_session(sessions, env.tenant_a, env.person_a1) as session:
        repo = _repo(session, env, missing, "create")
        created = repo.open(idempotency_key="create", request_hash=HASH_ONE)
        assert (created.revision, created.is_replay) == (1, False)
        session.execute(
            text(INSERT_ROADMAP),
            {"id": missing, "tenant_id": env.tenant_a, "slug": "created", "revision": 1},
        )
        repo.sign_off(created.change_set_id)
        session.commit()
    with _person_session(sessions, env.tenant_a, env.person_a1) as session:
        replay = _repo(session, env, missing, "create").open(
            idempotency_key="create", request_hash=HASH_ONE
        )
        assert (replay.change_set_id, replay.revision, replay.is_replay) == (
            created.change_set_id,
            1,
            True,
        )
    for key, request_hash, message in (
        ("create", HASH_TWO, "idempotency key already used with another payload or actor"),
        ("create-again", HASH_ONE, "roadmap already exists"),
    ):
        with _person_session(sessions, env.tenant_a, env.person_a1) as session:
            with pytest.raises(IntegrityError) as conflict:
                _repo(session, env, missing, "create").open(
                    idempotency_key=key, request_hash=request_hash
                )
            assert isinstance(conflict.value.orig, psycopg.errors.UniqueViolation)
            assert conflict.value.orig.diag.message_primary == message, key
