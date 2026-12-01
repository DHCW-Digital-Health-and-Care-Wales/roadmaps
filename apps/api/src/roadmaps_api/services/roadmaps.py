"""Service for `GET /api/v1/tenants/{tenantSlug}/roadmaps` (STY-116 S4).

Reads the tenant's active roadmaps in one read-only transaction and returns them shaped
as the wire has them: bilingual text as one `{ en, cy }` value, absent when its English
is (ADR-017 _STY-116 amendments_).
"""

from dataclasses import dataclass
from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import Depends

from roadmaps_api.authz import TenantContext
from roadmaps_api.models import Category, Family, Roadmap
from roadmaps_api.repositories.roadmaps import RoadmapsRepository


@dataclass(frozen=True)
class LocalisedText:
    en: str
    cy: str | None


@dataclass(frozen=True)
class RoadmapFamily:
    id: UUID
    name: LocalisedText
    colour: str


@dataclass(frozen=True)
class RoadmapCategory:
    id: UUID
    name: LocalisedText


@dataclass(frozen=True)
class RoadmapSummary:
    id: UUID
    slug: str
    short_name: str
    title: LocalisedText
    published: bool
    family: RoadmapFamily | None
    category: RoadmapCategory | None
    status_label: LocalisedText | None
    product_lead: str | None
    last_updated: date | None
    vision: LocalisedText | None
    service_description: LocalisedText | None
    revision: int


def _optional_text(en: str | None, cy: str | None) -> LocalisedText | None:
    # The database holds no Welsh without its English (STY-116 S1).
    return None if en is None else LocalisedText(en=en, cy=cy)


def _family(family: Family | None) -> RoadmapFamily | None:
    if family is None:
        return None
    return RoadmapFamily(
        id=family.id,
        name=LocalisedText(en=family.name_en, cy=family.name_cy),
        colour=family.colour,
    )


def _category(category: Category | None) -> RoadmapCategory | None:
    if category is None:
        return None
    return RoadmapCategory(
        id=category.id, name=LocalisedText(en=category.name_en, cy=category.name_cy)
    )


def _summary(roadmap: Roadmap) -> RoadmapSummary:
    return RoadmapSummary(
        id=roadmap.id,
        slug=roadmap.slug,
        short_name=roadmap.short_name,
        title=LocalisedText(en=roadmap.title_en, cy=roadmap.title_cy),
        published=roadmap.published,
        family=_family(roadmap.family),
        category=_category(roadmap.category),
        status_label=_optional_text(roadmap.status_label_en, roadmap.status_label_cy),
        product_lead=roadmap.product_lead,
        last_updated=roadmap.last_updated,
        vision=_optional_text(roadmap.vision_en, roadmap.vision_cy),
        service_description=_optional_text(
            roadmap.service_description_en, roadmap.service_description_cy
        ),
        revision=roadmap.revision,
    )


class RoadmapsService:
    """Lists a tenant's roadmaps for any of its members (ADR-019)."""

    def list_roadmaps(self, tenant: TenantContext) -> tuple[RoadmapSummary, ...]:
        with tenant.open_session() as session:
            roadmaps = RoadmapsRepository(session, tenant.tenant_id).list_active()
            return tuple(_summary(roadmap) for roadmap in roadmaps)


def get_roadmaps_service() -> RoadmapsService:
    return RoadmapsService()


RoadmapsSvc = Annotated[RoadmapsService, Depends(get_roadmaps_service)]
