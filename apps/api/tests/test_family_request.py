"""CHO-077 S1: how `POST …/families` and `PATCH …/families/{familyId}` read a name.

The models alone, with no app or database: a new name, English and Welsh, and a rename's
new English name are trimmed with each inner run of white space one space, and bounded
once collapsed; a rename's base stays trimmed only (D2). That the routes answer with what
the models keep, and a refusal as a `422` that echoes nothing, is
`tests/integration/test_family_writes.py`'s.
"""

from collections.abc import Callable
from typing import Any, Final

import pytest
from pydantic import ValidationError

from roadmaps_api.routes.families import ChangeFamilyRequest, CreateFamilyRequest

FAMILY: Final = "01950000-0000-7000-8000-000000000041"
COLOUR: Final = "#00a3e0"


def _new(name: dict[str, Any]) -> CreateFamilyRequest:
    return CreateFamilyRequest.model_validate({"id": FAMILY, "name": name, "colour": COLOUR})


def _rename(base: str, value: str) -> ChangeFamilyRequest:
    return ChangeFamilyRequest.model_validate({"nameEn": {"base": base, "value": value}})


def _refusals(validate: Callable[[], object]) -> list[tuple[tuple[str | int, ...], str]]:
    with pytest.raises(ValidationError) as refused:
        validate()
    return [(tuple(error["loc"]), error["type"]) for error in refused.value.errors()]


# Each sent name, and the name kept.
COLLAPSED: Final = [
    pytest.param("Single   Record", "Single Record", id="spaces"),
    pytest.param(" Single\tRecord\u00a0", "Single Record", id="a tab and a no-break space"),
    pytest.param("\u3000Cofnod\u2003\u2003Sengl ", "Cofnod Sengl", id="ideographic and em"),
    # Line breaks, form feed and vertical tab collapse as the editor's `\s` does.
    pytest.param("Single\r\n\f\v\u2028Record", "Single Record", id="other white space"),
    pytest.param("\ufeffSingle\ufeff", "Single", id="byte order marks"),
    # Not ECMAScript white space, so kept as sent, as the editor keeps it.
    pytest.param("Single\u0085Record", "Single\u0085Record", id="next line"),
    # 301 code points as sent, 300 once its space run is collapsed.
    pytest.param("x" * 150 + "  " + "x" * 149, "x" * 150 + " " + "x" * 149, id="bounded"),
]


@pytest.mark.parametrize(("sent", "kept"), COLLAPSED)
def test_a_new_name_is_trimmed_and_its_white_space_runs_collapsed(sent: str, kept: str) -> None:
    request = _new({"en": sent, "cy": sent})

    assert (request.name.en, request.name.cy) == (kept, kept)


@pytest.mark.parametrize(("sent", "kept"), COLLAPSED)
def test_a_rename_s_new_english_name_is_collapsed_as_a_new_name_is(sent: str, kept: str) -> None:
    name_en = _rename("Single Record", sent).name_en

    assert name_en is not None
    assert name_en.value == kept


@pytest.mark.parametrize(
    "base",
    ["Single  Record", "Single\t\tRecord", "Single\u00a0 Record"],
    ids=["spaces", "tabs", "a no-break space"],
)
def test_a_rename_s_base_keeps_its_inner_white_space(base: str) -> None:
    name_en = _rename(f"\u3000{base} ", "Single Record").name_en

    assert name_en is not None
    assert name_en.base == base


@pytest.mark.parametrize(
    ("name", "loc", "error_type"),
    [
        ({"en": " \t\u00a0\u3000 "}, ("name", "en"), "too_short"),
        ({"en": "n" * 301}, ("name", "en"), "too_long"),
        ({"en": "Name", "cy": "\r\n "}, ("name", "cy"), "too_short"),
        ({"en": "Name", "cy": "c " * 150 + "c"}, ("name", "cy"), "too_long"),
        ({"en": "Single\u0000Record"}, ("name", "en"), "text_not_storable"),
        # Storability is checked before white space is collapsed.
        ({"en": "Single \u0000 \t Record"}, ("name", "en"), "text_not_storable"),
        ({"en": "Name", "cy": "Cofnod\ud800"}, ("name", "cy"), "text_not_storable"),
    ],
    ids=[
        "a name blank once collapsed",
        "a name too long",
        "a Welsh name blank once collapsed",
        "a Welsh name too long",
        "a NUL",
        "a NUL among white space",
        "an unpaired surrogate",
    ],
)
def test_a_new_name_out_of_bounds_is_refused_at_its_location(
    name: dict[str, Any], loc: tuple[str | int, ...], error_type: str
) -> None:
    assert _refusals(lambda: _new(name)) == [(loc, error_type)]


@pytest.mark.parametrize(
    ("base", "value", "loc", "error_type"),
    [
        ("Single Record", " \t\u00a0 ", ("nameEn", "value"), "too_short"),
        ("Single Record", "v " * 150 + "v", ("nameEn", "value"), "too_long"),
        ("Single Record", "Single \u0000 Record", ("nameEn", "value"), "text_not_storable"),
        # The base is bounded trimmed, as it was sent: never collapsed under its bound.
        ("b  " * 100 + "b", "Single Record", ("nameEn", "base"), "too_long"),
    ],
    ids=["a value blank", "a value too long", "a NUL in the value", "a base too long"],
)
def test_a_rename_out_of_bounds_is_refused_at_its_location(
    base: str, value: str, loc: tuple[str | int, ...], error_type: str
) -> None:
    assert _refusals(lambda: _rename(base, value)) == [(loc, error_type)]
