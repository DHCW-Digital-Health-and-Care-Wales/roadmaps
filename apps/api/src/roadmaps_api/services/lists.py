"""Service for `GET …/families` and `GET …/categories` (STY-128 S1).

Reads the tenant's active families or categories in one read-only transaction, by
English name, for the choices a roadmap is grouped by (ADR-013).
"""

from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

from fastapi import Depends

from roadmaps_api.authz import TenantContext
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import Category, Family
from roadmaps_api.repositories.lists import TenantListsRepository


@dataclass(frozen=True)
class RoadmapFamily:
    id: UUID
    name: LocalisedText
    colour: str


@dataclass(frozen=True)
class RoadmapCategory:
    id: UUID
    name: LocalisedText


def family_entry(family: Family) -> RoadmapFamily:
    return RoadmapFamily(
        id=family.id,
        name=LocalisedText(en=family.name_en, cy=family.name_cy),
        colour=family.colour,
    )


def category_entry(category: Category) -> RoadmapCategory:
    return RoadmapCategory(
        id=category.id, name=LocalisedText(en=category.name_en, cy=category.name_cy)
    )


class ListsService:
    """Lists a tenant's active families and categories for any of its members (ADR-019)."""

    def list_families(self, tenant: TenantContext) -> tuple[RoadmapFamily, ...]:
        with tenant.open_session() as session:
            families = TenantListsRepository(session, tenant.tenant_id).active_families()
            return tuple(family_entry(family) for family in families)

    def list_categories(self, tenant: TenantContext) -> tuple[RoadmapCategory, ...]:
        with tenant.open_session() as session:
            categories = TenantListsRepository(session, tenant.tenant_id).active_categories()
            return tuple(category_entry(category) for category in categories)


def get_lists_service() -> ListsService:
    return ListsService()


ListsSvc = Annotated[ListsService, Depends(get_lists_service)]
