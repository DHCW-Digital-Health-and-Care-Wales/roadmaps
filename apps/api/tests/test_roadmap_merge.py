"""STY-145, STY-146: a scratch's edits merged three ways with the draft, and its positions.

The shared cases are `fixtures/roadmap-merge/vectors.json`, which the editor's
`apps/editor/src/domain/roadmap/roadmap-merge-vectors.test.ts` also runs through
`planRoadmapPublish`, so the API's merge and ADR-012's rules cannot drift. The cases only
the API holds follow them: tags as an unordered set, where the spreadsheet editor keeps
their order, and what the merge hands its caller beside the outcome's status.
"""

import json
from collections.abc import Mapping
from datetime import date
from pathlib import Path
from typing import Any, Final
from uuid import UUID

import pytest

from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.roadmap_merge import (
    Draft,
    DraftItem,
    DraftRoadmap,
    FieldChange,
    ItemChange,
    ItemContent,
    ItemFieldChanges,
    ItemFieldConflict,
    ItemFieldWrite,
    ItemRemoval,
    LastUpdatedChange,
    MergeConverged,
    MergeOutcome,
    MergeRefused,
    MergeWrites,
    NewItem,
    OrderConflict,
    OrderConflictItem,
    PlacementOrder,
    PlacementPositions,
    RemovalConflict,
    RoadmapFieldChanges,
    RoadmapFieldConflict,
    RoadmapFieldWrite,
    ScratchChanges,
    merge_scratch,
)

VECTORS_FILE: Final = (
    Path(__file__).parent.parent.parent.parent / "fixtures" / "roadmap-merge" / "vectors.json"
)
VECTORS: Final[list[dict[str, Any]]] = json.loads(VECTORS_FILE.read_text(encoding="utf-8"))

# Each wire field's attribute, for the vectors, whose keys are the scratch's camelCase.
_ATTRIBUTES: Final = {
    "title": "title",
    "statusLabel": "status_label",
    "productLead": "product_lead",
    "vision": "vision",
    "serviceDescription": "service_description",
    "familyId": "family_id",
    "categoryId": "category_id",
    "lastUpdated": "last_updated",
    "description": "description",
    "expectedOutcome": "expected_outcome",
    "phase": "phase",
    "placement": "placement",
    "details": "details",
    "tagIds": "tag_ids",
    "organisationIds": "organisation_ids",
}
_ID_FIELDS: Final = frozenset({"familyId", "categoryId"})
_ID_SET_FIELDS: Final = frozenset({"tagIds", "organisationIds"})
_OPTIONAL_TEXT_FIELDS: Final = ("description", "expectedOutcome", "phase", "details")


def _value(field: str, raw: Any) -> Any:  # noqa: ANN401 - a vector's JSON value, as a field's
    """A vector's JSON value as the merge holds the field's."""
    if raw is None:
        return None
    if field in _ID_FIELDS:
        return UUID(raw)
    if field in _ID_SET_FIELDS:
        return _ids(raw)
    if field == "lastUpdated":
        return date.fromisoformat(raw)
    return raw


def _ids(raw: list[str]) -> frozenset[UUID]:
    return frozenset(UUID(each) for each in raw)


def _text(raw: Mapping[str, str | None]) -> LocalisedText:
    return LocalisedText(en=str(raw["en"]), cy=raw.get("cy"))


def _localised(raw: Mapping[str, str | None] | None) -> LocalisedText | None:
    return None if raw is None else _text(raw)


def _content(raw: Mapping[str, Any]) -> ItemContent:
    return ItemContent(
        placement=raw["placement"],
        title=_text(raw["title"]),
        **{_ATTRIBUTES[field]: _localised(raw.get(field)) for field in _OPTIONAL_TEXT_FIELDS},
        tag_ids=_ids(raw.get("tagIds", [])),
        organisation_ids=_ids(raw.get("organisationIds", [])),
    )


def _draft(raw: Mapping[str, Any]) -> Draft:
    roadmap = raw["roadmap"]
    return Draft(
        roadmap=DraftRoadmap(
            **{_ATTRIBUTES[field]: _value(field, value) for field, value in roadmap.items()}
        ),
        items=tuple(
            DraftItem(id=UUID(item["id"]), content=_content(item)) for item in raw.get("items", [])
        ),
    )


def _changes(raw: Mapping[str, Any]) -> dict[str, Any]:
    changes: dict[str, Any] = {}
    for field, change in raw.items():
        base, value = _value(field, change["base"]), _value(field, change["value"])
        changes[_ATTRIBUTES[field]] = (
            LastUpdatedChange(base=base, value=value, overwrite=change.get("overwrite", False))
            if field == "lastUpdated"
            else FieldChange(base=base, value=value)
        )
    return changes


def _new_item(raw: Mapping[str, Any]) -> NewItem:
    return NewItem(
        id=UUID(raw["id"]),
        placement=raw["placement"],
        title=raw["title"],
        **{_ATTRIBUTES[field]: raw.get(field) for field in _OPTIONAL_TEXT_FIELDS},
        tag_ids=_ids(raw.get("tagIds", [])),
        organisation_ids=_ids(raw.get("organisationIds", [])),
    )


def _scratch(raw: Mapping[str, Any]) -> ScratchChanges:
    return ScratchChanges(
        roadmap=RoadmapFieldChanges(**_changes(raw.get("roadmap", {}))),
        items=tuple(
            ItemChange(
                item_id=UUID(each["itemId"]), fields=ItemFieldChanges(**_changes(each["fields"]))
            )
            for each in raw.get("items", [])
        ),
        new_items=tuple(_new_item(each) for each in raw.get("newItems", [])),
        orders=tuple(
            PlacementOrder(
                placement=each["placement"],
                base=tuple(UUID(item_id) for item_id in each["base"]),
                items=tuple(UUID(item_id) for item_id in each["items"]),
            )
            for each in raw.get("orders", [])
        ),
        removals=tuple(
            ItemRemoval(item_id=UUID(each["itemId"]), baseline=_content(each["baseline"]))
            for each in raw.get("removals", [])
        ),
    )


def _expected(raw: Mapping[str, Any], draft: Draft, scratch: ScratchChanges) -> MergeOutcome:
    """A vector's outcome as the merge gives it.

    A new item is whole, as the scratch has it, and a removal conflict holds the item read.
    """
    if raw["status"] == "converged":
        return MergeConverged()
    if raw["status"] == "write":
        return MergeWrites(
            roadmap=tuple(
                RoadmapFieldWrite(field=each["field"], value=_value(each["field"], each["value"]))
                for each in raw.get("roadmap", [])
            ),
            items=tuple(
                ItemFieldWrite(
                    item_id=UUID(each["itemId"]),
                    field=each["field"],
                    value=_value(each["field"], each["value"]),
                )
                for each in raw.get("items", [])
            ),
            removals=tuple(UUID(each) for each in raw.get("removals", [])),
            new_items=tuple(
                next(new_item for new_item in scratch.new_items if new_item.id == UUID(each))
                for each in raw.get("newItems", [])
            ),
            placements=tuple(
                PlacementPositions(
                    placement=each["placement"],
                    item_ids=tuple(UUID(item_id) for item_id in each["items"]),
                )
                for each in raw.get("placements", [])
            ),
        )
    read = {item.id: item.content for item in draft.items}
    return MergeRefused(
        roadmap_conflicts=tuple(
            RoadmapFieldConflict(
                field=each["field"], current=_value(each["field"], each["current"])
            )
            for each in raw.get("roadmapConflicts", [])
        ),
        item_conflicts=tuple(
            ItemFieldConflict(
                item_id=UUID(each["itemId"]),
                field=each["field"],
                current=_value(each["field"], each["current"]),
            )
            for each in raw.get("itemConflicts", [])
        ),
        order_conflicts=tuple(
            OrderConflict(
                placement=each["placement"],
                current=tuple(
                    OrderConflictItem(item_id=UUID(item["itemId"]), title=_text(item["title"]))
                    for item in each["current"]
                ),
            )
            for each in raw.get("orderConflicts", [])
        ),
        removal_conflicts=tuple(
            RemovalConflict(item_id=UUID(each), current=read[UUID(each)])
            for each in raw.get("removalConflicts", [])
        ),
        missing_item_ids=tuple(UUID(each) for each in raw.get("missingItemIds", [])),
    )


@pytest.mark.parametrize("vector", VECTORS, ids=[vector["case"] for vector in VECTORS])
def test_a_scratch_merges_as_the_editor_publishes_it(vector: dict[str, Any]) -> None:
    draft, scratch = _draft(vector["draft"]), _scratch(vector["scratch"])

    outcome = merge_scratch(draft, scratch)

    assert outcome == _expected(vector["outcome"], draft, scratch)


def test_the_vectors_cover_every_outcome_and_part_of_one() -> None:
    outcomes = [vector["outcome"] for vector in VECTORS]
    parts = {key for outcome in outcomes for key, value in outcome.items() if value}

    assert {outcome["status"] for outcome in outcomes} == {"write", "converged", "refused"}
    assert parts == {
        "status",
        "roadmap",
        "items",
        "removals",
        "newItems",
        "placements",
        "roadmapConflicts",
        "itemConflicts",
        "orderConflicts",
        "removalConflicts",
        "missingItemIds",
    }


ITEM_ID: Final = UUID("019b0000-0000-7000-8000-0000000000a1")
TAG_1: Final = UUID("019b0000-0000-7000-8000-0000000000b1")
TAG_2: Final = UUID("019b0000-0000-7000-8000-0000000000b2")
TAG_3: Final = UUID("019b0000-0000-7000-8000-0000000000b3")
NEW_ID: Final = UUID("019b0000-0000-7000-8000-0000000000f1")


def _tagged(*tag_ids: UUID) -> Draft:
    """A draft whose one item has `tag_ids`."""
    content = ItemContent(
        placement="now", title=LocalisedText(en="Item", cy=None), tag_ids=frozenset(tag_ids)
    )
    return Draft(roadmap=DraftRoadmap(title="Product A"), items=(DraftItem(ITEM_ID, content),))


def _tags_edit(base: tuple[UUID, ...], value: tuple[UUID, ...]) -> ScratchChanges:
    change = FieldChange(base=frozenset(base), value=frozenset(value))
    return ScratchChanges(items=(ItemChange(ITEM_ID, ItemFieldChanges(tag_ids=change)),))


@pytest.mark.parametrize(
    ("draft", "scratch", "outcome"),
    [
        pytest.param(
            _tagged(TAG_2, TAG_1),
            _tags_edit((TAG_1, TAG_2), (TAG_1, TAG_2, TAG_3)),
            MergeWrites(
                items=(ItemFieldWrite(ITEM_ID, "tagIds", frozenset({TAG_1, TAG_2, TAG_3})),)
            ),
            id="tags held in another order are the base",
        ),
        pytest.param(
            _tagged(TAG_3),
            _tags_edit((TAG_1, TAG_2), (TAG_2, TAG_1)),
            MergeConverged(),
            id="tags reordered alone are no edit",
        ),
        pytest.param(
            _tagged(TAG_2, TAG_1),
            _tags_edit((TAG_1,), (TAG_1, TAG_2)),
            MergeConverged(),
            id="tags a co-lead set in another order converge",
        ),
        pytest.param(
            _tagged(TAG_2, TAG_1),
            ScratchChanges(
                removals=(
                    ItemRemoval(
                        ITEM_ID,
                        ItemContent(
                            placement="now",
                            title=LocalisedText(en="Item", cy=None),
                            tag_ids=frozenset({TAG_1, TAG_2}),
                        ),
                    ),
                )
            ),
            MergeWrites(removals=(ITEM_ID,)),
            id="a removal over tags reordered alone deletes the item",
        ),
    ],
)
def test_tags_are_an_unordered_set(
    draft: Draft, scratch: ScratchChanges, outcome: MergeOutcome
) -> None:
    assert merge_scratch(draft, scratch) == outcome


def test_a_new_item_to_write_is_handed_back_whole() -> None:
    new_item = NewItem(
        id=NEW_ID,
        placement="later",
        title="Online booking",
        phase="Alpha",
        tag_ids=frozenset({TAG_1}),
    )

    outcome = merge_scratch(_tagged(), ScratchChanges(new_items=(new_item,)))

    assert isinstance(outcome, MergeWrites)
    assert outcome.new_items == (new_item,)


def test_a_placement_s_items_take_positions_from_one_with_no_gap() -> None:
    placement = PlacementPositions("now", (NEW_ID, ITEM_ID, TAG_1))

    assert placement.positions == ((NEW_ID, 1), (ITEM_ID, 2), (TAG_1, 3))


def test_two_new_items_with_one_id_are_refused_as_never_sent() -> None:
    new_item = NewItem(id=NEW_ID, placement="now", title="Online booking")

    with pytest.raises(ValueError, match="two new items with one id"):
        merge_scratch(_tagged(), ScratchChanges(new_items=(new_item, new_item)))


@pytest.mark.parametrize(
    ("write", "clears_welsh"),
    [
        (RoadmapFieldWrite("statusLabel", None), True),
        (RoadmapFieldWrite("vision", None), True),
        (RoadmapFieldWrite("serviceDescription", None), True),
        (RoadmapFieldWrite("vision", "A vision"), False),
        (RoadmapFieldWrite("productLead", None), False),
        (RoadmapFieldWrite("familyId", None), False),
        (RoadmapFieldWrite("lastUpdated", None), False),
        (ItemFieldWrite(ITEM_ID, "description", None), True),
        (ItemFieldWrite(ITEM_ID, "expectedOutcome", None), True),
        (ItemFieldWrite(ITEM_ID, "phase", None), True),
        (ItemFieldWrite(ITEM_ID, "details", None), True),
        (ItemFieldWrite(ITEM_ID, "details", "One"), False),
        (ItemFieldWrite(ITEM_ID, "title", "Item"), False),
        # No other item field is cleared, but only these four have Welsh to clear.
        (ItemFieldWrite(ITEM_ID, "tagIds", None), False),
    ],
    ids=repr,
)
def test_a_write_clearing_an_optional_english_field_says_its_welsh_goes_too(
    write: RoadmapFieldWrite | ItemFieldWrite, *, clears_welsh: bool
) -> None:
    assert write.clears_welsh is clears_welsh
