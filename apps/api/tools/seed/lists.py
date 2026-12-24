"""Each seeded tenant's bilingual lists (`STY-115` S4, `STY-130` S4, `CHO-142`).

DHCW's categories are the public site's six (`apps/public-site/scripts/sheet-lists.ts`),
each under its key, with its Welsh name and in its display order (`STY-157` S7), and its
organisations are the editor's 14 built-in NHS Wales bodies. Cwm Aur extends DHCW's
categories and a subset of NHS Wales bodies with its own local sites, families and tags;
Glan Môr defines specialist oncology/genomics families, categories, organisations and tags.
Retired entries exercise historical snapshots and reserved-name checks across tenants.
"""

from dataclasses import dataclass
from typing import Final

from tools.seed.personas import CWM_AUR_SLUG, DHCW_SLUG, GLAN_MOR_SLUG


@dataclass(frozen=True)
class FamilySpec:
    name_en: str
    name_cy: str
    colour: str
    retired: bool = False


@dataclass(frozen=True)
class CategorySpec:
    key: str
    name_en: str
    name_cy: str


@dataclass(frozen=True)
class OrganisationSpec:
    key: str
    code: str
    short_name: str
    name_en: str
    name_cy: str
    national: bool = False


@dataclass(frozen=True)
class TagSpec:
    name_en: str
    name_cy: str
    retired: bool = False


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
    OrganisationSpec(
        "national", "National", "All Wales", "All Wales", "Cymru gyfan", national=True
    ),
    OrganisationSpec(
        "abuhb",
        "ABUHB",
        "Aneurin Bevan",
        "Aneurin Bevan University Health Board",
        "Bwrdd Iechyd Prifysgol Aneurin Bevan",
    ),
    OrganisationSpec(
        "bcuhb",
        "BCUHB",
        "Betsi Cadwaladr",
        "Betsi Cadwaladr University Health Board",
        "Bwrdd Iechyd Prifysgol Betsi Cadwaladr",
    ),
    OrganisationSpec(
        "cavuhb",
        "CAVUHB",
        "Cardiff and Vale",
        "Cardiff and Vale University Health Board",
        "Bwrdd Iechyd Prifysgol Caerdydd a\u2019r Fro",
    ),
    OrganisationSpec(
        "ctmuhb",
        "CTMUHB",
        "Cwm Taf Morgannwg",
        "Cwm Taf Morgannwg University Health Board",
        "Bwrdd Iechyd Prifysgol Cwm Taf Morgannwg",
    ),
    OrganisationSpec(
        "hduhb",
        "HDUHB",
        "Hywel Dda",
        "Hywel Dda University Health Board",
        "Bwrdd Iechyd Prifysgol Hywel Dda",
    ),
    OrganisationSpec(
        "pthb", "PTHB", "Powys", "Powys Teaching Health Board", "Bwrdd Iechyd Addysgu Powys"
    ),
    OrganisationSpec(
        "sbuhb",
        "SBUHB",
        "Swansea Bay",
        "Swansea Bay University Health Board",
        "Bwrdd Iechyd Prifysgol Bae Abertawe",
    ),
    OrganisationSpec(
        "vunhst",
        "VUNHST",
        "Velindre",
        "Velindre University NHS Trust",
        "Ymddiriedolaeth GIG Prifysgol Felindre",
    ),
    OrganisationSpec(
        "wast",
        "WAST",
        "Welsh Ambulance",
        "Welsh Ambulance Services University NHS Trust",
        "Ymddiriedolaeth GIG Prifysgol Gwasanaethau Ambiwlans Cymru",
    ),
    OrganisationSpec(
        "phw", "PHW", "Public Health Wales", "Public Health Wales", "Iechyd Cyhoeddus Cymru"
    ),
    OrganisationSpec(
        "heiw",
        "HEIW",
        "Health Education and Improvement Wales",
        "Health Education and Improvement Wales",
        "Addysg a Gwella Iechyd Cymru",
    ),
    OrganisationSpec(
        "dhcw",
        "DHCW",
        "Digital Health and Care Wales",
        "Digital Health and Care Wales",
        "Iechyd a Gofal Digidol Cymru",
    ),
    OrganisationSpec(
        "pi",
        "P&I",
        "Performance and Improvement",
        "NHS Wales Performance and Improvement",
        "Perfformiad a Gwella GIG Cymru",
    ),
)

_ORG_BY_CODE: Final[dict[str, OrganisationSpec]] = {
    org.code: org for org in NHS_WALES_ORGANISATIONS
}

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
            FamilySpec("Data & Analytics", "Data a Dadansoddeg", "#005aa8"),
            FamilySpec("Primary & Community Care", "Gofal Sylfaenol a Chymunedol", "#b85000"),
            FamilySpec("Urgent & Clinical Platforms", "Llwyfannau Brys a Chlinigol", "#8c1d40"),
            FamilySpec(
                "Digital Standards & Interoperability",
                "Safonau Digidol a Rhyngweithrededd",
                "#475569",
            ),
            FamilySpec(
                "Legacy Hospital Records",
                "Cofnodion Ysbyty Hŷn",
                "#64748b",
                retired=True,
            ),
        ),
        categories=PUBLIC_SITE_CATEGORIES,
        organisations=NHS_WALES_ORGANISATIONS,
        tags=(
            *SEEDED_TAGS,
            TagSpec("Interoperability", "Rhyngweithrededd"),
            TagSpec("Clinical workflow", "Llif gwaith clinigol"),
            TagSpec("Outpatients", "Cleifion allanol"),
            TagSpec("Mobile first", "Symudol yn gyntaf"),
            TagSpec("Integration", "Integreiddio"),
            TagSpec("Legacy migration", "Mudo hen systemau", retired=True),
        ),
    ),
    CWM_AUR_SLUG: TenantListsSpec(
        families=(
            FamilySpec("Community Care", "Gofal Cymunedol", "#b35c00"),
            FamilySpec("Hospital Systems", "Systemau Ysbyty", "#3a5dae"),
            FamilySpec("Mental Health & Wellbeing", "Iechyd Meddwl a Llesiant", "#5c3d99"),
            FamilySpec(
                "Scheduled & Outpatient Care",
                "Gofal wedi'i Drefnu a Chleifion Allanol",
                "#0e7c7b",
            ),
            FamilySpec(
                "Estates & Corporate Digital",
                "Ystadau a Digidol Corfforaethol",
                "#4b5d67",
            ),
            FamilySpec(
                "Legacy Paper Referrals",
                "Atgyfeiriadau Papur Hŷn",
                "#66707a",
                retired=True,
            ),
        ),
        categories=(
            *PUBLIC_SITE_CATEGORIES,
            CategorySpec(
                "preventative-local-care",
                "Preventative & Local Care",
                "Gofal Ataliol a Lleol",
            ),
        ),
        organisations=(
            _ORG_BY_CODE["National"],
            _ORG_BY_CODE["HDUHB"],
            _ORG_BY_CODE["PTHB"],
            _ORG_BY_CODE["SBUHB"],
            _ORG_BY_CODE["WAST"],
            OrganisationSpec(
                "ca-acute",
                "CA-ACUTE",
                "Cwm Aur Acute",
                "Cwm Aur Acute Hospitals",
                "Ysbytai Acíwt Cwm Aur",
            ),
            OrganisationSpec(
                "ca-comm",
                "CA-COMM",
                "Cwm Aur Community",
                "Cwm Aur Community Health Clusters",
                "Clystyrau Iechyd Cymunedol Cwm Aur",
            ),
            OrganisationSpec(
                "ca-mh",
                "CA-MH",
                "Cwm Aur Mental Health",
                "Cwm Aur Mental Health & Crisis Teams",
                "Timau Iechyd Meddwl ac Argyfwng Cwm Aur",
            ),
        ),
        tags=(
            TagSpec("Welsh language", "Y Gymraeg"),
            TagSpec("Patient safety", "Diogelwch cleifion"),
            TagSpec("Rural access", "Mynediad gwledig"),
            TagSpec("Bed flow", "Llif gwelyau"),
            TagSpec("Discharge planning", "Cynllunio rhyddhau"),
            TagSpec("Paperless", "Di-bapur"),
            TagSpec("Carer support", "Cymorth i ofalwyr"),
            TagSpec("Fax workflows", "Llifau ffacs", retired=True),
        ),
    ),
    GLAN_MOR_SLUG: TenantListsSpec(
        families=(
            FamilySpec("Cancer & Oncology", "Canser ac Oncoleg", "#7c2855"),
            FamilySpec("Genomics & Precision Medicine", "Genomeg a Meddygaeth Fanwl", "#006d77"),
            FamilySpec("Diagnostics & Imaging", "Diagnosteg a Delweddu", "#1d4e89"),
            FamilySpec("Patient Support & Survivorship", "Cymorth i Gleifion a Goroesi", "#2d6a4f"),
            FamilySpec("Clinical Trials & Research", "Treialon Clinigol ac Ymchwil", "#9a5b13"),
            FamilySpec(
                "Legacy Paper Charts",
                "Siartiau Papur Hŷn",
                "#6b7280",
                retired=True,
            ),
        ),
        categories=(
            CategorySpec("specialist-oncology", "Specialist Oncology", "Oncoleg Arbenigol"),
            CategorySpec(
                "genomics-labs",
                "Genomics & Specialist Labs",
                "Genomeg a Labordai Arbenigol",
            ),
            CategorySpec("imaging-screening", "Imaging & Screening", "Delweddu a Sgrinio"),
            CategorySpec(
                "clinical-research",
                "Clinical Research & Trials",
                "Ymchwil a Threialon Clinigol",
            ),
            CategorySpec(
                "patient-support",
                "Patient & Carer Support",
                "Cymorth i Gleifion a Gofalwyr",
            ),
        ),
        organisations=(
            _ORG_BY_CODE["National"],
            _ORG_BY_CODE["VUNHST"],
            _ORG_BY_CODE["CAVUHB"],
            _ORG_BY_CODE["SBUHB"],
            _ORG_BY_CODE["BCUHB"],
            OrganisationSpec(
                "gm-cancer",
                "GM-CANCER",
                "Glan Môr Cancer Centre",
                "Glan Môr Regional Cancer Centre",
                "Canolfan Ganser Ranbarthol Glan Môr",
            ),
            OrganisationSpec(
                "gm-genomics",
                "GM-GENOMICS",
                "Wales Genomics Service",
                "All Wales Medical Genomics Service",
                "Gwasanaeth Genomeg Feddygol Cymru Gyfan",
            ),
            OrganisationSpec(
                "gm-trials",
                "GM-TRIALS",
                "Glan Môr Research Hub",
                "Glan Môr Clinical Trials & Biobank Hub",
                "Hyb Treialon Clinigol a Biofanc Glan Môr",
            ),
        ),
        tags=(
            TagSpec("Clinical safety", "Diogelwch clinigol"),
            TagSpec("Welsh language", "Y Gymraeg"),
            TagSpec("Genomic data", "Data genomig"),
            TagSpec("MDT coordination", "Cydgysylltu MDT"),
            TagSpec("Patient portal", "Porth cleifion"),
            TagSpec("Research ethics", "Moeseg ymchwil"),
            TagSpec("Accessibility", "Hygyrchedd"),
            TagSpec("Information governance", "Llywodraethu gwybodaeth"),
            TagSpec("Paper consent", "Caniatâd papur", retired=True),
        ),
    ),
}
