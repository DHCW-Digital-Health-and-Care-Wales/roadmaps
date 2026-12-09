"""STY-164 S3: a summary with no cell text in it, and a JSON report bounded per entry and whole."""

import json
from pathlib import Path

import pytest

from roadmaps_api.sheets_import.findings import CONTEXT_MAX_LENGTH, Finding, bounded_context
from roadmaps_api.sheets_import.lists import BUILT_IN_CATEGORIES, BUILT_IN_ORGANISATIONS
from roadmaps_api.sheets_import.plan import Counts, ImportPlan, Validation
from roadmaps_api.sheets_import.report import (
    REPORT_MAX_BYTES,
    REPORT_MAX_FINDINGS,
    TAB_NAME_MAX_LENGTH,
    report_document,
    report_text,
    safe_name,
    summary_lines,
    write_report,
)

# A tab name or cell an attacker could write: an ANSI escape, a C1 CSI, a bidirectional
# override, a line break and a GitHub Actions workflow command.
HOSTILE = "\x1b[31mred\x9b2J\u202eevil\n::error::x\r"
COUNTS = Counts(
    roadmaps_read=3,
    roadmaps_valid=2,
    items_read=10,
    items_valid=6,
    items_in_quarantined_roadmaps=2,
    families=1,
    tags=4,
    list_rows_quarantined=1,
)


def validation(quarantined: list[Finding], warnings: list[Finding] | None = None) -> Validation:
    plan = ImportPlan(
        categories=BUILT_IN_CATEGORIES,
        organisations=BUILT_IN_ORGANISATIONS,
        families=(),
        tags=(),
        roadmaps=(),
    )
    return Validation(
        plan=plan, quarantined=tuple(quarantined), warnings=tuple(warnings or ()), counts=COUNTS
    )


def test_a_name_from_the_sheet_prints_as_an_ascii_json_string_cut_short() -> None:
    printed = safe_name(HOSTILE + "x" * 100)

    assert printed.isascii()
    assert printed.isprintable()
    assert json.loads(printed) == (HOSTILE + "x" * 100)[: TAB_NAME_MAX_LENGTH - 1] + "\u2026"
    assert safe_name("Product A") == '"Product A"'


def test_the_summary_holds_counts_reasons_rows_and_escaped_names_but_no_cell_text() -> None:
    findings = [
        Finding(HOSTILE, 5, "Horizon", "item.unplaced", context="SECRET CELL"),
        Finding("Roadmaps", 2, "Enabled", "enabled.invalid", context="SECRET CELL"),
    ]

    lines = summary_lines(
        validation(findings, [Finding("A", 1, None, "header.duplicate_column", "SECRET")]),
        tenant_slug="dhcw",
        dry_run=True,
    )

    text = "\n".join(lines)
    assert "SECRET" not in text
    assert all(line.isascii() and line.isprintable() for line in lines)
    assert lines[:4] == [
        "roadmaps-import-sheets: dry run for tenant dhcw; no database was touched",
        "roadmaps: 3 read, 2 valid, 1 quarantined",
        "items: 10 read, 6 valid, 2 quarantined, 2 left out with their roadmap",
        "lists: 6 categories, 14 organisations, 1 families, 4 tags; 1 list rows quarantined",
    ]
    assert lines[4] == "quarantines: 2; enabled.invalid 1; item.unplaced 1"
    assert lines[6] == 'quarantine "Roadmaps" row 2 "Enabled": enabled.invalid'
    assert lines[8] == 'warning "A" row 1: header.duplicate_column'


def test_a_write_s_summary_says_it_validated_for_a_write() -> None:
    lines = summary_lines(validation([]), tenant_slug="dhcw", dry_run=False)

    assert lines[0] == "roadmaps-import-sheets: validated for a write to tenant dhcw"


@pytest.mark.parametrize("dry_run", [True, False])
def test_the_report_says_whether_it_validated_a_dry_run_or_a_write(
    dry_run: bool,  # noqa: FBT001 - parametrised
) -> None:
    document = report_document(validation([]), tenant_slug="dhcw", dry_run=dry_run)

    assert document["dryRun"] is dry_run


def test_the_summary_lists_at_most_its_cap_of_findings() -> None:
    findings = [Finding("A", row, None, "item.unplaced") for row in range(2, 7)]

    lines = summary_lines(validation(findings), tenant_slug="dhcw", dry_run=True, max_findings=2)

    assert lines[5:8] == [
        'quarantine "A" row 2: item.unplaced',
        'quarantine "A" row 3: item.unplaced',
        "quarantines: 3 more in the report",
    ]


def test_a_finding_s_context_is_bounded() -> None:
    assert bounded_context("") is None
    assert bounded_context("short") == "short"
    bounded = bounded_context("x" * 500)
    assert bounded is not None
    assert len(bounded) == CONTEXT_MAX_LENGTH


def test_the_report_holds_each_finding_s_context_within_its_caps() -> None:
    long_tab = "t" * 100
    findings = [Finding(long_tab, row, "Title", "text.too_long", "c" * 200) for row in range(2, 6)]

    document = report_document(
        validation(findings, [Finding("A", 2, "Details (cy)", "details_cy.placeholder_lines")]),
        tenant_slug="dhcw",
        dry_run=True,
        max_findings=3,
    )

    assert document["counts"] == {
        "roadmapsRead": 3,
        "roadmapsValid": 2,
        "itemsRead": 10,
        "itemsValid": 6,
        "itemsInQuarantinedRoadmaps": 2,
        "families": 1,
        "tags": 4,
        "listRowsQuarantined": 1,
    }
    assert document["quarantineReasons"] == {"text.too_long": 4}
    entries = document["quarantined"]
    assert isinstance(entries, list)
    assert len(entries) == 3
    assert entries[0]["tab"] == "t" * (TAB_NAME_MAX_LENGTH - 1) + "\u2026"
    assert entries[0]["context"] == "c" * 200
    assert document["warnings"] == []
    assert document["omitted"] == {"quarantined": 1, "warnings": 1}


def test_the_report_as_written_stays_within_its_byte_cap() -> None:
    # The worst mix: as many findings as the report holds, each with a long tab name, a
    # Welsh column and a full context of Welsh text, every `\u0175` six bytes escaped.
    welsh = "\u0175" * CONTEXT_MAX_LENGTH
    findings = [
        Finding(welsh, row, "Description (cy)", "text.too_long", welsh)
        for row in range(2 * REPORT_MAX_FINDINGS)
    ]

    document = report_document(validation(findings, findings), tenant_slug="dhcw", dry_run=True)

    size = len(report_text(document))
    assert size <= REPORT_MAX_BYTES
    entries = document["quarantined"]
    assert isinstance(entries, list)
    assert document["omitted"] == {
        "quarantined": len(findings) - len(entries),
        "warnings": len(findings),
    }


def test_the_report_is_ascii_json_its_owner_alone_reads(tmp_path: Path) -> None:
    path = tmp_path / "report.json"
    path.write_text("old, longer content than the report")

    write_report(path, {"context": HOSTILE})

    assert path.read_bytes().isascii()
    assert json.loads(path.read_text()) == {"context": HOSTILE}
    assert path.stat().st_mode & 0o777 == 0o600


def test_the_report_is_never_written_through_a_symbolic_link(tmp_path: Path) -> None:
    target = tmp_path / "target"
    target.write_text("keep")
    (tmp_path / "report.json").symlink_to(target)

    with pytest.raises(OSError, match="Too many levels of symbolic links"):
        write_report(tmp_path / "report.json", {})

    assert target.read_text() == "keep"
