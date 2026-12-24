"""CHO-080: which names a tenant's lists keep, case for case with the editor's.

The cases are `fixtures/list-names/vectors.json`, which the editor's
`apps/editor/src/domain/roadmap/list-names.test.ts` also holds, so the two cannot drift.
Here they run through the wire types a list's name and a tag's name take, which refuse for
one reason, the first met. Where each field carries its type is `test_family_request.py`'s,
`test_tag_request.py`'s and `test_scratch_payload.py`'s.
"""

import json
from pathlib import Path
from typing import Any, Final

import pytest
from pydantic import TypeAdapter, ValidationError

from roadmaps_api.wire import ListNameValue, TagNameValue

VECTORS_FILE: Final = (
    Path(__file__).parent.parent.parent.parent / "fixtures" / "list-names" / "vectors.json"
)
VECTORS: Final[list[dict[str, Any]]] = json.loads(VECTORS_FILE.read_text(encoding="utf-8"))
ERROR_TYPES: Final = {
    "blank": "too_short",
    "too-long": "too_long",
    "invisible-character": "text_invisible_character",
}


@pytest.mark.parametrize("name_type", [ListNameValue, TagNameValue], ids=["list", "tag"])
@pytest.mark.parametrize("vector", VECTORS, ids=[vector["case"] for vector in VECTORS])
def test_a_name_is_kept_or_refused_as_the_editor_does(
    vector: dict[str, Any],
    name_type: Any,  # noqa: ANN401 - an annotated type
) -> None:
    adapter = TypeAdapter[str](name_type)

    if vector["problem"] is None:
        assert adapter.validate_python(vector["input"]) == vector["kept"]
        return
    with pytest.raises(ValidationError) as refused:
        adapter.validate_python(vector["input"])
    assert [error["type"] for error in refused.value.errors()] == [ERROR_TYPES[vector["problem"]]]
