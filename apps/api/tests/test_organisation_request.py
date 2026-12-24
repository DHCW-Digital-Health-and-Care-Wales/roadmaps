"""STY-243 S1, S2, S4: what `POST` and `PATCH …/organisations` read, and the key text made of it.

The models alone. How a name is read, new or changed, is `test_family_request.py`'s, whose
models take the same `ListNameRequest` and `ListNameChange`.
"""

from typing import Any, Final

import pytest
from pydantic import BaseModel, ValidationError

from roadmaps_api.list_key import free_list_key
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.routes.organisations import (
    ChangeOrganisationRequest,
    CreateOrganisationRequest,
)
from roadmaps_api.services.organisations import NewOrganisation

NEW: Final[dict[str, Any]] = {
    "id": "01950000-0000-7000-8000-000000000041",
    "abbreviation": {"en": "HEIW", "cy": "AaGIC"},
    "shortName": {"en": "HEIW"},
    "name": {"en": "Health Education and Improvement Wales"},
    "national": False,
}
HOSPITAL: Final = "\U0001f3e5"
# Each bilingual field with a bound of its own.
BOUNDS: Final = pytest.mark.parametrize(
    ("field", "bound"), [("abbreviation", 32), ("shortName", 100)]
)


def _errors(model: type[BaseModel], body: dict[str, Any]) -> list[tuple[tuple[Any, ...], str]]:
    with pytest.raises(ValidationError) as refused:
        model.model_validate(body)
    return [(error["loc"], error["type"]) for error in refused.value.errors()]


def _pair(body: BaseModel, *path: str) -> dict[str, Any]:
    kept = body.model_dump()
    for part in path:
        kept = kept[part]
    return kept


@BOUNDS
def test_a_new_field_is_collapsed_then_bounded_in_each_language(field: str, bound: int) -> None:
    # No-break, line and paragraph separators and a double space, each one space.
    sent = "\u00a0P\u00a0\u2028I\u2029and  I "
    full = "x " * (bound // 2 - 1) + "xx"

    for text, kept in ((sent, "P I and I"), (f" {full.replace(' ', '  ')} ", full)):
        body = CreateOrganisationRequest.model_validate(NEW | {field: {"en": text, "cy": text}})
        assert _pair(body, field) == {"en": kept, "cy": kept}
    over = {"en": "x" * (bound + 1), "cy": "y" * (bound + 1)}
    assert _errors(CreateOrganisationRequest, NEW | {field: over}) == [
        ((field, "en"), "too_long"),
        ((field, "cy"), "too_long"),
    ]


def test_an_abbreviation_absent_is_one_sent_as_null() -> None:
    absent = {key: value for key, value in NEW.items() if key != "abbreviation"}

    for body in (absent, NEW | {"abbreviation": None}):
        assert CreateOrganisationRequest.model_validate(body).abbreviation is None


@pytest.mark.parametrize(
    ("fields", "loc", "error_type"),
    [
        ({"key": "heiw"}, ("key",), "extra_forbidden"),
        ({"id": "6f1c1d6e-35a4-4e8b-9f5d-2a7d1c8b9e10"}, ("id",), "uuid_version"),
        ({"abbreviation": {"en": " ", "cy": "A"}}, ("abbreviation", "en"), "too_short"),
        ({"abbreviation": {"cy": "AaGIC"}}, ("abbreviation", "en"), "missing"),
        (
            {"abbreviation": {"en": "HEIW", "cy": "A\u200b"}},
            ("abbreviation", "cy"),
            "text_invisible_character",
        ),
        ({"shortName": {"en": "HEIW", "cy": ""}}, ("shortName", "cy"), "too_short"),
        ({"shortName": {"en": "\u202e"}}, ("shortName", "en"), "text_invisible_character"),
        ({"shortName": None}, ("shortName",), "model_type"),
        ({"name": {"en": "n" * 301}}, ("name", "en"), "too_long"),
        ({"national": "true"}, ("national",), "bool_type"),
        ({"national": 1}, ("national",), "bool_type"),
        ({"national": None}, ("national",), "bool_type"),
    ],
)
def test_a_new_organisation_out_of_shape_is_refused_at_its_location(
    fields: dict[str, Any], loc: tuple[str, ...], error_type: str
) -> None:
    assert _errors(CreateOrganisationRequest, NEW | fields) == [(loc, error_type)]


def test_a_new_organisation_says_whether_it_is_national() -> None:
    body = {key: value for key, value in NEW.items() if key != "national"}

    assert _errors(CreateOrganisationRequest, body) == [(("national",), "missing")]


@BOUNDS
def test_a_change_keeps_a_language_it_leaves_as_its_base_and_reads_the_other_as_new(
    field: str, bound: int
) -> None:
    # What an import may have stored, and no new value may hold.
    stored = "A\u200b  B"
    change = {
        "base": {"en": "Old", "cy": f" {stored} "},
        "value": {"en": "New  one", "cy": stored},
    }

    body = ChangeOrganisationRequest.model_validate({field: change})

    assert _pair(body, field, "base") == {"en": "Old", "cy": stored}
    assert _pair(body, field, "value") == {"en": "New one", "cy": stored}
    too_long = change | {"value": {"en": "x" * (bound + 1), "cy": f"{stored}\u200b"}}
    assert _errors(ChangeOrganisationRequest, {field: too_long}) == [
        ((field, "value", "en"), "too_long"),
        ((field, "value", "cy"), "text_invisible_character"),
    ]


def test_an_abbreviation_is_given_or_cleared_with_null() -> None:
    pair = {"en": "HEIW", "cy": None}

    for base, value in ((None, pair), (pair, None)):
        body = ChangeOrganisationRequest.model_validate(
            {"abbreviation": {"base": base, "value": value}}
        )
        assert _pair(body, "abbreviation") == {"base": base, "value": value}


def test_a_field_sent_as_null_is_one_not_changed() -> None:
    national = {"base": False, "value": True}
    unchanged = dict.fromkeys(("abbreviation", "shortName", "name"))

    body = ChangeOrganisationRequest.model_validate(unchanged | {"national": national})

    assert (body.abbreviation, body.short_name, body.name) == (None, None, None)
    assert _errors(ChangeOrganisationRequest, {**unchanged, "national": None}) == [
        ((), "change_empty")
    ]
    assert _errors(ChangeOrganisationRequest, {}) == [((), "change_empty")]


PAIR: Final = {"en": "HEIW"}


@pytest.mark.parametrize(
    ("body", "loc", "error_type"),
    [
        ({"abbreviation": {"value": PAIR}}, ("abbreviation", "base"), "missing"),
        ({"abbreviation": {"base": PAIR}}, ("abbreviation", "value"), "missing"),
        ({"shortName": {"value": PAIR}}, ("shortName", "base"), "missing"),
        ({"shortName": {"base": PAIR}}, ("shortName", "value"), "missing"),
        ({"shortName": {"base": PAIR, "value": None}}, ("shortName", "value"), "model_type"),
        ({"national": {"value": True}}, ("national", "base"), "missing"),
        ({"national": {"base": True}}, ("national", "value"), "missing"),
        ({"national": {"base": "true", "value": True}}, ("national", "base"), "bool_type"),
        ({"national": {"base": True, "value": 0}}, ("national", "value"), "bool_type"),
        (
            {"abbreviation": {"base": {"en": "A", "cy": "B"}, "value": {"cy": "B"}}},
            ("abbreviation", "value", "en"),
            "missing",
        ),
        (
            {"abbreviation": {"base": PAIR, "value": {"en": "HEIW", "cy": ""}}},
            ("abbreviation", "value", "cy"),
            "too_short",
        ),
        ({"key": {"base": "heiw", "value": "x"}, "name": None}, ("key",), "extra_forbidden"),
    ],
)
def test_a_change_out_of_shape_is_refused_at_its_location(
    body: dict[str, Any], loc: tuple[str, ...], error_type: str
) -> None:
    assert _errors(ChangeOrganisationRequest, body) == [(loc, error_type)]


@pytest.mark.parametrize(
    ("abbreviation", "short_name", "name", "key"),
    [
        ("P&I", "Partnerships", "Partnerships and Integration", "p-i"),
        (None, "Môn", "Isle of Anglesey", "mon"),
        (HOSPITAL, "Powys", "Powys Teaching Health Board", "powys"),
        (HOSPITAL, HOSPITAL, "Powys Teaching Health Board", "powys-teaching-health-board"),
        (HOSPITAL, HOSPITAL, HOSPITAL, "organisation"),
    ],
)
def test_a_key_is_made_from_the_first_english_text_that_gives_one(
    abbreviation: str | None, short_name: str, name: str, key: str
) -> None:
    organisation = NewOrganisation(
        id=CreateOrganisationRequest.model_validate(NEW).id,
        # Welsh gives no key, though it could.
        abbreviation=None if abbreviation is None else LocalisedText(en=abbreviation, cy="CYM"),
        short_name=LocalisedText(en=short_name, cy="Cymraeg"),
        name=LocalisedText(en=name, cy="Cymraeg"),
        national=False,
    )

    assert free_list_key(organisation.key_text, fallback="organisation", taken=()) == key
