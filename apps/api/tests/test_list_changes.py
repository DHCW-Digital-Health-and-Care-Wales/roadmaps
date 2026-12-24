"""STY-273 S5: what every change to a list entry shares, for each type of field a list has.

Pure: no app or database. That a route answers with these is its own suite's, as
`tests/integration/test_family_writes.py` holds for families.
"""

from typing import Any, Final

import pytest

from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.services.list_changes import (
    ListFieldChange,
    ListFieldValue,
    canonical,
    refuse_conflicts,
    value_after,
)

OLD: Final = LocalisedText(en="Nursing", cy="Nyrsio")
NEW: Final = LocalisedText(en="Nurses", cy="Nyrsio")
SINCE: Final = LocalisedText(en="Nursing", cy=None)


def _conflicts(**fields: tuple[ListFieldChange[Any] | None, Any]) -> object:
    """What the refusal of the fields answers in `conflicts`."""
    with pytest.raises(ApiError) as refused:
        refuse_conflicts(ErrorCode.FAMILY_CONFLICT, fields)
    assert refused.value.code is ErrorCode.FAMILY_CONFLICT
    assert set(refused.value.params) == {"conflicts"}
    return refused.value.params["conflicts"]


def _admit(change: ListFieldChange[Any], current: ListFieldValue) -> None:
    refuse_conflicts(ErrorCode.FAMILY_CONFLICT, {"field": (change, current)})


@pytest.mark.parametrize(
    ("base", "value", "since", "answered"),
    [
        ("#111111", "#222222", "#333333", "#333333"),
        (OLD, NEW, SINCE, {"en": "Nursing", "cy": None}),
        (None, NEW, OLD, {"en": "Nursing", "cy": "Nyrsio"}),
        (OLD, NEW, None, None),
    ],
    ids=["text", "a pair", "a pair where there was none", "a pair cleared since"],
)
def test_only_a_value_neither_base_nor_wanted_conflicts_and_answers_what_is_held(
    base: Any,  # noqa: ANN401 - each type a list's field has
    value: Any,  # noqa: ANN401
    since: Any,  # noqa: ANN401
    answered: object,
) -> None:
    change = ListFieldChange(base=base, value=value)

    _admit(change, base)
    _admit(change, value)
    assert _conflicts(field=(change, since)) == [{"field": "field", "current": answered}]


def test_a_flag_changed_from_a_stale_base_to_what_it_holds_is_no_conflict() -> None:
    change = ListFieldChange(base=False, value=True)

    _admit(change, current=True)
    # Sent with no change to make, from a base another change has since left behind.
    assert _conflicts(national=(ListFieldChange(base=False, value=False), True)) == [
        {"field": "national", "current": True}
    ]


def test_each_conflict_is_named_in_order_and_a_field_not_given_is_none() -> None:
    stale = ListFieldChange(base="a", value="b")

    assert _conflicts(first=(stale, "c"), absent=(None, "d"), second=(stale, "e")) == [
        {"field": "first", "current": "c"},
        {"field": "second", "current": "e"},
    ]


def test_a_field_becomes_its_change_s_value_a_cleared_one_included() -> None:
    assert value_after(None, OLD) == OLD
    assert value_after(ListFieldChange[LocalisedText | None](base=OLD, value=None), OLD) is None


def test_a_change_is_hashed_with_both_languages_of_a_pair() -> None:
    assert canonical(ListFieldChange(base=OLD, value=SINCE)) == {
        "base": {"en": "Nursing", "cy": "Nyrsio"},
        "value": {"en": "Nursing", "cy": None},
    }
    assert canonical(None) is None
