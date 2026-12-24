"""STY-244 S3: the query `GET …/categories` and `GET …/organisations` take, the model alone.

A query's values arrive as text, so its flag reads the spellings of a boolean and refuses
any other text.
"""

import pytest
from pydantic import ValidationError

from roadmaps_api.routes.lists import ListEntriesQuery


@pytest.mark.parametrize(
    ("query", "include_retired"),
    [
        ({}, False),
        ({"includeRetired": "true"}, True),
        ({"includeRetired": "1"}, True),
        ({"includeRetired": "on"}, True),
        ({"includeRetired": "false"}, False),
    ],
)
def test_the_retired_are_left_out_unless_asked_for(
    query: dict[str, str], *, include_retired: bool
) -> None:
    assert ListEntriesQuery.model_validate(query).include_retired is include_retired


@pytest.mark.parametrize(
    ("query", "error_type"),
    [
        ({"includeRetired": ""}, "bool_parsing"),
        ({"includeRetired": "maybe"}, "bool_parsing"),
        ({"includeRetired": "null"}, "bool_parsing"),
        ({"include_retired": "true"}, "extra_forbidden"),
        ({"retired": "true"}, "extra_forbidden"),
    ],
)
def test_any_other_value_or_key_is_refused(query: dict[str, str], error_type: str) -> None:
    with pytest.raises(ValidationError) as refused:
        ListEntriesQuery.model_validate(query)

    assert [error["type"] for error in refused.value.errors()] == [error_type]
