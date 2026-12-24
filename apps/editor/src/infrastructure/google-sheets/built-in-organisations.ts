import type { Organisation } from "@/domain/roadmap/organisation"

/** An organisation, and how an `Organisations` cell spells it, known only here (ADR-002). */
interface BuiltInOrganisation {
  readonly sheetValue: string
  readonly organisation: Organisation
}

const localised = ([en, cy]: [string, string]) => ({ en, cy })

const organisation = (
  id: string,
  sheetValue: string,
  abbreviation: [string, string] | null,
  shortName: [string, string],
  name: [string, string],
  national = false,
): BuiltInOrganisation => ({
  sheetValue,
  organisation: {
    id,
    abbreviation: abbreviation && localised(abbreviation),
    shortName: localised(shortName),
    name: localised(name),
    national,
    retiredAt: null,
  },
})

/**
 * The organisations, built in because the spreadsheet has no `Organisations` tab
 * (ADR-014): the public site's list, in its order, which is where its parser's order
 * stays (`apps/public-site/scripts/sheet-lists.ts`). A Welsh abbreviation is here only
 * where the body uses it on its own Welsh-language site (STY-272 S3), and awaits the
 * fluent Welsh speaker's review before launch (ADR-008); "" shows the English one.
 */
export const BUILT_IN_ORGANISATIONS: readonly BuiltInOrganisation[] = [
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
