"""STY-115 S1-S3, STY-130 S1-S3: the four tenant lists, their RLS and lists change sets.

Proves against real PostgreSQL 18, as `roadmaps_app` unless a case needs the superuser,
that list names (and organisation abbreviations) stay reserved within a tenant across retired
rows, tenants are isolated, and every list write needs an open, unsigned-off `'lists'`
change set of its tenant that is signed off before commit, with allow-listed change
summaries and idempotent replays. The app's grants are `test_schema_and_privileges.py`'s.
"""

import hashlib
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

import psycopg
import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import DataError, IntegrityError, ProgrammingError
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.database import session_info
from roadmaps_api.models import Category, ChangeSet, Family, Organisation, Tag, TenantScope
from roadmaps_api.repositories.change_set import (
    AccessChangeSetRepository,
    ListsChangeSetRepository,
)
from tests import harness, seeding

HASH_ONE = hashlib.sha256(b"lists-payload-1").digest()
HASH_TWO = hashlib.sha256(b"lists-payload-2").digest()
FAMILY_SUMMARY_FIELDS = {"name_en", "name_cy", "colour", "retired_at"}
# A category added names its key and position too (STY-157 S7), an organisation its key
# (DEF-065 S5) and its bilingual abbreviation and short name (STY-272 S5).
CATEGORY_SUMMARY_FIELDS = {"key", "position", "name_en", "name_cy", "retired_at"}
ORGANISATION_SUMMARY_FIELDS = {
    "key",
    "abbreviation_en",
    "abbreviation_cy",
    "short_name_en",
    "short_name_cy",
    "name_en",
    "name_cy",
    "national",
    "retired_at",
}
TAG_SUMMARY_FIELDS = {"name_en", "name_cy", "retired_at"}
OPEN_LISTS_INTERNAL = (
    "SELECT change_set_id FROM public.open_lists_change_set_internal("
    " %s, %s, 'system', NULL, 'test', %s, %s, NULL, NULL)"
)


@dataclass(frozen=True)
class ListsFixture:
    tenant_a: uuid.UUID
    tenant_b: uuid.UUID
    person_a1: uuid.UUID
    person_a2: uuid.UUID
    seed_change_set_a: uuid.UUID
    family_a: uuid.UUID
    category_a: uuid.UUID
    organisation_a: uuid.UUID
    tag_a: uuid.UUID
    family_b: uuid.UUID
    organisation_b: uuid.UUID
    tag_b: uuid.UUID


@pytest.fixture
def lists_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> ListsFixture:
    with harness.admin_session(worker_database) as session:
        tenant_a = seeding.tenant(session, "alpha").id
        tenant_b = seeding.tenant(session, "beta").id
        person_a1 = seeding.person(session, "Alice")[0].id
        person_a2 = seeding.person(session, "Aled")[0].id
        with seeding.lists_change_set(session, tenant_a, "seed-lists-a") as seed_change_set_a:
            family_a = seeding.family(session, tenant_a, "Single Record", name_cy="Cofnod Sengl").id
            category_a = seeding.category(session, tenant_a, "GP & Community Services").id
            organisation_a = seeding.organisation(session, tenant_a, "CAVUHB").id
            tag_a = seeding.tag(session, tenant_a, "Accessibility", name_cy="Hygyrchedd").id
        # The same names in another tenant: names are reserved within a tenant only (D3).
        with seeding.lists_change_set(session, tenant_b, "seed-lists-b"):
            family_b = seeding.family(session, tenant_b, "Single Record").id
            organisation_b = seeding.organisation(session, tenant_b, "CAVUHB").id
            tag_b = seeding.tag(session, tenant_b, "Accessibility").id
        session.commit()
    return ListsFixture(
        tenant_a=tenant_a,
        tenant_b=tenant_b,
        person_a1=person_a1,
        person_a2=person_a2,
        seed_change_set_a=seed_change_set_a,
        family_a=family_a,
        category_a=category_a,
        organisation_a=organisation_a,
        tag_a=tag_a,
        family_b=family_b,
        organisation_b=organisation_b,
        tag_b=tag_b,
    )


def _person_session(
    sessions: sessionmaker[Session], tenant_id: uuid.UUID, person_id: uuid.UUID
) -> Session:
    return sessions(info=session_info(tenant_id=tenant_id, person_id=person_id))


def _refusal(exc_info: pytest.ExceptionInfo[ProgrammingError]) -> str | None:
    orig = exc_info.value.orig
    assert isinstance(orig, psycopg.errors.RaiseException)
    return orig.diag.message_primary


def test_names_stay_reserved_within_a_tenant_across_retired_rows(
    lists_env: ListsFixture, worker_admin: psycopg.Connection
) -> None:
    # Raw SQL, in one transaction rolled back under a lists change set opened on it: each
    # table's seeded entry is retired, then an insert of its name (or an organisation's
    # abbreviation) differing only in case and spaces, or of its key, is the write the
    # unique index refuses.
    for table, insert, index in (
        (
            "families",
            (
                "INSERT INTO public.families (tenant_id, name_en, colour)"
                " VALUES (%s, '  single RECORD ', '#000000')"
            ),
            "uq_families_tenant_id_name_en_key",
        ),
        (
            "categories",
            (
                "INSERT INTO public.categories (tenant_id, key, position, name_en)"
                " VALUES (%s, 'another', 1, 'gp & community services')"
            ),
            "uq_categories_tenant_id_name_en_key",
        ),
        (
            "organisations",
            (
                "INSERT INTO public.organisations"
                " (tenant_id, key, abbreviation_en, short_name_en, name_en)"
                " VALUES (%s, 'other', 'Other', 'Other', ' cavuhb ORGANISATION ')"
            ),
            "uq_organisations_tenant_id_name_en_key",
        ),
        (
            "organisations",
            (
                "INSERT INTO public.organisations"
                " (tenant_id, key, abbreviation_en, short_name_en, name_en)"
                " VALUES (%s, 'other', ' cavuhb ', 'CAVUHB short', 'Another name')"
            ),
            # Both indexes refuse it; English is named (DEF-065 D7).
            "uq_organisations_tenant_id_abbreviation_en_key",
        ),
        (
            "organisations",
            # Welsh screens show the retired one's English abbreviation, as it has no Welsh.
            (
                "INSERT INTO public.organisations"
                " (tenant_id, key, abbreviation_en, abbreviation_cy, short_name_en, name_en)"
                " VALUES (%s, 'other', 'Other', ' cavuhb ', 'Other', 'Another name')"
            ),
            "uq_organisations_tenant_id_abbreviation_cy_key",
        ),
        (
            "organisations",
            (
                "INSERT INTO public.organisations"
                " (tenant_id, key, abbreviation_en, short_name_en, name_en)"
                " VALUES (%s, 'cavuhb', 'Other', 'Other', 'Another name')"
            ),
            "uq_organisations_tenant_id_key",
        ),
        (
            "tags",
            "INSERT INTO public.tags (tenant_id, name_en) VALUES (%s, 'ACCESSIBILITY ')",
            "uq_tags_tenant_id_name_en_key",
        ),
    ):
        with worker_admin.transaction(force_rollback=True):
            worker_admin.execute(
                OPEN_LISTS_INTERNAL.encode(),
                (lists_env.tenant_a, "list_change", f"retire-{index}", HASH_ONE),
            )
            retired = worker_admin.execute(
                f"UPDATE public.{table} SET retired_at = now()"  # noqa: S608 - fixed table names
                " WHERE tenant_id = %s RETURNING id".encode(),
                (lists_env.tenant_a,),
            ).fetchall()
            assert len(retired) == 1, table
            with pytest.raises(psycopg.errors.UniqueViolation) as exc_info:
                worker_admin.execute(insert.encode(), (lists_env.tenant_a,))
        assert exc_info.value.diag.constraint_name == index


def test_a_welsh_abbreviation_needs_an_english_one_and_some_text(
    lists_env: ListsFixture, worker_admin: psycopg.Connection
) -> None:
    # Raw SQL, rolled back, as no model writes these: the CHECK has a branch for each, and a
    # NULL that slipped through either would pass it.
    for english, welsh in ((None, "BIPCF"), ("CVUHB", " ")):
        with worker_admin.transaction(force_rollback=True):
            worker_admin.execute(
                OPEN_LISTS_INTERNAL.encode(),
                (lists_env.tenant_a, "list_change", "welsh-abbreviation", HASH_ONE),
            )
            with pytest.raises(psycopg.errors.CheckViolation) as exc_info:
                worker_admin.execute(
                    "INSERT INTO public.organisations"
                    " (tenant_id, key, abbreviation_en, abbreviation_cy, short_name_en, name_en)"
                    " VALUES (%s, 'other', %s, %s, 'Other', 'Another name')",
                    (lists_env.tenant_a, english, welsh),
                )
        assert exc_info.value.diag.constraint_name == "ck_organisations_abbreviation_cy_needs_en"


def test_open_write_sign_off_records_revision_change_set_and_allow_listed_summaries(
    sessions: sessionmaker[Session], lists_env: ListsFixture
) -> None:
    batch_ref = uuid.uuid4()
    retired_at = datetime.now(UTC)
    with _person_session(sessions, lists_env.tenant_a, lists_env.person_a1) as session:
        repo = ListsChangeSetRepository(session, lists_env.tenant_a)
        opened = repo.open(
            idempotency_key="lists-1", request_hash=HASH_ONE, note="Tidy lists", batch_ref=batch_ref
        )
        assert (opened.revision, opened.is_replay) == (2, False)
        added = Family(
            tenant_id=lists_env.tenant_a,
            name_en="Medicines & Diagnostics",
            name_cy="Meddyginiaethau a Diagnosteg",
            colour="#006747",
        )
        session.add(added)
        category = session.get_one(Category, lists_env.category_a)
        category.name_cy = "Meddygon Teulu a Gwasanaethau Cymunedol"
        category.updated_at = retired_at
        family = session.get_one(Family, lists_env.family_a)
        family.retired_at = retired_at
        family.updated_at = retired_at
        added_organisation = Organisation(
            tenant_id=lists_env.tenant_a,
            key="phw",
            abbreviation_en="PHW",
            abbreviation_cy="ICC",
            short_name_en="Public Health Wales",
            short_name_cy="Iechyd Cyhoeddus Cymru",
            name_en="Public Health Wales",
            name_cy="Iechyd Cyhoeddus Cymru",
        )
        session.add(added_organisation)
        organisation = session.get_one(Organisation, lists_env.organisation_a)
        organisation.national = True
        organisation.updated_at = retired_at
        tag = session.get_one(Tag, lists_env.tag_a)
        tag.retired_at = retired_at
        tag.updated_at = retired_at
        session.flush()
        repo.sign_off(opened.change_set_id)
        session.commit()

        scope = session.get_one(TenantScope, (lists_env.tenant_a, "lists"))
        assert scope.revision == 2
        change_set = session.get_one(ChangeSet, opened.change_set_id)
        assert (
            change_set.scope,
            change_set.kind,
            change_set.actor_kind,
            change_set.actor_person_id,
            change_set.actor_ref,
            change_set.base_revision,
            change_set.revision,
            change_set.note,
            change_set.batch_ref,
        ) == (
            "lists",
            "list_change",
            "person",
            lists_env.person_a1,
            None,
            1,
            2,
            "Tidy lists",
            batch_ref,
        )

        summaries = repo.summaries_for(opened.change_set_id)
        # updated_at changed on both rows and is not on either allow-list.
        assert {(s.entity_type, s.entity_id, s.action, s.field) for s in summaries} == {
            ("family", added.id, "added", None),
            ("category", lists_env.category_a, "changed", "name_cy"),
            ("family", lists_env.family_a, "changed", "retired_at"),
            ("organisation", added_organisation.id, "added", None),
            ("organisation", lists_env.organisation_a, "changed", "national"),
            ("tag", lists_env.tag_a, "changed", "retired_at"),
        }
        added_summary = next(
            s for s in summaries if s.action == "added" and s.entity_type == "family"
        )
        assert added_summary.new_value == {
            "name_en": "Medicines & Diagnostics",
            "name_cy": "Meddyginiaethau a Diagnosteg",
            "colour": "#006747",
            "retired_at": None,
        }
        added_organisation_summary = next(
            s for s in summaries if s.action == "added" and s.entity_type == "organisation"
        )
        assert added_organisation_summary.new_value == {
            "key": "phw",
            "abbreviation_en": "PHW",
            "abbreviation_cy": "ICC",
            "short_name_en": "Public Health Wales",
            "short_name_cy": "Iechyd Cyhoeddus Cymru",
            "name_en": "Public Health Wales",
            "name_cy": "Iechyd Cyhoeddus Cymru",
            "national": False,
            "retired_at": None,
        }
        national = next(s for s in summaries if s.field == "national")
        assert (national.old_value, national.new_value) == (False, True)
        renamed = next(s for s in summaries if s.field == "name_cy")
        assert (renamed.old_value, renamed.new_value) == (
            None,
            "Meddygon Teulu a Gwasanaethau Cymunedol",
        )

        seeded = repo.summaries_for(lists_env.seed_change_set_a)
        assert {s.entity_type: set(s.new_value or {}) for s in seeded} == {
            "family": FAMILY_SUMMARY_FIELDS,
            "category": CATEGORY_SUMMARY_FIELDS,
            "organisation": ORGANISATION_SUMMARY_FIELDS,
            "tag": TAG_SUMMARY_FIELDS,
        }


def test_one_change_set_s_tag_summaries_read_back_in_the_order_written(
    sessions: sessionmaker[Session], lists_env: ListsFixture
) -> None:
    # A tag's history is replayed from its summaries by id (CHO-134 D5). PostgreSQL's manual
    # does not promise that one session's `uuidv7()` values rise, so this holds it to that:
    # one statement writes enough rows that many share a millisecond.
    names = [f"Tag {number}" for number in range(500)]
    with _person_session(sessions, lists_env.tenant_a, lists_env.person_a1) as session:
        repo = ListsChangeSetRepository(session, lists_env.tenant_a)
        opened = repo.open(idempotency_key="many-tags", request_hash=HASH_ONE)
        session.execute(
            text(
                "INSERT INTO public.tags (tenant_id, name_en)"
                " SELECT :tenant_id, name FROM unnest(CAST(:names AS text[]))"
                " WITH ORDINALITY AS given(name, position) ORDER BY position"
            ),
            {"tenant_id": lists_env.tenant_a, "names": names},
        )
        tag = session.get_one(Tag, lists_env.tag_a)
        for renamed in ("First", "Second", "Third"):
            tag.name_en = renamed
            session.flush()
        repo.sign_off(opened.change_set_id)
        session.commit()

        summaries = repo.summaries_for(opened.change_set_id)
    assert [
        s.new_value["name_en"] if s.action == "added" and s.new_value else s.new_value
        for s in summaries
    ] == [*names, "First", "Second", "Third"]


def test_guard_refuses_writes_outside_an_open_lists_change_set_of_the_tenant(
    sessions: sessionmaker[Session],
    lists_env: ListsFixture,
    worker_admin: psycopg.Connection,
) -> None:
    rename = text("UPDATE public.families SET name_cy = 'Newydd' WHERE id = :id")

    # No change set at all, on each list (STY-130 S3).
    for table, entry_id in (
        ("families", lists_env.family_a),
        ("categories", lists_env.category_a),
        ("organisations", lists_env.organisation_a),
        ("tags", lists_env.tag_a),
    ):
        with _person_session(sessions, lists_env.tenant_a, lists_env.person_a1) as session:
            with pytest.raises(ProgrammingError) as none_exc:
                session.execute(
                    text(f"UPDATE public.{table} SET name_cy = 'Newydd' WHERE id = :id"),  # noqa: S608 - fixed table names
                    {"id": entry_id},
                )
            assert _refusal(none_exc) == "lists write requires an open change set", table

    # Inside another scope's change set.
    with _person_session(sessions, lists_env.tenant_a, lists_env.person_a1) as session:
        AccessChangeSetRepository(session, lists_env.tenant_a).open(
            idempotency_key="access-1", request_hash=HASH_ONE
        )
        with pytest.raises(ProgrammingError) as scope_exc:
            session.execute(rename, {"id": lists_env.family_a})
        assert _refusal(scope_exc) == "write outside open change set scope"

    # After sign-off, at once.
    with _person_session(sessions, lists_env.tenant_a, lists_env.person_a1) as session:
        repo = ListsChangeSetRepository(session, lists_env.tenant_a)
        opened = repo.open(idempotency_key="signed", request_hash=HASH_ONE)
        repo.sign_off(opened.change_set_id)
        with pytest.raises(ProgrammingError) as after_exc:
            session.execute(rename, {"id": lists_env.family_a})
        assert _refusal(after_exc) == "write after change set sign-off is forbidden"

    # A second change set while the first is open.
    with _person_session(sessions, lists_env.tenant_a, lists_env.person_a1) as session:
        repo = ListsChangeSetRepository(session, lists_env.tenant_a)
        repo.open(idempotency_key="first", request_hash=HASH_ONE)
        with pytest.raises(ProgrammingError) as double_exc:
            repo.open(idempotency_key="second", request_hash=HASH_TWO)
        assert _refusal(double_exc) == "another change set is already open in this transaction"

    # Opened and written but never signed off: refused at COMMIT by the deferred trigger.
    with _person_session(sessions, lists_env.tenant_a, lists_env.person_a1) as session:
        ListsChangeSetRepository(session, lists_env.tenant_a).open(
            idempotency_key="unsigned", request_hash=HASH_ONE
        )
        session.execute(rename, {"id": lists_env.family_a})
        with pytest.raises(ProgrammingError) as commit_exc:
            session.commit()
        assert _refusal(commit_exc) == "change set was not signed off before commit"

    # Another tenant's row, or moving a row to another tenant, under tenant A's change set.
    # The superuser stands in for a writer RLS does not hold to one tenant; each refused
    # statement is the write under test.
    for statement, params in (
        (
            (
                "INSERT INTO public.categories (tenant_id, key, position, name_en)"
                " VALUES (%s, 'elsewhere', 1, 'Elsewhere')"
            ),
            (lists_env.tenant_b,),
        ),
        ("UPDATE public.families SET name_cy = 'B' WHERE id = %s", (lists_env.family_b,)),
        (
            "UPDATE public.categories SET tenant_id = %s WHERE id = %s",
            (lists_env.tenant_b, lists_env.category_a),
        ),
        (
            "UPDATE public.organisations SET name_cy = 'B' WHERE id = %s",
            (lists_env.organisation_b,),
        ),
        ("UPDATE public.tags SET name_cy = 'B' WHERE id = %s", (lists_env.tag_b,)),
    ):
        with worker_admin.transaction(force_rollback=True):
            worker_admin.execute(
                OPEN_LISTS_INTERNAL.encode(),
                (lists_env.tenant_a, "list_change", "tenant-a", HASH_ONE),
            )
            with pytest.raises(psycopg.errors.RaiseException) as tenant_exc:
                worker_admin.execute(statement.encode(), params)
        assert tenant_exc.value.diag.message_primary == "write outside open change set scope"


def test_idempotency_replays_the_first_result_and_refuses_any_mismatch(
    sessions: sessionmaker[Session], lists_env: ListsFixture
) -> None:
    with _person_session(sessions, lists_env.tenant_a, lists_env.person_a1) as session:
        repo = ListsChangeSetRepository(session, lists_env.tenant_a)
        first = repo.open(idempotency_key="idem", request_hash=HASH_ONE)
        session.get_one(Category, lists_env.category_a).name_cy = "Meddygon Teulu"
        session.flush()
        repo.sign_off(first.change_set_id)
        session.commit()

    with _person_session(sessions, lists_env.tenant_a, lists_env.person_a1) as session:
        replay = ListsChangeSetRepository(session, lists_env.tenant_a).open(
            idempotency_key="idem", request_hash=HASH_ONE
        )
        assert (replay.change_set_id, replay.revision, replay.is_replay) == (
            first.change_set_id,
            2,
            True,
        )
        assert session.get_one(TenantScope, (lists_env.tenant_a, "lists")).revision == 2

    # Another request hash, another person, or the key of another scope's change set.
    with _person_session(sessions, lists_env.tenant_a, lists_env.person_a1) as session:
        access = AccessChangeSetRepository(session, lists_env.tenant_a)
        access.sign_off(
            access.open(idempotency_key="access-key", request_hash=HASH_ONE).change_set_id
        )
        session.commit()
    for person_id, key, request_hash in (
        (lists_env.person_a1, "idem", HASH_TWO),
        (lists_env.person_a2, "idem", HASH_ONE),
        (lists_env.person_a1, "access-key", HASH_ONE),
    ):
        with _person_session(sessions, lists_env.tenant_a, person_id) as session:
            with pytest.raises(IntegrityError) as conflict:
                ListsChangeSetRepository(session, lists_env.tenant_a).open(
                    idempotency_key=key, request_hash=request_hash
                )
            assert isinstance(conflict.value.orig, psycopg.errors.UniqueViolation), key

    # A rolled-back change set leaves nothing, so its key is judged afresh.
    with _person_session(sessions, lists_env.tenant_a, lists_env.person_a1) as session:
        ListsChangeSetRepository(session, lists_env.tenant_a).open(
            idempotency_key="retry", request_hash=HASH_ONE
        )
        session.rollback()
    with _person_session(sessions, lists_env.tenant_a, lists_env.person_a1) as session:
        repo = ListsChangeSetRepository(session, lists_env.tenant_a)
        retried = repo.open(idempotency_key="retry", request_hash=HASH_TWO)
        assert (retried.revision, retried.is_replay) == (3, False)
        repo.sign_off(retried.change_set_id)
        session.commit()


def test_rls_isolates_tenants_across_the_four_lists(
    sessions: sessionmaker[Session], lists_env: ListsFixture
) -> None:
    # Unset tenant: nothing to read, nothing to update.
    with sessions(info=session_info(person_id=lists_env.person_a1)) as session:
        for model in (Family, Category, Organisation, Tag):
            assert list(session.scalars(select(model))) == [], model.__tablename__
        for table in ("families", "organisations", "tags"):
            update = text(f"UPDATE public.{table} SET name_cy = 'X'")  # noqa: S608 - fixed names
            assert session.connection().execute(update).rowcount == 0, table

    with _person_session(sessions, lists_env.tenant_a, lists_env.person_a1) as session:
        assert set(session.scalars(select(Family.id))) == {lists_env.family_a}
        assert set(session.scalars(select(Category.id))) == {lists_env.category_a}
        assert set(session.scalars(select(Organisation.id))) == {lists_env.organisation_a}
        assert set(session.scalars(select(Tag.id))) == {lists_env.tag_a}
        ListsChangeSetRepository(session, lists_env.tenant_a).open(
            idempotency_key="rls", request_hash=HASH_ONE
        )
        # Tenant B's row is invisible to update...
        assert (
            session.connection()
            .execute(
                text("UPDATE public.families SET name_cy = 'B' WHERE id = :id"),
                {"id": lists_env.family_b},
            )
            .rowcount
            == 0
        )
        # ...and a row for tenant B fails RLS WITH CHECK before any trigger.
        for insert in (
            (
                "INSERT INTO public.categories (tenant_id, key, position, name_en)"
                " VALUES (:t, 'elsewhere', 1, 'Elsewhere')"
            ),
            (
                "INSERT INTO public.organisations"
                " (tenant_id, key, abbreviation_en, short_name_en, name_en)"
                " VALUES (:t, 'x', 'X', 'Elsewhere', 'Elsewhere')"
            ),
            "INSERT INTO public.tags (tenant_id, name_en) VALUES (:t, 'Elsewhere')",
        ):
            with pytest.raises(ProgrammingError) as insert_exc, session.begin_nested():
                session.execute(text(insert), {"t": lists_env.tenant_b})
            assert isinstance(insert_exc.value.orig, psycopg.errors.InsufficientPrivilege), insert
        session.rollback()


def test_routines_refuse_bad_input_with_static_messages(
    sessions: sessionmaker[Session],
    lists_env: ListsFixture,
    worker_admin: psycopg.Connection,
    worker_database: str,
) -> None:
    secret = "SECRET-CALLER-VALUE-115"  # noqa: S105 - planted to assert static SQL exceptions
    with sessions(info=session_info(tenant_id=lists_env.tenant_a)) as session:
        with pytest.raises(DataError) as no_person:
            ListsChangeSetRepository(session, lists_env.tenant_a).open(
                idempotency_key=secret, request_hash=HASH_ONE, note=secret
            )
        orig = no_person.value.orig
        assert isinstance(orig, psycopg.errors.InvalidParameterValue)
        diagnostics = " ".join(
            filter(
                None,
                (
                    orig.diag.message_primary,
                    orig.diag.message_detail,
                    orig.diag.constraint_name,
                    orig.diag.sqlstate,
                ),
            )
        )
        assert secret not in diagnostics
        assert orig.diag.message_primary == "person context is required"

    with _person_session(sessions, lists_env.tenant_a, lists_env.person_a1) as session:
        with pytest.raises(ProgrammingError) as bad_sign_off:
            ListsChangeSetRepository(session, lists_env.tenant_a).sign_off(uuid.uuid4())
        assert _refusal(bad_sign_off) == "no matching open lists change set in this transaction"

    # Each malformed internal call is refused with a fixed message naming no input.
    bad_calls: dict[str, tuple[tuple[object, ...], str]] = {
        "no tenant": (
            (None, "list_change", "system", None, "test", secret, HASH_ONE, None),
            "tenant context is required",
        ),
        "person actor with a ref": (
            (
                lists_env.tenant_a,
                "list_change",
                "person",
                lists_env.person_a1,
                secret,
                secret,
                HASH_ONE,
                None,
            ),
            "invalid change set actor",
        ),
        "system actor without a ref": (
            (lists_env.tenant_a, "list_change", "system", None, " ", secret, HASH_ONE, None),
            "invalid change set actor",
        ),
        "unknown actor kind": (
            (lists_env.tenant_a, "list_change", "robot", None, "test", secret, HASH_ONE, None),
            "invalid change set actor",
        ),
        "blank idempotency key": (
            (lists_env.tenant_a, "list_change", "system", None, "test", " ", HASH_ONE, None),
            "idempotency key is required",
        ),
        "short request hash": (
            (lists_env.tenant_a, "list_change", "system", None, "test", secret, b"short", None),
            "request hash must be 32 bytes",
        ),
        "blank note": (
            (lists_env.tenant_a, "list_change", "system", None, "test", secret, HASH_ONE, " "),
            "note must not be blank",
        ),
    }
    for case, (params, message) in bad_calls.items():
        with (
            worker_admin.transaction(force_rollback=True),
            pytest.raises(psycopg.errors.InvalidParameterValue) as bad_exc,
        ):
            worker_admin.execute(
                b"SELECT * FROM public.open_lists_change_set_internal("
                b"%s, %s, %s, %s, %s, %s, %s, %s, NULL)",
                params,
            )
        assert bad_exc.value.diag.message_primary == message, case
        assert secret not in (bad_exc.value.diag.message_detail or ""), case

    # A tenant without its lists scope row has nothing to lock.
    with harness.admin_session(worker_database) as session:
        bare_tenant = seeding.tenant(session, "bare")
        session.delete(session.get_one(TenantScope, (bare_tenant.id, "lists")))
        session.commit()
        bare_tenant_id = bare_tenant.id
    with (
        worker_admin.transaction(force_rollback=True),
        pytest.raises(psycopg.errors.NoDataFound) as no_scope_exc,
    ):
        worker_admin.execute(
            OPEN_LISTS_INTERNAL.encode(), (bare_tenant_id, "list_change", "bare", HASH_ONE)
        )
    assert no_scope_exc.value.diag.message_primary == "lists scope lock row not found"

    # A list change, an import or a data fix (STY-165 S1, lifting STY-115 D7), no other kind.
    for kind in ("list_change", "import", "migration"):
        with worker_admin.transaction(force_rollback=True):
            [(change_set_id,)] = worker_admin.execute(
                OPEN_LISTS_INTERNAL.encode(), (lists_env.tenant_a, kind, f"open-{kind}", HASH_ONE)
            ).fetchall()
            opened = worker_admin.execute(
                "SELECT scope, kind FROM public.change_sets WHERE id = %s", (change_set_id,)
            ).fetchall()
        assert opened == [("lists", kind)]
    for kind in ("access_change", "create", "redaction"):
        with (
            worker_admin.transaction(force_rollback=True),
            pytest.raises(psycopg.errors.InvalidParameterValue) as kind_exc,
        ):
            worker_admin.execute(
                OPEN_LISTS_INTERNAL.encode(), (lists_env.tenant_a, kind, secret, HASH_ONE)
            )
        assert kind_exc.value.diag.message_primary == "invalid lists change set kind"


def test_a_delete_in_a_lists_change_set_records_a_removed_summary(
    lists_env: ListsFixture, worker_admin: psycopg.Connection
) -> None:
    # roadmaps_app holds no DELETE; the owner could delete inside a change set, and the
    # triggers then guard it and record what was removed. Raw SQL on a psycopg
    # transaction the test rolls back; the summary is read on it before the rollback.
    with worker_admin.transaction(force_rollback=True):
        [(change_set_id,)] = worker_admin.execute(
            OPEN_LISTS_INTERNAL.encode(), (lists_env.tenant_a, "list_change", "delete", HASH_ONE)
        ).fetchall()
        for table, entry_id in (
            ("categories", lists_env.category_a),
            ("organisations", lists_env.organisation_a),
            ("tags", lists_env.tag_a),
        ):
            worker_admin.execute(
                f"DELETE FROM public.{table} WHERE id = %s".encode(),  # noqa: S608 - fixed names
                (entry_id,),
            )
        removed = worker_admin.execute(
            "SELECT entity_type, entity_id, action, old_value FROM public.change_summaries"
            " WHERE change_set_id = %s ORDER BY entity_type",
            (change_set_id,),
        ).fetchall()
    assert removed == [
        (
            "category",
            lists_env.category_a,
            "removed",
            {
                "key": "gp-community-services",
                "position": 1,
                "name_en": "GP & Community Services",
                "name_cy": None,
                "retired_at": None,
            },
        ),
        (
            "organisation",
            lists_env.organisation_a,
            "removed",
            {
                "key": "cavuhb",
                "abbreviation_en": "CAVUHB",
                "abbreviation_cy": None,
                "short_name_en": "CAVUHB short",
                "short_name_cy": None,
                "name_en": "CAVUHB organisation",
                "name_cy": None,
                "national": False,
                "retired_at": None,
            },
        ),
        (
            "tag",
            lists_env.tag_a,
            "removed",
            {"name_en": "Accessibility", "name_cy": "Hygyrchedd", "retired_at": None},
        ),
    ]

    # Outside any change set, the guard refuses the delete as it does any write.
    with (
        worker_admin.transaction(force_rollback=True),
        pytest.raises(psycopg.errors.RaiseException) as delete_exc,
    ):
        worker_admin.execute("DELETE FROM public.families WHERE id = %s", (lists_env.family_a,))
    assert delete_exc.value.diag.message_primary == "lists write requires an open change set"
