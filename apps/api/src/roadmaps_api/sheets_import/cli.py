"""Console script `roadmaps-import-sheets`: validate the sheet and report (`STY-164` S1, S3).

`--dry-run` reads the live public sheet (`--sheet-id`, DHCW's by default) or an exported
directory (`--input-dir`), validates every list entry, roadmap and item and prints a safe
summary, exiting `0` when nothing is quarantined and `1` when anything is. Without
`--dry-run` it refuses, writing nothing, until `STY-165` adds the PostgreSQL writer. A
bad argument exits `2`, and a sheet that cannot be read, or a report that cannot be
written, `3`, each with a fixed message and no traceback.
"""

import argparse
import sys
from collections.abc import Callable, Sequence
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Final, TextIO

from roadmaps_api.authz.policies import is_tenant_slug
from roadmaps_api.sheets_import.failures import MESSAGES, SourceError
from roadmaps_api.sheets_import.report import (
    report_document,
    safe_name,
    summary_lines,
    write_report,
)
from roadmaps_api.sheets_import.sources import (
    DEFAULT_SHEET_ID,
    DirectorySource,
    Opener,
    SheetSource,
    Source,
    is_valid_sheet_id,
)
from roadmaps_api.sheets_import.spreadsheet import read_spreadsheet
from roadmaps_api.sheets_import.validate import validate

EXIT_OK: Final = 0
EXIT_QUARANTINED: Final = 1
EXIT_USAGE: Final = 2
EXIT_UNREADABLE: Final = 3

# `CHO-005`: any honest client's local today is at most UTC+14's.
_LATEST_OFFSET: Final = timedelta(hours=14)


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="roadmaps-import-sheets",
        description="Validate the roadmap Google Sheet for import into PostgreSQL.",
    )
    parser.add_argument("--tenant-slug", required=True, help="the tenant to import into")
    source = parser.add_mutually_exclusive_group()
    source.add_argument(
        "--sheet-id", help="the public sheet's ID (with --dry-run, DHCW's sheet by default)"
    )
    source.add_argument("--input-dir", type=Path, help="a directory of the sheet's CSV tabs")
    parser.add_argument(
        "--dry-run", action="store_true", help="validate and report, writing nothing"
    )
    parser.add_argument("--report-path", type=Path, help="write the JSON report here")
    return parser


def _argument_problem(args: argparse.Namespace) -> str | None:
    """What is wrong with the arguments, checked before any tab is read."""
    if not args.dry_run:
        return (
            "only --dry-run is available until STY-165 adds the PostgreSQL writer; "
            "nothing was written"
        )
    if not is_tenant_slug(args.tenant_slug):
        return "--tenant-slug is not a tenant slug (2 to 63 of a-z, 0-9 and -)"
    if args.sheet_id is not None and not is_valid_sheet_id(args.sheet_id):
        return "--sheet-id is not 10 to 128 letters, digits, - or _"
    return None


def main(
    argv: Sequence[str] | None = None,
    *,
    stdout: TextIO | None = None,
    stderr: TextIO | None = None,
    opener: Opener | None = None,
    now: Callable[[], datetime] = lambda: datetime.now(UTC),
) -> int:
    out = stdout or sys.stdout
    err = stderr or sys.stderr
    try:
        args = _parser().parse_args(argv)
    except SystemExit as exit_:
        return EXIT_USAGE if exit_.code else EXIT_OK

    def refuse(message: str, code: int = EXIT_USAGE) -> int:
        print(f"roadmaps-import-sheets: error: {message}", file=err)
        return code

    problem = _argument_problem(args)
    if problem is not None:
        return refuse(problem)

    try:
        source: Source = (
            DirectorySource(args.input_dir)
            if args.input_dir is not None
            else SheetSource(args.sheet_id or DEFAULT_SHEET_ID, opener=opener)
        )
        spreadsheet = read_spreadsheet(source)
    except SourceError as error:
        tab = "" if error.tab is None else f" (tab {safe_name(error.tab)})"
        return refuse(f"{MESSAGES[error.failure]}{tab}", EXIT_UNREADABLE)

    validation = validate(spreadsheet, latest_date=(now() + _LATEST_OFFSET).date())
    for line in summary_lines(validation, tenant_slug=args.tenant_slug):
        print(line, file=out)
    if args.report_path is not None:
        try:
            write_report(
                args.report_path, report_document(validation, tenant_slug=args.tenant_slug)
            )
        except OSError:
            return refuse("the report could not be written", EXIT_UNREADABLE)
    return EXIT_QUARANTINED if validation.quarantined else EXIT_OK


if __name__ == "__main__":  # pragma: no cover - console script entrypoint
    sys.exit(main())
