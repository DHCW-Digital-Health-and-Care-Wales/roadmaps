/**
 * The sheet's dropdown lists, which the sheet adapter (parse-roadmap.ts) turns into
 * the snapshot's categories and organisations. A sheet names a category by its
 * English name and an organisation by its code alone, so their other names are here.
 * The categories are the ones DHCW's tenant is seeded with too
 * (apps/api/tools/seed/lists.py); some organisations' names there differ.
 */
import type {
  BuiltInCategoryKey,
  CategoryRef,
  OrganisationRef,
} from "../src/lib/types.ts"

const categories: [BuiltInCategoryKey, string, string][] = [
  ["public-health-apps", "Public Health & Apps", "Iechyd y Cyhoedd ac Apiau"],
  [
    "gp-community-services",
    "GP & Community Services",
    "Meddygon Teulu a Gwasanaethau Cymunedol",
  ],
  [
    "tests-scans-results",
    "Tests, Scans & Results",
    "Profion, Sganiau a Chanlyniadau",
  ],
  [
    "urgent-emergency-care",
    "Urgent & Emergency Care",
    "Gofal Brys ac Argyfwng",
  ],
  [
    "hospital-specialist-care",
    "Hospital & Specialist Care",
    "Gofal Ysbyty ac Arbenigol",
  ],
  [
    "national-systems-data",
    "National Systems & Data",
    "Systemau a Data Cenedlaethol",
  ],
]

/** The "Category" column's values, by English name, in display order. */
export const SHEET_CATEGORIES: CategoryRef[] = categories.map(
  ([key, en, cy], index) => ({ key, name: { en, cy }, position: index + 1 }),
)

const organisation = (
  key: string,
  code: string,
  shortName: [string, string],
  name: [string, string],
  national = false,
): OrganisationRef => ({
  key,
  code,
  shortName: { en: shortName[0], cy: shortName[1] },
  name: { en: name[0], cy: name[1] },
  national,
})

/** The "Organisations" column's values, each a code, in display order. */
export const SHEET_ORGANISATIONS: OrganisationRef[] = [
  organisation(
    "national",
    "National",
    ["All Wales", "Cymru gyfan"],
    ["All Wales (national)", "Cymru gyfan (cenedlaethol)"],
    true,
  ),
  organisation(
    "abuhb",
    "ABUHB",
    ["Aneurin Bevan", "Aneurin Bevan"],
    [
      "Aneurin Bevan University Health Board",
      "Bwrdd Iechyd Prifysgol Aneurin Bevan",
    ],
  ),
  organisation(
    "bcuhb",
    "BCUHB",
    ["Betsi Cadwaladr", "Betsi Cadwaladr"],
    [
      "Betsi Cadwaladr University Health Board",
      "Bwrdd Iechyd Prifysgol Betsi Cadwaladr",
    ],
  ),
  organisation(
    "cavuhb",
    "CAVUHB",
    ["Cardiff and Vale", "Caerdydd a’r Fro"],
    [
      "Cardiff and Vale University Health Board",
      "Bwrdd Iechyd Prifysgol Caerdydd a’r Fro",
    ],
  ),
  organisation(
    "ctmuhb",
    "CTMUHB",
    ["Cwm Taf Morgannwg", "Cwm Taf Morgannwg"],
    [
      "Cwm Taf Morgannwg University Health Board",
      "Bwrdd Iechyd Prifysgol Cwm Taf Morgannwg",
    ],
  ),
  organisation(
    "hduhb",
    "HDUHB",
    ["Hywel Dda", "Hywel Dda"],
    ["Hywel Dda University Health Board", "Bwrdd Iechyd Prifysgol Hywel Dda"],
  ),
  organisation(
    "pthb",
    "PTHB",
    ["Powys", "Powys"],
    ["Powys Teaching Health Board", "Bwrdd Iechyd Addysgu Powys"],
  ),
  organisation(
    "sbuhb",
    "SBUHB",
    ["Swansea Bay", "Bae Abertawe"],
    [
      "Swansea Bay University Health Board",
      "Bwrdd Iechyd Prifysgol Bae Abertawe",
    ],
  ),
  organisation(
    "vunhst",
    "VUNHST",
    ["Velindre", "Felindre"],
    ["Velindre University NHS Trust", "Ymddiriedolaeth GIG Prifysgol Felindre"],
  ),
  organisation(
    "wast",
    "WAST",
    ["Welsh Ambulance Services", "Gwasanaethau Ambiwlans Cymru"],
    [
      "Welsh Ambulance Services University NHS Trust",
      "Ymddiriedolaeth GIG Prifysgol Gwasanaethau Ambiwlans Cymru",
    ],
  ),
  organisation(
    "phw",
    "PHW",
    ["Public Health Wales", "Iechyd Cyhoeddus Cymru"],
    ["Public Health Wales", "Iechyd Cyhoeddus Cymru"],
  ),
  organisation(
    "heiw",
    "HEIW",
    ["HEIW", "AaGIC"],
    ["Health Education and Improvement Wales", "Addysg a Gwella Iechyd Cymru"],
  ),
  organisation(
    "dhcw",
    "DHCW",
    ["Digital Health and Care Wales", "Iechyd a Gofal Digidol Cymru"],
    ["Digital Health and Care Wales", "Iechyd a Gofal Digidol Cymru"],
  ),
  organisation(
    "pi",
    "P&I",
    ["Performance and Improvement", "Perfformiad a Gwella"],
    ["NHS Wales Performance and Improvement", "Perfformiad a Gwella GIG Cymru"],
  ),
]
