"""CHO-077 S1, CHO-080 S1: how `POST …/families` and `PATCH …/families/{familyId}` read a name.

The models alone, with no app or database: a new name and a rename's, English and Welsh,
are trimmed with each inner run of white space one space, and bounded once collapsed, and
refused with a character that cannot be seen (`test_list_names.py` has the cases); a
rename's base stays trimmed only (CHO-077 D2, CHO-080 D2), as does a language it leaves
alone (STY-273 S5); and each refusal of a new family's or a change's shape at its
location. That the routes answer with what the models keep, and a refusal as a `422` that
echoes nothing, is `tests/integration/test_family_writes.py`'s.
"""

from collections.abc import Callable
from typing import Any, Final

import pytest
from pydantic import ValidationError

from roadmaps_api.routes.families import ChangeFamilyRequest, CreateFamilyRequest
from roadmaps_api.wire import ListNameChange

FAMILY: Final = "01950000-0000-7000-8000-000000000041"
COLOUR: Final = "#00a3e0"
# A UUID of version 4, not 7.
V4: Final = "6f1c1d6e-35a4-4e8b-9f5d-2a7d1c8b9e10"
RENAMED: Final = {"base": {"en": "Single Record"}, "value": {"en": "Name"}}


def _new(name: dict[str, Any]) -> CreateFamilyRequest:
    return CreateFamilyRequest.model_validate({"id": FAMILY, "name": name, "colour": COLOUR})


def _rename(base: dict[str, Any], value: dict[str, Any]) -> ListNameChange:
    name = ChangeFamilyRequest.model_validate({"name": {"base": base, "value": value}}).name
    assert name is not None
    return name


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
def test_a_name_a_rename_changes_is_collapsed_as_a_new_name_is(sent: str, kept: str) -> None:
    renamed = _rename({"en": "Old", "cy": "Hen"}, {"en": sent, "cy": sent})

    assert (renamed.value.en, renamed.value.cy) == (kept, kept)


@pytest.mark.parametrize(
    "stored",
    ["Single  Record", "Single\t\tRecord", "Single\u00a0 Record", "Single\u202e\u0085Record"],
    ids=["spaces", "tabs", "a no-break space", "characters that cannot be seen"],
)
def test_a_rename_keeps_its_base_and_the_language_it_leaves_alone_as_stored(stored: str) -> None:
    sent = f"\u3000{stored} "

    english = _rename({"en": "Old", "cy": sent}, {"en": "New", "cy": sent})
    welsh = _rename({"en": sent}, {"en": sent, "cy": "Newydd"})

    assert (english.base.cy, english.value.en, english.value.cy) == (stored, "New", stored)
    assert (welsh.base.en, welsh.value.en, welsh.value.cy) == (stored, stored, "Newydd")


@pytest.mark.parametrize("value", [{"en": "Name"}, {"en": "Name", "cy": None}])
def test_a_rename_with_no_welsh_name_clears_it(value: dict[str, Any]) -> None:
    assert _rename({"en": "Name", "cy": "Enw"}, value).value.cy is None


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
    ("value", "error_type"),
    [
        (" \t\u00a0 ", "too_short"),
        ("v " * 150 + "v", "too_long"),
        ("Single \u0000 Record", "text_not_storable"),
        ("Single\u200bRecord", "text_invisible_character"),
    ],
    ids=[
        "a value blank",
        "a value too long",
        "a NUL in the value",
        "a character that cannot be seen in the value",
    ],
)
@pytest.mark.parametrize("language", ["en", "cy"])
def test_a_rename_out_of_bounds_is_refused_at_its_location(
    value: str, error_type: str, language: str
) -> None:
    # The other language is left alone, so its own hidden character is no refusal.
    names = {"en": "A\u200bB", "cy": "A\u200bB"}

    refusals = _refusals(lambda: _rename(names | {language: "Record"}, names | {language: value}))

    assert refusals == [(("name", "value", language), error_type)]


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
        ({"name": None, "colour": None}, (), "change_empty"),
        ({"name": {**RENAMED, "other": 1}}, ("name", "other"), "extra_forbidden"),
        (
            {"name": {**RENAMED, "value": {"en": "Name", "other": 1}}},
            ("name", "value", "other"),
            "extra_forbidden",
        ),
        ({"name": {"value": {"en": "Name"}}}, ("name", "base"), "missing"),
        ({"name": {"base": {"en": "Name"}}}, ("name", "value"), "missing"),
        ({"name": {**RENAMED, "value": {"cy": "Enw"}}}, ("name", "value", "en"), "missing"),
        # The base is bounded trimmed, as it was sent: never collapsed under its bound.
        (
            {"name": {**RENAMED, "base": {"en": "b  " * 100 + "b"}}},
            ("name", "base", "en"),
            "too_long",
        ),
        ({"name": {**RENAMED, "value": "Name"}}, ("name", "value"), "model_type"),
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
        "an unknown name change key",
        "an unknown name key",
        "a name change with no base",
        "a name change with no value",
        "a value with no English",
        "a base too long",
        "a value that is no pair",
        "an upper-case colour",
        "a base colour by name",
    ],
)
def test_a_change_out_of_shape_is_refused_at_its_location(
    body: dict[str, Any], loc: tuple[str | int, ...], error_type: str
) -> None:
    assert _refusals(lambda: ChangeFamilyRequest.model_validate(body)) == [(loc, error_type)]
