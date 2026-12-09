"""What a run tells its operator: a safe summary on stdout and a bounded JSON report file.

The summary carries counts, reason codes, row numbers and tab names alone, each tab name
cut short and written as an ASCII JSON string, so no cell's text (a control character, an
ANSI escape, a bidirectional override) reaches a terminal or a log (`STY-164` S3). A
cell's text goes only into the `--report-path` file, bounded per finding and in total.
"""

import json
import os
from collections import Counter
from collections.abc import Iterable, Mapping
from pathlib import Path
from typing import Final

from roadmaps_api.sheets_import.findings import Finding
from roadmaps_api.sheets_import.plan import Validation

# Code points of a tab name the summary and the report keep.
TAB_NAME_MAX_LENGTH: Final = 64
# Findings of each kind the summary lists one by one; the report has the rest.
SUMMARY_MAX_FINDINGS: Final = 100
# The report's findings, at most, and its size as written, in bytes.
REPORT_MAX_FINDINGS: Final = 10_000
REPORT_MAX_BYTES: Final = 4 * 1024 * 1024
_ELLIPSIS: Final = "\u2026"
_REPORT_FILE_MODE: Final = 0o600


def safe_name(name: str) -> str:
    """A name from the sheet as it may be printed: cut short, an ASCII JSON string."""
    cut = name if len(name) <= TAB_NAME_MAX_LENGTH else name[: TAB_NAME_MAX_LENGTH - 1] + _ELLIPSIS
    return json.dumps(cut, ensure_ascii=True)


def _place(finding: Finding) -> str:
    row = "" if finding.row is None else f" row {finding.row}"
    column = "" if finding.column is None else f" {safe_name(finding.column)}"
    return f"{safe_name(finding.tab)}{row}{column}: {finding.reason}"


def _reasons(findings: Iterable[Finding]) -> dict[str, int]:
    return dict(sorted(Counter(finding.reason for finding in findings).items()))


def summary_lines(validation: Validation, *, tenant_slug: str) -> list[str]:
    """The run's summary, line by line, holding no text from any cell."""
    counts = validation.counts
    plan = validation.plan
    items_quarantined = (
        counts.items_read - counts.items_valid - counts.items_in_quarantined_roadmaps
    )
    lines = [
        f"roadmaps-import-sheets: dry run for tenant {tenant_slug}; no database was touched",
        (
            f"roadmaps: {counts.roadmaps_read} read, {counts.roadmaps_valid} valid, "
            f"{counts.roadmaps_read - counts.roadmaps_valid} quarantined"
        ),
        (
            f"items: {counts.items_read} read, {counts.items_valid} valid, "
            f"{items_quarantined} quarantined, "
            f"{counts.items_in_quarantined_roadmaps} left out with their roadmap"
        ),
        (
            f"lists: {len(plan.categories)} categories, {len(plan.organisations)} "
            f"organisations, {counts.families} families, {counts.tags} tags; "
            f"{counts.list_rows_quarantined} list rows quarantined"
        ),
    ]
    for label, findings in (
        ("quarantine", validation.quarantined),
        ("warning", validation.warnings),
    ):
        reasons = _reasons(findings)
        lines.append(
            f"{label}s: {len(findings)}"
            + "".join(f"; {reason} {count}" for reason, count in reasons.items())
        )
        lines.extend(f"{label} {_place(finding)}" for finding in findings[:SUMMARY_MAX_FINDINGS])
        if len(findings) > SUMMARY_MAX_FINDINGS:
            lines.append(f"{label}s: {len(findings) - SUMMARY_MAX_FINDINGS} more in the report")
    return lines


def _entry(finding: Finding) -> dict[str, object]:
    return {
        "tab": finding.tab
        if len(finding.tab) <= TAB_NAME_MAX_LENGTH
        else finding.tab[: TAB_NAME_MAX_LENGTH - 1] + _ELLIPSIS,
        "row": finding.row,
        "column": finding.column,
        "reason": finding.reason,
        "context": finding.context,
    }


def _bounded_entries(
    findings: Iterable[Finding], budget: list[int]
) -> tuple[list[dict[str, object]], int]:
    """As many findings as the report's budget holds, and how many it left out."""
    entries: list[dict[str, object]] = []
    omitted = 0
    for finding in findings:
        entry = _entry(finding)
        size = len(json.dumps(entry, ensure_ascii=True)) + 2
        if budget[0] <= 0 or budget[1] < size:
            omitted += 1
            continue
        budget[0] -= 1
        budget[1] -= size
        entries.append(entry)
    return entries, omitted


def report_document(validation: Validation, *, tenant_slug: str) -> Mapping[str, object]:
    """The JSON report: counts, reasons and each finding with its bounded context."""
    counts = validation.counts
    # Findings left, and bytes left for them, under a margin for everything else.
    budget = [REPORT_MAX_FINDINGS, REPORT_MAX_BYTES - 64 * 1024]
    quarantined, quarantined_omitted = _bounded_entries(validation.quarantined, budget)
    warnings, warnings_omitted = _bounded_entries(validation.warnings, budget)
    return {
        "tenantSlug": tenant_slug,
        "dryRun": True,
        "counts": {
            "roadmapsRead": counts.roadmaps_read,
            "roadmapsValid": counts.roadmaps_valid,
            "itemsRead": counts.items_read,
            "itemsValid": counts.items_valid,
            "itemsInQuarantinedRoadmaps": counts.items_in_quarantined_roadmaps,
            "families": counts.families,
            "tags": counts.tags,
            "listRowsQuarantined": counts.list_rows_quarantined,
        },
        "quarantineReasons": _reasons(validation.quarantined),
        "warningReasons": _reasons(validation.warnings),
        "quarantined": quarantined,
        "warnings": warnings,
        "omitted": {"quarantined": quarantined_omitted, "warnings": warnings_omitted},
    }


def write_report(path: Path, document: Mapping[str, object]) -> None:
    """Writes the report as ASCII JSON, readable by its owner alone, never via a symlink."""
    text = json.dumps(document, ensure_ascii=True, indent=2) + "\n"
    descriptor = os.open(
        path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, _REPORT_FILE_MODE
    )
    with os.fdopen(descriptor, "w", encoding="ascii") as file:
        os.fchmod(descriptor, _REPORT_FILE_MODE)
        file.write(text)
