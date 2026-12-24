"""Adding, changing, retiring and reinstating an organisation, and its usage.

All for `lists:edit` (STY-243, STY-244). Each write takes an `Idempotency-Key` and answers
the organisation as `GET …/organisations` lists it, without the key it is given.
"""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Path
from pydantic import UUID7, Field, NonNegativeInt, StrictBool

from roadmaps_api.authz import CurrentTenant, Permission, PolicyAPIRoute, tenant_permission
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import (
    ORGANISATION_ABBREVIATION_MAX_LENGTH,
    ORGANISATION_SHORT_NAME_MAX_LENGTH,
)
from roadmaps_api.routes.lists import (
    ListEntryChangeRequest,
    ListEntryUsageResponse,
    RoadmapOrganisationResponse,
    name_change,
    organisation_response,
)
from roadmaps_api.services.list_changes import ListFieldChange
from roadmaps_api.services.organisations import (
    NewOrganisation,
    OrganisationChange,
    OrganisationsSvc,
)
from roadmaps_api.wire import (
    COLLAPSED_TEXT,
    KEEPS_UNTOUCHED_LANGUAGES,
    REQUEST_TEXT,
    STORED_TEXT,
    VISIBLE_TEXT,
    ApiRequestModel,
    IdempotencyKey,
    ListNameChange,
    ListNameRequest,
    localised_text,
)

router = APIRouter(route_class=PolicyAPIRoute)

# Each read as a list's name is, new (`wire.ListNameValue`) or as a change's base
# (`wire.LocalisedTextValue`), and bounded as its own column holds it.
_SHORT_NAME_BOUND = Field(min_length=1, max_length=ORGANISATION_SHORT_NAME_MAX_LENGTH)
_ABBREVIATION_BOUND = Field(min_length=1, max_length=ORGANISATION_ABBREVIATION_MAX_LENGTH)
ShortNameValue = Annotated[str, STORED_TEXT, COLLAPSED_TEXT, _SHORT_NAME_BOUND, VISIBLE_TEXT]
ShortNameBaseValue = Annotated[str, REQUEST_TEXT, _SHORT_NAME_BOUND]
AbbreviationValue = Annotated[str, STORED_TEXT, COLLAPSED_TEXT, _ABBREVIATION_BOUND, VISIBLE_TEXT]
AbbreviationBaseValue = Annotated[str, REQUEST_TEXT, _ABBREVIATION_BOUND]


class OrganisationShortNameRequest(ApiRequestModel):
    """An organisation's short name, read as `ListNameRequest` is: at most 100 code points."""

    en: ShortNameValue
    cy: ShortNameValue | None = None


class AbbreviationRequest(ApiRequestModel):
    """An organisation's abbreviation, read as `ListNameRequest` is: at most 32 code points."""

    en: AbbreviationValue
    cy: AbbreviationValue | None = None


class OrganisationShortNameBase(ApiRequestModel):
    """The short name the editor showed, only trimmed."""

    en: ShortNameBaseValue
    cy: ShortNameBaseValue | None = None


class AbbreviationBase(ApiRequestModel):
    """The abbreviation the editor showed, only trimmed."""

    en: AbbreviationBaseValue
    cy: AbbreviationBaseValue | None = None


class CreateOrganisationRequest(ApiRequestModel):
    """A new organisation; its abbreviation, and each field's Welsh, are optional."""

    # The editor makes the id, so a retry whose answer was lost names the same organisation.
    id: UUID7
    abbreviation: AbbreviationRequest | None = None
    short_name: OrganisationShortNameRequest
    name: ListNameRequest
    national: StrictBool


class OrganisationShortNameChange(ApiRequestModel):
    """The short name the editor showed and the one it becomes, as `ListNameChange` is."""

    base: OrganisationShortNameBase
    value: Annotated[OrganisationShortNameRequest, KEEPS_UNTOUCHED_LANGUAGES]


class AbbreviationChange(ApiRequestModel):
    """The abbreviation the editor showed and the one it becomes, as `ListNameChange` is.

    Each is `null` for none, so a `null` value clears it in both languages.
    """

    base: AbbreviationBase | None
    value: Annotated[AbbreviationRequest | None, KEEPS_UNTOUCHED_LANGUAGES]


class NationalChange(ApiRequestModel):
    """Whether the editor showed the organisation as national, and whether it becomes so."""

    base: StrictBool
    value: StrictBool


class ChangeOrganisationRequest(ListEntryChangeRequest):
    """A change to at least one field; one absent or `null` is left as it is."""

    abbreviation: Annotated[
        AbbreviationChange | None,
        Field(
            description="Absent or `null` leaves the abbreviation as it is; to clear it, send"
            " its `base` with a `value` of `null`."
        ),
    ] = None
    short_name: OrganisationShortNameChange | None = None
    name: ListNameChange | None = None
    national: NationalChange | None = None


class OrganisationUsageResponse(ListEntryUsageResponse):
    """The roadmaps not retired that use an organisation, and how many of their items do.

    `draftItemCount` counts the items of the roadmaps in `draftRoadmapIds`, and
    `publishedItemCount` those of `publishedRoadmapIds`.
    """

    draft_item_count: NonNegativeInt
    published_item_count: NonNegativeInt


def _abbreviation(text: AbbreviationRequest | AbbreviationBase | None) -> LocalisedText | None:
    return None if text is None else localised_text(text)


@router.post(
    "/organisations",
    dependencies=[tenant_permission(Permission.LISTS_EDIT)],
    status_code=201,
)
def add_organisation(
    tenant: CurrentTenant,
    organisations: OrganisationsSvc,
    body: CreateOrganisationRequest,
    idempotency_key: IdempotencyKey,
) -> RoadmapOrganisationResponse:
    """Adds an active organisation, or answers the one an exact retry added (STY-243 S1).

    A replay answers the organisation as it is now, with `201` again and no `Location`. An
    abbreviation in use answers `organisation.abbreviation_taken`, naming the `language`
    whose screens would show two alike.
    """
    added = organisations.add_organisation(
        tenant,
        idempotency_key=idempotency_key,
        organisation=NewOrganisation(
            id=body.id,
            abbreviation=_abbreviation(body.abbreviation),
            short_name=localised_text(body.short_name),
            name=localised_text(body.name),
            national=body.national,
        ),
    )
    return organisation_response(added)


@router.patch(
    "/organisations/{organisationId}",
    dependencies=[tenant_permission(Permission.LISTS_EDIT)],
)
def change_organisation(
    tenant: CurrentTenant,
    organisations: OrganisationsSvc,
    organisation_id: Annotated[UUID, Path(alias="organisationId")],
    body: ChangeOrganisationRequest,
    idempotency_key: IdempotencyKey,
) -> RoadmapOrganisationResponse:
    """Changes a listed organisation from the values the editor showed (STY-243 S2).

    A field someone else changed since then answers `organisation.conflict` with its current
    value; a change already made answers the organisation and writes nothing.
    """
    changed = organisations.change_organisation(
        tenant,
        idempotency_key=idempotency_key,
        change=OrganisationChange(
            organisation_id=organisation_id,
            abbreviation=None
            if body.abbreviation is None
            else ListFieldChange(
                base=_abbreviation(body.abbreviation.base),
                value=_abbreviation(body.abbreviation.value),
            ),
            short_name=None
            if body.short_name is None
            else ListFieldChange(
                base=localised_text(body.short_name.base),
                value=localised_text(body.short_name.value),
            ),
            name=None if body.name is None else name_change(body.name),
            national=None
            if body.national is None
            else ListFieldChange(base=body.national.base, value=body.national.value),
        ),
    )
    return organisation_response(changed)


@router.post(
    "/organisations/{organisationId}/retire",
    dependencies=[tenant_permission(Permission.LISTS_EDIT)],
)
def retire_organisation(
    tenant: CurrentTenant,
    organisations: OrganisationsSvc,
    organisation_id: Annotated[UUID, Path(alias="organisationId")],
    idempotency_key: IdempotencyKey,
) -> RoadmapOrganisationResponse:
    """Retires an organisation, so nothing new may choose it (STY-244 S1).

    The items that have it keep it, and its name, key and abbreviation stay reserved.
    Retiring an organisation that is already retired answers `200` with it and writes
    nothing. A replay answers `200` with the organisation as it is now.
    """
    retired = organisations.set_organisation_retired(
        tenant, idempotency_key=idempotency_key, organisation_id=organisation_id, retired=True
    )
    return organisation_response(retired)


@router.post(
    "/organisations/{organisationId}/reinstate",
    dependencies=[tenant_permission(Permission.LISTS_EDIT)],
)
def reinstate_organisation(
    tenant: CurrentTenant,
    organisations: OrganisationsSvc,
    organisation_id: Annotated[UUID, Path(alias="organisationId")],
    idempotency_key: IdempotencyKey,
) -> RoadmapOrganisationResponse:
    """Lists a retired organisation again, even at the limit (STY-244 S1).

    Reinstating an organisation that is not retired answers `200` with it and writes
    nothing. A replay answers `200` with the organisation as it is now.
    """
    reinstated = organisations.set_organisation_retired(
        tenant, idempotency_key=idempotency_key, organisation_id=organisation_id, retired=False
    )
    return organisation_response(reinstated)


@router.get(
    "/organisations/{organisationId}/usage",
    dependencies=[tenant_permission(Permission.LISTS_EDIT)],
)
def get_organisation_usage(
    tenant: CurrentTenant,
    organisations: OrganisationsSvc,
    organisation_id: Annotated[UUID, Path(alias="organisationId")],
) -> OrganisationUsageResponse:
    """The roadmaps and items a change to the organisation would show on (STY-243 S3).

    The organisation may be active or retired.
    """
    usage = organisations.organisation_usage(tenant, organisation_id)
    return OrganisationUsageResponse(
        draft_roadmap_ids=list(usage.draft_roadmap_ids),
        published_roadmap_ids=list(usage.published_roadmap_ids),
        draft_item_count=usage.draft_item_count,
        published_item_count=usage.published_item_count,
    )
