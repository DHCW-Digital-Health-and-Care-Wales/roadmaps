"""STY-242 D7, STY-243 D8: the key a new list entry's English text gives it, free in its tenant."""

import re

import pytest

from roadmaps_api.list_key import free_list_key
from roadmaps_api.models import LIST_KEY_MAX_LENGTH, LIST_KEY_PATTERN


@pytest.mark.parametrize(
    ("text", "key"),
    [
        ("Môn & Rural Care", "mon-rural-care"),
        ("Ŵyth  o'r Gloch!", "wyth-o-r-gloch"),
        # Letters no accent is taken from: each run parts the words around it.
        ("Straße Øst Łódź Æther", "stra-e-st-odz-ther"),
        ("\U0001f3e5", "category"),
        ("n" * 54 + "x", "n" * 54),
        # Cut at 54, which would end in the hyphen.
        ("n" * 53 + " care", "n" * 53),
    ],
    ids=[
        "accents",
        "Welsh",
        "letters that keep",
        "an emoji",
        "long",
        "cut at a hyphen",
    ],
)
def test_a_key_is_the_name_s_slug(text: str, key: str) -> None:
    assert free_list_key(text, fallback="category", taken=()) == key
    assert re.fullmatch(LIST_KEY_PATTERN, key)


@pytest.mark.parametrize(
    ("text", "taken", "key"),
    [
        ("Care", {"care-2"}, "care"),
        ("Care", {"care"}, "care-2"),
        ("Care", {"care", "care-2", "care-4"}, "care-3"),
        ("\U0001f3e5", {"category"}, "category-2"),
        ("n" * 300, {"n" * 54}, "n" * 54 + "-2"),
    ],
    ids=["free", "taken", "the first number free", "the fallback taken", "long"],
)
def test_a_key_taken_is_numbered_from_two(text: str, taken: set[str], key: str) -> None:
    assert free_list_key(text, fallback="category", taken=taken) == key
    assert len(key) <= LIST_KEY_MAX_LENGTH
