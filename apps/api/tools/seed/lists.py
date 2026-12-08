"""Each seeded tenant's bilingual lists (`STY-115` S4, `STY-130` S4).

DHCW's categories are the public site's six (`apps/public-site/src/lib/types.ts`, with
their Welsh labels from its catalogue), each under its `CATEGORY_IDS` key and in its
display order (`STY-157` S7); Cwm Aur, a tenant of its own lists, holds the
same six, since list names are unique within a tenant only (`STY-115` D3). Both hold the
editor's 14 built-in NHS Wales organisations
(`apps/editor/src/infrastructure/google-sheets/built-in-organisations.ts`, in its order)
and the same five tags, all active (`STY-130` D4).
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
    key: str
    name_en: str
    name_cy: str


@dataclass(frozen=True)
class OrganisationSpec:
    code: str
    short_name: str
    name_en: str
    name_cy: str
    national: bool = False


@dataclass(frozen=True)
class TagSpec:
    name_en: str
    name_cy: str


@dataclass(frozen=True)
class TenantListsSpec:
    families: tuple[FamilySpec, ...]
    categories: tuple[CategorySpec, ...]
    organisations: tuple[OrganisationSpec, ...]
    tags: tuple[TagSpec, ...]


PUBLIC_SITE_CATEGORIES: Final[tuple[CategorySpec, ...]] = (
    CategorySpec("public-health-apps", "Public Health & Apps", "Iechyd y Cyhoedd ac Apiau"),
    CategorySpec(
        "gp-community-services",
        "GP & Community Services",
        "Meddygon Teulu a Gwasanaethau Cymunedol",
    ),
    CategorySpec(
        "tests-scans-results", "Tests, Scans & Results", "Profion, Sganiau a Chanlyniadau"
    ),
    CategorySpec("urgent-emergency-care", "Urgent & Emergency Care", "Gofal Brys ac Argyfwng"),
    CategorySpec(
        "hospital-specialist-care", "Hospital & Specialist Care", "Gofal Ysbyty ac Arbenigol"
    ),
    CategorySpec(
        "national-systems-data", "National Systems & Data", "Systemau a Data Cenedlaethol"
    ),
)

NHS_WALES_ORGANISATIONS: Final[tuple[OrganisationSpec, ...]] = (
    OrganisationSpec("National", "All Wales", "All Wales", "Cymru gyfan", national=True),
    OrganisationSpec(
        "ABUHB",
        "Aneurin Bevan",
        "Aneurin Bevan University Health Board",
        "Bwrdd Iechyd Prifysgol Aneurin Bevan",
    ),
    OrganisationSpec(
        "BCUHB",
        "Betsi Cadwaladr",
        "Betsi Cadwaladr University Health Board",
        "Bwrdd Iechyd Prifysgol Betsi Cadwaladr",
    ),
    OrganisationSpec(
        "CAVUHB",
        "Cardiff and Vale",
        "Cardiff and Vale University Health Board",
        "Bwrdd Iechyd Prifysgol Caerdydd a\u2019r Fro",
    ),
    OrganisationSpec(
        "CTMUHB",
        "Cwm Taf Morgannwg",
        "Cwm Taf Morgannwg University Health Board",
        "Bwrdd Iechyd Prifysgol Cwm Taf Morgannwg",
    ),
    OrganisationSpec(
        "HDUHB",
        "Hywel Dda",
        "Hywel Dda University Health Board",
        "Bwrdd Iechyd Prifysgol Hywel Dda",
    ),
    OrganisationSpec("PTHB", "Powys", "Powys Teaching Health Board", "Bwrdd Iechyd Addysgu Powys"),
    OrganisationSpec(
        "SBUHB",
        "Swansea Bay",
        "Swansea Bay University Health Board",
        "Bwrdd Iechyd Prifysgol Bae Abertawe",
    ),
    OrganisationSpec(
        "VUNHST",
        "Velindre",
        "Velindre University NHS Trust",
        "Ymddiriedolaeth GIG Prifysgol Felindre",
    ),
    OrganisationSpec(
        "WAST",
        "Welsh Ambulance",
        "Welsh Ambulance Services University NHS Trust",
        "Ymddiriedolaeth GIG Prifysgol Gwasanaethau Ambiwlans Cymru",
    ),
    OrganisationSpec("PHW", "Public Health Wales", "Public Health Wales", "Iechyd Cyhoeddus Cymru"),
    OrganisationSpec(
        "HEIW",
        "Health Education and Improvement Wales",
        "Health Education and Improvement Wales",
        "Addysg a Gwella Iechyd Cymru",
    ),
    OrganisationSpec(
        "DHCW",
        "Digital Health and Care Wales",
        "Digital Health and Care Wales",
        "Iechyd a Gofal Digidol Cymru",
    ),
    OrganisationSpec(
        "P&I",
        "Performance and Improvement",
        "NHS Wales Performance and Improvement",
        "Perfformiad a Gwella GIG Cymru",
    ),
)

SEEDED_TAGS: Final[tuple[TagSpec, ...]] = (
    TagSpec("Accessibility", "Hygyrchedd"),
    TagSpec("Patient safety", "Diogelwch cleifion"),
    TagSpec("Welsh language", "Y Gymraeg"),
    TagSpec("Cyber security", "Seiberddiogelwch"),
    TagSpec("Data sharing", "Rhannu data"),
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
        organisations=NHS_WALES_ORGANISATIONS,
        tags=SEEDED_TAGS,
    ),
    CWM_AUR_SLUG: TenantListsSpec(
        families=(
            FamilySpec("Community Care", "Gofal Cymunedol", "#b35c00"),
            FamilySpec("Hospital Systems", "Systemau Ysbyty", "#3a5dae"),
        ),
        categories=PUBLIC_SITE_CATEGORIES,
        organisations=NHS_WALES_ORGANISATIONS,
        tags=SEEDED_TAGS,
    ),
}
