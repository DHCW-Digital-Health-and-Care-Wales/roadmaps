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
from dataclasses import dataclass
from pathlib import Path
from typing import Final

from roadmaps_api.sheets_import.findings import Finding, cut
from roadmaps_api.sheets_import.plan import Validation

# Code points of a tab name the summary and the report keep.
TAB_NAME_MAX_LENGTH: Final = 64
# Findings of each kind the summary lists one by one; the report has the rest.
SUMMARY_MAX_FINDINGS: Final = 100
# The report's findings, at most, and its size as written, in bytes.
REPORT_MAX_FINDINGS: Final = 10_000
REPORT_MAX_BYTES: Final = 4 * 1024 * 1024
# Bytes of the report kept for all but its findings: counts, reason codes and brackets.
_REPORT_FRAME_BYTES: Final = 64 * 1024
_REPORT_FILE_MODE: Final = 0o600
_COMPACT: Final = (",", ":")


def safe_name(name: str) -> str:
    """A name from the sheet as it may be printed: cut short, an ASCII JSON string."""
    return json.dumps(cut(name, TAB_NAME_MAX_LENGTH), ensure_ascii=True)


def _json(value: object) -> str:
    """`value` as the report writes it: compact ASCII JSON."""
    return json.dumps(value, ensure_ascii=True, separators=_COMPACT)


def _place(finding: Finding) -> str:
    row = "" if finding.row is None else f" row {finding.row}"
    column = "" if finding.column is None else f" {safe_name(finding.column)}"
    return f"{safe_name(finding.tab)}{row}{column}: {finding.reason}"


def _reasons(findings: Iterable[Finding]) -> dict[str, int]:
    return dict(sorted(Counter(finding.reason for finding in findings).items()))


def summary_lines(
    validation: Validation,
    *,
    tenant_slug: str,
    dry_run: bool,
    max_findings: int = SUMMARY_MAX_FINDINGS,
) -> list[str]:
    """The run's summary, line by line, holding no text from any cell."""
    counts = validation.counts
    plan = validation.plan
    items_quarantined = (
        counts.items_read - counts.items_valid - counts.items_in_quarantined_roadmaps
    )
    lines = [
        (
            f"roadmaps-import-sheets: dry run for tenant {tenant_slug}; no database was touched"
            if dry_run
            else f"roadmaps-import-sheets: validated for a write to tenant {tenant_slug}"
        ),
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
        lines.extend(f"{label} {_place(finding)}" for finding in findings[:max_findings])
        if len(findings) > max_findings:
            lines.append(f"{label}s: {len(findings) - max_findings} more in the report")
    return lines


def _entry(finding: Finding) -> dict[str, object]:
    return {
        "tab": cut(finding.tab, TAB_NAME_MAX_LENGTH),
        "row": finding.row,
        "column": finding.column,
        "reason": finding.reason,
        "context": finding.context,
    }


@dataclass
class _Budget:
    """What is left of the report for findings: how many, and how many bytes."""

    findings: int
    size: int

    def entries(self, findings: Iterable[Finding]) -> tuple[list[dict[str, object]], int]:
        """As many of `findings` as the budget holds, and how many it left out."""
        entries: list[dict[str, object]] = []
        omitted = 0
        for finding in findings:
            entry = _entry(finding)
            size = len(_json(entry)) + 1  # and the comma after it
            if self.findings <= 0 or self.size < size:
                omitted += 1
                continue
            self.findings -= 1
            self.size -= size
            entries.append(entry)
        return entries, omitted


def report_document(
    validation: Validation,
    *,
    tenant_slug: str,
    dry_run: bool,
    max_findings: int = REPORT_MAX_FINDINGS,
    max_bytes: int = REPORT_MAX_BYTES,
) -> Mapping[str, object]:
    """The JSON report: counts, reasons and each finding with its bounded context.

    It records what was validated, for a dry run or a write (`dryRun`), not whether the
    write then succeeded. Written by `write_report`, it is at most `max_bytes` long.
    """
    counts = validation.counts
    budget = _Budget(findings=max_findings, size=max_bytes - _REPORT_FRAME_BYTES)
    quarantined, quarantined_omitted = budget.entries(validation.quarantined)
    warnings, warnings_omitted = budget.entries(validation.warnings)
    return {
        "tenantSlug": tenant_slug,
        "dryRun": dry_run,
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


def report_text(document: Mapping[str, object]) -> str:
    """The report as written: compact ASCII JSON, ending in a newline."""
    return _json(document) + "\n"


def write_report(path: Path, document: Mapping[str, object]) -> None:
    """Writes the report as ASCII JSON, readable by its owner alone, never via a symlink."""
    text = report_text(document)
    descriptor = os.open(
        path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, _REPORT_FILE_MODE
    )
    with os.fdopen(descriptor, "w", encoding="ascii") as file:
        os.fchmod(descriptor, _REPORT_FILE_MODE)
        file.write(text)
