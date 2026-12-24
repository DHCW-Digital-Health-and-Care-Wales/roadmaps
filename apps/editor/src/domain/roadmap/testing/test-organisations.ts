import type { Organisation } from "../organisation"

/**
 * Organisations for tests (test code only), in no useful order: All Wales and the ones
 * the tests' items name, with the real ids, abbreviations and names (ADR-014).
 */
export const TEST_ORGANISATIONS: readonly Organisation[] = [
  {
    id: "sbuhb",
    abbreviation: { en: "SBUHB", cy: "" },
    shortName: { en: "Swansea Bay", cy: "Bae Abertawe" },
    name: {
      en: "Swansea Bay University Health Board",
      cy: "Bwrdd Iechyd Prifysgol Bae Abertawe",
    },
    national: false,
    retiredAt: null,
  },
  {
    id: "national",
    abbreviation: null,
    shortName: { en: "All Wales", cy: "Cymru gyfan" },
    name: { en: "All Wales (national)", cy: "Cymru gyfan (cenedlaethol)" },
    national: true,
    retiredAt: null,
  },
  {
    id: "cavuhb",
    abbreviation: { en: "CAVUHB", cy: "" },
    shortName: { en: "Cardiff and Vale", cy: "Caerdydd a’r Fro" },
    name: {
      en: "Cardiff and Vale University Health Board",
      cy: "Bwrdd Iechyd Prifysgol Caerdydd a’r Fro",
    },
    national: false,
    retiredAt: null,
  },
  {
    id: "bcuhb",
    abbreviation: { en: "BCUHB", cy: "" },
    shortName: { en: "Betsi Cadwaladr", cy: "Betsi Cadwaladr" },
    name: {
      en: "Betsi Cadwaladr University Health Board",
      cy: "Bwrdd Iechyd Prifysgol Betsi Cadwaladr",
    },
    national: false,
    retiredAt: null,
  },
  {
    id: "hduhb",
    abbreviation: { en: "HDUHB", cy: "" },
    shortName: { en: "Hywel Dda", cy: "Hywel Dda" },
    name: {
      en: "Hywel Dda University Health Board",
      cy: "Bwrdd Iechyd Prifysgol Hywel Dda",
    },
    national: false,
    retiredAt: null,
  },
  {
    id: "phw",
    abbreviation: { en: "PHW", cy: "ICC" },
    shortName: { en: "Public Health Wales", cy: "Iechyd Cyhoeddus Cymru" },
    name: { en: "Public Health Wales", cy: "Iechyd Cyhoeddus Cymru" },
    national: false,
    retiredAt: null,
  },
  {
    id: "heiw",
    abbreviation: { en: "HEIW", cy: "AaGIC" },
    shortName: { en: "HEIW", cy: "AaGIC" },
    name: {
      en: "Health Education and Improvement Wales",
      cy: "Addysg a Gwella Iechyd Cymru",
    },
    national: false,
    retiredAt: null,
  },
]

/** An organisation no longer offered, kept by the items that name it (STY-271). */
export const RETIRED_ORGANISATION: Organisation = {
  id: "vunhst",
  abbreviation: { en: "VUNHST", cy: "" },
  shortName: { en: "Velindre", cy: "Felindre" },
  name: {
    en: "Velindre University NHS Trust",
    cy: "Ymddiriedolaeth GIG Prifysgol Felindre",
  },
  national: false,
  retiredAt: "2026-12-01T09:00:00Z",
}
