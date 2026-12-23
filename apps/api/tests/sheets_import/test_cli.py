"""STY-164 S1, S3: `roadmaps-import-sheets`'s arguments, exit codes and what it prints."""

import io
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Final, NoReturn

import psycopg
import pytest
from sqlalchemy.exc import IntegrityError

from roadmaps_api.environment import CLOUD_RUN_EXECUTION, ENV
from roadmaps_api.settings import MIGRATION_DATABASE_URL
from roadmaps_api.sheets_import import cli
from roadmaps_api.sheets_import.cli import (
    EXIT_OK,
    EXIT_QUARANTINED,
    EXIT_UNREADABLE,
    EXIT_USAGE,
    EXIT_WRITE_FAILED,
    main,
)
from roadmaps_api.sheets_import.failures import MESSAGES, ReadFailure
from roadmaps_api.sheets_import.sources import DEFAULT_SHEET_ID, tab_url
from tests.sheets_import.support import FakeOpener, FakeResponse
from tests.support import CLOUD_SQL_URL

FIXTURES: Final = str(Path(__file__).parents[4] / "fixtures" / "sheets")
NOW: Final = datetime(2026, 12, 9, 12, tzinfo=UTC)


class Run:
    def __init__(
        self, *args: str, opener: FakeOpener | None = None, environ: dict[str, str] | None = None
    ) -> None:
        out, err = io.StringIO(), io.StringIO()
        self.code = main(
            list(args),
            stdout=out,
            stderr=err,
            opener=opener,
            now=lambda: NOW,
            environ=environ or {},
        )
        self.out = out.getvalue()
        self.err = err.getvalue()


def test_a_clean_sheet_s_dry_run_exits_0_and_writes_its_report(tmp_path: Path) -> None:
    report = tmp_path / "report.json"

    run = Run(
        "--tenant-slug", "dhcw", "--dry-run", "--input-dir", FIXTURES, "--report-path", str(report)
    )

    assert (run.code, run.err) == (EXIT_OK, "")
    assert run.out.splitlines()[1] == "roadmaps: 3 read, 3 valid, 0 quarantined"
    assert json.loads(report.read_text())["counts"]["roadmapsValid"] == 3


def write_sheet(directory: Path, tabs: dict[str, str]) -> str:
    for name, text in tabs.items():
        (directory / f"{name}.csv").write_text(text, encoding="utf-8")
    return str(directory)


def test_a_quarantined_row_exits_1_its_cell_text_in_the_report_alone(tmp_path: Path) -> None:
    sheet = write_sheet(
        tmp_path,
        {
            "Roadmaps": (
                'Sheet,Enabled,Last updated\n"\x1b]0;pwned\x07Evil\u202e",Yes,\nA,Yes,10/12/2026\n'
            ),
            "A": "Title,Horizon\n\x1b[2JHostile title,Someday\n",
        },
    )
    report = tmp_path / "out.json"

    run = Run(
        "--tenant-slug", "dhcw", "--dry-run", "--input-dir", sheet, "--report-path", str(report)
    )

    assert (run.code, run.err) == (EXIT_QUARANTINED, "")
    assert run.out.isascii()
    assert "\x1b" not in run.out
    assert "Hostile" not in run.out
    assert "Evil" not in run.out
    assert 'quarantine "A" row 2 "Horizon": item.unplaced' in run.out
    assert 'quarantine "Roadmaps" row 2 "Sheet": short_name.invalid_character' in run.out
    contexts = [entry["context"] for entry in json.loads(report.read_text())["quarantined"]]
    assert contexts == ["\x1b]0;pwned\x07Evil\u202e", "Someday"]


# The login's password, planted to prove no message holds it.
SECRET: Final = "s3cret-planted"  # noqa: S105 - planted, to prove no message holds it
DATABASE_URL: Final = f"postgresql+psycopg://roadmaps_migrator_login:{SECRET}@127.0.0.1:1/roadmaps"
WRITE_ENVIRON: Final = {MIGRATION_DATABASE_URL: DATABASE_URL}

WRITE_REFUSALS = {
    "no source": (
        ("--tenant-slug", "dhcw"),
        WRITE_ENVIRON,
        "a write needs --sheet-id or --input-dir",
    ),
    "no database URL": (
        ("--tenant-slug", "dhcw", "--sheet-id", DEFAULT_SHEET_ID),
        {},
        f"{MIGRATION_DATABASE_URL} is missing or not allowed here",
    ),
    "a database URL of another scheme": (
        ("--tenant-slug", "dhcw", "--input-dir", FIXTURES),
        {MIGRATION_DATABASE_URL: DATABASE_URL.replace("postgresql+psycopg", "mysql")},
        f"{MIGRATION_DATABASE_URL} is missing or not allowed here",
    ),
    "an unknown environment": (
        ("--tenant-slug", "dhcw", "--input-dir", FIXTURES),
        {**WRITE_ENVIRON, ENV: SECRET},
        f"{ENV} is missing or not allowed here",
    ),
    "a password's database URL and libpq's other address on Cloud Run": (
        ("--tenant-slug", "dhcw", "--input-dir", FIXTURES),
        {**WRITE_ENVIRON, "CLOUD_RUN_JOB": "import", "PGHOSTADDR": SECRET},
        f"{MIGRATION_DATABASE_URL} is missing or not allowed here; PGHOSTADDR must not be set here",
    ),
    "a Cloud Run execution name a run reference cannot hold": (
        ("--tenant-slug", "dhcw", "--input-dir", FIXTURES),
        {
            MIGRATION_DATABASE_URL: CLOUD_SQL_URL,
            "CLOUD_RUN_JOB": "a-job",
            CLOUD_RUN_EXECUTION: f"job-1\n{SECRET}",
        },
        f"{CLOUD_RUN_EXECUTION} is not a Cloud Run execution name",
    ),
    "skipping quarantined rows on a dry run": (
        ("--tenant-slug", "dhcw", "--input-dir", FIXTURES, "--dry-run", "--skip-quarantined"),
        WRITE_ENVIRON,
        "--skip-quarantined applies to a write alone",
    ),
}


@pytest.mark.parametrize(
    ("args", "environ", "message"), WRITE_REFUSALS.values(), ids=WRITE_REFUSALS
)
def test_a_write_s_arguments_are_refused_before_any_tab_is_read(
    args: tuple[str, ...], environ: dict[str, str], message: str
) -> None:
    opener = FakeOpener()

    run = Run(*args, opener=opener, environ=environ)

    assert run.code == EXIT_USAGE
    assert run.err == f"roadmaps-import-sheets: error: {message}; nothing was written\n"
    assert (run.out, opener.calls) == ("", [])


def test_a_database_that_cannot_be_reached_exits_5_naming_no_credential(tmp_path: Path) -> None:
    report = tmp_path / "report.json"

    run = Run(
        "--tenant-slug",
        "dhcw",
        "--input-dir",
        FIXTURES,
        "--report-path",
        str(report),
        environ=WRITE_ENVIRON,
    )

    assert run.code == EXIT_WRITE_FAILED
    assert run.err == "roadmaps-import-sheets: error: the database write failed\n"
    assert SECRET not in run.out + run.err
    assert json.loads(report.read_text())["dryRun"] is False


def test_a_write_the_database_refuses_exits_5_with_its_sqlstate_alone(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # The driver's message and the statement's parameters hold a cell's text.
    violation = psycopg.errors.UniqueViolation(f"duplicate key value (title_en)=({SECRET})")

    def refused(*_args: object, **_kwargs: object) -> NoReturn:
        statement = "INSERT INTO roadmaps (title_en) VALUES (%(title_en)s)"
        raise IntegrityError(statement, {"title_en": SECRET}, violation)

    monkeypatch.setattr(cli, "write_plan", refused)

    run = Run("--tenant-slug", "dhcw", "--input-dir", FIXTURES, environ=WRITE_ENVIRON)

    assert run.code == EXIT_WRITE_FAILED
    assert run.err == "roadmaps-import-sheets: error: the database write failed (23505)\n"
    assert SECRET not in run.out + run.err


@pytest.mark.parametrize(
    ("args", "message"),
    [
        (("--tenant-slug", "DHCW"), "--tenant-slug is not a tenant slug"),
        (("--tenant-slug", "d"), "--tenant-slug is not a tenant slug"),
        (("--tenant-slug", "d" * 64), "--tenant-slug is not a tenant slug"),
        (("--tenant-slug", "dhcw\x1b[2J"), "--tenant-slug is not a tenant slug"),
        (("--tenant-slug", "dhcw", "--sheet-id", "short"), "--sheet-id is not"),
        (("--tenant-slug", "dhcw", "--sheet-id", "a/../b?c=defghijk"), "--sheet-id is not"),
    ],
)
def test_an_invalid_argument_exits_2_without_echoing_it(
    args: tuple[str, ...], message: str
) -> None:
    opener = FakeOpener()

    run = Run(*args, "--dry-run", opener=opener)

    assert run.code == EXIT_USAGE
    assert message in run.err
    assert "\x1b" not in run.err
    assert opener.calls == []


def test_arguments_argparse_refuses_exit_2(capsys: pytest.CaptureFixture[str]) -> None:
    both_sources = ("--sheet-id", DEFAULT_SHEET_ID, "--input-dir", "x")

    assert Run("--tenant-slug", "dhcw", "--dry-run", *both_sources).code == EXIT_USAGE
    assert "usage: roadmaps-import-sheets" in capsys.readouterr().err


def test_help_exits_0(capsys: pytest.CaptureFixture[str]) -> None:
    assert Run("--help").code == EXIT_OK
    assert "--dry-run" in capsys.readouterr().out


def test_every_read_failure_has_a_fixed_message_to_print() -> None:
    assert set(MESSAGES) == set(ReadFailure)


def test_an_unreadable_tab_exits_3_naming_it_escaped_with_no_traceback(tmp_path: Path) -> None:
    sheet = write_sheet(tmp_path, {"Roadmaps": "Sheet\nŴ\n"})
    (tmp_path / "Ŵ.csv").write_bytes(b"Title,Horizon\n\xff\n")

    run = Run("--tenant-slug", "dhcw", "--dry-run", "--input-dir", sheet)

    assert run.code == EXIT_UNREADABLE
    assert run.err == ('roadmaps-import-sheets: error: a tab is not UTF-8 text (tab "\\u0174")\n')
    assert run.out == ""


def test_an_unreadable_source_without_a_tab_exits_3(tmp_path: Path) -> None:
    run = Run("--tenant-slug", "dhcw", "--dry-run", "--input-dir", str(tmp_path / "missing"))

    assert (run.code, run.err) == (
        EXIT_UNREADABLE,
        "roadmaps-import-sheets: error: --input-dir is not a directory\n",
    )


def test_a_dry_run_reads_dhcw_s_live_sheet_by_default() -> None:
    index = FakeResponse(b"Sheet,Enabled\nProduct A,Yes\n")
    tab = FakeResponse(b"Title,Horizon\nCard,Now\n")
    first_tab = FakeResponse(b"Sheet,Enabled\nProduct A,Yes\n")
    opener = FakeOpener(index, first_tab, FakeResponse(b"Sheet\n"), tab)

    run = Run("--tenant-slug", "dhcw", "--dry-run", opener=opener)

    assert run.code == EXIT_OK
    assert [url for url, _timeout in opener.calls] == [
        tab_url(DEFAULT_SHEET_ID, None),
        tab_url(DEFAULT_SHEET_ID, "Families"),
        tab_url(DEFAULT_SHEET_ID, "Categories"),
        tab_url(DEFAULT_SHEET_ID, "Product A"),
    ]


def test_a_report_that_cannot_be_written_exits_3(tmp_path: Path) -> None:
    run = Run(
        "--tenant-slug",
        "dhcw",
        "--dry-run",
        "--input-dir",
        FIXTURES,
        "--report-path",
        str(tmp_path / "missing" / "report.json"),
    )

    assert (run.code, run.err) == (
        EXIT_UNREADABLE,
        "roadmaps-import-sheets: error: the report could not be written\n",
    )
