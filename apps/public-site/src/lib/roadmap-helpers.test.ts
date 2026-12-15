import { describe, expect, it } from "vitest"
import { catalogues, type Sentence, type SentencePart } from "../i18n"
import {
  countInParentheses,
  countItems,
  emptyText,
  filterGroups,
  filterItems,
  formatDate,
  groupByCategory,
  isExpandable,
  itemMatches,
  itemsStatus,
  matchesSearch,
  organisationsWithWork,
  placementHeading,
  placementHeadingId,
  roadmapGroups,
  roadmapsStatus,
  titleWithFamily,
  categoryTiles,
} from "./roadmap-helpers"
import { organisationDirectory } from "./organisations"
import {
  type CategoryRef,
  type Organisation,
  type Roadmap,
  NO_ORG_FILTER,
  type OrgFilter,
} from "./types"
import fixture from "../../e2e/fixtures/roadmaps.json"

const snapshot = fixture as Roadmap[]

const { en, cy } = catalogues

const loc = (en: string) => ({ en, cy: "" })

// In the fixture, ProductA has 5 of its 9 items for Cardiff and Vale counting
// all-Wales work (2 without), and ProductB 1 of 5 (0 without).
const [productA, productB] = snapshot
if (!productA || !productB)
  throw new Error("The example data has too few roadmaps")
const organisation = (id: string): Organisation => {
  const found = organisationDirectory(snapshot).find((o) => o.id === id)
  if (!found) throw new Error(`The example data has no organisation ${id}`)
  return found
}
const cardiff: OrgFilter = {
  org: organisation("cavuhb"),
  includeNational: true,
}
const cardiffOnly: OrgFilter = {
  org: organisation("cavuhb"),
  includeNational: false,
}
const allWales: OrgFilter = {
  org: organisation("national"),
  includeNational: true,
}
// An organisation with no Welsh names, as the public read API gives its short name.
const englishOnly: OrgFilter = {
  org: {
    ...organisation("cavuhb"),
    shortName: loc("Cardiff and Vale"),
    name: loc("Cardiff and Vale University Health Board"),
  },
  includeNational: false,
}
/** A sentence as `<Sentence>` renders it, any English in a Welsh one marked. */
function partHtml(part: SentencePart): string {
  if (typeof part === "string") return part
  if (part.kind === "marked") {
    return part.lang
      ? `<span lang="${part.lang}">${part.text}</span>`
      : part.text
  }
  if (part.kind === "sr-only") {
    return `<span class="sr-only">${part.parts.map(partHtml).join("")}</span>`
  }
  return ""
}
const html = (node: SentencePart | Sentence): string =>
  Array.isArray(node)
    ? node.map(partHtml).join("")
    : partHtml(node as SentencePart)
type ItemCount = Parameters<typeof itemsStatus>[0]
type ItemsStatusOptions = NonNullable<Parameters<typeof itemsStatus>[4]>

describe("isExpandable", () => {
  it.each([
    ["neither", {}, false],
    ["an outcome", { outcome: loc("Why") }, true],
    [
      "details",
      { details: { en: [{ text: "What", level: 0 }], cy: [] } },
      true,
    ],
  ])("is %s -> %s", (_, extra, expected) => {
    expect(
      isExpandable({ title: loc("T"), description: loc(""), ...extra }),
    ).toBe(expected)
  })
})

describe("titleWithFamily", () => {
  const localised = (en: string, cy = "") => ({ en, cy })

  it.each([
    [
      "puts the family in front of the title",
      {
        title: localised("Nursing Healthcare"),
        family: localised("Single Record"),
      },
      { en: "Single Record: Nursing Healthcare", cy: "" },
    ],
    [
      "is just the title when there is no family",
      { title: localised("Vaccines", "Brechlynnau"), family: localised("") },
      { en: "Vaccines", cy: "Brechlynnau" },
    ],
  ])("%s", (_, meta, expected) => {
    expect(titleWithFamily(meta)).toEqual(expected)
  })

  it("falls back to English for each part separately in Welsh", () => {
    expect(
      titleWithFamily({
        title: localised("Pathology", "Patholeg"),
        family: localised("Medicines & Diagnostics"),
      }).cy,
    ).toBe("Medicines & Diagnostics: Patholeg")
    expect(
      titleWithFamily({
        title: localised("Pathology"),
        family: localised(
          "Medicines & Diagnostics",
          "Meddyginiaethau a Diagnosteg",
        ),
      }).cy,
    ).toBe("Meddyginiaethau a Diagnosteg: Pathology")
  })

  it("ignores a family that has only Welsh, as the landing page card does", () => {
    expect(
      titleWithFamily({
        title: localised("Pathology", "Patholeg"),
        family: localised("", "Meddyginiaethau"),
      }),
    ).toEqual({ en: "Pathology", cy: "Patholeg" })
  })
})

describe("placementHeadingId", () => {
  it("prefixes horizons and sections differently", () => {
    expect(placementHeadingId("now")).toBe("horizon-now")
    expect(placementHeadingId("not-doing")).toBe("section-not-doing")
  })
})

describe("placementHeading", () => {
  it("names a horizon by its label and a section by its heading", () => {
    expect(placementHeading("now", en)).toBe("Now")
    expect(placementHeading("not-doing", cy)).toBe(
      "Ddim yn cael ei wneud ar hyn o bryd",
    )
  })
})

describe("roadmapGroups", () => {
  it("lists sections and horizons in page order, counting the top ones", () => {
    const groups = roadmapGroups(productA)
    expect(groups.map((g) => [g.id, g.glance])).toEqual([
      ["recently-delivered", true],
      ["now", true],
      ["next", true],
      ["later", true],
      ["delivered-this-year", false],
      ["not-doing", false],
    ])
  })

  it("keeps only matching items, with their place and the total", () => {
    const later = roadmapGroups(productA, cardiffOnly).find(
      (g) => g.id === "later",
    )
    expect(later?.items.map((shown) => shown.index)).toEqual([0])
    expect(later?.total).toBe(2)
  })
})

describe("itemMatches", () => {
  const item = (organisations?: string[]) => ({
    title: loc("Card"),
    description: loc(""),
    organisations,
  })

  it.each<[string, string[] | undefined, OrgFilter, boolean]>([
    ["anything without a filter", undefined, NO_ORG_FILTER, true],
    ["its own organisation", ["CAVUHB", "SBUHB"], cardiff, true],
    ["not another organisation", ["SBUHB"], cardiff, false],
    ["not an item with no organisations", undefined, cardiff, false],
    ["all-Wales work when included", ["National"], cardiff, true],
    ["not all-Wales work when left out", ["National"], cardiffOnly, false],
    ["all-Wales work for all of Wales", ["National"], allWales, true],
    ["not one organisation for all of Wales", ["CAVUHB"], allWales, false],
  ])("matches %s", (_, organisations, filter, expected) => {
    expect(itemMatches(item(organisations), filter)).toBe(expected)
  })
})

describe("filterItems", () => {
  it("keeps each matching item with its place in the full list", () => {
    expect(
      filterItems(productA.items.now, cardiffOnly).map((s) => s.index),
    ).toEqual([0])
    expect(
      filterItems(productA.items.now, cardiff).map((s) => s.index),
    ).toEqual([0, 2])
  })
})

describe("countItems", () => {
  it.each<[string, OrgFilter, { shown: number; total: number }]>([
    ["without a filter", NO_ORG_FILTER, { shown: 9, total: 9 }],
    [
      "for Cardiff and Vale with all-Wales work",
      cardiff,
      { shown: 5, total: 9 },
    ],
    ["for Cardiff and Vale alone", cardiffOnly, { shown: 2, total: 9 }],
    ["for all of Wales", allWales, { shown: 3, total: 9 }],
  ])(
    "counts matches across every section and horizon %s",
    (_, filter, count) => {
      expect(countItems(productA, filter)).toEqual(count)
    },
  )
})

describe("countInParentheses", () => {
  it.each([
    [{ shown: 5, total: 5 }, "(5)", "(5)"],
    [{ shown: 2, total: 5 }, "(2 of 5)", "(2 o 5)"],
  ])(
    "shows the total only when items are hidden: %o",
    (count, english, welsh) => {
      expect(countInParentheses(count, en)).toBe(english)
      expect(countInParentheses(count, cy)).toBe(welsh)
    },
  )
})

describe("emptyText", () => {
  it("names the organisation while the filter hides items", () => {
    expect(html(emptyText(NO_ORG_FILTER, 0, en, "en"))).toBe(
      "Nothing to show here yet.",
    )
    expect(html(emptyText(cardiff, 2, en, "en"))).toBe(
      "Nothing for Cardiff and Vale here.",
    )
    expect(html(emptyText(cardiff, 2, cy, "cy"))).toBe(
      "Dim byd ar gyfer Caerdydd a’r Fro yma.",
    )
  })

  it("marks an English short name on a Welsh page", () => {
    expect(html(emptyText(englishOnly, 2, cy, "cy"))).toBe(
      'Dim byd ar gyfer <span lang="en">Cardiff and Vale</span> yma.',
    )
  })

  it("says there is nothing yet when there are no items to hide", () => {
    expect(html(emptyText(cardiff, 0, en, "en"))).toBe(
      "Nothing to show here yet.",
    )
  })
})

describe("organisationsWithWork", () => {
  it("lists the organisations with any items, in display order", () => {
    expect(organisationsWithWork(snapshot).map((o) => o.id)).toEqual([
      "national",
      "bcuhb",
      "cavuhb",
      "hduhb",
      "sbuhb",
      "phw",
    ])
  })
})

describe("itemsStatus", () => {
  const cardiffName = "Cardiff and Vale University Health Board"

  it.each<[string, ItemCount, OrgFilter, ItemsStatusOptions, string]>([
    [
      "names the organisation in full, and any all-Wales work",
      { shown: 5, total: 9 },
      cardiff,
      {},
      `Showing 5 of 9 items for ${cardiffName}, including all-Wales work`,
    ],
    [
      "leaves all-Wales work out when asked",
      { shown: 5, total: 9 },
      cardiff,
      { withAllWales: false },
      `Showing 5 of 9 items for ${cardiffName}`,
    ],
    [
      "names no all-Wales work when it is left out of the filter",
      { shown: 5, total: 9 },
      cardiffOnly,
      {},
      `Showing 5 of 9 items for ${cardiffName}`,
    ],
    [
      "names all of Wales",
      { shown: 3, total: 9 },
      allWales,
      {},
      "Showing 3 of 9 items for All Wales (national)",
    ],
    [
      "gives the total without a filter",
      { shown: 9, total: 9 },
      NO_ORG_FILTER,
      {},
      "Showing all 9 items",
    ],
  ])("%s", (_, count, filter, options, expected) => {
    expect(html(itemsStatus(count, filter, en, "en", options))).toBe(expected)
  })

  it("is in Welsh too", () => {
    expect(
      html(itemsStatus({ shown: 9, total: 9 }, NO_ORG_FILTER, cy, "cy")),
    ).toBe("Yn dangos pob un o’r 9 eitem")
  })

  it("marks an English name on a Welsh page", () => {
    expect(
      html(itemsStatus({ shown: 5, total: 9 }, englishOnly, cy, "cy")),
    ).toBe(
      'Yn dangos 5 o 9 eitem ar gyfer <span lang="en">Cardiff and Vale University Health Board</span>',
    )
  })
})

describe("formatDate", () => {
  it.each([
    [
      "writes the day, month and year in English",
      "2026-06-01",
      "en",
      "1 June 2026",
    ],
    [
      "writes the day, month and year in Welsh",
      "2026-10-26",
      "cy",
      "26 Hydref 2026",
    ],
    ["returns an impossible date unchanged", "2026-13-01", "en", "2026-13-01"],
    ["returns other text unchanged", "soon", "cy", "soon"],
  ] as const)("%s", (_, date, lang, expected) => {
    expect(formatDate(date, { en, cy }[lang])).toBe(expected)
  })
})

// DHCW's built-in categories, by key, in their display order.
const BUILT_IN_POSITIONS: Record<string, number> = {
  "public-health-apps": 1,
  "gp-community-services": 2,
  "tests-scans-results": 3,
  "urgent-emergency-care": 4,
  "hospital-specialist-care": 5,
  "national-systems-data": 6,
}

const categoryRef = (
  key: string,
  position = BUILT_IN_POSITIONS[key] ?? 1,
): CategoryRef => ({ key, name: loc(`Name of ${key}`), position })

const roadmap = (
  slug: string,
  category: string | CategoryRef | null,
  title: { en: string; cy?: string },
  extra: Partial<Roadmap["meta"]> = {},
): Roadmap => ({
  ...productA,
  slug,
  meta: {
    ...productA.meta,
    title: { cy: "", ...title },
    category: typeof category === "string" ? categoryRef(category) : category,
    family: loc(""),
    ...extra,
  },
})

describe("groupByCategory", () => {
  const ids = (roadmaps: Roadmap[], lang: "en" | "cy" = "en") =>
    groupByCategory(roadmaps, lang).map((g) => [
      g.category.key,
      g.roadmaps.map((r) => r.slug),
    ])

  it("groups in category order, sorted by title, leaving out empty ones", () => {
    expect(
      ids([
        roadmap("zeta", "national-systems-data", { en: "Zeta" }),
        roadmap("beta", "public-health-apps", { en: "beta" }),
        roadmap("alpha", "public-health-apps", { en: "Álpha" }),
        roadmap("gamma", "gp-community-services", { en: "Gamma" }),
      ]),
    ).toEqual([
      ["public-health-apps", ["alpha", "beta"]],
      ["gp-community-services", ["gamma"]],
      ["national-systems-data", ["zeta"]],
    ])
  })

  it("orders categories by position then key, with the neutral look for an unknown key", () => {
    const groups = groupByCategory(
      [
        roadmap("a", "national-systems-data", { en: "A" }),
        roadmap("b", categoryRef("dentistry", 2), { en: "B" }),
        roadmap("c", "gp-community-services", { en: "C" }),
        roadmap("d", "public-health-apps", { en: "D" }),
      ],
      "en",
    )
    expect(groups.map((g) => g.category.key)).toEqual([
      "public-health-apps",
      "dentistry",
      "gp-community-services",
      "national-systems-data",
    ])
    expect(groups[1]?.category).toMatchObject({
      name: loc("Name of dentistry"),
      colour: "#5a6675",
    })
    expect(groups[0]?.category.colour).toBe("#0b7a5a")
  })

  it("puts roadmaps with no category in a last Other group", () => {
    expect(
      ids([
        roadmap("other", null, { en: "Other" }),
        roadmap("a", "hospital-specialist-care", { en: "A" }),
      ]),
    ).toEqual([
      ["hospital-specialist-care", ["a"]],
      [null, ["other"]],
    ])
  })

  it("sorts equal titles by slug", () => {
    const roadmaps = [
      roadmap("b-slug", "public-health-apps", { en: "Same" }),
      roadmap("a-slug", "public-health-apps", { en: "same" }),
    ]
    expect(ids(roadmaps)[0]?.[1]).toEqual(["a-slug", "b-slug"])
    expect(ids([...roadmaps].reverse())[0]?.[1]).toEqual(["a-slug", "b-slug"])
  })

  it("sorts by the Welsh title, falling back to English", () => {
    const roadmaps = [
      roadmap("one", "public-health-apps", { en: "Apple", cy: "Zebra" }),
      roadmap("two", "public-health-apps", { en: "Banana" }),
    ]
    expect(ids(roadmaps, "en")[0]?.[1]).toEqual(["one", "two"])
    expect(ids(roadmaps, "cy")[0]?.[1]).toEqual(["two", "one"])
  })
})

describe("matchesSearch", () => {
  const r = roadmap(
    "x",
    "",
    { en: "Vaccine service", cy: "Gwasanaeth brechu" },
    {
      family: { en: "Single Record", cy: "Cofnod" },
      serviceDescription: { en: "Helps pharmacies", cy: "" },
    },
  )

  it("matches title, family and summary, ignoring case and accents", () => {
    expect(matchesSearch(r, "", "en")).toBe(true)
    expect(matchesSearch(r, "VACCINE", "en")).toBe(true)
    expect(matchesSearch(r, "single", "en")).toBe(true)
    expect(matchesSearch(r, "pharmácies", "en")).toBe(true)
    expect(matchesSearch(r, "record vaccine", "en")).toBe(true)
    expect(matchesSearch(r, "record dentist", "en")).toBe(false)
  })

  it("searches the text shown in the current language", () => {
    expect(matchesSearch(r, "brechu", "cy")).toBe(true)
    expect(matchesSearch(r, "cofnod gwasanaeth", "cy")).toBe(true)
    expect(matchesSearch(r, "brechu", "en")).toBe(false)
    expect(matchesSearch(r, "vaccine", "cy")).toBe(false)
    // The summary has no Welsh, so the English shown is searched.
    expect(matchesSearch(r, "pharmacies", "cy")).toBe(true)
  })

  it("searches an English title shown on a Welsh page", () => {
    const english = roadmap("e", null, { en: "Pathology" })
    expect(matchesSearch(english, "patholog", "cy")).toBe(true)
  })

  it("does not search the generic intro shown when there is no description", () => {
    const bare = roadmap(
      "b",
      "",
      { en: "Pathology" },
      { serviceDescription: { en: "", cy: "" } },
    )
    for (const word of ["roadmap", "working", "direction", "later"]) {
      expect(matchesSearch(bare, word, "en")).toBe(false)
      expect(matchesSearch(bare, word, "cy")).toBe(false)
    }
  })

  it("ignores a family that has only Welsh, as the card hides it", () => {
    const welshFamily = roadmap(
      "w",
      "",
      { en: "Pathology", cy: "Patholeg" },
      { family: { en: "", cy: "Cofnod" } },
    )
    expect(matchesSearch(welshFamily, "cofnod", "cy")).toBe(false)
  })
})

describe("filterGroups", () => {
  const roadmaps = [
    roadmap("a", "public-health-apps", { en: "Vaccines" }),
    roadmap("b", "public-health-apps", { en: "Screening" }),
    roadmap("c", "national-systems-data", { en: "Data" }),
    roadmap("d", null, { en: "Misc vaccines" }),
  ]
  const groups = (query: string) =>
    filterGroups(roadmaps, query, "en").map((g) => [
      g.category.key,
      g.roadmaps.map((r) => r.slug),
    ])

  it("keeps every group for a blank query", () => {
    expect(groups(" ")).toEqual([
      ["public-health-apps", ["b", "a"]],
      ["national-systems-data", ["c"]],
      [null, ["d"]],
    ])
  })

  it("keeps only matching roadmaps and drops empty groups", () => {
    expect(groups("vaccines")).toEqual([
      ["public-health-apps", ["a"]],
      [null, ["d"]],
    ])
    expect(groups("nothing")).toEqual([])
  })

  it("keeps only roadmaps with work for the organisation", () => {
    const slugs = (query: string, filter: OrgFilter) =>
      filterGroups(snapshot, query, "en", filter).flatMap((g) =>
        g.roadmaps.map((r) => r.slug),
      )
    expect(slugs("", cardiff)).toEqual(["producta", "productb"])
    expect(slugs("", cardiffOnly)).toEqual(["producta"])
    expect(slugs(productB.meta.title.en, cardiff)).toEqual(["productb"])
    expect(slugs(productB.meta.title.en, cardiffOnly)).toEqual([])
  })
})

describe("roadmapsStatus", () => {
  it.each<[string, OrgFilter, string, string]>([
    ["", NO_ORG_FILTER, "14 roadmaps", "14 trywydd"],
    [
      "data",
      NO_ORG_FILTER,
      "Showing 12 of 14 roadmaps",
      "Yn dangos 12 o 14 trywydd",
    ],
    [
      "",
      cardiff,
      "Showing 12 of 14 roadmaps for Cardiff and Vale, including all-Wales work",
      "Yn dangos 12 o 14 trywydd ar gyfer Caerdydd a’r Fro, gan gynnwys gwaith Cymru gyfan",
    ],
    [
      "",
      cardiffOnly,
      "Showing 12 of 14 roadmaps for Cardiff and Vale",
      "Yn dangos 12 o 14 trywydd ar gyfer Caerdydd a’r Fro",
    ],
    [
      "",
      allWales,
      "Showing 12 of 14 roadmaps for All Wales",
      "Yn dangos 12 o 14 trywydd ar gyfer Cymru gyfan",
    ],
  ])('for "%s" and %o is "%s"', (query, filter, english, welsh) => {
    expect(html(roadmapsStatus(12, 14, query, filter, en, "en"))).toBe(english)
    expect(html(roadmapsStatus(12, 14, query, filter, cy, "cy"))).toBe(welsh)
  })

  it("marks an English short name on a Welsh page", () => {
    expect(html(roadmapsStatus(12, 14, "", englishOnly, cy, "cy"))).toBe(
      'Yn dangos 12 o 14 trywydd ar gyfer <span lang="en">Cardiff and Vale</span>',
    )
  })
})

describe("categoryTiles", () => {
  const roadmaps = [
    roadmap("a", "public-health-apps", { en: "Vaccines" }),
    roadmap("c", "national-systems-data", { en: "Data" }),
    roadmap("d", null, { en: "Misc" }),
  ]
  const tiles = (query: string) =>
    categoryTiles(roadmaps, filterGroups(roadmaps, query, "en")).map((tile) => [
      tile.category.key,
      tile.count,
    ])

  it("has a tile per non-empty named category, never Other", () => {
    expect(tiles("")).toEqual([
      ["public-health-apps", 1],
      ["national-systems-data", 1],
    ])
  })

  it("keeps every tile while searching, counting only the matches", () => {
    expect(tiles("data")).toEqual([
      ["public-health-apps", 0],
      ["national-systems-data", 1],
    ])
    expect(tiles("misc")).toEqual([
      ["public-health-apps", 0],
      ["national-systems-data", 0],
    ])
  })
})
