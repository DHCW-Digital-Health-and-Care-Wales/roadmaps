"""Console script `roadmaps-import-sheets`: validate the sheet, then write it (`STY-164`, -165).

It reads the live public sheet (`--sheet-id`) or an exported directory (`--input-dir`),
validates every list entry, roadmap and item and prints a safe summary. `--dry-run`
stops there, reading DHCW's sheet when given no source, and exits `0` when nothing is
quarantined and `1` when anything is. A write names its source, refusing DHCW's by
default so it never lands in another tenant, and connects as the migration login in
`ROADMAPS_MIGRATION_DATABASE_URL`: with any row quarantined it writes nothing and exits
`1`, unless `--skip-quarantined` writes the rest; it exits `0` once the tenant holds the
import, `4` when the tenant or login is refused and `5` when the database refuses the
write, which then leaves the tenant as it was. A bad argument or setting exits `2`, and
a sheet that cannot be read, or a report that cannot be written, `3`, each with a fixed
message and no traceback.
"""

import argparse
import os
import re
import sys
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Final, TextIO

from sqlalchemy.exc import DBAPIError, SQLAlchemyError

from roadmaps_api.authz.policies import is_tenant_slug
from roadmaps_api.database_url import (
    LIBPQ_ADDRESS_OVERRIDES,
    DatabaseMode,
    load_database_url,
)
from roadmaps_api.environment import run_id
from roadmaps_api.settings import MIGRATION_DATABASE_URL, cli_database_mode
from roadmaps_api.sheets_import.failures import MESSAGES, SourceError
from roadmaps_api.sheets_import.plan import ImportPlan, Validation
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
from roadmaps_api.sheets_import.writer import (
    ImportRefusedError,
    Refusal,
    Written,
    import_engine,
    write_plan,
)

EXIT_OK: Final = 0
EXIT_QUARANTINED: Final = 1
EXIT_USAGE: Final = 2
EXIT_UNREADABLE: Final = 3
EXIT_REFUSED: Final = 4
EXIT_WRITE_FAILED: Final = 5

# `CHO-005`: any honest client's local today is at most UTC+14's.
_LATEST_OFFSET: Final = timedelta(hours=14)
_REFUSALS: Final = {
    Refusal.TENANT_MISSING: "no tenant has that slug",
    Refusal.TENANT_NOT_EMPTY: "the tenant already has lists or roadmaps",
    Refusal.UNSAFE_LOGIN: (
        "the login must be a migration login, not a superuser or bypassing row-level"
        " security, with triggers on"
    ),
}
# A SQLSTATE, the one part of a database error printed.
_SQLSTATE: Final = re.compile(r"[0-9A-Z]{5}", re.ASCII)


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="roadmaps-import-sheets",
        description=(
            "Validate the roadmap Google Sheet and import it into an empty tenant, as the"
            f" migration login in {MIGRATION_DATABASE_URL}."
        ),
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
    parser.add_argument(
        "--skip-quarantined",
        action="store_true",
        help="write what passed, leaving quarantined rows out, rather than nothing",
    )
    parser.add_argument("--report-path", type=Path, help="write the JSON report here")
    return parser


class _StoppedError(Exception):
    """The run stops here, printing `message` and exiting `code`."""

    def __init__(self, message: str, code: int = EXIT_USAGE) -> None:
        super().__init__(message)
        self.message = message
        self.code = code


@dataclass(frozen=True)
class _Write:
    url: str
    mode: DatabaseMode
    run_id: str


def _checked(args: argparse.Namespace, environ: Mapping[str, str]) -> _Write | None:
    """Where a write goes and the run it names, `None` for a dry run, before any tab is read."""
    if not is_tenant_slug(args.tenant_slug):
        msg = "--tenant-slug is not a tenant slug (2 to 63 of a-z, 0-9 and -)"
        raise _StoppedError(msg)
    if args.sheet_id is not None and not is_valid_sheet_id(args.sheet_id):
        msg = "--sheet-id is not 10 to 128 letters, digits, - or _"
        raise _StoppedError(msg)
    if args.dry_run:
        if args.skip_quarantined:
            msg = _unwritten("--skip-quarantined applies to a write alone")
            raise _StoppedError(msg)
        return None
    if args.sheet_id is None and args.input_dir is None:
        msg = _unwritten("a write needs --sheet-id or --input-dir")
        raise _StoppedError(msg)
    invalid: list[str] = []
    mode = cli_database_mode(environ, invalid=invalid)
    url = load_database_url(environ, MIGRATION_DATABASE_URL, mode, invalid=invalid)
    if invalid:
        raise _StoppedError(_unwritten(_refused(invalid)))
    try:
        return _Write(url=url, mode=mode, run_id=run_id(environ))
    except ValueError as error:
        msg = _unwritten(str(error))
        raise _StoppedError(msg) from None


def _refused(invalid: list[str]) -> str:
    overrides = [name for name in invalid if name in LIBPQ_ADDRESS_OVERRIDES]
    others = [name for name in invalid if name not in LIBPQ_ADDRESS_OVERRIDES]
    problems = (others, "is missing or not allowed here"), (overrides, "must not be set here")
    return "; ".join(f"{', '.join(names)} {problem}" for names, problem in problems if names)


def _unwritten(problem: str) -> str:
    return f"{problem}; nothing was written"


def _validated(
    args: argparse.Namespace, *, opener: Opener | None, now: Callable[[], datetime]
) -> Validation:
    try:
        source: Source = (
            DirectorySource(args.input_dir)
            if args.input_dir is not None
            else SheetSource(args.sheet_id or DEFAULT_SHEET_ID, opener=opener)
        )
        spreadsheet = read_spreadsheet(source)
    except SourceError as error:
        tab = "" if error.tab is None else f" (tab {safe_name(error.tab)})"
        msg = f"{MESSAGES[error.failure]}{tab}"
        raise _StoppedError(msg, EXIT_UNREADABLE) from None
    return validate(spreadsheet, latest_date=(now() + _LATEST_OFFSET).date())


def _reported(args: argparse.Namespace, validation: Validation, out: TextIO) -> None:
    for line in summary_lines(validation, tenant_slug=args.tenant_slug, dry_run=args.dry_run):
        print(line, file=out)
    if args.report_path is not None:
        try:
            write_report(
                args.report_path,
                report_document(validation, tenant_slug=args.tenant_slug, dry_run=args.dry_run),
            )
        except OSError:
            msg = "the report could not be written"
            raise _StoppedError(msg, EXIT_UNREADABLE) from None


def _write_to_database(write: _Write, plan: ImportPlan, tenant_slug: str) -> Written:
    engine = import_engine(write.url, write.mode)
    try:
        return write_plan(engine, plan, tenant_slug=tenant_slug, run_id=write.run_id)
    except ImportRefusedError as refused:
        msg = _unwritten(_REFUSALS[refused.refusal])
        raise _StoppedError(msg, EXIT_REFUSED) from None
    except SQLAlchemyError as error:
        # Its text and parameters stay out: the SQLSTATE alone says what refused it.
        code = getattr(error.orig, "sqlstate", None) if isinstance(error, DBAPIError) else None
        sqlstate = f" ({code})" if isinstance(code, str) and _SQLSTATE.fullmatch(code) else ""
        msg = f"the database write failed{sqlstate}"
        raise _StoppedError(msg, EXIT_WRITE_FAILED) from None
    finally:
        engine.dispose()


def _run(
    args: argparse.Namespace,
    out: TextIO,
    *,
    opener: Opener | None,
    now: Callable[[], datetime],
    environ: Mapping[str, str],
) -> int:
    write = _checked(args, environ)
    validation = _validated(args, opener=opener, now=now)
    _reported(args, validation, out)
    if write is None:
        return EXIT_QUARANTINED if validation.quarantined else EXIT_OK
    if validation.quarantined and not args.skip_quarantined:
        print("nothing was written: fix the quarantined rows or pass --skip-quarantined", file=out)
        return EXIT_QUARANTINED
    written = _write_to_database(write, validation.plan, args.tenant_slug)
    print(
        f"written: {written.roadmaps} roadmaps ({written.published} published),"
        f" {written.items} items, {written.families} families, {written.tags} tags"
        f" into {args.tenant_slug}, batch {written.batch_ref}",
        file=out,
    )
    return EXIT_OK


def main(  # noqa: PLR0913 - the streams, opener, clock and environment a test replaces
    argv: Sequence[str] | None = None,
    *,
    stdout: TextIO | None = None,
    stderr: TextIO | None = None,
    opener: Opener | None = None,
    now: Callable[[], datetime] = lambda: datetime.now(UTC),
    environ: Mapping[str, str] | None = None,
) -> int:
    try:
        args = _parser().parse_args(argv)
    except SystemExit as exit_:
        return EXIT_USAGE if exit_.code else EXIT_OK
    try:
        return _run(
            args,
            stdout or sys.stdout,
            opener=opener,
            now=now,
            environ=os.environ if environ is None else environ,
        )
    except _StoppedError as stopped:
        print(f"roadmaps-import-sheets: error: {stopped.message}", file=stderr or sys.stderr)
        return stopped.code


if __name__ == "__main__":  # pragma: no cover - console script entrypoint
    sys.exit(main())
