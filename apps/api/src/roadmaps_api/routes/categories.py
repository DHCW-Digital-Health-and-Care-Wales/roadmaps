"""Adding, renaming, retiring and reinstating a category, and its usage, for `lists:edit`.

Each write takes an `Idempotency-Key` and answers the category as `GET …/categories` lists
it, without the key and position it is given (STY-242, STY-244).
"""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Path
from pydantic import UUID7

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

    name: ListNameChange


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


@router.post(
    "/categories/{categoryId}/retire",
    dependencies=[tenant_permission(Permission.LISTS_EDIT)],
)
def retire_category(
    tenant: CurrentTenant,
    categories: CategoriesSvc,
    category_id: Annotated[UUID, Path(alias="categoryId")],
    idempotency_key: IdempotencyKey,
) -> RoadmapCategoryResponse:
    """Retires a category, so nothing new may choose it (STY-244 S1).

    The roadmaps that have it keep it, and its name and key stay reserved. Retiring a
    category that is already retired answers `200` with it and writes nothing. A replay
    answers `200` with the category as it is now.
    """
    retired = categories.set_category_retired(
        tenant, idempotency_key=idempotency_key, category_id=category_id, retired=True
    )
    return category_response(retired)


@router.post(
    "/categories/{categoryId}/reinstate",
    dependencies=[tenant_permission(Permission.LISTS_EDIT)],
)
def reinstate_category(
    tenant: CurrentTenant,
    categories: CategoriesSvc,
    category_id: Annotated[UUID, Path(alias="categoryId")],
    idempotency_key: IdempotencyKey,
) -> RoadmapCategoryResponse:
    """Lists a retired category again in its old place, even at the limit (STY-244 S1).

    Reinstating a category that is not retired answers `200` with it and writes nothing. A
    replay answers `200` with the category as it is now.
    """
    reinstated = categories.set_category_retired(
        tenant, idempotency_key=idempotency_key, category_id=category_id, retired=False
    )
    return category_response(reinstated)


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
