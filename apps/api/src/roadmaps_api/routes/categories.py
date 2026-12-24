"""Adding a category, changing one's name, and its usage, for `lists:edit` (STY-242).

Each write takes an `Idempotency-Key` and answers the category as `GET …/categories` lists
it, without the key and position it is given.
"""

from typing import Annotated, Self
from uuid import UUID

from fastapi import APIRouter, Path
from pydantic import UUID7, model_validator
from pydantic_core import PydanticCustomError

from roadmaps_api.authz import CurrentTenant, Permission, PolicyAPIRoute, tenant_permission
from roadmaps_api.routes.lists import (
    ListEntryUsageResponse,
    RoadmapCategoryResponse,
    category_response,
    name_change,
    usage_response,
)
from roadmaps_api.services.categories import CategoriesSvc, CategoryChange, NewCategory
from roadmaps_api.wire import (
    ApiRequestModel,
    IdempotencyKey,
    ListNameChange,
    ListNameRequest,
    localised_text,
)

router = APIRouter(route_class=PolicyAPIRoute)


class CreateCategoryRequest(ApiRequestModel):
    """A new category; its Welsh name is optional."""

    # The editor makes the id, so a retry whose answer was lost names the same category.
    id: UUID7
    name: ListNameRequest


class ChangeCategoryRequest(ApiRequestModel):
    """A change to the name, in either language or both."""

    name: ListNameChange | None = None

    @model_validator(mode="after")
    def _changes_a_field(self) -> Self:
        if self.name is None:
            error_type = "change_empty"
            raise PydanticCustomError(error_type, "The change names no field.")
        return self


@router.post(
    "/categories",
    dependencies=[tenant_permission(Permission.LISTS_EDIT)],
    status_code=201,
)
def add_category(
    tenant: CurrentTenant,
    categories: CategoriesSvc,
    body: CreateCategoryRequest,
    idempotency_key: IdempotencyKey,
) -> RoadmapCategoryResponse:
    """Adds an active category, or answers the one an exact retry added (STY-242 S1).

    A replay answers the category as it is now, with `201` again and no `Location`.
    """
    added = categories.add_category(
        tenant,
        idempotency_key=idempotency_key,
        category=NewCategory(id=body.id, name=localised_text(body.name)),
    )
    return category_response(added)


@router.patch(
    "/categories/{categoryId}",
    dependencies=[tenant_permission(Permission.LISTS_EDIT)],
)
def change_category(
    tenant: CurrentTenant,
    categories: CategoriesSvc,
    category_id: Annotated[UUID, Path(alias="categoryId")],
    body: ChangeCategoryRequest,
    idempotency_key: IdempotencyKey,
) -> RoadmapCategoryResponse:
    """Renames a listed category from the name the editor showed (STY-242 S2).

    A name someone else changed since then answers `category.conflict` with its current
    value; a change already made answers the category and writes nothing.
    """
    changed = categories.change_category(
        tenant,
        idempotency_key=idempotency_key,
        change=CategoryChange(category_id=category_id, name=name_change(body.name)),
    )
    return category_response(changed)


@router.get(
    "/categories/{categoryId}/usage",
    dependencies=[tenant_permission(Permission.LISTS_EDIT)],
)
def get_category_usage(
    tenant: CurrentTenant,
    categories: CategoriesSvc,
    category_id: Annotated[UUID, Path(alias="categoryId")],
) -> ListEntryUsageResponse:
    """The roadmaps a change to the category, active or retired, would show on (STY-242 S4)."""
    return usage_response(categories.category_usage(tenant, category_id))
