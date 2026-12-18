"""A roadmap scratch's wire and stored payload (ADR-015, STY-153, STY-220, STY-221).

`PUT …/roadmaps/{roadmapId}/scratch` takes a `PutRoadmapScratchRequest`: `baseRevision`,
`expectedVersion` (`null` to create only when absent, a UUID to update only when matched;
STY-220 S2, STY-183 D4) and the caller's pending edits, each edited field carrying the
`base` it was edited from (D2), each reordered placement its `base` order, each removal
its item's full bilingual `baseline` (D3), and optional private `newTags` (STY-221 S4,
STY-183 D6). The scratch stores `RoadmapScratchPayload.stored_payload()`, the edits
normalised (values trimmed, tag names collapsed, every defaulted key written out, without
`baseRevision` or `expectedVersion`), never the request's JSON. `GET …/scratch` returns
the typed `ApiResponseModel` mirror (`RoadmapScratchPayloadResponse`, STY-183 D2).

Every string and collection is bounded natively (ADR-020 _DEF-043 amendments_), by the
`char_length` bounds of the columns its value is written to (`models.py`), so a save
(`STY-147`) parses a stored payload through this model again. Every list stops at its
first invalid entry, so a list adds no more errors than that entry's.
What the database holds a payload to, a JSON object of at most
`ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES` as `jsonb::text` spells it, is refused here first as a
`422`, never met there as a `500` (STY-143 D4): every string is checked storable, so none
holds a NUL, and the normalised dump is measured.

A `value` is what the caller edited the field to: trimmed as the editor trims it, and
details canonicalised as it keeps them. A `base` or `baseline` is what the caller loaded:
kept as sent, since a save compares it with the stored value as it was read, untrimmed. An
optional field is cleared by a `null` value, and a key left out (or `null`) of a fields
object is a field not edited.
"""

import json
import re
from collections.abc import Callable, Hashable
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Any, Final, LiteralString, Protocol
from uuid import UUID

from pydantic import UUID7, AfterValidator, FailFast, Field, model_validator
from pydantic_core import PydanticCustomError

from roadmaps_api.item_placements import ROADMAP_ITEM_PLACEMENTS, RoadmapItemPlacement
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import (
    ROADMAP_ITEM_DETAILS_MAX_LENGTH,
    ROADMAP_ITEM_DETAILS_PATTERN,
    ROADMAP_PRODUCT_LEAD_MAX_LENGTH,
    ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES,
    ROADMAP_SERVICE_DESCRIPTION_MAX_LENGTH,
    ROADMAP_STATUS_LABEL_MAX_LENGTH,
    ROADMAP_TITLE_MAX_LENGTH,
    ROADMAP_VISION_MAX_LENGTH,
)
from roadmaps_api.roadmap_merge import (
    FieldChange,
    FieldValue,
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
from roadmaps_api.text import collapse_white_space, trim
from roadmaps_api.wire import (
    REQUEST_TEXT,
    STORED_TEXT,
    ApiRequestModel,
    ApiResponseModel,
    LocalisedTextResponse,
    LocalisedTextValue,
    ProductLeadValue,
    TagNameRequest,
)

# The payload's shape as `roadmap_scratches.schema_version` names it.
SCRATCH_SCHEMA_VERSION: Final = 1
# How many entries a list holds at most: the items a scratch names in each of `items`,
# `newItems`, `removals` and one placement's order, far past the tens a roadmap shows; the
# tags or organisations of one item; and every placement once.
SCRATCH_MAX_ITEMS: Final = 500
SCRATCH_MAX_LINKS: Final = 100
SCRATCH_MAX_ORDERS: Final = len(ROADMAP_ITEM_PLACEMENTS)
# A revision both `roadmaps.revision`, a `bigint`, and a JSON number hold exactly.
_MAX_REVISION: Final = 2**53 - 1
# `CHO-005`: any honest client's local today is at most UTC+14's.
_LATEST_OFFSET: Final = timedelta(hours=14)

_DETAILS: Final = re.compile(ROADMAP_ITEM_DETAILS_PATTERN)
# A line break however it is written, as the editor's `parseDetailLines` reads one.
_LINE_BREAK: Final = re.compile(r"\r\n|\r|\n")


def _canonicalise_details(value: str) -> str:
    """Details as typed: each line's white space collapsed and trimmed, then checked.

    As the editor's `parseDetailLines` and `detailText` keep a line (ADR-015 _STY-135 to
    STY-138 amendments_): a carriage return, a line feed or the two together part lines,
    kept as a line feed (STY-135); a tab or other white space inside a line becomes a
    space.
    """
    lines = (trim(collapse_white_space(line)) for line in _LINE_BREAK.split(value))
    return _require_canonical_details("\n".join(lines))


def _require_canonical_details(value: str) -> str:
    """Details in canonical hyphen-per-level form, or `details_not_canonical` (STY-135 D3).

    Run after the length bound, so the pattern meets at most 8000 code points. Matched
    whole with `fullmatch`, as `$` alone also matches before a final line feed.
    """
    if _DETAILS.fullmatch(value) is None:
        error_type = "details_not_canonical"
        raise PydanticCustomError(error_type, "The details are not in canonical form.")
    return value


def _not_after_latest_today(value: date) -> date:
    """A `lastUpdated` no later than today at UTC+14, or `date_too_late` (CHO-005)."""
    if value > (datetime.now(UTC) + _LATEST_OFFSET).date():
        error_type = "date_too_late"
        raise PydanticCustomError(error_type, "The date is later than today anywhere.")
    return value


def _unique[T](key: Callable[[T], Hashable], error_type: LiteralString) -> AfterValidator:
    """Refuses a list naming one key twice with `error_type`."""

    def check(entries: list[T]) -> list[T]:
        keys = [key(entry) for entry in entries]
        if len(set(keys)) != len(keys):
            raise PydanticCustomError(error_type, "The list names an entry twice.")
        return entries

    return AfterValidator(check)


def _ids(max_length: int) -> Any:  # noqa: ANN401 - a `Field`, which Pydantic types `Any`
    """A list of ids' bound, which the OpenAPI document gives with `uniqueItems`."""
    return Field(max_length=max_length, json_schema_extra={"uniqueItems": True})


# A value as written: trimmed, non-blank, bounded as its column is. A base as read:
# untrimmed, non-empty, bounded alike. An item's title, phase, expected outcome and
# description are bounded as the roadmap's title, status label, vision and service
# description (STY-135 D4). Plain aliases, which the OpenAPI document inlines. A title's
# value is the wire's `LocalisedTextValue`, bounded as `ROADMAP_TITLE_MAX_LENGTH` is, since
# `models.py` defines that bound as a list name's.
TitleValue = LocalisedTextValue
TitleBase = Annotated[str, STORED_TEXT, Field(min_length=1, max_length=ROADMAP_TITLE_MAX_LENGTH)]
LabelValue = Annotated[
    str, REQUEST_TEXT, Field(min_length=1, max_length=ROADMAP_STATUS_LABEL_MAX_LENGTH)
]
LabelBase = Annotated[
    str, STORED_TEXT, Field(min_length=1, max_length=ROADMAP_STATUS_LABEL_MAX_LENGTH)
]
ProductLeadBase = Annotated[
    str, STORED_TEXT, Field(min_length=1, max_length=ROADMAP_PRODUCT_LEAD_MAX_LENGTH)
]
OutcomeValue = Annotated[
    str, REQUEST_TEXT, Field(min_length=1, max_length=ROADMAP_VISION_MAX_LENGTH)
]
OutcomeBase = Annotated[str, STORED_TEXT, Field(min_length=1, max_length=ROADMAP_VISION_MAX_LENGTH)]
DescriptionValue = Annotated[
    str, REQUEST_TEXT, Field(min_length=1, max_length=ROADMAP_SERVICE_DESCRIPTION_MAX_LENGTH)
]
DescriptionBase = Annotated[
    str, STORED_TEXT, Field(min_length=1, max_length=ROADMAP_SERVICE_DESCRIPTION_MAX_LENGTH)
]
DetailsValue = Annotated[
    str,
    REQUEST_TEXT,
    Field(min_length=1, max_length=ROADMAP_ITEM_DETAILS_MAX_LENGTH),
    AfterValidator(_canonicalise_details),
]
DetailsBase = Annotated[
    str,
    STORED_TEXT,
    Field(min_length=1, max_length=ROADMAP_ITEM_DETAILS_MAX_LENGTH),
    AfterValidator(_require_canonical_details),
]
LastUpdatedValue = Annotated[date, AfterValidator(_not_after_latest_today)]
_UNIQUE_IDS: Final = _unique(lambda entry: entry, "duplicate_id")
# An item's tags or organisations; a placement's items, in order.
LinkIds = Annotated[list[UUID], _ids(SCRATCH_MAX_LINKS), FailFast(), _UNIQUE_IDS]
ItemIds = Annotated[list[UUID], _ids(SCRATCH_MAX_ITEMS), FailFast(), _UNIQUE_IDS]


class ScratchTitleChange(ApiRequestModel):
    """A roadmap's or an item's English title, edited from `base`; never cleared."""

    base: TitleBase
    value: TitleValue


class ScratchLabelChange(ApiRequestModel):
    """A roadmap's English status label or an item's phase; `null` is none."""

    base: LabelBase | None
    value: LabelValue | None


class ScratchProductLeadChange(ApiRequestModel):
    """A roadmap's product lead, as the public roadmap names them; `null` is none."""

    base: ProductLeadBase | None
    value: ProductLeadValue | None


class ScratchOutcomeChange(ApiRequestModel):
    """A roadmap's English vision or an item's expected outcome; `null` is none."""

    base: OutcomeBase | None
    value: OutcomeValue | None


class ScratchDescriptionChange(ApiRequestModel):
    """A roadmap's English service description or an item's description; `null` is none."""

    base: DescriptionBase | None
    value: DescriptionValue | None


class ScratchDetailsChange(ApiRequestModel):
    """An item's English details, canonical hyphen-per-level text; `null` is none.

    A value must be canonical but for how its lines are parted (a carriage return, a line
    feed or both) and spaced: those are made canonical as the editor keeps them, and a
    blank line, a skipped level or a hyphen with no space after it is refused. A base must
    already be canonical, as the stored value is.
    """

    base: DetailsBase | None
    value: DetailsValue | None


class ScratchChoiceChange(ApiRequestModel):
    """A roadmap's family or category, by id; `null` is none."""

    base: UUID | None
    value: UUID | None


class ScratchLastUpdatedChange(ApiRequestModel):
    """A roadmap's `Last updated` date, a value no later than today at UTC+14; `null` is none.

    `overwrite` marks the date to be set whatever it is when saved, not only while it is
    still `base` (absent is `false`).
    """

    base: date | None
    value: LastUpdatedValue | None
    overwrite: bool = False


class ScratchPlacementChange(ApiRequestModel):
    """An item moved from the placement it was loaded in."""

    base: RoadmapItemPlacement
    value: RoadmapItemPlacement


class ScratchIdSetChange(ApiRequestModel):
    """An item's tags or organisations, by id: an unordered set, with no id twice."""

    base: LinkIds
    value: LinkIds


class ScratchRoadmapFieldChanges(ApiRequestModel):
    """The roadmap's edited fields; a field absent or `null` is not edited."""

    title: ScratchTitleChange | None = None
    status_label: ScratchLabelChange | None = None
    product_lead: ScratchProductLeadChange | None = None
    vision: ScratchOutcomeChange | None = None
    service_description: ScratchDescriptionChange | None = None
    family_id: ScratchChoiceChange | None = None
    category_id: ScratchChoiceChange | None = None
    last_updated: ScratchLastUpdatedChange | None = None


class ScratchItemFieldChanges(ApiRequestModel):
    """An item's edited fields; a field absent or `null` is not edited."""

    title: ScratchTitleChange | None = None
    description: ScratchDescriptionChange | None = None
    expected_outcome: ScratchOutcomeChange | None = None
    phase: ScratchLabelChange | None = None
    placement: ScratchPlacementChange | None = None
    details: ScratchDetailsChange | None = None
    tag_ids: ScratchIdSetChange | None = None
    organisation_ids: ScratchIdSetChange | None = None


class ScratchItemChange(ApiRequestModel):
    """An existing item's edited fields."""

    item_id: UUID
    fields: ScratchItemFieldChanges


class ScratchNewItem(ApiRequestModel):
    """An item the caller added, its id made by the editor so a retried save names it again.

    Each field is a value, trimmed; an optional one absent or `null` is none. Its tag and
    organisation ids hold no id twice.
    """

    id: Annotated[UUID7, Field(description="A UUIDv7 the editor makes for the new item.")]
    title: TitleValue
    placement: RoadmapItemPlacement
    description: DescriptionValue | None = None
    expected_outcome: OutcomeValue | None = None
    phase: LabelValue | None = None
    details: DetailsValue | None = None
    tag_ids: LinkIds = Field(default_factory=list)
    organisation_ids: LinkIds = Field(default_factory=list)


class ScratchPlacementOrder(ApiRequestModel):
    """A placement's items reordered: as loaded (`base`) and as the caller left them."""

    placement: RoadmapItemPlacement
    base: ItemIds
    items: ItemIds


class ScratchBaselineTitle(ApiRequestModel):
    """A removed item's title as loaded: English, and Welsh `null` when none."""

    en: TitleBase
    cy: TitleBase | None = None


class ScratchBaselineLabel(ApiRequestModel):
    """A removed item's phase as loaded: English, and Welsh `null` when none."""

    en: LabelBase
    cy: LabelBase | None = None


class ScratchBaselineOutcome(ApiRequestModel):
    """A removed item's expected outcome as loaded: English, and Welsh `null` when none."""

    en: OutcomeBase
    cy: OutcomeBase | None = None


class ScratchBaselineDescription(ApiRequestModel):
    """A removed item's description as loaded: English, and Welsh `null` when none."""

    en: DescriptionBase
    cy: DescriptionBase | None = None


class ScratchBaselineDetails(ApiRequestModel):
    """A removed item's canonical details as loaded: English, and Welsh `null` when none."""

    en: DetailsBase
    cy: DetailsBase | None = None


class ScratchItemBaseline(ApiRequestModel):
    """A removed item as the caller loaded it, English and Welsh (ADR-012 _STY-070_).

    An optional field absent or `null` was none when loaded, as is a Welsh text left out.
    Its tag and organisation ids hold no id twice.
    """

    placement: RoadmapItemPlacement
    title: ScratchBaselineTitle
    description: ScratchBaselineDescription | None = None
    expected_outcome: ScratchBaselineOutcome | None = None
    phase: ScratchBaselineLabel | None = None
    details: ScratchBaselineDetails | None = None
    tag_ids: LinkIds = Field(default_factory=list)
    organisation_ids: LinkIds = Field(default_factory=list)


class ScratchItemRemoval(ApiRequestModel):
    """An item the caller removed, with what they loaded so a save can tell it changed."""

    item_id: UUID
    baseline: ScratchItemBaseline


class ScratchNewTag(ApiRequestModel):
    """A private pending tag kept in a scratch until Save resolves it via `POST /tags`."""

    id: Annotated[UUID7, Field(description="A UUIDv7 the editor makes for the pending tag.")]
    name: TagNameRequest


class _Edit[T](Protocol):
    """Any scratch field's edit, as the merge reads it."""

    @property
    def base(self) -> T: ...

    @property
    def value(self) -> T: ...


def _change[T: FieldValue](edit: _Edit[T] | None) -> FieldChange[T] | None:
    return None if edit is None else FieldChange(edit.base, edit.value)


def _id_set_change(edit: ScratchIdSetChange | None) -> FieldChange[frozenset[UUID]] | None:
    return None if edit is None else FieldChange(frozenset(edit.base), frozenset(edit.value))


def _roadmap_changes(fields: ScratchRoadmapFieldChanges) -> RoadmapFieldChanges:
    last_updated = fields.last_updated
    return RoadmapFieldChanges(
        title=_change(fields.title),
        status_label=_change(fields.status_label),
        product_lead=_change(fields.product_lead),
        vision=_change(fields.vision),
        service_description=_change(fields.service_description),
        family_id=_change(fields.family_id),
        category_id=_change(fields.category_id),
        last_updated=None
        if last_updated is None
        else LastUpdatedChange(
            last_updated.base, last_updated.value, overwrite=last_updated.overwrite
        ),
    )


def _item_changes(fields: ScratchItemFieldChanges) -> ItemFieldChanges:
    return ItemFieldChanges(
        title=_change(fields.title),
        description=_change(fields.description),
        expected_outcome=_change(fields.expected_outcome),
        phase=_change(fields.phase),
        placement=_change(fields.placement),
        tag_ids=_id_set_change(fields.tag_ids),
        organisation_ids=_id_set_change(fields.organisation_ids),
        details=_change(fields.details),
    )


def _new_item(item: ScratchNewItem) -> NewItem:
    return NewItem(
        id=item.id,
        placement=item.placement,
        title=item.title,
        description=item.description,
        expected_outcome=item.expected_outcome,
        phase=item.phase,
        details=item.details,
        tag_ids=frozenset(item.tag_ids),
        organisation_ids=frozenset(item.organisation_ids),
    )


class _BaselineText(Protocol):
    @property
    def en(self) -> str: ...

    @property
    def cy(self) -> str | None: ...


def _text(text: _BaselineText | None) -> LocalisedText | None:
    return None if text is None else LocalisedText(en=text.en, cy=text.cy)


def _baseline(baseline: ScratchItemBaseline) -> ItemContent:
    return ItemContent(
        placement=baseline.placement,
        title=LocalisedText(en=baseline.title.en, cy=baseline.title.cy),
        description=_text(baseline.description),
        expected_outcome=_text(baseline.expected_outcome),
        phase=_text(baseline.phase),
        details=_text(baseline.details),
        tag_ids=frozenset(baseline.tag_ids),
        organisation_ids=frozenset(baseline.organisation_ids),
    )


def jsonb_text_bytes(value: dict[str, Any]) -> int:
    """How many bytes `value::jsonb::text` spells, as PostgreSQL writes it.

    `jsonb` output puts a space after each `:` and `,`, and escapes what JSON must and
    nothing else, as `json.dumps` does without `ensure_ascii`; reordering its keys changes
    no length.
    """
    return len(json.dumps(value, ensure_ascii=False, separators=(", ", ": ")).encode())


class RoadmapScratchPayload(ApiRequestModel):
    """A person's pending edits to one roadmap, as a scratch keeps them.

    No list names an item, or a placement, twice. The whole, as stored, is refused with
    `payload_too_large` past the scratch's byte bound.
    """

    roadmap: ScratchRoadmapFieldChanges = Field(default_factory=ScratchRoadmapFieldChanges)
    items: Annotated[
        list[ScratchItemChange],
        Field(max_length=SCRATCH_MAX_ITEMS),
        FailFast(),
        _unique(lambda change: change.item_id, "duplicate_id"),
    ] = Field(default_factory=list)
    new_items: Annotated[
        list[ScratchNewItem],
        Field(max_length=SCRATCH_MAX_ITEMS),
        FailFast(),
        _unique(lambda item: item.id, "duplicate_id"),
    ] = Field(default_factory=list)
    orders: Annotated[
        list[ScratchPlacementOrder],
        Field(max_length=SCRATCH_MAX_ORDERS),
        FailFast(),
        _unique(lambda order: order.placement, "duplicate_placement"),
    ] = Field(default_factory=list)
    removals: Annotated[
        list[ScratchItemRemoval],
        Field(max_length=SCRATCH_MAX_ITEMS),
        FailFast(),
        _unique(lambda removal: removal.item_id, "duplicate_id"),
    ] = Field(default_factory=list)
    new_tags: Annotated[
        list[ScratchNewTag],
        Field(max_length=SCRATCH_MAX_LINKS),
        FailFast(),
        _unique(lambda tag: tag.id, "duplicate_id"),
        _unique(lambda tag: tag.name.en.lower(), "duplicate_name"),
    ] = Field(default_factory=list)

    def stored_payload(self) -> dict[str, Any]:
        """The edits as the scratch stores them: JSON, camelCase, every key written out."""
        return self.model_dump(mode="json", include=set(RoadmapScratchPayload.model_fields))

    def referenced_tag_ids(self) -> frozenset[UUID]:
        """Every tag UUID the payload references, excluding `newTags` IDs (STY-183 D8).

        Covers `items[].fields.tagIds.base`, `items[].fields.tagIds.value`,
        `newItems[].tagIds` and `removals[].baseline.tagIds`.
        """
        ids: set[UUID] = set()
        for change in self.items:
            if change.fields.tag_ids is not None:
                ids.update(change.fields.tag_ids.base)
                ids.update(change.fields.tag_ids.value)
        for new_item in self.new_items:
            ids.update(new_item.tag_ids)
        for removal in self.removals:
            ids.update(removal.baseline.tag_ids)
        ids.difference_update(tag.id for tag in self.new_tags)
        return frozenset(ids)

    def changes(self) -> ScratchChanges:
        """The edits as the merge takes them (`roadmap_merge.py`, STY-147).

        Each id list becomes a set, and a removal's baseline the item's content.
        """
        return ScratchChanges(
            roadmap=_roadmap_changes(self.roadmap),
            items=tuple(
                ItemChange(change.item_id, _item_changes(change.fields)) for change in self.items
            ),
            new_items=tuple(_new_item(item) for item in self.new_items),
            orders=tuple(
                PlacementOrder(order.placement, tuple(order.base), tuple(order.items))
                for order in self.orders
            ),
            removals=tuple(
                ItemRemoval(removal.item_id, _baseline(removal.baseline))
                for removal in self.removals
            ),
        )

    @model_validator(mode="after")
    def _fits_the_scratch(self) -> RoadmapScratchPayload:
        """Refuses edits whose stored form the scratch's byte bound would refuse (STY-143 D4)."""
        if jsonb_text_bytes(self.stored_payload()) > ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES:
            error_type = "payload_too_large"
            raise PydanticCustomError(error_type, "The scratch is too large to keep.")
        return self


class PutRoadmapScratchRequest(RoadmapScratchPayload):
    """The caller's pending edits, the revision their bases were read at and the version guard.

    `expectedVersion` is required: `null` creates only when no scratch exists, and a UUID
    updates only when the stored scratch holds that version (STY-220 S2, STY-183 D4). A
    text `value` is trimmed, and bounded and checked once trimmed, so one of white space
    alone is refused; a `base` or `baseline` is kept as sent, for a save to compare with
    the stored value exactly. A list left out is empty, and `roadmap` left out edits none
    of its fields. No list names an item, a new item's id or a placement twice
    (`duplicate_id`, `duplicate_placement`). Edits whose stored form passes the scratch's
    2 MiB bound are refused whole (`payload_too_large`).
    """

    base_revision: Annotated[int, Field(ge=1, le=_MAX_REVISION)]
    expected_version: UUID | None


# Typed `ApiResponseModel` mirror of `RoadmapScratchPayload` for `GET …/scratch` (STY-183 D2).
# Optional response fields stay required keys (`X | None` with no default; ADR-017 _STY-116
# amendments_), and every model is built with explicit keyword constructors.


class ScratchTextChangeResponse(ApiResponseModel):
    base: str
    value: str


class ScratchOptionalTextChangeResponse(ApiResponseModel):
    base: str | None
    value: str | None


class ScratchChoiceChangeResponse(ApiResponseModel):
    base: UUID | None
    value: UUID | None


class ScratchLastUpdatedChangeResponse(ApiResponseModel):
    base: date | None
    value: date | None
    overwrite: bool


class ScratchPlacementChangeResponse(ApiResponseModel):
    base: RoadmapItemPlacement
    value: RoadmapItemPlacement


class ScratchIdSetChangeResponse(ApiResponseModel):
    base: list[UUID]
    value: list[UUID]


class ScratchRoadmapFieldChangesResponse(ApiResponseModel):
    title: ScratchTextChangeResponse | None
    status_label: ScratchOptionalTextChangeResponse | None
    product_lead: ScratchOptionalTextChangeResponse | None
    vision: ScratchOptionalTextChangeResponse | None
    service_description: ScratchOptionalTextChangeResponse | None
    family_id: ScratchChoiceChangeResponse | None
    category_id: ScratchChoiceChangeResponse | None
    last_updated: ScratchLastUpdatedChangeResponse | None


class ScratchItemFieldChangesResponse(ApiResponseModel):
    title: ScratchTextChangeResponse | None
    description: ScratchOptionalTextChangeResponse | None
    expected_outcome: ScratchOptionalTextChangeResponse | None
    phase: ScratchOptionalTextChangeResponse | None
    placement: ScratchPlacementChangeResponse | None
    details: ScratchOptionalTextChangeResponse | None
    tag_ids: ScratchIdSetChangeResponse | None
    organisation_ids: ScratchIdSetChangeResponse | None


class ScratchItemChangeResponse(ApiResponseModel):
    item_id: UUID
    fields: ScratchItemFieldChangesResponse


class ScratchNewItemResponse(ApiResponseModel):
    id: UUID
    title: str
    placement: RoadmapItemPlacement
    description: str | None
    expected_outcome: str | None
    phase: str | None
    details: str | None
    tag_ids: list[UUID]
    organisation_ids: list[UUID]


class ScratchPlacementOrderResponse(ApiResponseModel):
    placement: RoadmapItemPlacement
    base: list[UUID]
    items: list[UUID]


class ScratchItemBaselineResponse(ApiResponseModel):
    placement: RoadmapItemPlacement
    title: LocalisedTextResponse
    description: LocalisedTextResponse | None
    expected_outcome: LocalisedTextResponse | None
    phase: LocalisedTextResponse | None
    details: LocalisedTextResponse | None
    tag_ids: list[UUID]
    organisation_ids: list[UUID]


class ScratchItemRemovalResponse(ApiResponseModel):
    item_id: UUID
    baseline: ScratchItemBaselineResponse


class ScratchNewTagResponse(ApiResponseModel):
    id: UUID
    name: LocalisedTextResponse


class RoadmapScratchPayloadResponse(ApiResponseModel):
    """The caller's normalised scratch payload as `GET …/scratch` returns it (STY-183 D2, D6)."""

    roadmap: ScratchRoadmapFieldChangesResponse
    items: list[ScratchItemChangeResponse]
    new_items: list[ScratchNewItemResponse]
    orders: list[ScratchPlacementOrderResponse]
    removals: list[ScratchItemRemovalResponse]
    new_tags: list[ScratchNewTagResponse]


def _text_change_response(change: ScratchTitleChange | None) -> ScratchTextChangeResponse | None:
    return (
        None if change is None else ScratchTextChangeResponse(base=change.base, value=change.value)
    )


def _optional_text_change_response(
    change: _Edit[str | None] | None,
) -> ScratchOptionalTextChangeResponse | None:
    return (
        None
        if change is None
        else ScratchOptionalTextChangeResponse(base=change.base, value=change.value)
    )


def _choice_change_response(
    change: ScratchChoiceChange | None,
) -> ScratchChoiceChangeResponse | None:
    return (
        None
        if change is None
        else ScratchChoiceChangeResponse(base=change.base, value=change.value)
    )


def _last_updated_change_response(
    change: ScratchLastUpdatedChange | None,
) -> ScratchLastUpdatedChangeResponse | None:
    return (
        None
        if change is None
        else ScratchLastUpdatedChangeResponse(
            base=change.base, value=change.value, overwrite=change.overwrite
        )
    )


def _placement_change_response(
    change: ScratchPlacementChange | None,
) -> ScratchPlacementChangeResponse | None:
    return (
        None
        if change is None
        else ScratchPlacementChangeResponse(base=change.base, value=change.value)
    )


def _id_set_change_response(
    change: ScratchIdSetChange | None,
) -> ScratchIdSetChangeResponse | None:
    return (
        None
        if change is None
        else ScratchIdSetChangeResponse(base=list(change.base), value=list(change.value))
    )


def _baseline_text_response(text: _BaselineText | None) -> LocalisedTextResponse | None:
    return None if text is None else LocalisedTextResponse(en=text.en, cy=text.cy)


def _roadmap_changes_response(
    fields: ScratchRoadmapFieldChanges,
) -> ScratchRoadmapFieldChangesResponse:
    return ScratchRoadmapFieldChangesResponse(
        title=_text_change_response(fields.title),
        status_label=_optional_text_change_response(fields.status_label),
        product_lead=_optional_text_change_response(fields.product_lead),
        vision=_optional_text_change_response(fields.vision),
        service_description=_optional_text_change_response(fields.service_description),
        family_id=_choice_change_response(fields.family_id),
        category_id=_choice_change_response(fields.category_id),
        last_updated=_last_updated_change_response(fields.last_updated),
    )


def _item_changes_response(fields: ScratchItemFieldChanges) -> ScratchItemFieldChangesResponse:
    return ScratchItemFieldChangesResponse(
        title=_text_change_response(fields.title),
        description=_optional_text_change_response(fields.description),
        expected_outcome=_optional_text_change_response(fields.expected_outcome),
        phase=_optional_text_change_response(fields.phase),
        placement=_placement_change_response(fields.placement),
        details=_optional_text_change_response(fields.details),
        tag_ids=_id_set_change_response(fields.tag_ids),
        organisation_ids=_id_set_change_response(fields.organisation_ids),
    )


def _new_item_response(item: ScratchNewItem) -> ScratchNewItemResponse:
    return ScratchNewItemResponse(
        id=item.id,
        title=item.title,
        placement=item.placement,
        description=item.description,
        expected_outcome=item.expected_outcome,
        phase=item.phase,
        details=item.details,
        tag_ids=list(item.tag_ids),
        organisation_ids=list(item.organisation_ids),
    )


def _baseline_response(baseline: ScratchItemBaseline) -> ScratchItemBaselineResponse:
    return ScratchItemBaselineResponse(
        placement=baseline.placement,
        title=LocalisedTextResponse(en=baseline.title.en, cy=baseline.title.cy),
        description=_baseline_text_response(baseline.description),
        expected_outcome=_baseline_text_response(baseline.expected_outcome),
        phase=_baseline_text_response(baseline.phase),
        details=_baseline_text_response(baseline.details),
        tag_ids=list(baseline.tag_ids),
        organisation_ids=list(baseline.organisation_ids),
    )


def scratch_payload_response(payload: RoadmapScratchPayload) -> RoadmapScratchPayloadResponse:
    """Maps a validated `RoadmapScratchPayload` to its typed `ApiResponseModel` mirror."""
    return RoadmapScratchPayloadResponse(
        roadmap=_roadmap_changes_response(payload.roadmap),
        items=[
            ScratchItemChangeResponse(
                item_id=change.item_id, fields=_item_changes_response(change.fields)
            )
            for change in payload.items
        ],
        new_items=[_new_item_response(item) for item in payload.new_items],
        orders=[
            ScratchPlacementOrderResponse(
                placement=order.placement, base=list(order.base), items=list(order.items)
            )
            for order in payload.orders
        ],
        removals=[
            ScratchItemRemovalResponse(
                item_id=removal.item_id, baseline=_baseline_response(removal.baseline)
            )
            for removal in payload.removals
        ],
        new_tags=[
            ScratchNewTagResponse(
                id=tag.id, name=LocalisedTextResponse(en=tag.name.en, cy=tag.name.cy)
            )
            for tag in payload.new_tags
        ],
    )
