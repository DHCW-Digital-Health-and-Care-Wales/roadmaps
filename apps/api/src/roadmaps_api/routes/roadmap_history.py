"""The saves that changed a roadmap's item or its product details: who, when, why and what."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Path, Query
from pydantic import Field

from roadmaps_api.authz import CurrentTenant, PolicyAPIRoute, tenant_member
from roadmaps_api.item_placements import RoadmapItemPlacement
from roadmaps_api.routes.lists import (
    RoadmapCategoryResponse,
    RoadmapFamilyResponse,
    RoadmapOrganisationResponse,
    RoadmapTagResponse,
    category_response,
    family_response,
    organisation_response,
    tag_response,
)
from roadmaps_api.routes.roadmap_snapshots import (
    DEFAULT_SNAPSHOT_LIST_LIMIT,
    MAX_SNAPSHOT_LIST_LIMIT,
    RoadmapSnapshotResponse,
    SnapshotRoadmapItemResponse,
    snapshot_item_response,
    snapshot_response,
)
from roadmaps_api.services.lists import RoadmapCategory, RoadmapFamily
from roadmaps_api.services.roadmap_history import (
    ItemAdded,
    ItemChange,
    ItemEdited,
    ItemRemoved,
    ItemTextField,
    ProductDetails,
    ProductDetailsChange,
    ProductDetailsCreated,
    ProductDetailsEdited,
    ProductTextField,
    RoadmapHistorySvc,
    TextLanguage,
)
from roadmaps_api.wire import (
    MAX_REVISION,
    ApiRequestModel,
    ApiResponseModel,
    LocalisedTextResponse,
    localised,
    optional_localised,
)

router = APIRouter(route_class=PolicyAPIRoute)


class ListHistoryQuery(ApiRequestModel):
    """Query contract for a history: `beforeRevision` is the last page's `nextBeforeRevision`."""

    limit: int = Field(default=DEFAULT_SNAPSHOT_LIST_LIMIT, ge=1, le=MAX_SNAPSHOT_LIST_LIMIT)
    before_revision: int | None = Field(default=None, ge=1, le=MAX_REVISION)


class ItemTextChangeResponse(ApiResponseModel):
    """One language of a text, before and after the save; `null` where it had none.

    `hadWelsh` is whether the text had Welsh before or after the save.
    """

    field: ItemTextField
    language: TextLanguage
    before: str | None
    after: str | None
    had_welsh: bool


class ItemPlacementChangeResponse(ApiResponseModel):
    before: RoadmapItemPlacement
    after: RoadmapItemPlacement


class ItemTagsChangeResponse(ApiResponseModel):
    added: list[RoadmapTagResponse]
    removed: list[RoadmapTagResponse]


class ItemOrganisationsChangeResponse(ApiResponseModel):
    added: list[RoadmapOrganisationResponse]
    removed: list[RoadmapOrganisationResponse]


class ItemAddedResponse(ApiResponseModel):
    """The item as the save that added it left it."""

    kind: Literal["added"]
    item: SnapshotRoadmapItemResponse


class ItemRemovedResponse(ApiResponseModel):
    """The item as it was just before the save that removed it."""

    kind: Literal["removed"]
    item: SnapshotRoadmapItemResponse


class ItemEditedResponse(ApiResponseModel):
    """What a save changed on an item it kept: at least one of these."""

    kind: Literal["edited"]
    texts: list[ItemTextChangeResponse]
    placement: ItemPlacementChangeResponse | None
    tags: ItemTagsChangeResponse
    organisations: ItemOrganisationsChangeResponse


class ItemSaveResponse(ApiResponseModel):
    """A save that changed the item: its saved version, as `GET …/snapshots` has it, and how."""

    snapshot: RoadmapSnapshotResponse
    change: Annotated[
        ItemAddedResponse | ItemRemovedResponse | ItemEditedResponse, Field(discriminator="kind")
    ]


class ItemHistoryResponse(ApiResponseModel):
    """The saves that changed an item, newest first, a page at a time."""

    saves: list[ItemSaveResponse]
    next_before_revision: int | None


class ProductDetailsResponse(ApiResponseModel):
    """What a comparison counts as product details: never **Last updated** or the short name."""

    title: LocalisedTextResponse
    family: RoadmapFamilyResponse | None
    category: RoadmapCategoryResponse | None
    status_label: LocalisedTextResponse | None
    product_lead: str | None
    vision: LocalisedTextResponse | None
    service_description: LocalisedTextResponse | None


class ProductTextChangeResponse(ApiResponseModel):
    """One language of a text, before and after the save; `null` where it had none.

    `hadWelsh` is whether the text had Welsh before or after the save.
    """

    field: ProductTextField
    language: TextLanguage
    before: str | None
    after: str | None
    had_welsh: bool


class FamilyChangeResponse(ApiResponseModel):
    before: RoadmapFamilyResponse | None
    after: RoadmapFamilyResponse | None


class CategoryChangeResponse(ApiResponseModel):
    before: RoadmapCategoryResponse | None
    after: RoadmapCategoryResponse | None


class ProductLeadChangeResponse(ApiResponseModel):
    before: str | None
    after: str | None


class ProductDetailsCreatedResponse(ApiResponseModel):
    """The product details as the save that created the roadmap left them."""

    kind: Literal["created"]
    details: ProductDetailsResponse


class ProductDetailsEditedResponse(ApiResponseModel):
    """What a save changed on the product details: at least one of these."""

    kind: Literal["edited"]
    texts: list[ProductTextChangeResponse]
    family: FamilyChangeResponse | None
    category: CategoryChangeResponse | None
    product_lead: ProductLeadChangeResponse | None


class ProductDetailsSaveResponse(ApiResponseModel):
    """A save that changed the product details: its saved version, and how."""

    snapshot: RoadmapSnapshotResponse
    change: Annotated[
        ProductDetailsCreatedResponse | ProductDetailsEditedResponse, Field(discriminator="kind")
    ]


class ProductDetailsHistoryResponse(ApiResponseModel):
    """The saves that changed the product details, newest first, a page at a time."""

    saves: list[ProductDetailsSaveResponse]
    next_before_revision: int | None


def _item_change_response(
    change: ItemChange,
) -> ItemAddedResponse | ItemRemovedResponse | ItemEditedResponse:
    match change:
        case ItemAdded(item):
            return ItemAddedResponse(kind="added", item=snapshot_item_response(item))
        case ItemRemoved(item):
            return ItemRemovedResponse(kind="removed", item=snapshot_item_response(item))
        case ItemEdited(texts, placement, tags, organisations):
            return ItemEditedResponse(
                kind="edited",
                texts=[
                    ItemTextChangeResponse(
                        field=text.field,
                        language=text.language,
                        before=text.before,
                        after=text.after,
                        had_welsh=text.had_welsh,
                    )
                    for text in texts
                ],
                placement=None
                if placement is None
                else ItemPlacementChangeResponse(before=placement.before, after=placement.after),
                tags=ItemTagsChangeResponse(
                    added=[tag_response(tag) for tag in tags.added],
                    removed=[tag_response(tag) for tag in tags.removed],
                ),
                organisations=ItemOrganisationsChangeResponse(
                    added=[organisation_response(entry) for entry in organisations.added],
                    removed=[organisation_response(entry) for entry in organisations.removed],
                ),
            )


def _family_response(family: RoadmapFamily | None) -> RoadmapFamilyResponse | None:
    return None if family is None else family_response(family)


def _category_response(category: RoadmapCategory | None) -> RoadmapCategoryResponse | None:
    return None if category is None else category_response(category)


def _product_details_response(details: ProductDetails) -> ProductDetailsResponse:
    return ProductDetailsResponse(
        title=localised(details.title),
        family=_family_response(details.family),
        category=_category_response(details.category),
        status_label=optional_localised(details.status_label),
        product_lead=details.product_lead,
        vision=optional_localised(details.vision),
        service_description=optional_localised(details.service_description),
    )


def _product_details_change_response(
    change: ProductDetailsChange,
) -> ProductDetailsCreatedResponse | ProductDetailsEditedResponse:
    match change:
        case ProductDetailsCreated(details):
            return ProductDetailsCreatedResponse(
                kind="created", details=_product_details_response(details)
            )
        case ProductDetailsEdited(texts, family, category, product_lead):
            return ProductDetailsEditedResponse(
                kind="edited",
                texts=[
                    ProductTextChangeResponse(
                        field=text.field,
                        language=text.language,
                        before=text.before,
                        after=text.after,
                        had_welsh=text.had_welsh,
                    )
                    for text in texts
                ],
                family=None
                if family is None
                else FamilyChangeResponse(
                    before=_family_response(family.before), after=_family_response(family.after)
                ),
                category=None
                if category is None
                else CategoryChangeResponse(
                    before=_category_response(category.before),
                    after=_category_response(category.after),
                ),
                product_lead=None
                if product_lead is None
                else ProductLeadChangeResponse(
                    before=product_lead.before, after=product_lead.after
                ),
            )


@router.get("/roadmaps/{roadmapId}/items/{itemId}/history", dependencies=[tenant_member()])
def list_item_history(
    tenant: CurrentTenant,
    history: RoadmapHistorySvc,
    roadmap_id: Annotated[UUID, Path(alias="roadmapId")],
    item_id: Annotated[UUID, Path(alias="itemId")],
    query: Annotated[ListHistoryQuery, Query()],
) -> ItemHistoryResponse:
    """Pages the saves that changed one item of a roadmap, newest first (STY-281).

    A save that left the item alone, or changed only its place in the order of its horizon
    or section, is not among them, and none gives that place as a change. Tags and
    organisations have today's names. An item removed since still has its history. An item
    never on the roadmap answers `404`, as does a retired roadmap to all but who may edit
    it, before the item is looked up.
    """
    page = history.list_item_saves(
        tenant, roadmap_id, item_id, limit=query.limit, before_revision=query.before_revision
    )
    return ItemHistoryResponse(
        saves=[
            ItemSaveResponse(
                snapshot=snapshot_response(save.snapshot), change=_item_change_response(save.change)
            )
            for save in page.saves
        ],
        next_before_revision=page.next_before_revision,
    )


@router.get("/roadmaps/{roadmapId}/product-details/history", dependencies=[tenant_member()])
def list_product_details_history(
    tenant: CurrentTenant,
    history: RoadmapHistorySvc,
    roadmap_id: Annotated[UUID, Path(alias="roadmapId")],
    query: Annotated[ListHistoryQuery, Query()],
) -> ProductDetailsHistoryResponse:
    """Pages the saves that changed a roadmap's product details, newest first (STY-288).

    They go back to the save that created the roadmap, which gives the details as they were
    then. **Last updated** is never given as a change, nor anything else a comparison leaves
    out, such as retiring the roadmap, and a save that changed nothing more is not among
    them. A family or category has today's name. A retired roadmap answers `404` to all but
    who may edit it, before its history is looked up.
    """
    page = history.list_product_details_saves(
        tenant, roadmap_id, limit=query.limit, before_revision=query.before_revision
    )
    return ProductDetailsHistoryResponse(
        saves=[
            ProductDetailsSaveResponse(
                snapshot=snapshot_response(save.snapshot),
                change=_product_details_change_response(save.change),
            )
            for save in page.saves
        ],
        next_before_revision=page.next_before_revision,
    )
