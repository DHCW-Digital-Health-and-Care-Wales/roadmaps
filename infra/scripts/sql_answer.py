"""Prints what `gcloud sql instances execute-sql --format=json` answered, and fails if the
database refused the SQL (docs/operations/google-cloud-hosting.md, Set up the database).

    gcloud sql instances execute-sql ... --format=json | python3 infra/scripts/sql_answer.py

The Data API can put the database's error in the body of an answer that succeeded, which
gcloud prints and exits 0. Standard library only; its unit tests are
infra/tests/test_sql_answer.py.
"""

from __future__ import annotations

import json
import sys
from typing import Any


def failure(answer: dict[str, Any]) -> str | None:
    """Why the SQL did not run whole, or None if it did."""
    for note in answer.get("messages", []):
        if note.get("severity") in ("ERROR", "FATAL", "PANIC"):
            return note.get("message") or note["severity"]
    for part in [answer, *answer.get("results", [])]:
        status = part.get("status") or {}
        if status.get("code") or status.get("message"):
            return status.get("message") or f"code {status['code']}"
        if part.get("partialResult"):
            return "only part of the result came back"
    return None


def main() -> int:
    answer = json.load(sys.stdin)
    for note in answer.get("messages", []):
        print(f"{note.get('severity')}: {note.get('message')}")
    for result in answer.get("results", []):
        for row in result.get("rows", []):
            print(" | ".join(str(cell.get("value")) for cell in row.get("values", [])))
    reason = failure(answer)
    if reason:
        print(f"REFUSED: {reason}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
