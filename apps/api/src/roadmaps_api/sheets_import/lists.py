"""The sheet's built-in categories and organisations, as the public site names them.

A sheet names a category by its English name and an organisation by its code alone, so
their other names are here, copied from `apps/public-site/scripts/sheet-lists.ts`
(`STY-164` D5), in its display order. `tools/seed/lists.py` is not in the production
image, and three of its organisations' names differ, so the import keeps its own.
"""

from dataclasses import dataclass
from typing import Final


@dataclass(frozen=True)
class BuiltInCategory:
    key: str
    name_en: str
    name_cy: str
    position: int


@dataclass(frozen=True)
class BuiltInOrganisation:
    key: str
    code: str
    short_name_en: str
    short_name_cy: str
    name_en: str
    name_cy: str
    national: bool


def _categories(*entries: tuple[str, str, str]) -> tuple[BuiltInCategory, ...]:
    return tuple(
        BuiltInCategory(key=key, name_en=en, name_cy=cy, position=position)
        for position, (key, en, cy) in enumerate(entries, start=1)
    )


BUILT_IN_CATEGORIES: Final = _categories(
    ("public-health-apps", "Public Health & Apps", "Iechyd y Cyhoedd ac Apiau"),
    (
        "gp-community-services",
        "GP & Community Services",
        "Meddygon Teulu a Gwasanaethau Cymunedol",
    ),
    ("tests-scans-results", "Tests, Scans & Results", "Profion, Sganiau a Chanlyniadau"),
    ("urgent-emergency-care", "Urgent & Emergency Care", "Gofal Brys ac Argyfwng"),
    ("hospital-specialist-care", "Hospital & Specialist Care", "Gofal Ysbyty ac Arbenigol"),
    ("national-systems-data", "National Systems & Data", "Systemau a Data Cenedlaethol"),
)


def _organisation(
    key: str,
    code: str,
    short_name: tuple[str, str],
    name: tuple[str, str],
    *,
    national: bool = False,
) -> BuiltInOrganisation:
    return BuiltInOrganisation(
        key=key,
        code=code,
        short_name_en=short_name[0],
        short_name_cy=short_name[1],
        name_en=name[0],
        name_cy=name[1],
        national=national,
    )


BUILT_IN_ORGANISATIONS: Final = (
    _organisation(
        "national",
        "National",
        ("All Wales", "Cymru gyfan"),
        ("All Wales (national)", "Cymru gyfan (cenedlaethol)"),
        national=True,
    ),
    _organisation(
        "abuhb",
        "ABUHB",
        ("Aneurin Bevan", "Aneurin Bevan"),
        ("Aneurin Bevan University Health Board", "Bwrdd Iechyd Prifysgol Aneurin Bevan"),
    ),
    _organisation(
        "bcuhb",
        "BCUHB",
        ("Betsi Cadwaladr", "Betsi Cadwaladr"),
        ("Betsi Cadwaladr University Health Board", "Bwrdd Iechyd Prifysgol Betsi Cadwaladr"),
    ),
    _organisation(
        "cavuhb",
        "CAVUHB",
        ("Cardiff and Vale", "Caerdydd a\u2019r Fro"),
        (
            "Cardiff and Vale University Health Board",
            "Bwrdd Iechyd Prifysgol Caerdydd a\u2019r Fro",
        ),
    ),
    _organisation(
        "ctmuhb",
        "CTMUHB",
        ("Cwm Taf Morgannwg", "Cwm Taf Morgannwg"),
        ("Cwm Taf Morgannwg University Health Board", "Bwrdd Iechyd Prifysgol Cwm Taf Morgannwg"),
    ),
    _organisation(
        "hduhb",
        "HDUHB",
        ("Hywel Dda", "Hywel Dda"),
        ("Hywel Dda University Health Board", "Bwrdd Iechyd Prifysgol Hywel Dda"),
    ),
    _organisation(
        "pthb",
        "PTHB",
        ("Powys", "Powys"),
        ("Powys Teaching Health Board", "Bwrdd Iechyd Addysgu Powys"),
    ),
    _organisation(
        "sbuhb",
        "SBUHB",
        ("Swansea Bay", "Bae Abertawe"),
        ("Swansea Bay University Health Board", "Bwrdd Iechyd Prifysgol Bae Abertawe"),
    ),
    _organisation(
        "vunhst",
        "VUNHST",
        ("Velindre", "Felindre"),
        ("Velindre University NHS Trust", "Ymddiriedolaeth GIG Prifysgol Felindre"),
    ),
    _organisation(
        "wast",
        "WAST",
        ("Welsh Ambulance Services", "Gwasanaethau Ambiwlans Cymru"),
        (
            "Welsh Ambulance Services University NHS Trust",
            "Ymddiriedolaeth GIG Prifysgol Gwasanaethau Ambiwlans Cymru",
        ),
    ),
    _organisation(
        "phw",
        "PHW",
        ("Public Health Wales", "Iechyd Cyhoeddus Cymru"),
        ("Public Health Wales", "Iechyd Cyhoeddus Cymru"),
    ),
    _organisation(
        "heiw",
        "HEIW",
        ("HEIW", "AaGIC"),
        ("Health Education and Improvement Wales", "Addysg a Gwella Iechyd Cymru"),
    ),
    _organisation(
        "dhcw",
        "DHCW",
        ("Digital Health and Care Wales", "Iechyd a Gofal Digidol Cymru"),
        ("Digital Health and Care Wales", "Iechyd a Gofal Digidol Cymru"),
    ),
    _organisation(
        "pi",
        "P&I",
        ("Performance and Improvement", "Perfformiad a Gwella"),
        ("NHS Wales Performance and Improvement", "Perfformiad a Gwella GIG Cymru"),
    ),
)
