"""STY-128 S4: what `POST …/roadmaps`'s wire model admits and refuses.

The model alone, with no app or database: each refusal's `loc` and `type`, a short name
refused by its first problem (its rule is `tests/test_short_name.py`'s), and a slug never
taken from the request (D3). That the route answers a refusal as a `422` that echoes
nothing is `tests/integration/test_create_roadmap.py`'s.
"""

from typing import Any, Final

import pytest
from pydantic import ValidationError

from roadmaps_api.routes.roadmaps import CreateRoadmapRequest

ROADMAP: Final = "01950000-0000-7000-8000-000000000051"
# A UUID of version 4, not 7.
V4: Final = "6f1c1d6e-35a4-4e8b-9f5d-2a7d1c8b9e10"


def _refusals(fields: dict[str, Any]) -> list[tuple[tuple[str | int, ...], str]]:
    body = {"id": ROADMAP, "shortName": "District Nursing", "title": {"en": "Title"}, **fields}
    with pytest.raises(ValidationError) as refused:
        CreateRoadmapRequest.model_validate(body)
    return [(tuple(error["loc"]), error["type"]) for error in refused.value.errors()]


@pytest.mark.parametrize(
    ("fields", "loc", "error_type"),
    [
        ({"slug": "district-nursing"}, ("slug",), "extra_forbidden"),
        ({"title": {"en": "Title", "cy": None, "other": 1}}, ("title", "other"), "extra_forbidden"),
        ({"id": V4}, ("id",), "uuid_version"),
        ({"id": "not-a-uuid"}, ("id",), "uuid_parsing"),
        ({"title": {"en": " \t "}}, ("title", "en"), "too_short"),
        ({"title": {"en": "t" * 301}}, ("title", "en"), "too_long"),
        ({"title": {"en": "Title", "cy": "\u3000"}}, ("title", "cy"), "too_short"),
        ({"title": {"en": "Title", "cy": "c" * 301}}, ("title", "cy"), "too_long"),
        # FastAPI, validating from attributes, names it `model_attributes_type`.
        ({"title": None}, ("title",), "model_type"),
        ({"productLead": "  "}, ("productLead",), "too_short"),
        ({"productLead": "p" * 201}, ("productLead",), "too_long"),
        ({"title": {"en": "Nursing\u0000Care"}}, ("title", "en"), "text_not_storable"),
        ({"title": {"en": "Title", "cy": "Nyrsio\ud800"}}, ("title", "cy"), "text_not_storable"),
        ({"productLead": "\udfffLead"}, ("productLead",), "text_not_storable"),
        ({"shortName": "  "}, ("shortName",), "short_name_blank"),
        ({"shortName": "Nursing!"}, ("shortName",), "short_name_invalid_character"),
        ({"shortName": "a" * 101}, ("shortName",), "short_name_too_long"),
        ({"shortName": "---"}, ("shortName",), "short_name_no_address"),
    ],
    ids=[
        "a slug, derived and never sent (D3)",
        "an unknown title key",
        "a version 4 id",
        "an id that is no UUID",
        "a blank title",
        "a title too long",
        "a blank Welsh title",
        "a Welsh title too long",
        "a null title",
        "a blank product lead",
        "a product lead too long",
        "a NUL in the title",
        "an unpaired surrogate in the Welsh title",
        "an unpaired surrogate in the product lead",
        "a blank short name",
        "a short name with an invalid character",
        "a short name too long",
        "a short name with no address",
    ],
)
def test_a_new_roadmap_out_of_bounds_or_shape_is_refused_at_its_location(
    fields: dict[str, Any], loc: tuple[str | int, ...], error_type: str
) -> None:
    assert _refusals(fields) == [(loc, error_type)]
