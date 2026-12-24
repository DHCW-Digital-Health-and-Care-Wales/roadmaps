"""STY-165 S1-S4: the Sheets import's writer, as `roadmaps_migrator` switched to the owner.

Proves against real PostgreSQL 18, as `roadmaps_migrator_login` (never a superuser), that
the owner finds a tenant by its exact slug alone; that an import writes a validated plan
into an empty tenant as one batch of `'import'` and `'publish'` change sets, under forced
row-level security, which the site reader then serves; and that it refuses, writing
nothing, a missing or populated tenant, an unsafe login and a plan the database refuses
part way. Rows are read back over the superuser's session (`tests/integration/AGENTS.md`).
"""

import io
import re
from collections import Counter
from collections.abc import Callable, Generator, Iterator
from contextlib import AbstractContextManager, contextmanager
from dataclasses import replace
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Final, LiteralString
from uuid import UUID

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg import sql
from sqlalchemy import Engine, func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError

from roadmaps_api.app import create_app
from roadmaps_api.database import PUBLIC_TENANT_SLUG_SETTING
from roadmaps_api.database_url import DatabaseMode
from roadmaps_api.models import (
    Base,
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
    Snapshot,
    Tag,
    TenantScope,
)
from roadmaps_api.roles import MIGRATION_ROLE
from roadmaps_api.settings import MIGRATION_DATABASE_URL
from roadmaps_api.sheets_import.cli import EXIT_OK, EXIT_QUARANTINED, EXIT_REFUSED, main
from roadmaps_api.sheets_import.plan import ImportPlan
from roadmaps_api.sheets_import.sources import DirectorySource
from roadmaps_api.sheets_import.spreadsheet import read_spreadsheet
from roadmaps_api.sheets_import.validate import validate
from roadmaps_api.sheets_import.writer import (
    ImportRefusedError,
    Refusal,
    Written,
    import_engine,
    write_plan,
)
from tests import harness, seeding
from tests.support import make_public_settings
from tools.bootstrap_database import LOCAL_PASSWORD, libpq_url

FIXTURES: Final = Path(__file__).parents[4] / "fixtures" / "sheets"
LATEST: Final = date(2026, 12, 10)
NOW: Final = datetime(2026, 12, 9, 12, tzinfo=UTC)
RUN_ID: Final = "roadmaps-import-sheets-x7k2p"
SLUG: Final = "dhcw"


def fixture_plan() -> ImportPlan:
    return validate(read_spreadsheet(DirectorySource(FIXTURES)), latest_date=LATEST).plan


@pytest.fixture
def tenant(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> UUID:
    """DHCW with its access alone, as `tools.seed --access-only` leaves it, and a neighbour.

    The neighbour has lists and a published roadmap of its own, which no import touches.
    """
    with harness.admin_session(worker_database) as session:
        dhcw = seeding.tenant(session, SLUG).id
        with seeding.access_change_set(session, dhcw, "access"):
            seeding.shipped_roles(session, dhcw)
        other = seeding.tenant(session, "other").id
        with seeding.lists_change_set(session, other, "other-lists"):
            seeding.family(session, other, "Single Record")
        seeding.roadmap(session, other, "other-roadmap", published=True)
        session.commit()
    return dhcw


@pytest.fixture
def engine(worker_database: str) -> Iterator[Engine]:
    engine = import_engine(harness.migration_url(worker_database), DatabaseMode.PASSWORD)
    try:
        yield engine
    finally:
        engine.dispose()


@contextmanager
def as_owner(worker_database: str, **settings: str) -> Generator[psycopg.Connection]:
    """A transaction as the migration login switched to the owner, each setting set in it."""
    with (
        psycopg.connect(libpq_url(harness.migration_url(worker_database))) as connection,
        connection.transaction(),
    ):
        connection.execute(b"SET LOCAL ROLE roadmaps_owner")
        for name, value in settings.items():
            connection.execute("SELECT set_config(%s, %s, true)", (name, value))
        yield connection


SLUGS = {
    "no slug set": ({}, set()),
    "an empty slug": ({PUBLIC_TENANT_SLUG_SETTING: ""}, set()),
    "dhcw's exact slug": ({PUBLIC_TENANT_SLUG_SETTING: "dhcw"}, {"dhcw"}),
    "other's exact slug": ({PUBLIC_TENANT_SLUG_SETTING: "other"}, {"other"}),
    "a slug in another case": ({PUBLIC_TENANT_SLUG_SETTING: "DHCW"}, set()),
    "a slug's prefix": ({PUBLIC_TENANT_SLUG_SETTING: "dhc"}, set()),
}


@pytest.mark.parametrize(("settings", "slugs"), SLUGS.values(), ids=SLUGS)
def test_the_owner_finds_a_tenant_by_its_exact_slug_alone(
    worker_database: str,
    tenant: UUID,  # noqa: ARG001 - the tenants to find
    settings: dict[str, str],
    slugs: set[str],
) -> None:
    # Raw SQL: the read is the owner's own, under forced row-level security.
    with as_owner(worker_database, **settings) as connection:
        found = connection.execute(b"SELECT slug FROM public.tenants").fetchall()

    assert {slug for (slug,) in found} == slugs


def test_an_import_writes_one_batch_of_import_and_publish_change_sets(
    worker_database: str, tenant: UUID, engine: Engine
) -> None:
    plan = fixture_plan()

    written = write_plan(engine, plan, tenant_slug=SLUG, run_id=RUN_ID)

    assert written == Written(
        batch_ref=written.batch_ref,
        roadmaps=3,
        published=2,
        items=sum(len(roadmap.items) for roadmap in plan.roadmaps),
        families=len(plan.families),
        tags=len(plan.tags),
    )
    assert written.batch_ref.version == 7
    with harness.admin_session(worker_database) as session:
        change_sets = session.scalars(
            select(ChangeSet).where(ChangeSet.tenant_id == tenant, ChangeSet.scope != "access")
        ).all()
        roadmaps = {
            row.slug: row
            for row in session.scalars(select(Roadmap).where(Roadmap.tenant_id == tenant))
        }
        snapshots = session.scalars(select(Snapshot).where(Snapshot.tenant_id == tenant)).all()
        publications = session.scalars(
            select(Publication).where(Publication.tenant_id == tenant)
        ).all()
        summarised = set(
            session.scalars(
                select(ChangeSummary.change_set_id).where(ChangeSummary.tenant_id == tenant)
            )
        )
        summarised_tags = set(
            session.scalars(
                select(ChangeSummary.new_value["name_en"].astext).where(
                    ChangeSummary.tenant_id == tenant,
                    ChangeSummary.entity_type == "tag",
                    ChangeSummary.action == "added",
                )
            )
        )
        lists_revision = session.get_one(TenantScope, (tenant, "lists")).revision
        lists = {
            model.__tablename__: session.scalar(
                select(func.count()).select_from(model).where(model.tenant_id == tenant)
            )
            for model in (
                Category,
                Organisation,
                Family,
                Tag,
                RoadmapItem,
                ItemTag,
                ItemOrganisation,
            )
        }
        categories = session.execute(
            select(Category.key, Category.position, Category.name_en, Category.name_cy)
            .where(Category.tenant_id == tenant)
            .order_by(Category.position)
        ).all()
        organisations = session.execute(
            select(
                Organisation.key,
                Organisation.abbreviation_en,
                Organisation.abbreviation_cy,
                Organisation.short_name_en,
                Organisation.short_name_cy,
                Organisation.name_cy,
            )
            .where(Organisation.tenant_id == tenant)
            .order_by(Organisation.key)
        ).all()
        product_a = roadmaps["producta"]
        family_name = session.scalar(select(Family.name_en).where(Family.id == product_a.family_id))
        category_key = session.scalar(
            select(Category.key).where(Category.id == product_a.category_id)
        )
        positions = session.execute(
            select(RoadmapItem.roadmap_id, RoadmapItem.placement, RoadmapItem.position).where(
                RoadmapItem.tenant_id == tenant
            )
        ).all()

    # One lists import, one import per roadmap and one publish per `Enabled = Yes`, all one
    # batch by the import's system actor.
    assert Counter((cs.scope, cs.kind, cs.revision) for cs in change_sets) == {
        ("lists", "import", 1): 1,
        ("roadmap", "import", 1): 3,
        ("roadmap", "publish", 2): 2,
    }
    assert {(cs.actor_kind, cs.actor_person_id, cs.actor_ref) for cs in change_sets} == {
        ("system", None, f"sheets-import:{RUN_ID}")
    }
    assert {cs.batch_ref for cs in change_sets} == {written.batch_ref}
    # Every change set has its summaries, and the lists stand at the import's revision.
    assert summarised >= {cs.id for cs in change_sets}
    assert lists_revision == 1

    # The lists' snapshot at schema 4, each roadmap's at schema 2 on lists revision 1.
    assert sorted((s.scope, s.schema_version, s.lists_revision) for s in snapshots) == [
        ("lists", 4, None),
        *[("roadmap", 2, 1)] * 3,
    ]
    # Every tag the import added is in its summaries, and none in that snapshot (CHO-134 S1).
    [lists_snapshot] = [s for s in snapshots if s.scope == "lists"]
    assert set(lists_snapshot.content) == {"families", "categories", "organisations"}
    assert summarised_tags == {tag.name.en for tag in plan.tags}
    import_snapshot = {s.scope_id: s.id for s in snapshots if s.scope == "roadmap"}
    publish_change_set = {cs.scope_id: cs.id for cs in change_sets if cs.kind == "publish"}
    assert sorted(
        (p.roadmap_id, p.snapshot_id, p.published_by_change_set_id, p.ended_at)
        for p in publications
    ) == sorted(
        (roadmap.id, import_snapshot[roadmap.id], publish_change_set[roadmap.id], None)
        for slug, roadmap in roadmaps.items()
        if slug in {"producta", "productb"}
    )
    assert set(roadmaps) == {"producta", "productb", "productc"}

    # The built-in lists and the sheet's own.
    assert lists == {
        "categories": 6,
        "organisations": 14,
        "families": len(plan.families),
        "tags": len(plan.tags),
        "roadmap_items": written.items,
        "item_tags": sum(len(i.tag_keys) for r in plan.roadmaps for i in r.items),
        "item_organisations": sum(len(i.organisation_keys) for r in plan.roadmaps for i in r.items),
    }
    assert categories == [(c.key, c.position, c.name_en, c.name_cy) for c in plan.categories]
    assert organisations == [
        (
            o.key,
            o.abbreviation_en,
            o.abbreviation_cy,
            o.short_name_en,
            o.short_name_cy,
            o.name_cy,
        )
        for o in sorted(plan.organisations, key=lambda o: o.key)
    ]
    assert (family_name, category_key, product_a.last_updated, product_a.product_lead) == (
        "Single Record",
        "gp-community-services",
        date(2026, 10, 1),
        "Alex Jones",
    )
    # Positions 1..n within each placement of each roadmap, as the plan placed them.
    by_placement = Counter((roadmap_id, placement) for roadmap_id, placement, _ in positions)
    assert sorted(positions) == sorted(
        (roadmap_id, placement, position)
        for (roadmap_id, placement), count in by_placement.items()
        for position in range(1, count + 1)
    )


def test_the_site_reader_serves_the_imported_published_roadmaps_alone(
    worker_database: str,
    tenant: UUID,  # noqa: ARG001 - the tenant imported into
    engine: Engine,
) -> None:
    write_plan(engine, fixture_plan(), tenant_slug=SLUG, run_id=RUN_ID)

    settings = make_public_settings(harness.site_reader_url(worker_database))
    with TestClient(create_app(settings)) as client:
        response = client.get(f"/api/v1/public/{SLUG}/roadmaps")

    assert response.status_code == 200
    roadmaps = {roadmap["slug"]: roadmap for roadmap in response.json()["roadmaps"]}
    assert set(roadmaps) == {"producta", "productb"}
    assert roadmaps["productb"]["family"]["name"] == {
        "en": "Medicines & Diagnostics",
        "cy": "Meddyginiaethau a Diagnosteg",
    }


def write_without_history(worker_database: str, row: Base) -> None:
    """A list row written with triggers off, as no writer can: the import's last guard."""
    with harness.admin_session(worker_database) as session:
        session.execute(text("SET LOCAL session_replication_role = replica"))
        session.add(row)
        session.commit()


def raw_list_rows(tenant: UUID) -> dict[str, Base]:
    return {
        "families": Family(tenant_id=tenant, name_en="Raw", colour="#000000"),
        "categories": Category(tenant_id=tenant, name_en="Raw", key="raw", position=1),
        "organisations": Organisation(
            tenant_id=tenant, name_en="Raw", key="raw", short_name_en="Raw"
        ),
        "tags": Tag(tenant_id=tenant, name_en="Raw"),
    }


def populate_lists(worker_database: str, tenant: UUID) -> None:
    """A signed-off lists change set that left no row, so its revision alone shows."""
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, tenant, "lists"):
            pass
        session.commit()


def populate_roadmap(worker_database: str, tenant: UUID) -> None:
    with harness.admin_session(worker_database) as session:
        seeding.roadmap(session, tenant, "existing-roadmap")
        session.commit()


POPULATED = {
    "lists history without rows": populate_lists,
    "a roadmap": populate_roadmap,
    **{
        f"a {table} row without history": (
            lambda database, tenant, table=table: write_without_history(
                database, raw_list_rows(tenant)[table]
            )
        )
        for table in ("families", "categories", "organisations", "tags")
    },
}


@pytest.mark.parametrize("populate", POPULATED.values(), ids=POPULATED)
def test_a_populated_tenant_is_refused_and_left_as_it_was(
    worker_database: str, tenant: UUID, engine: Engine, populate: Callable[[str, UUID], None]
) -> None:
    populate(worker_database, tenant)
    before = table_counts(worker_database)

    with pytest.raises(ImportRefusedError) as refused:
        write_plan(engine, fixture_plan(), tenant_slug=SLUG, run_id=RUN_ID)

    assert refused.value.refusal is Refusal.TENANT_NOT_EMPTY
    assert table_counts(worker_database) == before


COUNTED: Final[tuple[type[Base], ...]] = (
    ChangeSet,
    Snapshot,
    Publication,
    Family,
    Category,
    Organisation,
    Tag,
    Roadmap,
    RoadmapItem,
)


def table_counts(worker_database: str) -> dict[str, int]:
    """Each history and working table's row count, across every tenant."""
    return {model.__tablename__: harness.count_rows(worker_database, model) for model in COUNTED}


def test_a_second_import_into_the_same_tenant_is_refused(
    worker_database: str,
    tenant: UUID,  # noqa: ARG001 - the tenant imported into
    engine: Engine,
) -> None:
    write_plan(engine, fixture_plan(), tenant_slug=SLUG, run_id=RUN_ID)
    after_first = table_counts(worker_database)

    with pytest.raises(ImportRefusedError) as refused:
        write_plan(engine, fixture_plan(), tenant_slug=SLUG, run_id="second")

    assert refused.value.refusal is Refusal.TENANT_NOT_EMPTY
    assert table_counts(worker_database) == after_first


def test_a_tenant_no_slug_names_is_refused(
    worker_database: str,
    tenant: UUID,  # noqa: ARG001 - a tenant the slug does not name
    engine: Engine,
) -> None:
    before = table_counts(worker_database)

    with pytest.raises(ImportRefusedError) as refused:
        write_plan(engine, fixture_plan(), tenant_slug="cwm-aur", run_id=RUN_ID)

    assert refused.value.refusal is Refusal.TENANT_MISSING
    assert table_counts(worker_database) == before


def test_a_write_the_database_refuses_part_way_rolls_the_whole_import_back(
    worker_database: str, tenant: UUID, engine: Engine
) -> None:
    plan = fixture_plan()
    # A second roadmap under the first's slug: refused by its unique index, after the lists
    # and the first roadmap were written.
    clash = replace(plan.roadmaps[1], slug=plan.roadmaps[0].slug, items=(), item_ids={})
    before = table_counts(worker_database)

    with pytest.raises(IntegrityError, match="uq_roadmaps"):
        write_plan(
            engine,
            replace(plan, roadmaps=(*plan.roadmaps[:1], clash)),
            tenant_slug=SLUG,
            run_id=RUN_ID,
        )

    assert table_counts(worker_database) == before
    with harness.admin_session(worker_database) as session:
        assert session.get_one(TenantScope, (tenant, "lists")).revision == 0


@contextmanager
def throwaway_migrator(worker_database: str, *grants: LiteralString) -> Generator[str]:
    """A login of the migration role with the attributes or grants given, dropped after."""
    login = harness.unique_name("import_login")
    with harness.admin() as connection:
        connection.execute(
            sql.SQL("CREATE ROLE {} LOGIN PASSWORD {}").format(
                sql.Identifier(login), sql.Literal(LOCAL_PASSWORD)
            )
        )
        connection.execute(
            sql.SQL("GRANT {} TO {}").format(sql.Identifier(MIGRATION_ROLE), sql.Identifier(login))
        )
        for grant in grants:
            connection.execute(sql.SQL(grant).format(login=sql.Identifier(login)))
    try:
        yield harness.login_url(login, worker_database)
    finally:
        # Its grant on a parameter, a shared object, goes with DROP OWNED.
        with harness.admin(worker_database) as connection:
            connection.execute(sql.SQL("DROP OWNED BY {}").format(sql.Identifier(login)))
            connection.execute(sql.SQL("DROP ROLE {}").format(sql.Identifier(login)))


def replica_url(url: str) -> str:
    """The URL with triggers turned off for its whole session, as the login may set it."""
    return (
        make_url(url)
        .update_query_dict({"options": "-c session_replication_role=replica"})
        .render_as_string(hide_password=False)
    )


@contextmanager
def superuser(worker_database: str) -> Generator[str]:
    # Without BYPASSRLS, so only its superuser attribute refuses it.
    with throwaway_migrator(worker_database, "ALTER ROLE {login} SUPERUSER NOBYPASSRLS") as url:
        yield url


@contextmanager
def application(worker_database: str) -> Generator[str]:
    yield harness.app_url(worker_database)


@contextmanager
def bypassing_rls(worker_database: str) -> Generator[str]:
    with throwaway_migrator(worker_database, "ALTER ROLE {login} BYPASSRLS") as url:
        yield url


@contextmanager
def triggers_off(worker_database: str) -> Generator[str]:
    with throwaway_migrator(
        worker_database, "GRANT SET ON PARAMETER session_replication_role TO {login}"
    ) as url:
        yield replica_url(url)


UNSAFE = {
    "a migration login that is a superuser": superuser,
    "the application's login": application,
    "a migration login bypassing row-level security": bypassing_rls,
    "a migration login with triggers off": triggers_off,
}


@pytest.mark.parametrize("login", UNSAFE.values(), ids=UNSAFE)
def test_an_unsafe_login_is_refused_before_anything_is_written(
    worker_database: str,
    tenant: UUID,  # noqa: ARG001 - the tenant it would import into
    login: Callable[[str], AbstractContextManager[str]],
) -> None:
    before = table_counts(worker_database)

    with login(worker_database) as url:
        unsafe = import_engine(url, DatabaseMode.PASSWORD)
        try:
            with pytest.raises(ImportRefusedError) as refused:
                write_plan(unsafe, fixture_plan(), tenant_slug=SLUG, run_id=RUN_ID)
        finally:
            unsafe.dispose()

    assert refused.value.refusal is Refusal.UNSAFE_LOGIN
    assert table_counts(worker_database) == before


QUARANTINE_SHEET: Final = {
    "Roadmaps": (
        "Sheet,Enabled,Title,Family,Colour\n"
        "Good,Yes,Good roadmap,Single Record,#325083\n"
        "Bad,Yes,Bad roadmap,Single Record,red\n"
    ),
    "Good": ("Title,Horizon,Labels\nFirst,Now,Alpha\nBroken,,Beta\nThird,Now,Alpha\nLater,Next,\n"),
    "Bad": "Title,Horizon\nOrphan,Now\n",
}


def run_cli(sheet: Path, database: str, *extra: str) -> tuple[int, str, str]:
    out, err = io.StringIO(), io.StringIO()
    code = main(
        ["--tenant-slug", SLUG, "--input-dir", str(sheet), *extra],
        stdout=out,
        stderr=err,
        now=lambda: NOW,
        environ={MIGRATION_DATABASE_URL: harness.migration_url(database)},
    )
    return code, out.getvalue(), err.getvalue()


@pytest.fixture
def quarantine_sheet(tmp_path: Path) -> Path:
    for name, content in QUARANTINE_SHEET.items():
        (tmp_path / f"{name}.csv").write_text(content, encoding="utf-8")
    return tmp_path


def test_by_default_a_quarantined_row_writes_nothing(
    worker_database: str,
    tenant: UUID,  # noqa: ARG001 - the tenant it would import into
    quarantine_sheet: Path,
) -> None:
    before = table_counts(worker_database)

    code, out, err = run_cli(quarantine_sheet, worker_database)

    assert (code, err) == (EXIT_QUARANTINED, "")
    assert "nothing was written" in out
    assert table_counts(worker_database) == before


def test_skipping_quarantined_rows_writes_the_rest_its_positions_closed_up(
    worker_database: str, tenant: UUID, quarantine_sheet: Path
) -> None:
    code, out, err = run_cli(quarantine_sheet, worker_database, "--skip-quarantined")

    assert (code, err) == (EXIT_OK, "")
    assert re.search(r"^written: 1 roadmaps \(1 published\), 3 items", out, re.MULTILINE)
    with harness.admin_session(worker_database) as session:
        slugs = list(session.scalars(select(Roadmap.slug).where(Roadmap.tenant_id == tenant)))
        items = session.execute(
            select(RoadmapItem.title_en, RoadmapItem.placement, RoadmapItem.position)
            .where(RoadmapItem.tenant_id == tenant)
            .order_by(RoadmapItem.placement, RoadmapItem.position)
        ).all()
    # The roadmap with a colour that is not `#rrggbb` goes with its item; the item with no
    # horizon alone, the one after it closing up.
    assert slugs == ["good"]
    assert items == [("Later", "next", 1), ("First", "now", 1), ("Third", "now", 2)]


def test_the_cli_refuses_a_populated_tenant_without_a_traceback(
    worker_database: str,
    tenant: UUID,  # noqa: ARG001 - the tenant imported into
) -> None:
    assert run_cli(FIXTURES, worker_database)[0] == EXIT_OK

    code, _out, err = run_cli(FIXTURES, worker_database)

    assert code == EXIT_REFUSED
    assert err == (
        "roadmaps-import-sheets: error: the tenant already has lists or roadmaps;"
        " nothing was written\n"
    )
