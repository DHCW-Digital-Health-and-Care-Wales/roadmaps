"""Service for `GET …/families`, `…/categories`, `…/organisations` and `…/tags`.

Reads the tenant's active families, categories (STY-128 S1) or organisations (STY-131) in
one read-only transaction, by English name (organisations national first), for the choices
a roadmap is grouped by (ADR-013) and the organisations an item is for (ADR-014); on
request, retired categories and organisations too (STY-244 D7). Of its tags, the active ones
on its shared drafts (STY-252). The services that write to a list share its entries' shapes
and `refuse_past_cap`.
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import Depends

from roadmaps_api.authz import TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.localised_text import LocalisedText, optional_text
from roadmaps_api.models import Category, Family, Organisation, Tag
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
    retired_at: datetime | None


@dataclass(frozen=True)
class RoadmapTag:
    id: UUID
    name: LocalisedText


@dataclass(frozen=True)
class RoadmapOrganisation:
    id: UUID
    abbreviation: LocalisedText | None
    short_name: LocalisedText
    name: LocalisedText
    national: bool
    retired_at: datetime | None


def family_entry(family: Family) -> RoadmapFamily:
    return RoadmapFamily(
        id=family.id,
        name=LocalisedText(en=family.name_en, cy=family.name_cy),
        colour=family.colour,
    )


def category_entry(category: Category) -> RoadmapCategory:
    return RoadmapCategory(
        id=category.id,
        name=LocalisedText(en=category.name_en, cy=category.name_cy),
        retired_at=category.retired_at,
    )


def tag_entry(tag: Tag) -> RoadmapTag:
    return RoadmapTag(id=tag.id, name=LocalisedText(en=tag.name_en, cy=tag.name_cy))


def organisation_entry(organisation: Organisation) -> RoadmapOrganisation:
    return RoadmapOrganisation(
        id=organisation.id,
        abbreviation=optional_text(organisation.abbreviation_en, organisation.abbreviation_cy),
        short_name=LocalisedText(en=organisation.short_name_en, cy=organisation.short_name_cy),
        name=LocalisedText(en=organisation.name_en, cy=organisation.name_cy),
        national=organisation.national,
        retired_at=organisation.retired_at,
    )


def refuse_past_cap(
    lists: TenantListsRepository,
    model: type[Family | Category | Organisation | Tag],
    *,
    cap: int,
    code: ErrorCode,
) -> None:
    """Refuses one more entry with `code` once the tenant's list holds `cap` (CHO-082 S1).

    Call it in the transaction's open lists change set, just before the insert: the
    scope's lock then holds every other lists writer, so none adds an entry past the count.
    """
    if lists.count(model) >= cap:
        raise ApiError(code)


class ListsService:
    """Lists a tenant's list entries for any of its members (ADR-019)."""

    def list_families(self, tenant: TenantContext) -> tuple[RoadmapFamily, ...]:
        with tenant.open_session() as session:
            families = TenantListsRepository(session, tenant.tenant_id).active_families()
            return tuple(family_entry(family) for family in families)

    def list_categories(
        self, tenant: TenantContext, *, include_retired: bool
    ) -> tuple[RoadmapCategory, ...]:
        with tenant.open_session() as session:
            lists = TenantListsRepository(session, tenant.tenant_id)
            categories = lists.categories(include_retired=include_retired)
            return tuple(category_entry(category) for category in categories)

    def list_organisations(
        self, tenant: TenantContext, *, include_retired: bool
    ) -> tuple[RoadmapOrganisation, ...]:
        with tenant.open_session() as session:
            lists = TenantListsRepository(session, tenant.tenant_id)
            organisations = lists.organisations(include_retired=include_retired)
            return tuple(organisation_entry(organisation) for organisation in organisations)

    def list_tags(self, tenant: TenantContext) -> tuple[RoadmapTag, ...]:
        with tenant.open_session() as session:
            tags = TenantListsRepository(session, tenant.tenant_id).tags_on_shared_drafts()
            return tuple(tag_entry(tag) for tag in tags)


def get_lists_service() -> ListsService:
    return ListsService()


ListsSvc = Annotated[ListsService, Depends(get_lists_service)]
