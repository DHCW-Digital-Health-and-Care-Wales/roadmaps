import { describe, expect, it } from "vitest"
import { itemMatches } from "./roadmap-helpers"
import { findOrganisation, getRoadmaps, setRoadmaps } from "./roadmaps"
import { NO_ORG_FILTER, type Organisation } from "./types"
import {
  dataPathFor,
  orgFilterFromSearch,
  pathFor,
  routeFromPath,
  viewFromSearch,
  withOrgFilter,
} from "./router"

describe("routeFromPath", () => {
  it.each([
    ["/product-roadmaps/", null, null],
    ["/product-roadmaps/index.html", null, null],
    ["/product-roadmaps", null, null],
    ["/elsewhere/en/producta/", null, null],
    ["/product-roadmaps/en/", "en", null],
    ["/product-roadmaps/cy", "cy", null],
    ["/product-roadmaps/cy/index.html", "cy", null],
    ["/product-roadmaps/en/producta/", "en", "producta"],
    ["/product-roadmaps/cy/producta", "cy", "producta"],
    ["/product-roadmaps/en/producta/index.html", "en", "producta"],
    ["/product-roadmaps/en/cy/", "en", "cy"],
    ["/product-roadmaps/en/%E0/", "en", "%E0"],
    ["/product-roadmaps/producta/", null, "producta"],
  ])("%s gives %s and %s", (path, lang, slug) => {
    expect(routeFromPath(path)).toEqual({ lang, slug })
  })
})

describe("viewFromSearch", () => {
  it.each([
    ["", "cards"],
    ["?view=cards", "cards"],
    ["?view=LIST", "cards"],
    ["?view=list", "list"],
    ["?x=1&view=list", "list"],
  ])("%s gives %s", (search, view) => {
    expect(viewFromSearch(search)).toBe(view)
  })
})

describe("pathFor", () => {
  it("puts every page under its language", () => {
    expect(pathFor("en", null)).toBe("/product-roadmaps/en/")
    expect(pathFor("cy", "producta")).toBe("/product-roadmaps/cy/producta/")
  })

  it("publishes data once for both languages", () => {
    expect(dataPathFor("producta")).toBe(
      "/product-roadmaps/producta/roadmap.json",
    )
  })
})

// An organisation the example data names.
const organisation = (key: string): Organisation => {
  const found = findOrganisation(key)
  if (!found) throw new Error(`The example data has no organisation ${key}`)
  return found
}
const cardiff = organisation("cavuhb")
const national = organisation("national")

describe("orgFilterFromSearch", () => {
  it.each([
    ["", NO_ORG_FILTER],
    ["?org=cavuhb", { org: cardiff, includeNational: true }],
    ["?view=list&org=cavuhb&all=no", { org: cardiff, includeNational: false }],
    ["?org=cavuhb&all=yes", { org: cardiff, includeNational: true }],
    ["?org=national&all=no", { org: national, includeNational: true }],
    ["?org=CAVUHB", NO_ORG_FILTER],
    ["?org=nowhere&all=no", NO_ORG_FILTER],
    ["?org=wast", NO_ORG_FILTER],
    ["?all=no", NO_ORG_FILTER],
  ])("%s gives %o", (search, filter) => {
    expect(orgFilterFromSearch(search)).toEqual(filter)
  })
})

// DEF-065: abbreviations that fold alike, `P&I` and `PI`, are told apart by key.
it("filters by one of two organisations whose abbreviations differ in punctuation alone", () => {
  const initial = getRoadmaps()
  const [first] = initial
  if (!first) throw new Error("The example data has no roadmap")
  const organisations = [
    { ...cardiff, key: "pi", abbreviation: { en: "P&I", cy: "" } },
    { ...cardiff, key: "pi-2", abbreviation: { en: "PI", cy: "" } },
  ]
  setRoadmaps([{ ...first, organisations }])
  try {
    const item = {
      title: { en: "Card", cy: "" },
      description: { en: "", cy: "" },
      organisations: ["pi-2"],
    }
    const matches = (search: string) =>
      itemMatches(item, orgFilterFromSearch(search))
    expect(orgFilterFromSearch("?org=pi").org?.key).toBe("pi")
    expect(orgFilterFromSearch("?org=pi-2").org?.key).toBe("pi-2")
    expect([matches("?org=pi"), matches("?org=pi-2")]).toEqual([false, true])
  } finally {
    setRoadmaps(initial)
  }
})

describe("withOrgFilter", () => {
  const page = "/product-roadmaps/en/producta/"

  it("adds the filter, keeping other params and the hash", () => {
    expect(
      withOrgFilter(`${page}?view=list#roadmap`, {
        org: cardiff,
        includeNational: false,
      }),
    ).toBe(`${page}?view=list&org=cavuhb&all=no#roadmap`)
    expect(withOrgFilter(page, { org: national, includeNational: false })).toBe(
      `${page}?org=national`,
    )
  })

  it("replaces or removes a filter already there", () => {
    expect(
      withOrgFilter(`${page}?org=cavuhb&all=no`, {
        org: organisation("sbuhb"),
        includeNational: true,
      }),
    ).toBe(`${page}?org=sbuhb`)
    expect(withOrgFilter(`${page}?org=cavuhb&all=no`, NO_ORG_FILTER)).toBe(page)
  })

  it("round-trips through orgFilterFromSearch", () => {
    const filter = { org: organisation("sbuhb"), includeNational: false }
    const href = withOrgFilter(page, filter)
    expect(orgFilterFromSearch(href.slice(href.indexOf("?")))).toEqual(filter)
  })
})
