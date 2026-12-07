"""Adding a family and changing one's English name or colour, for `lists:edit` (STY-132).

Each takes an `Idempotency-Key` and answers the family as `GET …/families` lists it.
"""

from typing import Annotated, Self
from uuid import UUID

from fastapi import APIRouter, Header, Path
from pydantic import UUID7, Field, model_validator
from pydantic_core import PydanticCustomError

from roadmaps_api.authz import CurrentTenant, Permission, PolicyAPIRoute, tenant_permission
from roadmaps_api.models import FAMILY_COLOUR_PATTERN
from roadmaps_api.routes.lists import RoadmapFamilyResponse, family_response
from roadmaps_api.services.families import FamiliesSvc, FamilyChange, FieldChange, NewFamily
from roadmaps_api.wire import (
    ApiRequestModel,
    ListNameRequest,
    ListNameValue,
    LocalisedTextValue,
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


class FamilyNameChange(ApiRequestModel):
    """The English name the editor showed (`base`) and the one it becomes (`value`).

    The new name is collapsed as a new family's is; the base only trimmed, so it matches a
    name stored before names were collapsed (CHO-077 D2).
    """

    base: LocalisedTextValue
    value: ListNameValue


class FamilyColourChange(ApiRequestModel):
    """The colour the editor showed (`base`) and the one it becomes (`value`)."""

    base: FamilyColour
    value: FamilyColour


class ChangeFamilyRequest(ApiRequestModel):
    """A change to the English name, the colour or both; never the Welsh name (D2)."""

    name_en: FamilyNameChange | None = None
    colour: FamilyColourChange | None = None

    @model_validator(mode="after")
    def _changes_a_field(self) -> Self:
        if self.name_en is None and self.colour is None:
            error_type = "change_empty"
            raise PydanticCustomError(error_type, "The change names no field.")
        return self


def _field_change(change: FamilyNameChange | FamilyColourChange | None) -> FieldChange | None:
    return None if change is None else FieldChange(base=change.base, value=change.value)


@router.post(
    "/families",
    dependencies=[tenant_permission(Permission.LISTS_EDIT)],
    status_code=201,
)
def add_family(
    tenant: CurrentTenant,
    families: FamiliesSvc,
    body: CreateFamilyRequest,
    idempotency_key: Annotated[UUID, Header(alias="Idempotency-Key")],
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
    idempotency_key: Annotated[UUID, Header(alias="Idempotency-Key")],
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
            name_en=_field_change(body.name_en),
            colour=_field_change(body.colour),
        ),
    )
    return family_response(changed)
