"""Service for `POST …/categories`, `PATCH …/categories/{categoryId}` and its usage (STY-242).

Adds a category, or renames one, in one transaction that opens and signs off a `'lists'`
change set, as `services/families.py` does a family. A category also has a key and a
position, given it once here and never sent: the public site knows and orders it by them.
"""

from dataclasses import dataclass
from typing import Annotated, Final
from uuid import UUID

from fastapi import Depends

from roadmaps_api.authz import TenantContext
from roadmaps_api.database import begin_one_snapshot
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.list_key import free_list_key
from roadmaps_api.list_limits import MAX_CATEGORIES
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import Category
from roadmaps_api.repositories.change_set import ListsChangeSetRepository
from roadmaps_api.repositories.list_usage import ListEntryUsage, ListUsageRepository
from roadmaps_api.repositories.lists import TenantListsRepository
from roadmaps_api.services.caller_membership import hold_caller_membership
from roadmaps_api.services.idempotency import request_hash
from roadmaps_api.services.list_changes import (
    ListFieldChange,
    canonical,
    listed,
    refuse_conflicts,
    value_after,
)
from roadmaps_api.services.lists import RoadmapCategory, category_entry, refuse_past_cap
from roadmaps_api.services.unique_violations import (
    IDEMPOTENCY_CONFLICTS,
    ConflictCodes,
    answering_conflicts,
)


@dataclass(frozen=True)
class NewCategory:
    """A category to add, as its request normalised it: its names trimmed and collapsed."""

    id: UUID
    name: LocalisedText

    def request_hash(self) -> bytes:
        """The hash of the request this category was read from, tagged with its operation."""
        return request_hash(
            {
                "op": "category.create",
                "id": str(self.id),
                "name": {"en": self.name.en, "cy": self.name.cy},
            }
        )


@dataclass(frozen=True)
class CategoryChange:
    """A change to a category's name, as its request normalised it."""

    category_id: UUID
    name: ListFieldChange[LocalisedText] | None = None

    def request_hash(self) -> bytes:
        """The hash of the request, tagged with its operation and the category it changes."""
        return request_hash(
            {
                "op": "category.update",
                "categoryId": str(self.category_id),
                "name": canonical(self.name),
            }
        )


# As `FAMILY_CONFLICTS`. A key in use (`uq_categories_tenant_id_key`) is no conflict of the
# caller's: the key is chosen free under the lists lock, so it answers as the code's fault.
CATEGORY_CONFLICTS: Final[ConflictCodes] = {
    **IDEMPOTENCY_CONFLICTS,
    "uq_categories_tenant_id_name_en_key": ErrorCode.CATEGORY_NAME_TAKEN,
    "pk_categories": ErrorCode.IDEMPOTENCY_CONFLICT,
    "uq_categories_tenant_id_id": ErrorCode.IDEMPOTENCY_CONFLICT,
}


class CategoriesService:
    """Adds and changes a tenant's categories, for holders of `lists:edit` (ADR-019)."""

    def add_category(
        self, tenant: TenantContext, *, idempotency_key: UUID, category: NewCategory
    ) -> RoadmapCategory:
        """Adds an active category, last in order, or replays the request that did (S1).

        The refusals and their order are `FamiliesService.add_family`'s. Neither the id nor
        the name is checked before the insert, so an id in use answers alike whatever tenant
        holds it.
        """
        with answering_conflicts(CATEGORY_CONFLICTS), tenant.open_session() as session:
            change_sets = ListsChangeSetRepository(session, tenant.tenant_id)
            lists = TenantListsRepository(session, tenant.tenant_id)
            opened = change_sets.open(
                idempotency_key=str(idempotency_key), request_hash=category.request_hash()
            )
            hold_caller_membership(session, tenant)
            if opened.is_replay:
                return category_entry(listed(lists.category(category.id)))
            refuse_past_cap(
                lists, Category, cap=MAX_CATEGORIES, code=ErrorCode.CATEGORY_LIMIT_REACHED
            )
            key = free_list_key(category.name.en, fallback="category", taken=lists.category_keys())
            lists.add_category(category.id, key=key, name=category.name)
            change_sets.sign_off(opened.change_set_id)
            session.commit()
            return RoadmapCategory(id=category.id, name=category.name)

    def change_category(
        self, tenant: TenantContext, *, idempotency_key: UUID, change: CategoryChange
    ) -> RoadmapCategory:
        """Renames a listed category from the base given, its key and position kept (S2).

        The answers and their order are `FamiliesService.change_family`'s.
        """
        with answering_conflicts(CATEGORY_CONFLICTS), tenant.open_session() as session:
            change_sets = ListsChangeSetRepository(session, tenant.tenant_id)
            lists = TenantListsRepository(session, tenant.tenant_id)
            opened = change_sets.open(
                idempotency_key=str(idempotency_key), request_hash=change.request_hash()
            )
            hold_caller_membership(session, tenant)
            category = listed(lists.category(change.category_id))
            current = category_entry(category)
            if opened.is_replay:
                return current
            refuse_conflicts(ErrorCode.CATEGORY_CONFLICT, {"name": (change.name, current.name)})
            changed = RoadmapCategory(id=current.id, name=value_after(change.name, current.name))
            if changed == current:
                session.rollback()
                return current
            lists.change_category(category, name=changed.name)
            change_sets.sign_off(opened.change_set_id)
            session.commit()
            return changed

    def category_usage(self, tenant: TenantContext, category_id: UUID) -> ListEntryUsage:
        """The roadmaps that use the tenant's category, active or retired (S4).

        Advisory, as `FamiliesService.family_usage` is.
        """
        with tenant.open_session() as session:
            begin_one_snapshot(session)
            if TenantListsRepository(session, tenant.tenant_id).category(category_id) is None:
                raise ApiError(ErrorCode.NOT_FOUND)
            return ListUsageRepository(session, tenant.tenant_id).of_category(category_id)


def get_categories_service() -> CategoriesService:
    return CategoriesService()


CategoriesSvc = Annotated[CategoriesService, Depends(get_categories_service)]
