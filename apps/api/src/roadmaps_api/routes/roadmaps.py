"""The tenant's roadmaps: listing, adding, reading items of, publishing and editing one.

The list (STY-116 S4), adding one (STY-128), their items (STY-137, STY-318), publishing or
unpublishing one (STY-141), keeping the caller's scratch of one (STY-153) and saving it
(STY-154), publishing it too or republishing it if published (STY-148).
"""

from collections import Counter
from collections.abc import Generator
from contextlib import contextmanager
from datetime import date, datetime
from threading import Lock
from typing import Annotated, Final, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Path, Query
from pydantic import UUID7, AfterValidator, Field, StrictBool
from pydantic_core import PydanticCustomError

from roadmaps_api.authz import (
    CurrentTenant,
    Permission,
    PolicyAPIRoute,
    tenant_member,
    tenant_permission,
)
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.models import ROADMAP_SHORT_NAME_MAX_LENGTH
from roadmaps_api.roadmap_merge import (
    ItemField,
    OrderConflict,
    RoadmapField,
    RoadmapFieldConflict,
)
from roadmaps_api.routes.lists import (
    RoadmapCategoryResponse,
    RoadmapFamilyResponse,
    RoadmapTagResponse,
    category_response,
    family_response,
    tag_response,
)
from roadmaps_api.scratch_payload import (
    PutRoadmapScratchRequest,
    RoadmapScratchPayloadResponse,
    scratch_payload_response,
)
from roadmaps_api.services.lists import RoadmapTag
from roadmaps_api.services.roadmap_save import (
    ConflictValue,
    PublishMode,
    RoadmapSaveConflictError,
    RoadmapSaveSvc,
    SaveConflicts,
    SaveItemConflict,
    SaveRemovalConflict,
    ScratchVersionConflictError,
)
from roadmaps_api.services.roadmap_scratches import RoadmapScratchesSvc
from roadmaps_api.services.roadmaps import (
    ChoiceField,
    ChoicesNotListedError,
    NewRoadmap,
    RoadmapItemEntry,
    RoadmapsSvc,
    RoadmapSummary,
    UnlistedChoices,
    UnlistedItemChoices,
)
from roadmaps_api.short_name import check_short_name
from roadmaps_api.wire import (
    ApiRequestModel,
    ApiResponseModel,
    ChangeSetNote,
    IdempotencyKey,
    LocalisedTextRequest,
    LocalisedTextResponse,
    ProductLeadValue,
    localised,
    localised_text,
    optional_localised,
)

router = APIRouter(route_class=PolicyAPIRoute)


class LatestSnapshotResponse(ApiResponseModel):
    """The roadmap's latest saved snapshot (STY-222, STY-184 D2)."""

    id: UUID
    revision: int


class RoadmapPublicationResponse(ApiResponseModel):
    """The roadmap's active publication, pinning one saved snapshot (STY-222, STY-184 D2)."""

    snapshot_id: UUID
    revision: int
    published_at: datetime


class RoadmapResponse(ApiResponseModel):
    """A roadmap in a list; it has no colour of its own, its family's is used (D3).

    `latestSnapshot`, `publication` and `hasUnpublishedChanges` distinguish the shared
    draft from what is currently published by snapshot identity rather than
    `roadmaps.revision` (STY-222, STY-184 D2-D3). `canEdit` and `canPublish` say what
    the caller may do to it, for the editor's controls; every write route checks for
    itself (ADR-019, STY-137 S1). `hasScratch` says whether the caller holds their own
    private scratch of it, gated by `canEdit` (STY-183 S5, D7).
    """

    id: UUID
    slug: str
    short_name: str
    title: LocalisedTextResponse
    latest_snapshot: LatestSnapshotResponse
    publication: RoadmapPublicationResponse | None
    has_unpublished_changes: bool
    family: RoadmapFamilyResponse | None
    category: RoadmapCategoryResponse | None
    status_label: LocalisedTextResponse | None
    product_lead: str | None
    last_updated: date | None
    vision: LocalisedTextResponse | None
    service_description: LocalisedTextResponse | None
    revision: int
    can_edit: bool
    can_publish: bool
    has_scratch: bool


class RoadmapsResponse(ApiResponseModel):
    roadmaps: list[RoadmapResponse]


class RoadmapItemResponse(ApiResponseModel):
    """An item on a roadmap, with every tag and organisation linked to it, retired or not.

    Its details are canonical hyphen-per-level text, an outline per language (ADR-015
    _STY-135 to STY-138 amendments_); its tags are by English name, its organisations by id.
    """

    id: UUID
    placement: str
    position: int
    title: LocalisedTextResponse
    description: LocalisedTextResponse | None
    expected_outcome: LocalisedTextResponse | None
    phase: LocalisedTextResponse | None
    details: LocalisedTextResponse | None
    tags: list[RoadmapTagResponse]
    organisation_ids: list[UUID]


class RoadmapItemsResponse(ApiResponseModel):
    """A roadmap's items in page order, at the revision they were read at (STY-137 S2)."""

    revision: int
    items: list[RoadmapItemResponse]


class RoadmapWithItemsResponse(RoadmapItemsResponse):
    """A roadmap's id, beside what its own items read answers (STY-318 S1, S8)."""

    id: UUID


class TenantItemsResponse(ApiResponseModel):
    """Every active roadmap's items, those with none included (STY-318)."""

    roadmaps: list[RoadmapWithItemsResponse]


class RoadmapScratchResponse(ApiResponseModel):
    """The scratch as written: its new version, fresh on every write, which a save names."""

    version: UUID
    updated_at: datetime


class StoredRoadmapScratchResponse(ApiResponseModel):
    """The caller's stored scratch and the tenant tags its payload references (STY-183 D2, D8)."""

    version: UUID
    base_revision: int
    updated_at: datetime
    payload: RoadmapScratchPayloadResponse
    tags: list[RoadmapTagResponse]


class GetRoadmapScratchResponse(ApiResponseModel):
    """`GET …/scratch`'s envelope: `null` when the caller holds no scratch (STY-183 D2)."""

    scratch: StoredRoadmapScratchResponse | None


class DeleteRoadmapScratchQuery(ApiRequestModel):
    """Optional version guard for discarding a scratch (STY-220 S3, STY-183 D5)."""

    expected_version: UUID | None = None


class RoadmapScratchDeletedResponse(ApiResponseModel):
    """A scratch discarded, or already absent (STY-220 S3, STY-183 D5)."""

    status: Literal["ok"]


class PublishRoadmapRequest(ApiRequestModel):
    """The saved snapshot to publish, its publication precondition and an optional note (STY-185).

    `expectedPublishedSnapshotId` is required: `null` expects the roadmap to be
    unpublished, and a UUID expects the active publication to pin that snapshot; a
    mismatch answers `409 roadmap.publication_conflict` unless the active publication
    already pins `snapshotId` (convergent no-op; D3, D8). `note` is optional and stored
    on the `'publish'` change set when it commits, or dropped on a no-op (D4).
    """

    snapshot_id: UUID
    expected_published_snapshot_id: UUID | None
    note: ChangeSetNote | None = None


class UnpublishRoadmapRequest(ApiRequestModel):
    """Optional note when ending the roadmap's active publication (STY-185 D4).

    Requires a JSON body (`{}` for no note); `note` is stored on the `'unpublish'` change
    set when it commits, or dropped when the roadmap is already unpublished.
    """

    note: ChangeSetNote | None = None


class SaveRoadmapRequest(ApiRequestModel):
    """The scratch to save, named by the version its last write answered (STY-147 D4).

    `republishIfPublished` also republishes the roadmap if it is published once the save
    holds its lock, so a co-lead's unpublish is never undone (STY-148 D1). `note` is an
    optional explanation stored on the committed change set (STY-224).
    """

    scratch_version: UUID
    republish_if_published: StrictBool = False
    note: ChangeSetNote | None = None


class SaveAndPublishRoadmapRequest(ApiRequestModel):
    """The scratch to save before publishing, named as a save names it (STY-148 D3).

    `note` is an optional explanation stored on the committed change set (STY-224).
    """

    scratch_version: UUID
    note: ChangeSetNote | None = None


def _short_name(typed: str) -> str:
    """The short name trimmed and joined, refused by its first problem (STY-128 S4)."""
    checked = check_short_name(typed)
    if checked.problem is not None:
        error_type = f"short_name_{checked.problem.replace('-', '_')}"
        raise PydanticCustomError(error_type, "The short name is not valid.")
    return checked.short_name


class CreateRoadmapRequest(ApiRequestModel):
    """A new roadmap: its slug is derived from its short name here, never sent (D3)."""

    # The editor makes the id, so a retry whose answer was lost names the same roadmap.
    id: UUID7
    # The bound repeats the check's for the OpenAPI document, in code points.
    short_name: Annotated[
        str, AfterValidator(_short_name), Field(max_length=ROADMAP_SHORT_NAME_MAX_LENGTH)
    ]
    title: LocalisedTextRequest
    family_id: UUID | None = None
    category_id: UUID | None = None
    product_lead: ProductLeadValue | None = None


def _roadmap(roadmap: RoadmapSummary) -> RoadmapResponse:
    return RoadmapResponse(
        id=roadmap.id,
        slug=roadmap.slug,
        short_name=roadmap.short_name,
        title=localised(roadmap.title),
        latest_snapshot=LatestSnapshotResponse(
            id=roadmap.latest_snapshot.id,
            revision=roadmap.latest_snapshot.revision,
        ),
        publication=(
            None
            if roadmap.publication is None
            else RoadmapPublicationResponse(
                snapshot_id=roadmap.publication.snapshot_id,
                revision=roadmap.publication.revision,
                published_at=roadmap.publication.published_at,
            )
        ),
        has_unpublished_changes=roadmap.has_unpublished_changes,
        family=None if roadmap.family is None else family_response(roadmap.family),
        category=None if roadmap.category is None else category_response(roadmap.category),
        status_label=optional_localised(roadmap.status_label),
        product_lead=roadmap.product_lead,
        last_updated=roadmap.last_updated,
        vision=optional_localised(roadmap.vision),
        service_description=optional_localised(roadmap.service_description),
        revision=roadmap.revision,
        can_edit=roadmap.can_edit,
        can_publish=roadmap.can_publish,
        has_scratch=roadmap.has_scratch,
    )


def _item(item: RoadmapItemEntry) -> RoadmapItemResponse:
    return RoadmapItemResponse(
        id=item.id,
        placement=item.placement,
        position=item.position,
        title=localised(item.title),
        description=optional_localised(item.description),
        expected_outcome=optional_localised(item.expected_outcome),
        phase=optional_localised(item.phase),
        details=optional_localised(item.details),
        tags=[tag_response(tag) for tag in item.tags],
        organisation_ids=list(item.organisation_ids),
    )


@router.get("/roadmaps", dependencies=[tenant_member()])
def list_roadmaps(tenant: CurrentTenant, roadmaps: RoadmapsSvc) -> RoadmapsResponse:
    """Returns the tenant's active roadmaps, ordered by slug."""
    return RoadmapsResponse(
        roadmaps=[_roadmap(roadmap) for roadmap in roadmaps.list_roadmaps(tenant)]
    )


@router.post(
    "/roadmaps",
    dependencies=[tenant_permission(Permission.ROADMAPS_CREATE)],
    status_code=201,
)
def create_roadmap(
    tenant: CurrentTenant,
    roadmaps: RoadmapsSvc,
    body: CreateRoadmapRequest,
    idempotency_key: IdempotencyKey,
) -> RoadmapResponse:
    """Adds an unpublished roadmap, or answers the one an exact retry added (STY-128 S2, S3).

    A replay answers the roadmap as it is now, with `201` again and no `Location`.
    """
    try:
        created = roadmaps.create_roadmap(
            tenant,
            idempotency_key=idempotency_key,
            roadmap=NewRoadmap(
                id=body.id,
                short_name=body.short_name,
                title=localised_text(body.title),
                family_id=body.family_id,
                category_id=body.category_id,
                product_lead=body.product_lead,
            ),
        )
    except ChoicesNotListedError as refused:
        raise _choices_not_listed(refused.unlisted) from None
    return _roadmap(created)


@router.get("/roadmaps/{roadmapId}/items", dependencies=[tenant_member()])
def list_roadmap_items(
    tenant: CurrentTenant,
    roadmaps: RoadmapsSvc,
    roadmap_id: Annotated[UUID, Path(alias="roadmapId")],
) -> RoadmapItemsResponse:
    """Returns the roadmap's revision and its items, by placement in page order, then position.

    A retired roadmap answers `404`, as an unknown one does, to all but who may edit it.
    """
    read = roadmaps.list_roadmap_items(tenant, roadmap_id)
    return RoadmapItemsResponse(revision=read.revision, items=[_item(item) for item in read.items])


# How many answers holding a whole organisation the process builds at once. Each takes
# memory and processor time from every other request, after its database connection is back
# in the pool; the rest wait, holding neither a connection nor a thread. One handed to the
# server but not yet read by a slow caller is outside the limit.
MAX_TENANT_ITEMS_READS: Final = 4
# How many may be building or waiting before the next is refused: a caller who gives up
# waiting leaves a read that is still built, so an endless queue would feed itself.
MAX_TENANT_ITEMS_HELD: Final = 20

# How many of them one person may hold, so that no one member, nor a fault in their browser,
# can keep everyone else from reading.
MAX_TENANT_ITEMS_HELD_EACH: Final = 3

_tenant_items_held: Final[Counter[UUID]] = Counter()
_tenant_items_held_lock: Final = Lock()


def _tenant_items_place(tenant: CurrentTenant) -> Generator[None]:
    """Holds a place, building or waiting, or refuses as when no database connection is free."""
    person_id = tenant.person_id
    with _tenant_items_held_lock:
        if (
            _tenant_items_held[person_id] >= MAX_TENANT_ITEMS_HELD_EACH
            or _tenant_items_held.total() >= MAX_TENANT_ITEMS_HELD
        ):
            raise ApiError(ErrorCode.SERVICE_UNAVAILABLE)
        _tenant_items_held[person_id] += 1
    try:
        yield
    finally:
        with _tenant_items_held_lock:
            _tenant_items_held[person_id] -= 1
            if not _tenant_items_held[person_id]:
                del _tenant_items_held[person_id]


def _tenant_items_turn() -> Generator[None]:
    """Holds one of the turns until the answer is built and handed to the server."""
    yield


# The one answer the API compresses (`EndpointGZip`). Before it shows some members what it
# hides from others, or holds a token, read ADR-020 _STY-318 amendments_.
@router.get(
    "/items",
    dependencies=[
        tenant_member(),
        Depends(_tenant_items_place),
        Depends(_tenant_items_turn, max_concurrency=MAX_TENANT_ITEMS_READS),
    ],
)
def list_tenant_items(tenant: CurrentTenant, roadmaps: RoadmapsSvc) -> TenantItemsResponse:
    """Returns every active roadmap's revision and items, by slug, then as on its page.

    Every member gets the same answer, without private edits or retired roadmaps, compressed
    for a caller that accepts gzip.
    """
    return TenantItemsResponse(
        roadmaps=[
            RoadmapWithItemsResponse(
                id=roadmap_id, revision=read.revision, items=[_item(item) for item in read.items]
            )
            for roadmap_id, read in roadmaps.list_tenant_items(tenant).items()
        ]
    )


@router.post(
    "/roadmaps/{roadmapId}/publish",
    dependencies=[tenant_permission(Permission.ROADMAPS_PUBLISH)],
)
def publish_roadmap(
    tenant: CurrentTenant,
    roadmaps: RoadmapsSvc,
    roadmap_id: Annotated[UUID, Path(alias="roadmapId")],
    body: PublishRoadmapRequest,
    idempotency_key: IdempotencyKey,
) -> RoadmapResponse:
    """Pins a chosen valid v2 snapshot of the roadmap, ending an older publication (STY-185).

    Requires a JSON body naming `snapshotId`, `expectedPublishedSnapshotId` (`null` when
    expecting unpublished) and an optional `note`. A roadmap already publishing `snapshotId`
    is answered as it is with nothing written and `note` dropped; a precondition mismatch
    answers `409 roadmap.publication_conflict`; an unreadable or pre-v2 snapshot answers
    `409 roadmap.snapshot_unreadable`. An exact retry answers the roadmap as it is now. A
    retired, unknown or foreign roadmap or snapshot answers `404`, and a roadmap the caller
    may not edit `403`.
    """
    return _roadmap(
        roadmaps.publish_roadmap(
            tenant,
            idempotency_key=idempotency_key,
            roadmap_id=roadmap_id,
            snapshot_id=body.snapshot_id,
            expected_published_snapshot_id=body.expected_published_snapshot_id,
            note=body.note,
        )
    )


@router.post(
    "/roadmaps/{roadmapId}/unpublish",
    dependencies=[tenant_permission(Permission.ROADMAPS_PUBLISH)],
)
def unpublish_roadmap(
    tenant: CurrentTenant,
    roadmaps: RoadmapsSvc,
    roadmap_id: Annotated[UUID, Path(alias="roadmapId")],
    body: UnpublishRoadmapRequest,
    idempotency_key: IdempotencyKey,
) -> RoadmapResponse:
    """Ends the roadmap's active publication (STY-141 S2, STY-185 D4).

    Requires a JSON body (`{}` for no note). A roadmap already unpublished is answered as it
    is, with nothing written and `note` dropped; an exact retry answers the roadmap as it is
    now. A retired or unknown roadmap answers `404`, and one the caller may not edit `403`.
    """
    return _roadmap(
        roadmaps.unpublish_roadmap(
            tenant,
            idempotency_key=idempotency_key,
            roadmap_id=roadmap_id,
            note=body.note,
        )
    )


@router.get("/roadmaps/{roadmapId}/scratch", dependencies=[tenant_member()])
def get_roadmap_scratch(
    tenant: CurrentTenant,
    scratches: RoadmapScratchesSvc,
    roadmap_id: Annotated[UUID, Path(alias="roadmapId")],
) -> GetRoadmapScratchResponse:
    """Returns the caller's own scratch of the roadmap, or `null` when absent (STY-221 S1).

    Runs in one read-only snapshot (`REPEATABLE READ READ ONLY`, taking no row locks) and
    resolves active and retired tenant tags referenced by the payload, excluding `newTags`
    IDs (STY-183 D2, D8). An unreadable stored row answers `409 scratch.unreadable` (D3).
    A retired or unknown roadmap answers `404`, and one the caller may not edit `403`.
    """
    read = scratches.get_scratch(tenant, roadmap_id)
    if read is None:
        return GetRoadmapScratchResponse(scratch=None)
    return GetRoadmapScratchResponse(
        scratch=StoredRoadmapScratchResponse(
            version=read.version,
            base_revision=read.base_revision,
            updated_at=read.updated_at,
            payload=scratch_payload_response(read.payload),
            tags=[tag_response(tag) for tag in read.tags],
        )
    )


@router.put("/roadmaps/{roadmapId}/scratch", dependencies=[tenant_member()])
def put_roadmap_scratch(
    tenant: CurrentTenant,
    scratches: RoadmapScratchesSvc,
    roadmap_id: Annotated[UUID, Path(alias="roadmapId")],
    body: PutRoadmapScratchRequest,
) -> RoadmapScratchResponse:
    """Keeps the caller's pending edits when the version guard matches (STY-153, STY-220 S2).

    Opens no change set and takes no `Idempotency-Key`. `expectedVersion` is required:
    `null` creates only when no scratch exists, a UUID updates only when the stored
    scratch holds that version, and any mismatch answers `409 scratch.version_conflict`
    without overwriting (STY-183 D4). Each accepted write answers a fresh `uuidv7()`
    `version`. A retired or unknown roadmap answers `404`, and one the caller may not edit
    `403`.
    """
    written = scratches.put_scratch(
        tenant,
        roadmap_id,
        expected_version=body.expected_version,
        base_revision=body.base_revision,
        scratch=body,
    )
    return RoadmapScratchResponse(version=written.version, updated_at=written.updated_at)


@router.delete("/roadmaps/{roadmapId}/scratch", dependencies=[tenant_member()])
def delete_roadmap_scratch(
    tenant: CurrentTenant,
    scratches: RoadmapScratchesSvc,
    roadmap_id: Annotated[UUID, Path(alias="roadmapId")],
    query: Annotated[DeleteRoadmapScratchQuery, Query()],
) -> RoadmapScratchDeletedResponse:
    """Discards the caller's own scratch of the roadmap (STY-220 S3, STY-183 D5).

    Opens no change set and takes no `Idempotency-Key`. Without `expectedVersion`, any
    scratch is deleted unconditionally and absence converges `200`. With
    `expectedVersion`, a matching scratch is deleted, absence converges `200`, and a
    mismatched version answers `409 scratch.version_conflict` without deleting. A retired
    or unknown roadmap answers `404`, and one the caller may not edit `403`.
    """
    scratches.delete_scratch(tenant, roadmap_id, expected_version=query.expected_version)
    return RoadmapScratchDeletedResponse(status="ok")


# A conflicting field's value now, as the draft holds it: English text or a placement, a
# family's or category's id, a date, an item's tags or its organisations' ids, or none.
type ConflictCurrent = str | UUID | date | list[RoadmapTagResponse | UUID] | None


class RoadmapFieldConflictParams(ApiResponseModel):
    field: RoadmapField
    current: ConflictCurrent


class ItemFieldConflictParams(ApiResponseModel):
    item_id: UUID
    field: ItemField
    current: ConflictCurrent


class OrderConflictItemParams(ApiResponseModel):
    item_id: UUID
    title: LocalisedTextResponse


class OrderConflictParams(ApiResponseModel):
    placement: str
    current: list[OrderConflictItemParams]


class RemovalConflictParams(ApiResponseModel):
    item_id: UUID
    current: RoadmapItemResponse


class RoadmapConflictParams(ApiResponseModel):
    """`roadmap.conflict`'s params: the draft's values alone, never the scratch's (STY-147 D4)."""

    roadmap_conflicts: list[RoadmapFieldConflictParams]
    item_conflicts: list[ItemFieldConflictParams]
    order_conflicts: list[OrderConflictParams]
    removal_conflicts: list[RemovalConflictParams]
    missing_item_ids: list[UUID]


# Shared with `create_roadmap`: a new roadmap's refusal takes the same shape, with no items.
class UnlistedItemChoicesParams(ApiResponseModel):
    item_id: UUID
    tag_ids: list[UUID]
    organisation_ids: list[UUID]


class ChoiceNotListedParams(ApiResponseModel):
    """`roadmap.choice_not_listed`'s params, alike from a new roadmap and a save (STY-147 D4)."""

    fields: list[ChoiceField]
    items: list[UnlistedItemChoicesParams]


def _conflict_current(current: ConflictValue) -> ConflictCurrent:
    """Tags as entries, organisations as ids; any other value as it is."""
    if isinstance(current, tuple | frozenset):
        return [
            tag_response(entry) if isinstance(entry, RoadmapTag) else entry for entry in current
        ]
    return current


def _roadmap_conflict(conflict: RoadmapFieldConflict) -> RoadmapFieldConflictParams:
    return RoadmapFieldConflictParams(
        field=conflict.field, current=_conflict_current(conflict.current)
    )


def _item_conflict(conflict: SaveItemConflict) -> ItemFieldConflictParams:
    return ItemFieldConflictParams(
        item_id=conflict.item_id, field=conflict.field, current=_conflict_current(conflict.current)
    )


def _order_conflict(conflict: OrderConflict) -> OrderConflictParams:
    return OrderConflictParams(
        placement=conflict.placement,
        current=[
            OrderConflictItemParams(item_id=item.item_id, title=localised(item.title))
            for item in conflict.current
        ],
    )


def _removal_conflict(conflict: SaveRemovalConflict) -> RemovalConflictParams:
    return RemovalConflictParams(item_id=conflict.item_id, current=_item(conflict.current))


def _conflict_params(conflicts: SaveConflicts) -> RoadmapConflictParams:
    return RoadmapConflictParams(
        roadmap_conflicts=[_roadmap_conflict(c) for c in conflicts.roadmap_conflicts],
        item_conflicts=[_item_conflict(c) for c in conflicts.item_conflicts],
        order_conflicts=[_order_conflict(c) for c in conflicts.order_conflicts],
        removal_conflicts=[_removal_conflict(c) for c in conflicts.removal_conflicts],
        missing_item_ids=list(conflicts.missing_item_ids),
    )


def _unlisted_item(item: UnlistedItemChoices) -> UnlistedItemChoicesParams:
    return UnlistedItemChoicesParams(
        item_id=item.item_id,
        tag_ids=list(item.tag_ids),
        organisation_ids=list(item.organisation_ids),
    )


def _choices_not_listed(unlisted: UnlistedChoices) -> ApiError:
    params = ChoiceNotListedParams(
        fields=list(unlisted.fields), items=[_unlisted_item(item) for item in unlisted.items]
    )
    return ApiError(ErrorCode.ROADMAP_CHOICE_NOT_LISTED, params.model_dump(mode="json"))


@contextmanager
def _answering_save_refusals() -> Generator[None]:
    """Answers each refusal a save raises as its own `409` (STY-147 D4, STY-154 S1).

    `roadmap.conflict` carries the draft's values alone, never a submitted `base` or
    `value`; `roadmap.choice_not_listed` names only ids the scratch chose, as parsed UUIDs.
    """
    try:
        yield
    except ScratchVersionConflictError:
        raise ApiError(ErrorCode.SCRATCH_VERSION_CONFLICT) from None
    except RoadmapSaveConflictError as refused:
        params = _conflict_params(refused.conflicts).model_dump(mode="json")
        raise ApiError(ErrorCode.ROADMAP_CONFLICT, params) from None
    except ChoicesNotListedError as refused:
        raise _choices_not_listed(refused.unlisted) from None


@router.post("/roadmaps/{roadmapId}/save", dependencies=[tenant_member()])
def save_roadmap(
    tenant: CurrentTenant,
    saves: RoadmapSaveSvc,
    roadmap_id: Annotated[UUID, Path(alias="roadmapId")],
    body: SaveRoadmapRequest,
    idempotency_key: IdempotencyKey,
) -> RoadmapResponse:
    """Saves the caller's scratch into the roadmap's draft, whole or not at all (STY-154 S1).

    Answers the roadmap saved, the same on an exact retry, whose save deleted the scratch,
    and as it is when the draft held every edit already. A scratch missing or not at
    `scratchVersion` answers `409 scratch.version_conflict`; an unreadable stored scratch
    answers `409 scratch.unreadable` (STY-183 D3); edits in conflict with the
    draft `409 roadmap.conflict`, with its values; an entry newly chosen but not listed
    `409 roadmap.choice_not_listed`; and a new item's id held elsewhere, in any tenant,
    `409 request.idempotency_conflict`. A retired or unknown roadmap answers `404`, and one
    the caller may not edit `403`.

    With `republishIfPublished`, a roadmap published when the save holds its lock is
    republished in the same transaction, and one a caller may not publish answers `403`,
    nothing saved (STY-148 S1); an unreadable or pre-v2 snapshot to publish answers
    `409 roadmap.snapshot_unreadable`, rolling back the whole save (STY-185 D5). An
    optional `note` is stored with the save, or with the publication when only publication
    happens, and dropped when nothing changes (STY-224).
    """
    publish = PublishMode.IF_PUBLISHED if body.republish_if_published else PublishMode.NONE
    with _answering_save_refusals():
        saved = saves.save_roadmap(
            tenant,
            idempotency_key=idempotency_key,
            roadmap_id=roadmap_id,
            scratch_version=body.scratch_version,
            publish=publish,
            note=body.note,
        )
    return _roadmap(saved)


@router.post(
    "/roadmaps/{roadmapId}/save-and-publish",
    dependencies=[tenant_permission(Permission.ROADMAPS_PUBLISH)],
)
def save_and_publish_roadmap(
    tenant: CurrentTenant,
    saves: RoadmapSaveSvc,
    roadmap_id: Annotated[UUID, Path(alias="roadmapId")],
    body: SaveAndPublishRoadmapRequest,
    idempotency_key: IdempotencyKey,
) -> RoadmapResponse:
    """Saves the caller's scratch and publishes the roadmap, in one transaction (STY-148 S1).

    Answers as `POST …/save` does, and refuses as it does, nothing saved or published; the
    roadmap is published at its latest snapshot whether or not the save changed it,
    refusing an unreadable or pre-v2 snapshot with `409 roadmap.snapshot_unreadable` and
    rolling back the whole transaction (STY-185 D5). An optional `note` follows the same
    ownership and idempotency rules as `POST …/save` (STY-224).
    """
    with _answering_save_refusals():
        saved = saves.save_roadmap(
            tenant,
            idempotency_key=idempotency_key,
            roadmap_id=roadmap_id,
            scratch_version=body.scratch_version,
            publish=PublishMode.ALWAYS,
            note=body.note,
        )
    return _roadmap(saved)
