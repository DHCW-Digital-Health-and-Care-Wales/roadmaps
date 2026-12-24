"""CHO-077 S1, CHO-080 S1: how `POST …/families` and `PATCH …/families/{familyId}` read a name.

The models alone, with no app or database: a new name, English and Welsh, and a rename's
new English name are trimmed with each inner run of white space one space, and bounded
once collapsed, and refused with a character that cannot be seen (`test_list_names.py` has
the cases); a rename's base stays trimmed only (CHO-077 D2, CHO-080 D2); and each refusal of
a new family's or a change's shape at its location. That the routes answer with what the
models keep, and a refusal as a `422` that echoes nothing, is
`tests/integration/test_family_writes.py`'s.
"""

from collections.abc import Callable
from typing import Any, Final

import pytest
from pydantic import ValidationError

from roadmaps_api.routes.families import ChangeFamilyRequest, CreateFamilyRequest

FAMILY: Final = "01950000-0000-7000-8000-000000000041"
COLOUR: Final = "#00a3e0"
# A UUID of version 4, not 7.
V4: Final = "6f1c1d6e-35a4-4e8b-9f5d-2a7d1c8b9e10"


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
    ["Single  Record", "Single\t\tRecord", "Single\u00a0 Record", "Single\u202e\u0085Record"],
    ids=["spaces", "tabs", "a no-break space", "characters that cannot be seen"],
)
def test_a_rename_s_base_is_kept_as_stored_but_for_its_outer_white_space(base: str) -> None:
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
        ({"en": "Single\u202eRecord"}, ("name", "en"), "text_invisible_character"),
        ({"en": "Name", "cy": "\u200b"}, ("name", "cy"), "text_invisible_character"),
    ],
    ids=[
        "a name blank once collapsed",
        "a name too long",
        "a Welsh name blank once collapsed",
        "a Welsh name too long",
        "a NUL",
        "a NUL among white space",
        "an unpaired surrogate",
        "a character that cannot be seen",
        "a Welsh name that cannot be seen",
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
        (
            "Single Record",
            "Single\u200bRecord",
            ("nameEn", "value"),
            "text_invisible_character",
        ),
        # The base is bounded trimmed, as it was sent: never collapsed under its bound.
        ("b  " * 100 + "b", "Single Record", ("nameEn", "base"), "too_long"),
    ],
    ids=[
        "a value blank",
        "a value too long",
        "a NUL in the value",
        "a character that cannot be seen in the value",
        "a base too long",
    ],
)
def test_a_rename_out_of_bounds_is_refused_at_its_location(
    base: str, value: str, loc: tuple[str | int, ...], error_type: str
) -> None:
    assert _refusals(lambda: _rename(base, value)) == [(loc, error_type)]


@pytest.mark.parametrize(
    ("fields", "loc", "error_type"),
    [
        ({"other": 1}, ("other",), "extra_forbidden"),
        ({"name": {"en": "Name", "other": 1}}, ("name", "other"), "extra_forbidden"),
        ({"id": V4}, ("id",), "uuid_version"),
        ({"id": "not-a-uuid"}, ("id",), "uuid_parsing"),
        ({"colour": "#ABCDEF"}, ("colour",), "string_pattern_mismatch"),
        ({"colour": "#abc"}, ("colour",), "string_pattern_mismatch"),
        ({"colour": "#abcdef\n"}, ("colour",), "string_pattern_mismatch"),
        ({"colour": "teal"}, ("colour",), "string_pattern_mismatch"),
    ],
    ids=[
        "an unknown key",
        "an unknown name key",
        "a version 4 id",
        "an id that is no UUID",
        "an upper-case colour",
        "a short colour",
        "a colour with a trailing line break",
        "a colour by name",
    ],
)
def test_a_new_family_out_of_shape_is_refused_at_its_location(
    fields: dict[str, Any], loc: tuple[str | int, ...], error_type: str
) -> None:
    body = {"id": FAMILY, "name": {"en": "Name"}, "colour": COLOUR, **fields}

    assert _refusals(lambda: CreateFamilyRequest.model_validate(body)) == [(loc, error_type)]


@pytest.mark.parametrize(
    ("body", "loc", "error_type"),
    [
        ({}, (), "change_empty"),
        ({"nameEn": None, "colour": None}, (), "change_empty"),
        ({"nameCy": {"base": "Nyrsio", "value": "Nyrsys"}}, ("nameCy",), "extra_forbidden"),
        (
            {"nameEn": {"base": "Single Record", "value": "Name", "other": 1}},
            ("nameEn", "other"),
            "extra_forbidden",
        ),
        ({"nameEn": {"value": "Name"}}, ("nameEn", "base"), "missing"),
        ({"nameEn": {"base": "", "value": "Name"}}, ("nameEn", "base"), "too_short"),
        (
            {"colour": {"base": COLOUR, "value": "#FF0000"}},
            ("colour", "value"),
            "string_pattern_mismatch",
        ),
        (
            {"colour": {"base": "teal", "value": "#ff0000"}},
            ("colour", "base"),
            "string_pattern_mismatch",
        ),
    ],
    ids=[
        "no change",
        "each change null",
        "a Welsh name, never changed (D2)",
        "an unknown name change key",
        "a name change with no base",
        "a blank base",
        "an upper-case colour",
        "a base colour by name",
    ],
)
def test_a_change_out_of_shape_is_refused_at_its_location(
    body: dict[str, Any], loc: tuple[str | int, ...], error_type: str
) -> None:
    assert _refusals(lambda: ChangeFamilyRequest.model_validate(body)) == [(loc, error_type)]
