"""STY-128 S4: a short name's rule and slug, case for case with the editor's.

The cases are `fixtures/short-names/vectors.json`, which the editor's
`apps/editor/src/domain/roadmap/short-name.test.ts` also holds, so the two cannot drift.
Only an `editorProblem` differs: the editor counts UTF-16 units, the API code points.
"""

import json
import unicodedata
from pathlib import Path
from typing import Any, Final

import pytest

from roadmaps_api.short_name import check_short_name, short_name_slug
from roadmaps_api.text import trim

VECTORS_FILE: Final = (
    Path(__file__).parent.parent.parent.parent / "fixtures" / "short-names" / "vectors.json"
)
VECTORS: Final[list[dict[str, Any]]] = json.loads(VECTORS_FILE.read_text(encoding="utf-8"))


@pytest.mark.parametrize("vector", VECTORS, ids=[vector["case"] for vector in VECTORS])
def test_a_short_name_is_checked_and_slugged_as_the_editor_does(vector: dict[str, Any]) -> None:
    checked = check_short_name(vector["input"])

    assert (checked.short_name, checked.problem) == (vector["shortName"], vector["problem"])
    assert short_name_slug(checked.short_name) == vector["slug"]


def test_the_vectors_cover_every_problem_and_the_count_that_differs() -> None:
    problems = {vector["problem"] for vector in VECTORS}

    assert problems == {None, "blank", "invalid-character", "too-long", "no-address"}
    assert any("editorProblem" in vector for vector in VECTORS)


@pytest.mark.parametrize(
    ("value", "trimmed"),
    [
        # Beside the space separators, the next test's.
        ("\t\n\v\f\r\u2028\u2029\ufeffx\ufeff", "x"),
        # Not white space to ECMAScript's `trim()`, which the editor runs, though `str.strip`
        # would remove them.
        ("\u001cx\u0085", "\u001cx\u0085"),
        ("a b", "a b"),
    ],
)
def test_trim_removes_what_the_editor_s_trim_removes(value: str, trimmed: str) -> None:
    assert trim(value) == trimmed


def test_trim_removes_every_space_separator() -> None:
    separators = "".join(
        chr(code) for code in range(0x110000) if unicodedata.category(chr(code)) == "Zs"
    )

    assert trim(f"{separators}x{separators}") == "x"
