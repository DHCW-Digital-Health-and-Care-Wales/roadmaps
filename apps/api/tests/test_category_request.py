"""STY-242 S3: the shape `POST …/categories` and `PATCH …/categories/{categoryId}` take.

The models alone. How a name is read, new or changed, is `test_family_request.py`'s, whose
models take the same `ListNameRequest` and `ListNameChange`; a case of each here shows that
these do.
"""

from typing import Any, Final

import pytest
from pydantic import BaseModel, ValidationError

from roadmaps_api.routes.categories import ChangeCategoryRequest, CreateCategoryRequest

NAME: Final = {"en": "Name"}
NEW: Final = {"id": "01950000-0000-7000-8000-000000000041", "name": NAME}


@pytest.mark.parametrize(
    ("model", "body", "loc", "error_type"),
    [
        (CreateCategoryRequest, NEW | {"key": "name"}, ("key",), "extra_forbidden"),
        (CreateCategoryRequest, NEW | {"position": 1}, ("position",), "extra_forbidden"),
        (
            CreateCategoryRequest,
            NEW | {"id": "6f1c1d6e-35a4-4e8b-9f5d-2a7d1c8b9e10"},
            ("id",),
            "uuid_version",
        ),
        (CreateCategoryRequest, NEW | {"name": {"en": "n" * 301}}, ("name", "en"), "too_long"),
        (
            CreateCategoryRequest,
            NEW | {"name": {"en": "Name", "cy": ""}},
            ("name", "cy"),
            "too_short",
        ),
        (ChangeCategoryRequest, {}, ("name",), "missing"),
        (ChangeCategoryRequest, {"name": None}, ("name",), "model_type"),
        (ChangeCategoryRequest, {"name": {"value": NAME}}, ("name", "base"), "missing"),
        (ChangeCategoryRequest, {"name": {"base": NAME}}, ("name", "value"), "missing"),
        (
            ChangeCategoryRequest,
            {"name": {"base": NAME, "value": {"en": "Name", "cy": ""}}},
            ("name", "value", "cy"),
            "too_short",
        ),
    ],
    ids=[
        "a new category's key",
        "a new category's position",
        "a version 4 id",
        "a name too long",
        "a blank Welsh name",
        "no change",
        "a null change",
        "no base",
        "no value",
        "a change to a blank Welsh name",
    ],
)
def test_a_request_out_of_shape_is_refused_at_its_location(
    model: type[BaseModel], body: dict[str, Any], loc: tuple[str, ...], error_type: str
) -> None:
    with pytest.raises(ValidationError) as refused:
        model.model_validate(body)

    assert [(e["loc"], e["type"]) for e in refused.value.errors()] == [(loc, error_type)]
