"""STY-144 S1: what `POST …/tags`'s wire model admits, collapses and refuses.

The model alone, with no app or database: each refusal's `loc` and `type`, a separator
refused before white space is collapsed, and the bound counted once collapsed. That the
route answers a refusal as a `422` that echoes nothing is
`tests/integration/test_tag_writes.py`'s.
"""

import uuid
from typing import Any, Final

import pytest
from pydantic import ValidationError

from roadmaps_api.routes.tags import MatchOrAddTagRequest

TAG: Final = "01950000-0000-7000-8000-000000000031"
# A UUID of version 4, not 7.
V4: Final = "6f1c1d6e-35a4-4e8b-9f5d-2a7d1c8b9e10"


def _body(name: dict[str, Any], **fields: Any) -> dict[str, Any]:  # noqa: ANN401 - any JSON
    return {"id": TAG, "name": name, **fields}


def _refusals(body: dict[str, Any]) -> list[tuple[tuple[str | int, ...], str]]:
    with pytest.raises(ValidationError) as refused:
        MatchOrAddTagRequest.model_validate(body)
    return [(tuple(error["loc"]), error["type"]) for error in refused.value.errors()]


@pytest.mark.parametrize(
    ("sent", "kept"),
    [
        (" Patient \t Flow\u00a0", "Patient Flow"),
        ("\u3000Llif\u2003\u2003Cleifion ", "Llif Cleifion"),
        # Form feed, vertical tab and the line separator collapse as the editor's `\s` does.
        ("Patient\f\v\u2028Flow", "Patient Flow"),
        ("\ufeffPatient\ufeff", "Patient"),
        ("\U0001d400" * 100, "\U0001d400" * 100),
        # 101 code points as sent, 100 once its space run is collapsed.
        ("x" * 50 + "  " + "x" * 49, "x" * 50 + " " + "x" * 49),
    ],
    ids=[
        "spaces, tab and no-break space",
        "ideographic and em spaces",
        "other white space",
        "byte order marks",
        "the longest name, astral",
        "bounded once collapsed",
    ],
)
def test_a_name_is_trimmed_and_its_white_space_runs_collapsed(sent: str, kept: str) -> None:
    request = MatchOrAddTagRequest.model_validate(_body({"en": sent, "cy": sent}))

    assert (request.name.en, request.name.cy) == (kept, kept)


def test_a_welsh_name_is_optional() -> None:
    assert MatchOrAddTagRequest.model_validate(_body({"en": "Name"})).name.cy is None


SEPARATED: Final = [
    "Clinical, Safety",
    "Clinical\nSafety",
    "Clinical\rSafety",
    "Clinical Safety\n",
    "\r\nClinical",
    ",",
]


@pytest.mark.parametrize("language", ["en", "cy"])
@pytest.mark.parametrize("name", SEPARATED)
def test_a_comma_or_line_break_is_refused_before_white_space_is_collapsed(
    language: str, name: str
) -> None:
    names = {"en": "Name", language: name}

    assert _refusals(_body(names)) == [(("name", language), "tag_name_separator")]


@pytest.mark.parametrize(
    ("body", "loc", "error_type"),
    [
        (_body({"en": " \t\u3000 "}), ("name", "en"), "too_short"),
        (_body({"en": "n" * 101}), ("name", "en"), "too_long"),
        (_body({"en": "Name", "cy": " "}), ("name", "cy"), "too_short"),
        (_body({"en": "Name", "cy": "c" * 101}), ("name", "cy"), "too_long"),
        (_body({"en": "Patient\u0000Flow"}), ("name", "en"), "text_not_storable"),
        (_body({"en": "Name", "cy": "Llif\ud800"}), ("name", "cy"), "text_not_storable"),
        (_body({"en": "Patient\u00adFlow"}), ("name", "en"), "text_invisible_character"),
        (_body({"en": "Name", "cy": "\u200b"}), ("name", "cy"), "text_invisible_character"),
        # Storability is checked before separators, and both they and length before what can
        # be seen.
        (_body({"en": "Llif,\u0000"}), ("name", "en"), "text_not_storable"),
        (_body({"en": "Llif,\u200b"}), ("name", "en"), "tag_name_separator"),
        (_body({"en": "n" * 100 + "\u200b"}), ("name", "en"), "too_long"),
        (_body({"cy": "Enw"}), ("name", "en"), "missing"),
        (_body({"en": "Name", "other": 1}), ("name", "other"), "extra_forbidden"),
        (_body({"en": "Name"}, other=1), ("other",), "extra_forbidden"),
        (_body({"en": "Name"}, id=V4), ("id",), "uuid_version"),
        (_body({"en": "Name"}, id="not-a-uuid"), ("id",), "uuid_parsing"),
        ({"id": str(uuid.uuid7())}, ("name",), "missing"),
    ],
    ids=[
        "a blank name",
        "a name too long",
        "a blank Welsh name",
        "a Welsh name too long",
        "a NUL",
        "an unpaired surrogate",
        "a character that cannot be seen",
        "a Welsh name that cannot be seen",
        "a NUL beside a comma",
        "a character that cannot be seen beside a comma",
        "a character that cannot be seen past the length",
        "no English name",
        "an unknown name key",
        "an unknown key",
        "a version 4 id",
        "an id that is no UUID",
        "no name",
    ],
)
def test_a_tag_out_of_bounds_or_shape_is_refused_at_its_location(
    body: dict[str, Any], loc: tuple[str | int, ...], error_type: str
) -> None:
    assert _refusals(body) == [(loc, error_type)]
