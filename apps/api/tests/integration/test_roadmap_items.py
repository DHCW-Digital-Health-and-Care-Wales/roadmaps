"""STY-135 S1-S3: roadmap items, their tags and organisations, and their triggers.

Proves against real PostgreSQL 18, as `roadmaps_app` unless a case needs the superuser,
that an item holds one of six placements at a position no other item of its roadmap holds
there, checked at the end of each statement, bounded bilingual text and canonical
hyphen-per-level details, refused in time linear in the value; that its id is one across
every tenant and its links name entries of its own tenant; that row-level security
isolates tenants and the app never changes an item's keys or a link; and that every
write, a cascaded delete included, needs the open `'roadmap'` change set on its roadmap
and leaves allow-listed change summaries.
"""

import hashlib
import re
import uuid
from dataclasses import dataclass

import psycopg
import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError, ProgrammingError
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.database import session_info
from roadmaps_api.item_placements import ROADMAP_ITEM_PLACEMENTS
from roadmaps_api.models import (
    ROADMAP_ITEM_DETAILS_PATTERN,
    ChangeSummary,
    ItemOrganisation,
    ItemTag,
    RoadmapItem,
)
from roadmaps_api.repositories.change_set import (
    ListsChangeSetRepository,
    RoadmapChangeSetRepository,
)
from tests import harness, seeding

HASH_ONE = hashlib.sha256(b"item-payload-1").digest()
ITEM_TABLES = ("roadmap_items", "item_tags", "item_organisations")
ITEM_SUMMARY_FIELDS = {
    "placement",
    "position",
    "title_en",
    "title_cy",
    "description_en",
    "description_cy",
    "expected_outcome_en",
    "expected_outcome_cy",
    "phase_en",
    "phase_cy",
    "details_en",
    "details_cy",
}
# Tenant, roadmap, idempotency key and request hash: a `'system'` save.
OPEN_ROADMAP_SAVE = (
    b"SELECT change_set_id FROM public.open_roadmap_change_set_internal("
    b" %s, %s, 'save', 'system', NULL, 'test', %s, %s, NULL, NULL)"
)
SIGN_OFF_ROADMAP_INTERNAL = b"SELECT public.sign_off_roadmap_change_set_internal(%s, %s)"
# A Welsh letter is two UTF-8 bytes, so a bound counting bytes would refuse sooner.
WELSH_LETTER = "ŵ"
# A text literal as PostgreSQL deparses it in a constraint's definition.
TEXT_LITERAL = re.compile(r"'([^']*)'::text")


@dataclass(frozen=True)
class ItemsFixture:
    tenant_a: uuid.UUID
    tenant_b: uuid.UUID
    person_a: uuid.UUID
    tag_a: uuid.UUID
    organisation_a: uuid.UUID
    tag_b: uuid.UUID
    roadmap_a: uuid.UUID
    roadmap_a2: uuid.UUID
    roadmap_b: uuid.UUID
    item_a: uuid.UUID
    item_a2: uuid.UUID
    item_b: uuid.UUID


@pytest.fixture
def items_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> ItemsFixture:
    with harness.admin_session(worker_database) as session:
        tenant_a = seeding.tenant(session, "alpha").id
        tenant_b = seeding.tenant(session, "beta").id
        person_a = seeding.person(session, "Alice")[0].id
        with seeding.lists_change_set(session, tenant_a, "lists-a"):
            tag_a = seeding.tag(session, tenant_a, "Accessibility").id
            organisation_a = seeding.organisation(session, tenant_a, "National").id
        with seeding.lists_change_set(session, tenant_b, "lists-b"):
            tag_b = seeding.tag(session, tenant_b, "Accessibility").id
        roadmap_ids = {
            (tenant, slug): seeding.roadmap(session, tenant, slug).id
            for tenant, slug in ((tenant_a, "nhs-app"), (tenant_a, "portal"), (tenant_b, "nhs-app"))
        }
        # Roadmap A's item holds a tag and an organisation, the portal's none.
        links: dict[tuple[uuid.UUID, str], tuple[list[uuid.UUID], list[uuid.UUID]]] = {
            (tenant_a, "nhs-app"): ([tag_a], [organisation_a]),
            (tenant_a, "portal"): ([], []),
            (tenant_b, "nhs-app"): ([tag_b], []),
        }
        items: dict[tuple[uuid.UUID, str], uuid.UUID] = {}
        for (tenant, slug), roadmap_id in roadmap_ids.items():
            tag_ids, organisation_ids = links[tenant, slug]
            with seeding.roadmap_change_set(
                session, tenant, roadmap_id, f"items:{slug}", kind="save"
            ):
                items[tenant, slug] = seeding.roadmap_item(
                    session,
                    tenant,
                    roadmap_id,
                    "now",
                    1,
                    tag_ids=tag_ids,
                    organisation_ids=organisation_ids,
                ).id
        session.commit()
    return ItemsFixture(
        tenant_a=tenant_a,
        tenant_b=tenant_b,
        person_a=person_a,
        tag_a=tag_a,
        organisation_a=organisation_a,
        tag_b=tag_b,
        roadmap_a=roadmap_ids[tenant_a, "nhs-app"],
        roadmap_a2=roadmap_ids[tenant_a, "portal"],
        roadmap_b=roadmap_ids[tenant_b, "nhs-app"],
        item_a=items[tenant_a, "nhs-app"],
        item_a2=items[tenant_a, "portal"],
        item_b=items[tenant_b, "nhs-app"],
    )


def _person_session(sessions: sessionmaker[Session], env: ItemsFixture) -> Session:
    return sessions(info=session_info(tenant_id=env.tenant_a, person_id=env.person_a))


def _save(session: Session, env: ItemsFixture, roadmap_id: uuid.UUID, key: str) -> uuid.UUID:
    """Opens a person's `'save'` change set on one of tenant A's roadmaps."""
    repo = RoadmapChangeSetRepository(session, env.tenant_a, roadmap_id=roadmap_id, kind="save")
    return repo.open(idempotency_key=key, request_hash=HASH_ONE).change_set_id


def _sign_off(
    session: Session, env: ItemsFixture, roadmap_id: uuid.UUID, change_set_id: uuid.UUID
) -> None:
    RoadmapChangeSetRepository(session, env.tenant_a, roadmap_id=roadmap_id, kind="save").sign_off(
        change_set_id
    )


def _refusal(exc_info: pytest.ExceptionInfo[ProgrammingError]) -> str | None:
    orig = exc_info.value.orig
    assert isinstance(orig, psycopg.errors.RaiseException)
    return orig.diag.message_primary


def test_item_tables_hold_the_story_s_columns_keys_and_deferrable_positions(
    worker_admin: psycopg.Connection,
) -> None:
    # Catalog probes: no `public_id` (ADR-015 _STY-135 to STY-138 amendments_).
    columns = set(
        worker_admin.execute(
            "SELECT table_name, column_name, data_type, is_nullable"
            " FROM information_schema.columns"
            " WHERE table_schema = 'public' AND table_name = ANY(%s)",
            (list(ITEM_TABLES),),
        ).fetchall()
    )
    optional_text = {
        ("roadmap_items", f"{field}_{language}", "text", "YES")
        for field in ("description", "expected_outcome", "phase", "details")
        for language in ("en", "cy")
    }
    link_columns = {
        (table, column, data_type, "NO")
        for table, entry in (("item_tags", "tag_id"), ("item_organisations", "organisation_id"))
        for column, data_type in (
            ("id", "uuid"),
            ("tenant_id", "uuid"),
            ("roadmap_id", "uuid"),
            ("item_id", "uuid"),
            (entry, "uuid"),
            ("created_at", "timestamp with time zone"),
        )
    }
    assert columns == {
        ("roadmap_items", "id", "uuid", "NO"),
        ("roadmap_items", "tenant_id", "uuid", "NO"),
        ("roadmap_items", "roadmap_id", "uuid", "NO"),
        ("roadmap_items", "placement", "text", "NO"),
        ("roadmap_items", "position", "integer", "NO"),
        ("roadmap_items", "title_en", "text", "NO"),
        ("roadmap_items", "title_cy", "text", "YES"),
        ("roadmap_items", "created_at", "timestamp with time zone", "NO"),
        ("roadmap_items", "updated_at", "timestamp with time zone", "NO"),
        *optional_text,
        *link_columns,
    }

    # Each foreign key's delete action: a link goes with its item, nothing else cascades.
    actions = dict(
        worker_admin.execute(
            (
                "SELECT conname, confdeltype FROM pg_constraint"
                " WHERE contype = 'f' AND conrelid::regclass::text = ANY(%s)"
            ),
            (list(ITEM_TABLES),),
        ).fetchall()
    )
    assert actions == {
        "fk_roadmap_items_tenant_id_tenants": "r",
        "fk_roadmap_items_tenant_id_roadmap_id_roadmaps": "r",
        "fk_item_tags_tenant_id_tenants": "r",
        "fk_item_tags_tenant_id_item_id_roadmap_items": "c",
        "fk_item_tags_tenant_id_tag_id_tags": "r",
        "fk_item_organisations_tenant_id_tenants": "r",
        "fk_item_organisations_tenant_id_item_id_roadmap_items": "c",
        "fk_item_organisations_tenant_id_organisation_id_organisations": "r",
    }
    # Only the positions defer, and only to the end of their statement (D4).
    deferrable = worker_admin.execute(
        "SELECT conname, condeferred FROM pg_constraint"
        " WHERE condeferrable AND conrelid::regclass::text = ANY(%s)",
        (list(ITEM_TABLES),),
    ).fetchall()
    assert deferrable == [("uq_roadmap_items_tenant_id_roadmap_id_placement_position", False)]


def test_the_models_hold_the_placements_and_details_pattern_the_migration_checks(
    worker_admin: psycopg.Connection,
) -> None:
    """The models' copies, which request validation may reuse, are the database's (S1).

    The drift check compares no CHECK constraints (DEF-045), so this compares their literals.
    """
    modelled = {
        "ck_roadmap_items_placement": ROADMAP_ITEM_PLACEMENTS,
        "ck_roadmap_items_details_en_format": (ROADMAP_ITEM_DETAILS_PATTERN,),
        "ck_roadmap_items_details_cy_format": (ROADMAP_ITEM_DETAILS_PATTERN,),
    }
    # Catalog probe: each CHECK's literals as PostgreSQL deparses them.
    definitions = worker_admin.execute(
        "SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint"
        " WHERE contype = 'c' AND conrelid = 'public.roadmap_items'::regclass"
        " AND conname = ANY(%s)",
        (list(modelled),),
    ).fetchall()

    assert {
        name: tuple(TEXT_LITERAL.findall(definition)) for name, definition in definitions
    } == modelled


# Each refused value and the CHECK that refuses it; CHECKs run in name order, so a blank
# or Welsh-only details meets its format first.
_OPTIONAL_BOUNDS = {"phase": 100, "expected_outcome": 2000, "description": 4000, "details": 8000}
_FIELD_CASES: dict[str, tuple[dict[str, str], str]] = {
    "an unknown placement": ({"placement": "soon"}, "placement"),
    "position 0": ({"position": "0"}, "position_positive"),
    "a blank title_en": ({"title_en": " "}, "title_en_non_blank"),
    "a blank title_cy": ({"title_cy": " "}, "title_cy_non_blank"),
    "a 301-character title_en": ({"title_en": WELSH_LETTER * 301}, "title_en_max_length"),
    "a 301-character title_cy": ({"title_cy": WELSH_LETTER * 301}, "title_cy_max_length"),
    **{
        f"a blank {field}_en": (
            {f"{field}_en": " "},
            "details_en_format" if field == "details" else f"{field}_en_non_blank",
        )
        for field in _OPTIONAL_BOUNDS
    },
    **{
        f"{field}_cy without English": ({f"{field}_cy": "Cymraeg"}, f"{field}_cy_needs_en")
        for field in _OPTIONAL_BOUNDS
    },
    **{
        f"a blank {field}_cy": (
            {f"{field}_en": "English", f"{field}_cy": " "},
            "details_cy_format" if field == "details" else f"{field}_cy_needs_en",
        )
        for field in _OPTIONAL_BOUNDS
    },
    **{
        f"an over-length {field}_{language}": (
            {f"{field}_en": "English", f"{field}_cy": WELSH_LETTER * (bound + 1)}
            if language == "cy"
            else {f"{field}_en": WELSH_LETTER * (bound + 1)},
            f"{field}_{language}_max_length",
        )
        for field, bound in _OPTIONAL_BOUNDS.items()
        for language in ("en", "cy")
    },
}
# Canonical hyphen-per-level details (ADR-015 _STY-135 to STY-138 amendments_, D3).
_INVALID_DETAILS = {
    "a skip from level 0 to level 2": "Top\n-- Deep",
    "a first line at level 1": "- Nested",
    "a first line at level 2": "-- Nested",
    "a level 2 line after a level 0 line": "Top\n- One\nTop again\n-- Deep",
    "a third level": "Top\n- One\n-- Two\n--- Three",
    "a hyphen opening a line's text": "Top\n- -Nested",
    "a hyphen opening the first line": "-Top",
    "a level with no space": "Top\n-Nested",
    "two spaces after a level": "Top\n-  Nested",
    "a blank line": "Top\n\nNext",
    "a line of a level alone": "Top\n- ",
    "a leading line break": "\nTop",
    "a trailing line break": "Top\n",
    "a carriage return": "Top\r\n- Nested",
    "a lone carriage return": "Top\r- Nested",
    "a tab": "Top\tTabbed",
    "a leading space": " Top",
    "a trailing space": "Top ",
    "a trailing space on a nested line": "Top\n- Nested ",
    "a control character": "Top\x01",
    "an escape character": "Top\x1b",
    "a delete character": "Top\x7f",
    "an empty value": "",
}
_VALID_DETAILS = {
    "one line": "Top",
    "one character per level": "a\n- b\n-- c",
    "every move between levels": "Top\n- One\n-- Two\n-- Two more\n- One more\n-- Two\nTop again",
    "hyphens and runs of spaces inside a line's text": "Top  with   runs - and -dash-",
    "Welsh letters": f"Gwasanaeth {WELSH_LETTER}\n- Ar gael",
}


def _insert_item(**columns: str) -> tuple[bytes, dict[str, object]]:
    """An insert of an item on roadmap A, its columns given beside the defaults."""
    row = {"placement": "now", "position": "1", "title_en": "Valid", **columns}
    statement = (
        f"INSERT INTO public.roadmap_items (tenant_id, roadmap_id, {', '.join(row)})"  # noqa: S608 - fixed test columns
        f" VALUES (%(t)s, %(r)s, {', '.join(f'%({column})s' for column in row)})"
    )
    return statement.encode(), row


def test_item_checks_refuse_rows_out_of_shape_and_admit_canonical_details(
    items_env: ItemsFixture, worker_admin: psycopg.Connection
) -> None:
    cases = {
        **{
            name: (columns, f"ck_roadmap_items_{check}")
            for name, (columns, check) in _FIELD_CASES.items()
        },
        **{
            f"details_en with {name}": ({"details_en": value}, "ck_roadmap_items_details_en_format")
            for name, value in _INVALID_DETAILS.items()
        },
        "details_cy with a skip from level 0 to level 2": (
            {"details_en": "Top", "details_cy": "Top\n-- Deep"},
            "ck_roadmap_items_details_cy_format",
        ),
    }
    ids = {"t": items_env.tenant_a, "r": items_env.roadmap_a}
    # Raw SQL under a change set on roadmap A, on a transaction the test rolls back: each
    # insert is under test, a refused one in a savepoint of its own.
    with worker_admin.transaction(force_rollback=True):
        worker_admin.execute(
            OPEN_ROADMAP_SAVE, (items_env.tenant_a, items_env.roadmap_a, "checks", HASH_ONE)
        )
        for name, (columns, constraint) in cases.items():
            statement, row = _insert_item(**{"position": "2", **columns})
            with (
                pytest.raises(psycopg.errors.CheckViolation) as exc_info,
                worker_admin.transaction(),
            ):
                worker_admin.execute(statement, {**ids, **row})
            assert exc_info.value.diag.constraint_name == constraint, name

        for position, (name, value) in enumerate(_VALID_DETAILS.items(), start=10):
            statement, row = _insert_item(
                position=str(position), details_en=value, details_cy=value
            )
            assert worker_admin.execute(statement, {**ids, **row}).rowcount == 1, name


def _outline(length: int) -> str:
    """Well-formed details of exactly `length` characters, every level and move in it."""
    lines = "\n".join(["Top", "- One", "-- Two", "-- Two more", "- One more"] * length)
    # Cut short of a line's end, then pad that line's text back to the length.
    cut = lines[:length].rstrip("\n -")
    return cut + "x" * (length - len(cut))


def test_details_at_their_bound_are_judged_promptly(
    items_env: ItemsFixture, worker_admin: psycopg.Connection
) -> None:
    """A worst case at 8000 characters is admitted, and one past it refused, within 1 s."""
    one_line_of_spaces = "a" + " " * 7998 + "a"
    accepted = {"an outline": _outline(8000), "a line of spaces": one_line_of_spaces}
    refused = {
        # Its format holds to the last character, which no line may end on.
        "a line of spaces ending on one": ("a" + " " * 7999, "ck_roadmap_items_details_en_format"),
        "an outline one past the bound": (_outline(8001), "ck_roadmap_items_details_en_max_length"),
        "a line of spaces one past the bound": (
            "a" + " " * 7999 + "a",
            "ck_roadmap_items_details_en_max_length",
        ),
    }
    assert {len(value) for value in accepted.values()} == {8000}
    ids = {"t": items_env.tenant_a, "r": items_env.roadmap_a}
    # Raw SQL, as above; a statement past the timeout fails as cancelled, not as checked.
    with worker_admin.transaction(force_rollback=True):
        worker_admin.execute("SET LOCAL statement_timeout = '1s'")
        worker_admin.execute(
            OPEN_ROADMAP_SAVE, (items_env.tenant_a, items_env.roadmap_a, "bound", HASH_ONE)
        )
        for position, (name, value) in enumerate(accepted.items(), start=10):
            statement, row = _insert_item(position=str(position), details_en=value)
            assert worker_admin.execute(statement, {**ids, **row}).rowcount == 1, name
        for name, (value, constraint) in refused.items():
            statement, row = _insert_item(position="2", details_en=value)
            with (
                pytest.raises(psycopg.errors.CheckViolation) as exc_info,
                worker_admin.transaction(),
            ):
                worker_admin.execute(statement, {**ids, **row})
            assert exc_info.value.diag.constraint_name == constraint, name


def test_one_statement_reorders_a_placement_and_a_duplicate_fails_at_its_statement(
    sessions: sessionmaker[Session], items_env: ItemsFixture
) -> None:
    env = items_env
    with _person_session(sessions, env) as session:
        change_set_id = _save(session, env, env.roadmap_a, "reorder")
        second = RoadmapItem(
            tenant_id=env.tenant_a,
            roadmap_id=env.roadmap_a,
            placement="now",
            position=2,
            title_en="Second",
        )
        # The same position in another placement is no clash.
        later = RoadmapItem(
            tenant_id=env.tenant_a,
            roadmap_id=env.roadmap_a,
            placement="later",
            position=1,
            title_en="Later",
        )
        session.add_all([second, later])
        session.flush()

        # The swap's first row meets the second's position before the statement ends.
        session.execute(
            text(
                "UPDATE public.roadmap_items AS i SET position = v.position"
                " FROM (VALUES (CAST(:first AS uuid), 2), (CAST(:second AS uuid), 1))"
                "   AS v (id, position)"
                " WHERE i.id = v.id"
            ),
            {"first": env.item_a, "second": second.id},
        )
        clash = RoadmapItem(
            tenant_id=env.tenant_a,
            roadmap_id=env.roadmap_a,
            placement="now",
            position=1,
            title_en="Clash",
        )
        with pytest.raises(IntegrityError) as duplicate, session.begin_nested():
            session.add(clash)
        second_id = second.id
        _sign_off(session, env, env.roadmap_a, change_set_id)
        session.commit()

        positions = dict(
            session.execute(
                select(RoadmapItem.id, RoadmapItem.position).where(
                    RoadmapItem.roadmap_id == env.roadmap_a, RoadmapItem.placement == "now"
                )
            ).all()
        )
    assert isinstance(duplicate.value.orig, psycopg.errors.UniqueViolation)
    assert (
        duplicate.value.orig.diag.constraint_name
        == "uq_roadmap_items_tenant_id_roadmap_id_placement_position"
    )
    assert positions == {env.item_a: 2, second_id: 1}


def test_rls_isolates_item_tables_and_ids_and_links_stay_in_their_tenant(
    sessions: sessionmaker[Session], items_env: ItemsFixture, worker_admin: psycopg.Connection
) -> None:
    env = items_env
    models = (RoadmapItem, ItemTag, ItemOrganisation)
    # Unset tenant: nothing to read.
    with sessions(info=session_info(person_id=env.person_a)) as session:
        for model in models:
            assert list(session.scalars(select(model))) == [], model
    with _person_session(sessions, env) as session:
        assert set(session.scalars(select(RoadmapItem.id))) == {env.item_a, env.item_a2}
        assert {link.tag_id for link in session.scalars(select(ItemTag))} == {env.tag_a}
        assert {link.item_id for link in session.scalars(select(ItemOrganisation))} == {env.item_a}
        _save(session, env, env.roadmap_a, "rls")
        # Tenant B's item is invisible to delete...
        deleted = session.connection().execute(
            text("DELETE FROM public.roadmap_items WHERE id = :id"), {"id": env.item_b}
        )
        assert deleted.rowcount == 0
        # ...and a row for tenant B fails RLS WITH CHECK before any trigger.
        with pytest.raises(ProgrammingError) as insert_exc, session.begin_nested():
            session.execute(
                text(
                    "INSERT INTO public.roadmap_items"
                    " (tenant_id, roadmap_id, placement, position, title_en)"
                    " VALUES (:t, :r, 'now', 5, 'Elsewhere')"
                ),
                {"t": env.tenant_b, "r": env.roadmap_b},
            )
        assert isinstance(insert_exc.value.orig, psycopg.errors.InsufficientPrivilege)

        # An item's keys and timestamp of record never change, and a link never does.
        for statement in (
            "UPDATE public.roadmap_items SET id = uuidv7()",
            "UPDATE public.roadmap_items SET tenant_id = :t",
            "UPDATE public.roadmap_items SET roadmap_id = :r",
            "UPDATE public.roadmap_items SET created_at = now()",
            "UPDATE public.item_tags SET tag_id = tag_id",
            "UPDATE public.item_organisations SET organisation_id = organisation_id",
            *(f"TRUNCATE public.{table}" for table in ITEM_TABLES),
        ):
            with pytest.raises(ProgrammingError) as exc_info, session.begin_nested():
                session.execute(text(statement), {"t": env.tenant_b, "r": env.roadmap_a2})
            assert isinstance(exc_info.value.orig, psycopg.errors.InsufficientPrivilege), statement
        session.rollback()

    # Raw SQL under a change set on roadmap A, on transactions the test rolls back: each
    # refused insert is under test. An item's id is one across tenants; a link names its
    # item's roadmap and its own tenant's entry.
    for statement, params, constraint in (
        (
            (
                "INSERT INTO public.roadmap_items (id, tenant_id, roadmap_id, placement, position,"
                " title_en) VALUES (%s, %s, %s, 'now', 9, 'Copied')"
            ),
            (env.item_b, env.tenant_a, env.roadmap_a),
            "pk_roadmap_items",
        ),
        (
            (
                "INSERT INTO public.item_tags (tenant_id, roadmap_id, item_id, tag_id)"
                " VALUES (%s, %s, %s, %s)"
            ),
            (env.tenant_a, env.roadmap_a, env.item_a, env.tag_b),
            "fk_item_tags_tenant_id_tag_id_tags",
        ),
        (
            (
                "INSERT INTO public.item_tags (tenant_id, roadmap_id, item_id, tag_id)"
                " VALUES (%s, %s, %s, %s)"
            ),
            (env.tenant_a, env.roadmap_a, env.item_a2, env.tag_a),
            "fk_item_tags_tenant_id_item_id_roadmap_items",
        ),
        (
            (
                "INSERT INTO public.item_organisations (tenant_id, roadmap_id, item_id,"
                " organisation_id) VALUES (%s, %s, %s, %s)"
            ),
            (env.tenant_a, env.roadmap_a, env.item_a2, env.organisation_a),
            "fk_item_organisations_tenant_id_item_id_roadmap_items",
        ),
        (
            (
                "INSERT INTO public.item_tags (tenant_id, roadmap_id, item_id, tag_id)"
                " VALUES (%s, %s, %s, %s)"
            ),
            (env.tenant_a, env.roadmap_a, env.item_a, env.tag_a),
            "uq_item_tags_tenant_id_item_id_tag_id",
        ),
        (
            (
                "INSERT INTO public.item_organisations (tenant_id, roadmap_id, item_id,"
                " organisation_id) VALUES (%s, %s, %s, %s)"
            ),
            (env.tenant_a, env.roadmap_a, env.item_a, env.organisation_a),
            "uq_item_organisations_tenant_id_item_id_organisation_id",
        ),
    ):
        with worker_admin.transaction(force_rollback=True):
            worker_admin.execute(OPEN_ROADMAP_SAVE, (env.tenant_a, env.roadmap_a, "keys", HASH_ONE))
            with pytest.raises(psycopg.errors.IntegrityError) as exc_info:
                worker_admin.execute(statement.encode(), params)
        assert exc_info.value.diag.constraint_name == constraint, constraint


def test_guard_refuses_item_writes_outside_the_open_change_set_on_their_roadmap(
    sessions: sessionmaker[Session], items_env: ItemsFixture, worker_admin: psycopg.Connection
) -> None:
    env = items_env
    writes = {
        "roadmap_items": text("UPDATE public.roadmap_items SET title_cy = 'Newydd' WHERE id = :id"),
        "item_tags": text("DELETE FROM public.item_tags WHERE item_id = :id"),
        "item_organisations": text("DELETE FROM public.item_organisations WHERE item_id = :id"),
    }
    for table, write in writes.items():
        # No change set at all.
        with _person_session(sessions, env) as session:
            with pytest.raises(ProgrammingError) as none_exc:
                session.execute(write, {"id": env.item_a})
            assert _refusal(none_exc) == "roadmap write requires an open change set", table

        # Inside another scope's change set.
        with _person_session(sessions, env) as session:
            ListsChangeSetRepository(session, env.tenant_a).open(
                idempotency_key="lists", request_hash=HASH_ONE
            )
            with pytest.raises(ProgrammingError) as scope_exc:
                session.execute(write, {"id": env.item_a})
            assert _refusal(scope_exc) == "write outside open change set scope", table

        # Inside a change set on another roadmap of the tenant.
        with _person_session(sessions, env) as session:
            _save(session, env, env.roadmap_a2, "other")
            with pytest.raises(ProgrammingError) as other_exc:
                session.execute(write, {"id": env.item_a})
            assert _refusal(other_exc) == "write outside open change set scope", table

        # After sign-off, at once.
        with _person_session(sessions, env) as session:
            change_set_id = _save(session, env, env.roadmap_a, "signed")
            _sign_off(session, env, env.roadmap_a, change_set_id)
            with pytest.raises(ProgrammingError) as after_exc:
                session.execute(write, {"id": env.item_a})
            assert _refusal(after_exc) == "write after change set sign-off is forbidden", table

    # Writes a writer RLS and the app's grants do not hold could try under tenant A's
    # change set on roadmap A. The superuser stands in for that writer; each refused
    # statement is the write under test, and the guard, not the summary after it, refuses.
    for statement, params, message in (
        (
            "UPDATE public.roadmap_items SET title_cy = 'B' WHERE id = %s",
            (env.item_b,),
            "write outside open change set scope",
        ),
        (
            "DELETE FROM public.item_tags WHERE item_id = %s",
            (env.item_b,),
            "write outside open change set scope",
        ),
        # An item with no link, so no foreign key refuses a key change first.
        (
            "UPDATE public.roadmap_items SET id = uuidv7() WHERE title_en = 'Unlinked'",
            (),
            "roadmap item keys never change",
        ),
        (
            "UPDATE public.roadmap_items SET roadmap_id = %s WHERE title_en = 'Unlinked'",
            (env.roadmap_a2,),
            "roadmap item keys never change",
        ),
        (
            (
                "UPDATE public.roadmap_items SET tenant_id = %s, roadmap_id = %s"
                " WHERE title_en = 'Unlinked'"
            ),
            (env.tenant_b, env.roadmap_b),
            "roadmap item keys never change",
        ),
        (
            "UPDATE public.item_tags SET created_at = now() WHERE item_id = %s",
            (env.item_a,),
            "roadmap item links are never updated",
        ),
        (
            "UPDATE public.item_organisations SET created_at = now() WHERE item_id = %s",
            (env.item_a,),
            "roadmap item links are never updated",
        ),
    ):
        with worker_admin.transaction(force_rollback=True):
            worker_admin.execute(
                OPEN_ROADMAP_SAVE, (env.tenant_a, env.roadmap_a, "guard", HASH_ONE)
            )
            worker_admin.execute(
                "INSERT INTO public.roadmap_items (tenant_id, roadmap_id, placement, position,"
                " title_en) VALUES (%s, %s, 'later', 1, 'Unlinked')",
                (env.tenant_a, env.roadmap_a),
            )
            with pytest.raises(psycopg.errors.RaiseException) as exc_info:
                worker_admin.execute(statement.encode(), params)
        assert exc_info.value.diag.message_primary == message, statement
        assert "guard_roadmap_item_write()" in (exc_info.value.diag.context or ""), statement


def test_item_writes_record_allow_listed_summaries_and_a_delete_cascades_to_links(
    sessions: sessionmaker[Session], items_env: ItemsFixture, worker_database: str
) -> None:
    env = items_env
    with _person_session(sessions, env) as session:
        added_id = _save(session, env, env.roadmap_a, "add")
        item = RoadmapItem(
            tenant_id=env.tenant_a,
            roadmap_id=env.roadmap_a,
            placement="next",
            position=1,
            title_en="Repeat prescriptions",
            phase_en="Discovery",
            details_en="Top\n- Nested",
        )
        session.add(item)
        session.flush()
        session.add_all(
            [
                ItemTag(
                    tenant_id=env.tenant_a,
                    roadmap_id=env.roadmap_a,
                    item_id=item.id,
                    tag_id=env.tag_a,
                ),
                ItemOrganisation(
                    tenant_id=env.tenant_a,
                    roadmap_id=env.roadmap_a,
                    item_id=item.id,
                    organisation_id=env.organisation_a,
                ),
            ]
        )
        session.flush()
        _sign_off(session, env, env.roadmap_a, added_id)
        session.commit()
        item_id = item.id

    with _person_session(sessions, env) as session:
        changed_id = _save(session, env, env.roadmap_a, "change")
        changed = session.get_one(RoadmapItem, item_id)
        changed.title_cy = "Presgripsiynau"
        changed.position = 2
        session.execute(text("DELETE FROM public.item_tags WHERE item_id = :id"), {"id": item_id})
        session.flush()
        _sign_off(session, env, env.roadmap_a, changed_id)
        session.commit()

    # Deleting the item takes its remaining links with it, each summarised.
    with _person_session(sessions, env) as session:
        removed_id = _save(session, env, env.roadmap_a, "remove")
        session.execute(text("DELETE FROM public.roadmap_items WHERE id = :id"), {"id": item_id})
        _sign_off(session, env, env.roadmap_a, removed_id)
        session.commit()

    with harness.admin_session(worker_database) as session:
        summaries = {
            change_set_id: [
                (s.entity_type, s.entity_id, s.action, s.field, s.old_value, s.new_value)
                for s in session.scalars(
                    select(ChangeSummary)
                    .where(ChangeSummary.change_set_id == change_set_id)
                    .order_by(ChangeSummary.entity_type, ChangeSummary.field)
                )
            ]
            for change_set_id in (added_id, changed_id, removed_id)
        }
        links_left = session.scalars(
            select(ItemOrganisation.id).where(ItemOrganisation.item_id == item_id)
        ).all()
    fields = dict.fromkeys(ITEM_SUMMARY_FIELDS) | {
        "placement": "next",
        "position": 1,
        "title_en": "Repeat prescriptions",
        "phase_en": "Discovery",
        "details_en": "Top\n- Nested",
    }
    tag_link = {"tag_id": str(env.tag_a)}
    organisation_link = {"organisation_id": str(env.organisation_a)}
    assert summaries[added_id] == [
        ("item_organisation", item_id, "added", None, None, organisation_link),
        ("item_tag", item_id, "added", None, None, tag_link),
        ("roadmap_item", item_id, "added", None, None, fields),
    ]
    assert summaries[changed_id] == [
        ("item_tag", item_id, "removed", None, tag_link, None),
        ("roadmap_item", item_id, "changed", "position", 1, 2),
        ("roadmap_item", item_id, "changed", "title_cy", None, "Presgripsiynau"),
    ]
    assert summaries[removed_id] == [
        ("item_organisation", item_id, "removed", None, organisation_link, None),
        (
            "roadmap_item",
            item_id,
            "removed",
            None,
            fields | {"position": 2, "title_cy": "Presgripsiynau"},
            None,
        ),
    ]
    assert links_left == []


def test_the_item_summary_refuses_a_table_it_does_not_know(
    items_env: ItemsFixture, worker_admin: psycopg.Connection
) -> None:
    # Raw SQL on a transaction the test rolls back: the summary routine on a table of the
    # test's own, which only the superuser may attach it to.
    with worker_admin.transaction(force_rollback=True):
        worker_admin.execute("CREATE TABLE public.unknown_items (tenant_id uuid, id uuid)")
        worker_admin.execute(
            "CREATE TRIGGER summary AFTER INSERT ON public.unknown_items"
            " FOR EACH ROW EXECUTE FUNCTION public.record_roadmap_item_change_summary()"
        )
        worker_admin.execute(
            OPEN_ROADMAP_SAVE, (items_env.tenant_a, items_env.roadmap_a, "unknown", HASH_ONE)
        )
        with pytest.raises(psycopg.errors.RaiseException) as exc_info:
            worker_admin.execute(
                "INSERT INTO public.unknown_items VALUES (%s, uuidv7())", (items_env.tenant_a,)
            )
    assert exc_info.value.diag.message_primary == "unsupported table for roadmap item summary"
