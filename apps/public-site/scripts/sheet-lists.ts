/**
 * The sheet's dropdown lists, which the sheet adapter (parse-roadmap.ts) turns into
 * the snapshot's categories and organisations. A sheet names a category by its
 * English name and an organisation by its `sheetValue` alone, so their other names are
 * here. The API's Sheets import and DHCW's seeded tenant hold the same ones
 * (apps/api/src/roadmaps_api/sheets_import/lists.py), and the editor the same
 * organisations (apps/editor/src/infrastructure/google-sheets/built-in-organisations.ts),
 * each held to this file by its test.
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

/** An organisation, and how a sheet's cell spells it, which the snapshot never holds. */
export interface SheetOrganisation {
  sheetValue: string
  organisation: OrganisationRef
}

const localised = ([en, cy]: [string, string]) => ({ en, cy })

const organisation = (
  key: string,
  sheetValue: string,
  abbreviation: [string, string] | null,
  shortName: [string, string],
  name: [string, string],
  national = false,
): SheetOrganisation => ({
  sheetValue,
  organisation: {
    key,
    ...(abbreviation && { abbreviation: localised(abbreviation) }),
    shortName: localised(shortName),
    name: localised(name),
    national,
  },
})

/**
 * The "Organisations" column's values, in display order. A Welsh abbreviation is here
 * only where the body uses it on its own Welsh-language site (STY-272 S3), and awaits
 * the fluent Welsh speaker's review before launch (ADR-008); "" shows the English one.
 */
export const SHEET_ORGANISATIONS: SheetOrganisation[] = [
  organisation(
    "national",
    "National",
    null,
    ["All Wales", "Cymru gyfan"],
    ["All Wales (national)", "Cymru gyfan (cenedlaethol)"],
    true,
  ),
  organisation(
    "abuhb",
    "ABUHB",
    ["ABUHB", ""],
    ["Aneurin Bevan", "Aneurin Bevan"],
    [
      "Aneurin Bevan University Health Board",
      "Bwrdd Iechyd Prifysgol Aneurin Bevan",
    ],
  ),
  organisation(
    "bcuhb",
    "BCUHB",
    ["BCUHB", ""],
    ["Betsi Cadwaladr", "Betsi Cadwaladr"],
    [
      "Betsi Cadwaladr University Health Board",
      "Bwrdd Iechyd Prifysgol Betsi Cadwaladr",
    ],
  ),
  organisation(
    "cavuhb",
    "CAVUHB",
    ["CAVUHB", ""],
    ["Cardiff and Vale", "Caerdydd a’r Fro"],
    [
      "Cardiff and Vale University Health Board",
      "Bwrdd Iechyd Prifysgol Caerdydd a’r Fro",
    ],
  ),
  organisation(
    "ctmuhb",
    "CTMUHB",
    ["CTMUHB", ""],
    ["Cwm Taf Morgannwg", "Cwm Taf Morgannwg"],
    [
      "Cwm Taf Morgannwg University Health Board",
      "Bwrdd Iechyd Prifysgol Cwm Taf Morgannwg",
    ],
  ),
  organisation(
    "hduhb",
    "HDUHB",
    ["HDUHB", ""],
    ["Hywel Dda", "Hywel Dda"],
    ["Hywel Dda University Health Board", "Bwrdd Iechyd Prifysgol Hywel Dda"],
  ),
  organisation(
    "pthb",
    "PTHB",
    ["PTHB", "BIAP"],
    ["Powys", "Powys"],
    ["Powys Teaching Health Board", "Bwrdd Iechyd Addysgu Powys"],
  ),
  organisation(
    "sbuhb",
    "SBUHB",
    ["SBUHB", ""],
    ["Swansea Bay", "Bae Abertawe"],
    [
      "Swansea Bay University Health Board",
      "Bwrdd Iechyd Prifysgol Bae Abertawe",
    ],
  ),
  organisation(
    "vunhst",
    "VUNHST",
    ["VUNHST", ""],
    ["Velindre", "Felindre"],
    ["Velindre University NHS Trust", "Ymddiriedolaeth GIG Prifysgol Felindre"],
  ),
  organisation(
    "wast",
    "WAST",
    ["WAST", ""],
    ["Welsh Ambulance Services", "Gwasanaethau Ambiwlans Cymru"],
    [
      "Welsh Ambulance Services University NHS Trust",
      "Ymddiriedolaeth GIG Prifysgol Gwasanaethau Ambiwlans Cymru",
    ],
  ),
  organisation(
    "phw",
    "PHW",
    ["PHW", "ICC"],
    ["Public Health Wales", "Iechyd Cyhoeddus Cymru"],
    ["Public Health Wales", "Iechyd Cyhoeddus Cymru"],
  ),
  organisation(
    "heiw",
    "HEIW",
    ["HEIW", "AaGIC"],
    ["HEIW", "AaGIC"],
    ["Health Education and Improvement Wales", "Addysg a Gwella Iechyd Cymru"],
  ),
  organisation(
    "dhcw",
    "DHCW",
    ["DHCW", "IGDC"],
    ["Digital Health and Care Wales", "Iechyd a Gofal Digidol Cymru"],
    ["Digital Health and Care Wales", "Iechyd a Gofal Digidol Cymru"],
  ),
  organisation(
    "pi",
    "P&I",
    ["P&I", ""],
    ["Performance and Improvement", "Perfformiad a Gwella"],
    ["NHS Wales Performance and Improvement", "Perfformiad a Gwella GIG Cymru"],
  ),
]
