"""STY-224 S3 (`STY-185` D4): optional bounded `note` on Save request wire models.

The wire models alone, with no app or database: `ChangeSetNote` trims via
`wire.REQUEST_TEXT` (ECMAScript white space, refusing NUL and unpaired surrogates),
accepts 1..1000 code points once trimmed, normalises omitted and `null` to `None`, and
refuses blank-only, over-length, non-storable and non-string values on both
`SaveRoadmapRequest` and `SaveAndPublishRoadmapRequest`. HTTP 422 non-reflection and
non-logging are proved in `tests/integration/test_roadmap_save_api.py`.
"""

from typing import Any, Final

import pytest
from pydantic import TypeAdapter, ValidationError

from roadmaps_api.models import NOTE_MAX_LENGTH
from roadmaps_api.routes.roadmaps import SaveAndPublishRoadmapRequest, SaveRoadmapRequest
from roadmaps_api.wire import ChangeSetNote

SCRATCH_VERSION: Final = "01950000-0000-7000-8000-000000000061"
type SaveRequestModel = type[SaveRoadmapRequest | SaveAndPublishRoadmapRequest]
SAVE_MODELS: Final[tuple[SaveRequestModel, ...]] = (
    SaveRoadmapRequest,
    SaveAndPublishRoadmapRequest,
)


def _refusals(
    model: SaveRequestModel, fields: dict[str, Any]
) -> list[tuple[tuple[str | int, ...], str]]:
    body = {"scratchVersion": SCRATCH_VERSION, **fields}
    with pytest.raises(ValidationError) as refused:
        model.model_validate(body)
    return [(tuple(error["loc"]), error["type"]) for error in refused.value.errors()]


def test_change_set_note_alias_trims_and_bounds_directly() -> None:
    adapter = TypeAdapter(ChangeSetNote)

    assert adapter.validate_python("  Reviewed with clinical leads  ") == (
        "Reviewed with clinical leads"
    )
    assert adapter.validate_python("a" * NOTE_MAX_LENGTH) == "a" * NOTE_MAX_LENGTH
    with pytest.raises(ValidationError) as refused:
        adapter.validate_python("a" * (NOTE_MAX_LENGTH + 1))
    assert [(tuple(error["loc"]), error["type"]) for error in refused.value.errors()] == [
        ((), "too_long")
    ]


@pytest.mark.parametrize("model", SAVE_MODELS, ids=["save", "save-and-publish"])
@pytest.mark.parametrize(
    ("fields", "expected"),
    [
        ({}, None),
        ({"note": None}, None),
        ({"note": "a"}, "a"),
        ({"note": "  a  "}, "a"),
        (
            {"note": " \t\n\r\u00a0\u3000\ufeffFirst line\nSecond line\u2003 "},
            "First line\nSecond line",
        ),
        # U+0085 (NEL) is not ECMAScript white space, so kept as sent.
        ({"note": " \u0085 "}, "\u0085"),
        ({"note": "n" * NOTE_MAX_LENGTH}, "n" * NOTE_MAX_LENGTH),
        ({"note": f"  {'n' * NOTE_MAX_LENGTH}\t\n"}, "n" * NOTE_MAX_LENGTH),
        ({"note": "\U0001d400" * NOTE_MAX_LENGTH}, "\U0001d400" * NOTE_MAX_LENGTH),
    ],
    ids=[
        "omitted",
        "null",
        "one code point",
        "one code point padded",
        "ecmascript whitespace trimmed, inner line break kept",
        "non-ecmascript whitespace kept",
        "max length",
        "max length after trim",
        "max length astral code points",
    ],
)
def test_both_save_requests_accept_and_normalise_optional_note(
    model: SaveRequestModel, fields: dict[str, Any], expected: str | None
) -> None:
    parsed = model.model_validate({"scratchVersion": SCRATCH_VERSION, **fields})

    assert parsed.note == expected


@pytest.mark.parametrize("model", SAVE_MODELS, ids=["save", "save-and-publish"])
@pytest.mark.parametrize(
    ("note", "error_type"),
    [
        ("", "too_short"),
        ("   ", "too_short"),
        (" \t\n\v\f\r\u00a0\u3000\ufeff ", "too_short"),
        ("n" * (NOTE_MAX_LENGTH + 1), "too_long"),
        ("\U0001d400" * (NOTE_MAX_LENGTH + 1), "too_long"),
        ("Reviewed\u0000note", "text_not_storable"),
        ("Reviewed\ud800", "text_not_storable"),
        ("\udfffReviewed", "text_not_storable"),
        (123, "string_type"),
        (True, "string_type"),
        (["note"], "string_type"),
    ],
    ids=[
        "empty",
        "spaces only",
        "ecmascript whitespace only",
        "one past max length",
        "one past max length astral",
        "nul character",
        "unpaired high surrogate",
        "unpaired low surrogate",
        "integer",
        "boolean",
        "list",
    ],
)
def test_both_save_requests_refuse_invalid_note(
    model: SaveRequestModel,
    note: Any,  # noqa: ANN401 - invalid wire inputs
    error_type: str,
) -> None:
    assert _refusals(model, {"note": note}) == [(("note",), error_type)]
