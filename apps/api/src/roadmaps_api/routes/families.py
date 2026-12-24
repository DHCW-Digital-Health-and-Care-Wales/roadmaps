"""Adding a family, changing one's name or colour, and its usage, for `lists:edit` (STY-132).

Each write takes an `Idempotency-Key` and answers the family as `GET …/families` lists it.
The usage names the roadmaps a change would show on (STY-273).
"""

from typing import Annotated, Self
from uuid import UUID

from fastapi import APIRouter, Path
from pydantic import UUID7, Field, model_validator
from pydantic_core import PydanticCustomError

from roadmaps_api.authz import CurrentTenant, Permission, PolicyAPIRoute, tenant_permission
from roadmaps_api.models import FAMILY_COLOUR_PATTERN
from roadmaps_api.routes.lists import (
    ListEntryUsageResponse,
    RoadmapFamilyResponse,
    family_response,
    usage_response,
)
from roadmaps_api.services.families import FamiliesSvc, FamilyChange, NewFamily
from roadmaps_api.services.list_changes import ListFieldChange
from roadmaps_api.wire import (
    ApiRequestModel,
    IdempotencyKey,
    ListNameChange,
    ListNameRequest,
    localised_text,
)

router = APIRouter(route_class=PolicyAPIRoute)

# Lower-case only, as the database holds it; never trimmed.
FamilyColour = Annotated[str, Field(pattern=FAMILY_COLOUR_PATTERN)]


class CreateFamilyRequest(ApiRequestModel):
    """A new family; its Welsh name is optional."""

    # The editor makes the id, so a retry whose answer was lost names the same family.
    id: UUID7
    name: ListNameRequest
    colour: FamilyColour


class FamilyColourChange(ApiRequestModel):
    """The colour the editor showed (`base`) and the one it becomes (`value`)."""

    base: FamilyColour
    value: FamilyColour


class ChangeFamilyRequest(ApiRequestModel):
    """A change to the name, in either language, the colour or both."""

    name: ListNameChange | None = None
    colour: FamilyColourChange | None = None

    @model_validator(mode="after")
    def _changes_a_field(self) -> Self:
        if self.name is None and self.colour is None:
            error_type = "change_empty"
            raise PydanticCustomError(error_type, "The change names no field.")
        return self


@router.post(
    "/families",
    dependencies=[tenant_permission(Permission.LISTS_EDIT)],
    status_code=201,
)
def add_family(
    tenant: CurrentTenant,
    families: FamiliesSvc,
    body: CreateFamilyRequest,
    idempotency_key: IdempotencyKey,
) -> RoadmapFamilyResponse:
    """Adds an active family, or answers the one an exact retry added (STY-132 S1).

    A replay answers the family as it is now, with `201` again and no `Location`.
    """
    added = families.add_family(
        tenant,
        idempotency_key=idempotency_key,
        family=NewFamily(id=body.id, name=localised_text(body.name), colour=body.colour),
    )
    return family_response(added)


@router.patch(
    "/families/{familyId}",
    dependencies=[tenant_permission(Permission.LISTS_EDIT)],
)
def change_family(
    tenant: CurrentTenant,
    families: FamiliesSvc,
    family_id: Annotated[UUID, Path(alias="familyId")],
    body: ChangeFamilyRequest,
    idempotency_key: IdempotencyKey,
) -> RoadmapFamilyResponse:
    """Renames or recolours a listed family from the values the editor showed (STY-132 S2).

    A field someone else changed since then answers `family.conflict` with its current
    value; a change already made answers the family and writes nothing.
    """
    changed = families.change_family(
        tenant,
        idempotency_key=idempotency_key,
        change=FamilyChange(
            family_id=family_id,
            name=None
            if body.name is None
            else ListFieldChange(
                base=localised_text(body.name.base), value=localised_text(body.name.value)
            ),
            colour=None
            if body.colour is None
            else ListFieldChange(base=body.colour.base, value=body.colour.value),
        ),
    )
    return family_response(changed)


@router.get(
    "/families/{familyId}/usage",
    dependencies=[tenant_permission(Permission.LISTS_EDIT)],
)
def get_family_usage(
    tenant: CurrentTenant,
    families: FamiliesSvc,
    family_id: Annotated[UUID, Path(alias="familyId")],
) -> ListEntryUsageResponse:
    """The roadmaps a change to the family, active or retired, would show on (STY-273 S6)."""
    return usage_response(families.family_usage(tenant, family_id))
