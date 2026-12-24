"""CHO-080: which names a tenant's lists keep, case for case with the editor's.

The cases are `fixtures/list-names/vectors.json`, which the editor's
`apps/editor/src/domain/roadmap/list-names.test.ts` also holds, so the two cannot drift.
Here they run through the wire type a list's name takes, which refuses for one reason, the
first met. A tag's name shares the rule. Where each field carries its type is
`test_family_request.py`'s, `test_tag_request.py`'s and `test_scratch_payload.py`'s.
"""

import json
from pathlib import Path
from typing import Any, Final

import pytest
from pydantic import TypeAdapter, ValidationError

from roadmaps_api.wire import ListNameValue

VECTORS_FILE: Final = (
    Path(__file__).parent.parent.parent.parent / "fixtures" / "list-names" / "vectors.json"
)
VECTORS: Final[list[dict[str, Any]]] = json.loads(VECTORS_FILE.read_text(encoding="utf-8"))
LIST_NAME: Final = TypeAdapter[str](ListNameValue)
ERROR_TYPES: Final = {
    "blank": "too_short",
    "too-long": "too_long",
    "invisible-character": "text_invisible_character",
}


@pytest.mark.parametrize("vector", VECTORS, ids=[vector["case"] for vector in VECTORS])
def test_a_name_is_kept_or_refused_as_the_editor_does(vector: dict[str, Any]) -> None:
    if vector["problem"] is None:
        assert LIST_NAME.validate_python(vector["input"]) == vector["kept"]
        return
    with pytest.raises(ValidationError) as refused:
        LIST_NAME.validate_python(vector["input"])
    assert [error["type"] for error in refused.value.errors()] == [ERROR_TYPES[vector["problem"]]]
