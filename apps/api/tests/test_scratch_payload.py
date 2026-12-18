"""STY-153 S1, STY-220 S2, STY-221 S1/S4: what a scratch's wire model admits, refuses and mirrors.

The model alone, with no app or database: each refusal's `loc` and `type`, the
normalised dump a scratch stores, and the payload's byte bound. That the route answers a
refusal as a `422` and PostgreSQL measures a dump as `jsonb_text_bytes` does is
`tests/integration/test_roadmap_scratches_api.py`'s.
"""

import copy
import json
import time
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any, Final

import pytest
from pydantic import ValidationError

from roadmaps_api import scratch_payload
from roadmaps_api.item_placements import ROADMAP_ITEM_PLACEMENTS
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.roadmap_merge import (
    FieldChange,
    ItemChange,
    ItemContent,
    ItemFieldChanges,
    ItemRemoval,
    LastUpdatedChange,
    NewItem,
    PlacementOrder,
    RoadmapFieldChanges,
    ScratchChanges,
)
from roadmaps_api.scratch_payload import (
    SCRATCH_MAX_ITEMS,
    SCRATCH_MAX_LINKS,
    SCRATCH_MAX_ORDERS,
    PutRoadmapScratchRequest,
    RoadmapScratchPayload,
    RoadmapScratchPayloadResponse,
    jsonb_text_bytes,
    scratch_payload_response,
)
from roadmaps_api.wire import ApiResponseModel, TagNameRequest

ITEM: Final = "01950000-0000-7000-8000-000000000011"
OTHER_ITEM: Final = "01950000-0000-7000-8000-000000000012"
GONE_ITEM: Final = "01950000-0000-7000-8000-000000000013"
NEW_ITEM: Final = "01950000-0000-7000-8000-000000000021"
TAG: Final = "01950000-0000-7000-8000-000000000031"
OTHER_TAG: Final = "01950000-0000-7000-8000-000000000032"
PENDING_TAG: Final = "01950000-0000-7000-8000-000000000033"
OTHER_PENDING_TAG: Final = "01950000-0000-7000-8000-000000000034"
FAMILY: Final = "01950000-0000-7000-8000-000000000041"
# A UUID of version 4, not 7.
V4: Final = "6f1c1d6e-35a4-4e8b-9f5d-2a7d1c8b9e10"


def _latest_today() -> str:
    return (datetime.now(UTC) + timedelta(hours=14)).date().isoformat()


def _day_after_latest_today() -> str:
    return (datetime.now(UTC) + timedelta(hours=14, days=1)).date().isoformat()


def _full() -> dict[str, Any]:
    """A request using every field the model holds."""
    return {
        "baseRevision": 3,
        "expectedVersion": ITEM,
        "roadmap": {
            "title": {"base": " Roadmap ", "value": "  Renamed  "},
            "statusLabel": {"base": None, "value": "Beta"},
            "productLead": {"base": "Ana", "value": None},
            "vision": {"base": "See", "value": "Seen"},
            "serviceDescription": {"base": "Does", "value": "Did"},
            "familyId": {"base": None, "value": FAMILY},
            "categoryId": {"base": FAMILY, "value": None},
            "lastUpdated": {"base": "2026-11-01", "value": _latest_today(), "overwrite": True},
        },
        "items": [
            {
                "itemId": ITEM,
                "fields": {
                    "title": {"base": "Item", "value": "Item 2"},
                    "description": {"base": None, "value": "Describe"},
                    "expectedOutcome": {"base": "Out", "value": None},
                    "phase": {"base": "Alpha", "value": "Beta"},
                    "placement": {"base": "now", "value": "next"},
                    "details": {"base": "a\n- b", "value": "a\n- b\n-- c\nd\N{LINE SEPARATOR}- e"},
                    "tagIds": {"base": [TAG], "value": [OTHER_TAG, TAG]},
                    "organisationIds": {"base": [], "value": [TAG]},
                },
            }
        ],
        "newItems": [{"id": NEW_ITEM, "title": " New ", "placement": "later", "tagIds": [TAG]}],
        "orders": [{"placement": "now", "base": [ITEM, OTHER_ITEM], "items": [OTHER_ITEM, ITEM]}],
        "removals": [
            {
                "itemId": GONE_ITEM,
                "baseline": {
                    "placement": "not-doing",
                    "title": {"en": "Gone ", "cy": "Wedi mynd"},
                    "details": {"en": "x", "cy": None},
                    "organisationIds": [TAG],
                },
            }
        ],
        "newTags": [
            {
                "id": PENDING_TAG,
                "name": {"en": " Patient \t Flow\u00a0", "cy": "\u3000Llif\u2003\u2003Cleifion "},
            },
            {"id": OTHER_PENDING_TAG, "name": {"en": "Virtual Ward"}},
        ],
    }


def _parse(body: dict[str, Any]) -> PutRoadmapScratchRequest:
    """The body as the route reads it: decoded by `json.loads`, as Starlette decodes it."""
    return PutRoadmapScratchRequest.model_validate(json.loads(json.dumps(body)))


def _refusals(body: dict[str, Any]) -> list[tuple[tuple[str | int, ...], str]]:
    with pytest.raises(ValidationError) as refused:
        _parse(body)
    return [(tuple(error["loc"]), error["type"]) for error in refused.value.errors()]


def _with(path: tuple[str | int, ...], value: Any) -> dict[str, Any]:  # noqa: ANN401 - any JSON
    """`_full()` with the value at `path` replaced, or removed when `value` is `_REMOVE`."""
    body = _full()
    holder: Any = body
    for key in path[:-1]:
        holder = holder[key]
    if value is _REMOVE:
        del holder[path[-1]]
    else:
        holder[path[-1]] = value
    return body


_REMOVE: Final = object()
# A path's last key that appends its value to the list before it.
APPEND: Final = "+"
FIELDS: Final = ("items", 0, "fields")
BASELINE: Final = ("removals", 0, "baseline")


def test_a_scratch_is_stored_normalised_with_every_key_written_out() -> None:
    parsed = _parse(_full())
    stored = parsed.stored_payload()

    assert parsed.expected_version == uuid.UUID(ITEM)
    assert set(stored) == {"roadmap", "items", "newItems", "orders", "removals", "newTags"}
    assert "expectedVersion" not in stored
    assert stored["newTags"] == [
        {"id": PENDING_TAG, "name": {"en": "Patient Flow", "cy": "Llif Cleifion"}},
        {"id": OTHER_PENDING_TAG, "name": {"en": "Virtual Ward", "cy": None}},
    ]
    # A value trimmed as the editor trims it; a base and a baseline kept as sent.
    assert stored["roadmap"]["title"] == {"base": " Roadmap ", "value": "Renamed"}
    assert stored["roadmap"]["lastUpdated"]["overwrite"] is True
    assert stored["removals"][0]["baseline"]["title"] == {"en": "Gone ", "cy": "Wedi mynd"}
    assert stored["newItems"] == [
        {
            "id": NEW_ITEM,
            "title": "New",
            "placement": "later",
            "description": None,
            "expectedOutcome": None,
            "phase": None,
            "details": None,
            "tagIds": [TAG],
            "organisationIds": [],
        }
    ]
    assert stored["removals"][0]["baseline"]["description"] is None
    # A line separator is white space within its line, not a line break (STY-135).
    assert stored["items"][0]["fields"]["details"] == {
        "base": "a\n- b",
        "value": "a\n- b\n-- c\nd - e",
    }
    # Parsed again, as a save reads it, the dump is itself.
    assert RoadmapScratchPayload.model_validate(stored).stored_payload() == stored


@pytest.mark.parametrize(
    ("typed", "canonical"),
    [
        ("a  b\n-   c", "a b\n- c"),
        (" a \n - b\t\u00a0c \n-- d", "a\n- b c\n-- d"),
        ("a\r\n- b\u2028 c", "a\n- b c"),
        ("a\r- b\r-- c", "a\n- b\n-- c"),
        ("a\u3000\u3000b", "a b"),
    ],
    ids=[
        "spaces",
        "line ends and tabs",
        "carriage return and separator",
        "lone carriage returns",
        "ideographic",
    ],
)
def test_a_details_value_is_canonicalised_line_by_line_as_the_editor_keeps_it(
    typed: str, canonical: str
) -> None:
    """Lines parted and each one's white space collapsed and trimmed as the editor does.

    As `parseDetailLines` and `detailText` (ADR-015 _STY-135 to STY-138 amendments_).
    """
    body = _with((*FIELDS, "details"), {"base": None, "value": typed})
    body["newItems"] = [{"id": NEW_ITEM, "title": "x", "placement": "now", "details": typed}]

    stored = _parse(body).stored_payload()

    assert stored["items"][0]["fields"]["details"] == {"base": None, "value": canonical}
    assert stored["newItems"][0]["details"] == canonical


def test_an_empty_scratch_needs_only_its_base_revision_and_expected_version() -> None:
    parsed = _parse({"baseRevision": 1, "expectedVersion": None})
    stored = parsed.stored_payload()

    assert parsed.expected_version is None
    assert (
        stored["items"]
        == stored["newItems"]
        == stored["orders"]
        == stored["removals"]
        == stored["newTags"]
        == []
    )
    assert set(stored["roadmap"].values()) == {None}
    assert "expectedVersion" not in stored


REFUSALS: Final[list[tuple[str, tuple[str | int, ...], Any, tuple[str | int, ...], str]]] = [
    # Bounds, each the `char_length` bound of the column the value is written to.
    ("title value", ("roadmap", "title", "value"), "t" * 301, (), "too_long"),
    ("title base", ("roadmap", "title", "base"), "t" * 301, (), "too_long"),
    ("blank title", ("roadmap", "title", "value"), "   ", (), "too_short"),
    ("status label", ("roadmap", "statusLabel", "value"), "s" * 101, (), "too_long"),
    ("product lead", ("roadmap", "productLead", "base"), "p" * 201, (), "too_long"),
    ("vision", ("roadmap", "vision", "value"), "v" * 2001, (), "too_long"),
    ("service description", ("roadmap", "serviceDescription", "value"), "d" * 4001, (), "too_long"),
    ("item title", (*FIELDS, "title", "value"), "t" * 301, (), "too_long"),
    ("item description", (*FIELDS, "description", "value"), "d" * 4001, (), "too_long"),
    ("expected outcome", (*FIELDS, "expectedOutcome", "base"), "o" * 2001, (), "too_long"),
    ("phase", (*FIELDS, "phase", "value"), "p" * 101, (), "too_long"),
    ("details value", (*FIELDS, "details", "value"), "d" * 8001, (), "too_long"),
    # The bound before the pattern: at 8001 control characters the pattern never runs.
    ("details base", (*FIELDS, "details", "base"), "\x01" * 8001, (), "too_long"),
    ("new item title", ("newItems", 0, "title"), "t" * 301, (), "too_long"),
    ("baseline title", (*BASELINE, "title", "cy"), "t" * 301, (), "too_long"),
    ("baseline details", (*BASELINE, "details", "en"), "d" * 8001, (), "too_long"),
    # Collections, each at its cap.
    ("items", ("items",), [{"itemId": V4, "fields": {}}] * 501, (), "too_long"),
    ("orders", ("orders",), [{"placement": "now", "base": [], "items": []}] * 7, (), "too_long"),
    ("tag ids", (*FIELDS, "tagIds", "value"), [TAG] * 101, (), "too_long"),
    ("order items", ("orders", 0, "items"), [ITEM] * 501, (), "too_long"),
    ("baseline organisations", (*BASELINE, "organisationIds"), [TAG] * 101, (), "too_long"),
    (
        "new tags over cap",
        ("newTags",),
        [{"id": str(uuid.uuid7()), "name": {"en": f"Tag {i}"}} for i in range(101)],
        (),
        "too_long",
    ),
    ("new tag blank en", ("newTags", 0, "name", "en"), " \t\u3000 ", (), "too_short"),
    ("new tag en too long", ("newTags", 0, "name", "en"), "t" * 101, (), "too_long"),
    ("new tag blank cy", ("newTags", 0, "name", "cy"), " ", (), "too_short"),
    ("new tag cy too long", ("newTags", 0, "name", "cy"), "c" * 101, (), "too_long"),
    ("new tag comma", ("newTags", 0, "name", "en"), "Clinical, Safety", (), "tag_name_separator"),
    ("new tag lf", ("newTags", 0, "name", "en"), "Clinical\nSafety", (), "tag_name_separator"),
    ("new tag cr", ("newTags", 0, "name", "cy"), "Llif\rCleifion", (), "tag_name_separator"),
    ("new tag nul", ("newTags", 0, "name", "en"), "Patient\x00Flow", (), "text_not_storable"),
    ("new tag version 4 id", ("newTags", 0, "id"), V4, (), "uuid_version"),
    ("new tag bad id", ("newTags", 0, "id"), "not-a-uuid", (), "uuid_parsing"),
    ("new tag unknown key", ("newTags", 0, "extra"), 1, (), "extra_forbidden"),
    ("new tag name unknown key", ("newTags", 0, "name", "extra"), 1, (), "extra_forbidden"),
    (
        "duplicate new tag id",
        ("newTags", APPEND),
        {"id": PENDING_TAG, "name": {"en": "Distinct name"}},
        ("newTags",),
        "duplicate_id",
    ),
    (
        "duplicate new tag name case insensitive",
        ("newTags", APPEND),
        {"id": str(uuid.uuid7()), "name": {"en": "  patient   flow  "}},
        ("newTags",),
        "duplicate_name",
    ),
    # Details out of canonical form (STY-135 D3).
    (
        "details first line nested",
        (*FIELDS, "details", "value"),
        "- a",
        (),
        "details_not_canonical",
    ),
    ("details blank line", (*FIELDS, "details", "value"), "a\n\nb", (), "details_not_canonical"),
    (
        "details skipped level",
        (*FIELDS, "details", "value"),
        "a\n-- b",
        (),
        "details_not_canonical",
    ),
    (
        "details hyphen unspaced",
        (*FIELDS, "details", "value"),
        "a\n-b",
        (),
        "details_not_canonical",
    ),
    (
        "details blank after collapse",
        (*FIELDS, "details", "value"),
        "a\n \t\nb",
        (),
        "details_not_canonical",
    ),
    ("details base line space", (*FIELDS, "details", "base"), "a \nb", (), "details_not_canonical"),
    (
        "details base carriage return",
        (*FIELDS, "details", "base"),
        "a\r\nb",
        (),
        "details_not_canonical",
    ),
    (
        "details three levels",
        (*FIELDS, "details", "value"),
        "a\n--- b",
        (),
        "details_not_canonical",
    ),
    ("details final break", (*FIELDS, "details", "base"), "a\n", (), "details_not_canonical"),
    ("baseline welsh details", (*BASELINE, "details", "cy"), "- a", (), "details_not_canonical"),
    # Text PostgreSQL cannot store, in a value, a base and a baseline.
    ("NUL value", ("roadmap", "vision", "value"), "a\x00b", (), "text_not_storable"),
    ("NUL base", ("roadmap", "vision", "base"), "a\x00b", (), "text_not_storable"),
    ("NUL baseline", (*BASELINE, "title", "cy"), "\x00", (), "text_not_storable"),
    ("surrogate details", (*FIELDS, "details", "base"), "a\ud800", (), "text_not_storable"),
    # Dates, ids and placements.
    (
        "late date",
        ("roadmap", "lastUpdated", "value"),
        _day_after_latest_today(),
        (),
        "date_too_late",
    ),
    ("version 4 new item", ("newItems", 0, "id"), V4, (), "uuid_version"),
    ("placement", (*BASELINE, "placement"), "soon", (), "literal_error"),
    ("base revision 0", ("baseRevision",), 0, (), "greater_than_equal"),
    ("base revision past exact", ("baseRevision",), 2**53, (), "less_than_equal"),
    ("base revision fraction", ("baseRevision",), 1.5, (), "int_from_float"),
    # Duplicates, in each list that names an item or a placement once.
    (
        "duplicate item",
        ("items", APPEND),
        {"itemId": ITEM, "fields": {}},
        ("items",),
        "duplicate_id",
    ),
    (
        "duplicate new item",
        ("newItems", APPEND),
        {"id": NEW_ITEM, "title": "x", "placement": "now"},
        ("newItems",),
        "duplicate_id",
    ),
    (
        "duplicate placement",
        ("orders", APPEND),
        {"placement": "now", "base": [], "items": []},
        ("orders",),
        "duplicate_placement",
    ),
    (
        "duplicate removal",
        ("removals", APPEND),
        {"itemId": GONE_ITEM, "baseline": {"placement": "now", "title": {"en": "x"}}},
        ("removals",),
        "duplicate_id",
    ),
    ("duplicate tag", (*FIELDS, "tagIds", "base"), [TAG, TAG], (), "duplicate_id"),
    ("duplicate order item", ("orders", 0, "base"), [ITEM, ITEM], (), "duplicate_id"),
    # Keys the model does not declare, at any depth, `overwrite` beside `lastUpdated` only.
    ("unknown key", ("unknown",), 1, ("unknown",), "extra_forbidden"),
    ("overwrite title", ("roadmap", "title", "overwrite"), True, (), "extra_forbidden"),
    ("unknown field", (*FIELDS, "position"), 1, (), "extra_forbidden"),
    ("unknown baseline key", (*BASELINE, "position"), 1, (), "extra_forbidden"),
    ("snake case", ("new_items",), [], ("new_items",), "extra_forbidden"),
    (
        "snake case expected version",
        ("expected_version",),
        None,
        ("expected_version",),
        "extra_forbidden",
    ),
    ("missing base revision", ("baseRevision",), _REMOVE, (), "missing"),
    ("missing expected version", ("expectedVersion",), _REMOVE, (), "missing"),
    ("bad expected version", ("expectedVersion",), "not-a-uuid", (), "uuid_parsing"),
]


def _appended(key: str, value: Any) -> dict[str, Any]:  # noqa: ANN401 - any JSON
    """`_full()` with `value` appended to its top-level list `key`."""
    body = _full()
    body[key].append(copy.deepcopy(value))
    return body


@pytest.mark.parametrize(
    ("path", "value", "loc", "error_type"),
    [refusal[1:] for refusal in REFUSALS],
    ids=[refusal[0] for refusal in REFUSALS],
)
def test_a_scratch_out_of_bounds_or_shape_is_refused_at_its_location(
    path: tuple[str | int, ...],
    value: Any,  # noqa: ANN401 - any JSON
    loc: tuple[str | int, ...],
    error_type: str,
) -> None:
    body = _appended(str(path[0]), value) if path[-1] == APPEND else _with(path, value)

    assert _refusals(body) == [(loc or path, error_type)]


def test_last_updated_admits_today_at_utc_plus_14_and_any_base() -> None:
    body = _with(("roadmap", "lastUpdated"), {"base": "2999-01-01", "value": _latest_today()})

    assert _parse(body).stored_payload()["roadmap"]["lastUpdated"] == {
        "base": "2999-01-01",
        "value": _latest_today(),
        "overwrite": False,
    }


def test_every_list_admits_its_cap() -> None:
    def ids(count: int) -> list[str]:
        return [str(uuid.uuid7()) for _ in range(count)]

    def removal(item: str, **links: list[str]) -> dict[str, Any]:
        return {"itemId": item, "baseline": {"placement": "now", "title": {"en": "x"}, **links}}

    body: dict[str, Any] = {
        "baseRevision": 1,
        "expectedVersion": None,
        "items": [{"itemId": item, "fields": {}} for item in ids(SCRATCH_MAX_ITEMS)],
        "newItems": [
            {"id": item, "title": "x", "placement": "now"} for item in ids(SCRATCH_MAX_ITEMS)
        ],
        "orders": [
            {"placement": placement, "base": ids(SCRATCH_MAX_ITEMS), "items": []}
            for placement in ROADMAP_ITEM_PLACEMENTS
        ],
        "removals": [removal(item) for item in ids(SCRATCH_MAX_ITEMS)],
        "newTags": [
            {"id": tag_id, "name": {"en": f"Pending tag {index}"}}
            for index, tag_id in enumerate(ids(SCRATCH_MAX_LINKS))
        ],
    }
    # One entry's links at their caps, as every entry's would pass the payload's bound.
    body["removals"][0] = removal(
        str(uuid.uuid7()),
        tagIds=ids(SCRATCH_MAX_LINKS),
        organisationIds=ids(SCRATCH_MAX_LINKS),
    )

    stored = _parse(body).stored_payload()

    assert [len(stored[key]) for key in ("items", "newItems", "orders", "removals", "newTags")] == [
        SCRATCH_MAX_ITEMS,
        SCRATCH_MAX_ITEMS,
        SCRATCH_MAX_ORDERS,
        SCRATCH_MAX_ITEMS,
        SCRATCH_MAX_LINKS,
    ]
    assert len(stored["orders"][0]["base"]) == SCRATCH_MAX_ITEMS
    assert len(stored["removals"][0]["baseline"]["organisationIds"]) == SCRATCH_MAX_LINKS


def _every_entry_invalid(entries: int, links: int) -> dict[str, Any]:
    """Every list holding `entries` entries, each of their id lists `links` invalid ids."""
    bad = ["x"] * links
    fields = {"tagIds": {"base": bad, "value": bad}, "organisationIds": {"base": bad, "value": bad}}
    return {
        "baseRevision": 1,
        "expectedVersion": None,
        "items": [{"itemId": "x", "fields": fields}] * entries,
        "newItems": [
            {"id": "x", "title": "x", "placement": "x", "tagIds": bad, "organisationIds": bad}
        ]
        * entries,
        "orders": [{"placement": "x", "base": ["x"] * entries, "items": ["x"] * entries}]
        * SCRATCH_MAX_ORDERS,
        "removals": [
            {
                "itemId": "x",
                "baseline": {"placement": "x", "title": {"en": "x"}, "tagIds": bad},
            }
        ]
        * entries,
        "newTags": [{"id": "x", "name": {"en": "bad,tag"}}] * links,
    }


def test_every_list_stops_at_its_first_invalid_entry() -> None:
    """So a body of invalid entries at every cap is refused as cheaply as one of two each."""

    def error_count(body: dict[str, Any]) -> int:
        with pytest.raises(ValidationError) as refused:
            _parse(body)
        return refused.value.error_count()

    smallest = error_count(_every_entry_invalid(2, 2))

    assert error_count(_every_entry_invalid(SCRATCH_MAX_ITEMS, SCRATCH_MAX_LINKS)) == smallest
    assert smallest < 20


@pytest.mark.parametrize(
    "details",
    [
        "a" + " " * 7999,
        "a" + " a" * 3999 + "\x01",
        "a\n" * 3999 + "\x01",
        "a\n- b" + "\n-- c" * 1597 + "\n--- d",
        "a" + "\n- " * 2666,
    ],
    ids=["trailing spaces", "spaced words", "many lines", "deep lines", "empty nested"],
)
def test_details_at_their_bound_are_judged_promptly(details: str) -> None:
    """The pattern meets at most 8000 code points, and judges them in linear time."""
    body = _with((*FIELDS, "details", "base"), details)

    started = time.perf_counter()
    refusals = _refusals(body)

    assert time.perf_counter() - started < 0.5
    assert refusals == [((*FIELDS, "details", "base"), "details_not_canonical")]


def test_a_payload_whose_dump_passes_the_bound_is_refused_whole(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    body = _full()
    size = jsonb_text_bytes(_parse(body).stored_payload())

    monkeypatch.setattr(scratch_payload, "ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES", size)
    assert _parse(body).base_revision == 3
    monkeypatch.setattr(scratch_payload, "ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES", size - 1)
    assert _refusals(body) == [((), "payload_too_large")]


def test_jsonb_text_bytes_spaces_each_separator_and_counts_utf_8() -> None:
    assert jsonb_text_bytes({"a": [1, "é"], "b": {}}) == len('{"a": [1, "é"], "b": {}}'.encode())


def test_a_stored_scratch_reads_back_as_the_merge_takes_it() -> None:
    """STY-147 S1: the save parses what the scratch stored, and merges its edits as sets."""
    stored = RoadmapScratchPayload.model_validate(_parse(_full()).stored_payload())

    item, other_item, gone, new_item, tag, other_tag, family = (
        uuid.UUID(value)
        for value in (ITEM, OTHER_ITEM, GONE_ITEM, NEW_ITEM, TAG, OTHER_TAG, FAMILY)
    )
    assert stored.changes() == ScratchChanges(
        roadmap=RoadmapFieldChanges(
            title=FieldChange(" Roadmap ", "Renamed"),
            status_label=FieldChange(None, "Beta"),
            product_lead=FieldChange("Ana", None),
            vision=FieldChange("See", "Seen"),
            service_description=FieldChange("Does", "Did"),
            family_id=FieldChange(None, family),
            category_id=FieldChange(family, None),
            last_updated=LastUpdatedChange(
                date(2026, 11, 1), date.fromisoformat(_latest_today()), overwrite=True
            ),
        ),
        items=(
            ItemChange(
                item,
                ItemFieldChanges(
                    title=FieldChange("Item", "Item 2"),
                    description=FieldChange(None, "Describe"),
                    expected_outcome=FieldChange("Out", None),
                    phase=FieldChange("Alpha", "Beta"),
                    placement=FieldChange("now", "next"),
                    tag_ids=FieldChange(frozenset({tag}), frozenset({tag, other_tag})),
                    organisation_ids=FieldChange(frozenset(), frozenset({tag})),
                    details=FieldChange("a\n- b", "a\n- b\n-- c\nd - e"),
                ),
            ),
        ),
        new_items=(NewItem(new_item, "later", "New", tag_ids=frozenset({tag})),),
        orders=(PlacementOrder("now", (item, other_item), (other_item, item)),),
        removals=(
            ItemRemoval(
                gone,
                ItemContent(
                    placement="not-doing",
                    title=LocalisedText(en="Gone ", cy="Wedi mynd"),
                    details=LocalisedText(en="x", cy=None),
                    organisation_ids=frozenset({tag}),
                ),
            ),
        ),
    )
    # A field left out is no edit, and an optional baseline text absent is none.
    assert RoadmapScratchPayload.model_validate({}).changes() == ScratchChanges()


def test_tag_name_request_is_shared_from_wire_not_routes() -> None:
    """STY-183 D6: `TagNameRequest` lives in `wire.py`, so `scratch_payload` imports no routes."""
    parsed = TagNameRequest.model_validate({"en": " Clinical   Safety ", "cy": None})
    assert (parsed.en, parsed.cy) == ("Clinical Safety", None)
    assert "roadmaps_api.routes.tags" not in scratch_payload.__dict__


def test_old_stored_payload_without_new_tags_parses_and_round_trips_as_v1() -> None:
    """STY-221 D1 / STY-183 D6: v1 rows written before `newTags` default `newTags: []`."""
    legacy = _parse(_full()).stored_payload()
    legacy.pop("newTags")

    parsed = RoadmapScratchPayload.model_validate(legacy)
    response = scratch_payload_response(parsed)
    wire = response.model_dump(mode="json")

    assert parsed.new_tags == []
    assert wire == legacy | {"newTags": []}
    re_parsed = _parse({"baseRevision": 3, "expectedVersion": None, **wire})
    assert re_parsed.stored_payload() == wire


def test_response_mirror_round_trips_full_empty_and_dormant_removal_edits() -> None:
    """STY-183 D2, D6: `ApiResponseModel` mirror round-trips with `PutRoadmapScratchRequest`."""
    dormant = _full()
    dormant["items"].append(
        {
            "itemId": GONE_ITEM,
            "fields": {
                "title": {"base": "Gone ", "value": "Edited before removal"},
                "tagIds": {"base": [TAG], "value": [TAG, PENDING_TAG]},
            },
        }
    )

    for body in (_full(), {"baseRevision": 1, "expectedVersion": None}, dormant):
        parsed = _parse(body)
        stored = parsed.stored_payload()
        response = scratch_payload_response(parsed)

        assert isinstance(response, RoadmapScratchPayloadResponse)
        assert isinstance(response, ApiResponseModel)
        wire = response.model_dump(mode="json")
        assert wire == stored
        re_parsed = _parse(
            {
                "baseRevision": parsed.base_revision,
                "expectedVersion": str(parsed.expected_version)
                if parsed.expected_version is not None
                else None,
                **wire,
            }
        )
        assert re_parsed.stored_payload() == stored


def test_referenced_tag_ids_collects_every_tag_slot_and_excludes_new_tags() -> None:
    """STY-183 D8: base, value, newItems and removals baseline IDs minus `newTags` IDs."""
    base_tag = uuid.uuid7()
    value_tag = uuid.uuid7()
    dormant_tag = uuid.uuid7()
    new_item_tag = uuid.uuid7()
    baseline_tag = uuid.uuid7()
    pending_id = uuid.uuid7()
    # Even if a `newTags` ID also appears in `base`, `value`, `newItems` or `baseline`, exclude it.
    body: dict[str, Any] = {
        "baseRevision": 1,
        "expectedVersion": None,
        "items": [
            {
                "itemId": ITEM,
                "fields": {
                    "tagIds": {
                        "base": [str(base_tag), str(pending_id)],
                        "value": [str(value_tag), str(pending_id)],
                    }
                },
            },
            {
                "itemId": GONE_ITEM,
                "fields": {
                    "tagIds": {
                        "base": [str(baseline_tag)],
                        "value": [str(dormant_tag), str(pending_id)],
                    }
                },
            },
            {"itemId": OTHER_ITEM, "fields": {"title": {"base": "A", "value": "B"}}},
        ],
        "newItems": [
            {
                "id": NEW_ITEM,
                "title": "New",
                "placement": "now",
                "tagIds": [str(new_item_tag), str(pending_id)],
            }
        ],
        "removals": [
            {
                "itemId": GONE_ITEM,
                "baseline": {
                    "placement": "now",
                    "title": {"en": "Gone"},
                    "tagIds": [str(baseline_tag), str(pending_id)],
                },
            }
        ],
        "newTags": [{"id": str(pending_id), "name": {"en": "Pending only"}}],
    }

    referenced = _parse(body).referenced_tag_ids()

    assert referenced == frozenset({base_tag, value_tag, dormant_tag, new_item_tag, baseline_tag})
    assert pending_id not in referenced
    assert RoadmapScratchPayload().referenced_tag_ids() == frozenset()
