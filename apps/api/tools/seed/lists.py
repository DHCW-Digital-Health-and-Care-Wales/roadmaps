"""Each seeded tenant's bilingual families and categories (`STY-115` S4).

DHCW's categories are the public site's six (`apps/public-site/src/lib/types.ts`, with
their Welsh labels from its catalogue); Cwm Aur, a tenant of its own lists, holds the
same six, since list names are unique within a tenant only (`STY-115` D3).
"""

from dataclasses import dataclass
from typing import Final

from tools.seed.personas import CWM_AUR_SLUG, DHCW_SLUG


@dataclass(frozen=True)
class FamilySpec:
    name_en: str
    name_cy: str
    colour: str


@dataclass(frozen=True)
class CategorySpec:
    name_en: str
    name_cy: str


@dataclass(frozen=True)
class TenantListsSpec:
    families: tuple[FamilySpec, ...]
    categories: tuple[CategorySpec, ...]


PUBLIC_SITE_CATEGORIES: Final[tuple[CategorySpec, ...]] = (
    CategorySpec("Public Health & Apps", "Iechyd y Cyhoedd ac Apiau"),
    CategorySpec("GP & Community Services", "Meddygon Teulu a Gwasanaethau Cymunedol"),
    CategorySpec("Tests, Scans & Results", "Profion, Sganiau a Chanlyniadau"),
    CategorySpec("Urgent & Emergency Care", "Gofal Brys ac Argyfwng"),
    CategorySpec("Hospital & Specialist Care", "Gofal Ysbyty ac Arbenigol"),
    CategorySpec("National Systems & Data", "Systemau a Data Cenedlaethol"),
)

TENANT_LISTS: Final[dict[str, TenantListsSpec]] = {
    DHCW_SLUG: TenantListsSpec(
        families=(
            FamilySpec("Single Record", "Cofnod Sengl", "#12a3c9"),
            FamilySpec("Medicines & Diagnostics", "Meddyginiaethau a Diagnosteg", "#006747"),
            FamilySpec(
                "Digital Services for the Public", "Gwasanaethau Digidol Cyhoeddus", "#7b2d8e"
            ),
        ),
        categories=PUBLIC_SITE_CATEGORIES,
    ),
    CWM_AUR_SLUG: TenantListsSpec(
        families=(
            FamilySpec("Community Care", "Gofal Cymunedol", "#b35c00"),
            FamilySpec("Hospital Systems", "Systemau Ysbyty", "#3a5dae"),
        ),
        categories=PUBLIC_SITE_CATEGORIES,
    ),
}
