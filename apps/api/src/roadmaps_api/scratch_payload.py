"""A roadmap scratch's payload on the wire and as stored (ADR-015 _EPC-026 amendments_, STY-153).

`PUT …/roadmaps/{roadmapId}/scratch` takes a `PutRoadmapScratchRequest`: `baseRevision` and
the caller's pending edits, each edited field carrying the `base` it was edited from (D2),
each reordered placement its `base` order and each removal its item's full bilingual
`baseline` (D3). The scratch stores `RoadmapScratchPayload.stored_payload()`, the edits
normalised (values trimmed, every defaulted key written out), never the request's JSON.

Every string and collection is bounded natively (ADR-020 _DEF-043 amendments_), by the
`char_length` bounds of the columns its value is written to (`models.py`), so a save
(`STY-147`) parses a stored payload through this model again. What the database holds a
payload to, a JSON object of at most `ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES` as `jsonb::text`
spells it, is refused here first as a `422`, never met there as a `500` (STY-143 D4):
every string is checked storable, so none holds a NUL, and the normalised dump is
measured.

A `value` is trimmed as the editor trims it, and details canonicalised as it keeps them;
a `base` or `baseline` is kept as sent: it is compared with the stored value as it was
read, untrimmed.
"""

import json
import re
from collections.abc import Callable, Hashable
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Any, Final, Literal, LiteralString
from uuid import UUID

from pydantic import UUID7, AfterValidator, Field, model_validator
from pydantic_core import PydanticCustomError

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
from roadmaps_api.text import collapse_white_space, is_storable, trim
from roadmaps_api.wire import REQUEST_TEXT, ApiRequestModel

# The payload's shape as `roadmap_scratches.schema_version` names it.
SCRATCH_SCHEMA_VERSION: Final = 1
# How many entries each of the payload's lists holds at most: more items than a roadmap
# shows on its pages, and every placement once.
SCRATCH_MAX_ITEMS: Final = 500
SCRATCH_MAX_LINKS: Final = 100
SCRATCH_MAX_ORDERS: Final = 6
# A revision both `roadmaps.revision`, a `bigint`, and a JSON number hold exactly.
_MAX_REVISION: Final = 2**53 - 1
# `CHO-005`: any honest client's local today is at most UTC+14's.
_LATEST_OFFSET: Final = timedelta(hours=14)

_DETAILS: Final = re.compile(ROADMAP_ITEM_DETAILS_PATTERN)

Placement = Literal[
    "recently-delivered", "now", "next", "later", "delivered-this-year", "not-doing"
]


def _stored_text(value: str) -> str:
    """A base's text as sent, or `text_not_storable`."""
    if not is_storable(value):
        error_type = "text_not_storable"
        raise PydanticCustomError(error_type, "The text holds a character that cannot be stored.")
    return value


def _canonicalised_details(value: str) -> str:
    """Details typed: each line's white space collapsed and trimmed, then checked.

    As the editor's `detailText` keeps a line (ADR-015 _STY-135 to STY-138 amendments_),
    so a carriage return or a tab inside a line becomes a space; only a line feed parts
    lines (STY-135).
    """
    lines = (trim(collapse_white_space(line)) for line in value.split("\n"))
    return _canonical_details("\n".join(lines))


def _canonical_details(value: str) -> str:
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


_UNIQUE_IDS: Final = _unique(lambda entry: entry, "duplicate_id")


_STORED_TEXT: Final = AfterValidator(_stored_text)

# A value as written: trimmed, non-blank, bounded as its column is. A base as read:
# untrimmed, non-empty, bounded alike. An item's title, phase, expected outcome and
# description are bounded as the roadmap's title, status label, vision and service
# description (STY-135 D4). Plain aliases, which the OpenAPI document inlines.
TitleValue = Annotated[str, REQUEST_TEXT, Field(min_length=1, max_length=ROADMAP_TITLE_MAX_LENGTH)]
TitleBase = Annotated[str, _STORED_TEXT, Field(min_length=1, max_length=ROADMAP_TITLE_MAX_LENGTH)]
LabelValue = Annotated[
    str, REQUEST_TEXT, Field(min_length=1, max_length=ROADMAP_STATUS_LABEL_MAX_LENGTH)
]
LabelBase = Annotated[
    str, _STORED_TEXT, Field(min_length=1, max_length=ROADMAP_STATUS_LABEL_MAX_LENGTH)
]
ProductLeadValue = Annotated[
    str, REQUEST_TEXT, Field(min_length=1, max_length=ROADMAP_PRODUCT_LEAD_MAX_LENGTH)
]
ProductLeadBase = Annotated[
    str, _STORED_TEXT, Field(min_length=1, max_length=ROADMAP_PRODUCT_LEAD_MAX_LENGTH)
]
OutcomeValue = Annotated[
    str, REQUEST_TEXT, Field(min_length=1, max_length=ROADMAP_VISION_MAX_LENGTH)
]
OutcomeBase = Annotated[
    str, _STORED_TEXT, Field(min_length=1, max_length=ROADMAP_VISION_MAX_LENGTH)
]
DescriptionValue = Annotated[
    str, REQUEST_TEXT, Field(min_length=1, max_length=ROADMAP_SERVICE_DESCRIPTION_MAX_LENGTH)
]
DescriptionBase = Annotated[
    str, _STORED_TEXT, Field(min_length=1, max_length=ROADMAP_SERVICE_DESCRIPTION_MAX_LENGTH)
]

DetailsValue = Annotated[
    str,
    REQUEST_TEXT,
    Field(min_length=1, max_length=ROADMAP_ITEM_DETAILS_MAX_LENGTH),
    AfterValidator(_canonicalised_details),
]
DetailsBase = Annotated[
    str,
    _STORED_TEXT,
    Field(min_length=1, max_length=ROADMAP_ITEM_DETAILS_MAX_LENGTH),
    AfterValidator(_canonical_details),
]
LastUpdatedValue = Annotated[date, AfterValidator(_not_after_latest_today)]
IdSet = Annotated[list[UUID], Field(max_length=SCRATCH_MAX_LINKS), _UNIQUE_IDS]
ItemIds = Annotated[list[UUID], Field(max_length=SCRATCH_MAX_ITEMS), _UNIQUE_IDS]


class TitleChange(ApiRequestModel):
    """A roadmap's or an item's English title, edited from `base`."""

    base: TitleBase
    value: TitleValue


class LabelChange(ApiRequestModel):
    """A roadmap's English status label or an item's phase; `null` is none."""

    base: LabelBase | None
    value: LabelValue | None


class ProductLeadChange(ApiRequestModel):
    base: ProductLeadBase | None
    value: ProductLeadValue | None


class OutcomeChange(ApiRequestModel):
    """A roadmap's English vision or an item's expected outcome; `null` is none."""

    base: OutcomeBase | None
    value: OutcomeValue | None


class DescriptionChange(ApiRequestModel):
    """A roadmap's English service description or an item's description; `null` is none."""

    base: DescriptionBase | None
    value: DescriptionValue | None


class DetailsChange(ApiRequestModel):
    """An item's English details, canonical hyphen-per-level text; `null` is none."""

    base: DetailsBase | None
    value: DetailsValue | None


class ChoiceChange(ApiRequestModel):
    """A roadmap's family or category, by id; `null` is none."""

    base: UUID | None
    value: UUID | None


class LastUpdatedChange(ApiRequestModel):
    """A roadmap's `Last updated` date; `overwrite` marks it updated whatever it now is."""

    base: date | None
    value: LastUpdatedValue | None
    overwrite: bool = False


class PlacementChange(ApiRequestModel):
    base: Placement
    value: Placement


class IdSetChange(ApiRequestModel):
    """An item's tags or organisations, by id, an unordered set (D3)."""

    base: IdSet
    value: IdSet


class RoadmapFieldChanges(ApiRequestModel):
    """The roadmap's edited fields; a field left out is not edited."""

    title: TitleChange | None = None
    status_label: LabelChange | None = None
    product_lead: ProductLeadChange | None = None
    vision: OutcomeChange | None = None
    service_description: DescriptionChange | None = None
    family_id: ChoiceChange | None = None
    category_id: ChoiceChange | None = None
    last_updated: LastUpdatedChange | None = None


class ItemFieldChanges(ApiRequestModel):
    """An item's edited fields; a field left out is not edited."""

    title: TitleChange | None = None
    description: DescriptionChange | None = None
    expected_outcome: OutcomeChange | None = None
    phase: LabelChange | None = None
    placement: PlacementChange | None = None
    details: DetailsChange | None = None
    tag_ids: IdSetChange | None = None
    organisation_ids: IdSetChange | None = None


class ItemChange(ApiRequestModel):
    item_id: UUID
    fields: ItemFieldChanges


class NewScratchItem(ApiRequestModel):
    """An item the caller added, its id made by the editor so a retried save names it again."""

    id: UUID7
    title: TitleValue
    placement: Placement
    description: DescriptionValue | None = None
    expected_outcome: OutcomeValue | None = None
    phase: LabelValue | None = None
    details: DetailsValue | None = None
    tag_ids: IdSet = Field(default_factory=list)
    organisation_ids: IdSet = Field(default_factory=list)


class PlacementOrder(ApiRequestModel):
    """A placement's items reordered: as loaded (`base`) and as the caller left them."""

    placement: Placement
    base: ItemIds
    items: ItemIds


class BaselineTitle(ApiRequestModel):
    en: TitleBase
    cy: TitleBase | None = None


class BaselineLabel(ApiRequestModel):
    en: LabelBase
    cy: LabelBase | None = None


class BaselineOutcome(ApiRequestModel):
    en: OutcomeBase
    cy: OutcomeBase | None = None


class BaselineDescription(ApiRequestModel):
    en: DescriptionBase
    cy: DescriptionBase | None = None


class BaselineDetails(ApiRequestModel):
    en: DetailsBase
    cy: DetailsBase | None = None


class ItemBaseline(ApiRequestModel):
    """A removed item as the caller loaded it, English and Welsh (ADR-012 _STY-070_)."""

    placement: Placement
    title: BaselineTitle
    description: BaselineDescription | None = None
    expected_outcome: BaselineOutcome | None = None
    phase: BaselineLabel | None = None
    details: BaselineDetails | None = None
    tag_ids: IdSet = Field(default_factory=list)
    organisation_ids: IdSet = Field(default_factory=list)


class ItemRemoval(ApiRequestModel):
    item_id: UUID
    baseline: ItemBaseline


def jsonb_text_bytes(value: dict[str, Any]) -> int:
    """How many bytes `value::jsonb::text` spells, as PostgreSQL writes it.

    `jsonb` output puts a space after each `:` and `,`, and escapes what JSON must and
    nothing else, as `json.dumps` does without `ensure_ascii`; reordering its keys changes
    no length.
    """
    return len(json.dumps(value, ensure_ascii=False, separators=(", ", ": ")).encode())


class RoadmapScratchPayload(ApiRequestModel):
    """A person's pending edits to one roadmap, as a scratch keeps them."""

    roadmap: RoadmapFieldChanges = Field(default_factory=RoadmapFieldChanges)
    items: Annotated[
        list[ItemChange],
        Field(max_length=SCRATCH_MAX_ITEMS),
        _unique(lambda change: change.item_id, "duplicate_id"),
    ] = Field(default_factory=list)
    new_items: Annotated[
        list[NewScratchItem],
        Field(max_length=SCRATCH_MAX_ITEMS),
        _unique(lambda item: item.id, "duplicate_id"),
    ] = Field(default_factory=list)
    orders: Annotated[
        list[PlacementOrder],
        Field(max_length=SCRATCH_MAX_ORDERS),
        _unique(lambda order: order.placement, "duplicate_placement"),
    ] = Field(default_factory=list)
    removals: Annotated[
        list[ItemRemoval],
        Field(max_length=SCRATCH_MAX_ITEMS),
        _unique(lambda removal: removal.item_id, "duplicate_id"),
    ] = Field(default_factory=list)

    def stored_payload(self) -> dict[str, Any]:
        """The edits as the scratch stores them: JSON, camelCase, every key written out."""
        return self.model_dump(mode="json", include=set(RoadmapScratchPayload.model_fields))

    @model_validator(mode="after")
    def _fits_the_scratch(self) -> RoadmapScratchPayload:
        """Refuses edits whose stored form the scratch's byte bound would refuse (STY-143 D4)."""
        if jsonb_text_bytes(self.stored_payload()) > ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES:
            error_type = "payload_too_large"
            raise PydanticCustomError(error_type, "The scratch is too large to keep.")
        return self


class PutRoadmapScratchRequest(RoadmapScratchPayload):
    """The caller's scratch of a roadmap, and the draft revision its bases were read at."""

    base_revision: Annotated[int, Field(ge=1, le=_MAX_REVISION)]
