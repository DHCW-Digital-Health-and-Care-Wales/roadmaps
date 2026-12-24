import { readFileSync } from "node:fs"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { parseCsv } from "./csv.ts"
import {
  checkTranslation,
  formatWarning,
  parseRoadmap,
  parseRoadmapList,
  slugify,
  takeWarnings,
  toIsoDate,
  type Worksheet,
} from "./parse-roadmap.ts"
import { SHEET_CATEGORIES, SHEET_ORGANISATIONS } from "./sheet-lists.ts"

const fixture = (name: string): Worksheet => ({
  name,
  rows: parseCsv(
    readFileSync(
      new URL(`../../../fixtures/sheets/${name}.csv`, import.meta.url),
      "utf8",
    ),
  ),
})

const firstOf = <T>(list: readonly T[]): T => {
  const [item] = list
  if (item === undefined) throw new Error("The list is empty")
  return item
}

let warnings: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  takeWarnings()
  warnings = vi.spyOn(console, "warn").mockImplementation(() => undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("slugify", () => {
  it("makes URL-safe slugs", () => {
    expect(slugify("  Product A: Roadmap! ")).toBe("product-a-roadmap")
  })

  it("keeps the base letter of Welsh and other accented letters", () => {
    expect(slugify("Ŵyl Ŷd Café")).toBe("wyl-yd-cafe")
  })

  it("returns an empty slug when nothing is left", () => {
    expect(slugify("日本語")).toBe("")
  })
})

describe("toIsoDate", () => {
  it("accepts ISO and UK dates", () => {
    expect(toIsoDate("Tab", "2026-10-01")).toBe("2026-10-01")
    expect(toIsoDate("Tab", "1/9/2026")).toBe("2026-09-01")
    expect(toIsoDate("Tab", "")).toBe("")
    expect(warnings).not.toHaveBeenCalled()
  })

  it.each(["31/02/2026", "2026-13-01", "Sept 2026", "09/15/2026"])(
    "blanks and warns about %s",
    (value) => {
      expect(toIsoDate("Tab", value)).toBe("")
      expect(warnings).toHaveBeenCalledOnce()
    },
  )
})

describe("parseRoadmapList", () => {
  it("reads the fixture list", () => {
    const listings = parseRoadmapList(fixture("Roadmaps"))
    expect(listings.map((l) => l.sheet)).toEqual(["ProductA", "ProductB"])
    expect(listings[1]?.meta.lastUpdated).toBe("2026-09-15")
    expect(listings[1]?.meta.colour).toBe("#006747")
    expect(warnings).not.toHaveBeenCalled()
  })

  it("leaves out roadmaps that are not enabled", () => {
    const listings = parseRoadmapList(fixture("Roadmaps"))
    expect(listings.map((l) => l.sheet)).not.toContain("ProductC")
  })

  it("can include disabled roadmaps for local development", () => {
    const listings = parseRoadmapList(fixture("Roadmaps"), {
      includeDisabled: true,
    })
    expect(listings.map((l) => l.sheet)).toEqual([
      "ProductA",
      "ProductB",
      "ProductC",
    ])
    expect(warnings).not.toHaveBeenCalled()
  })

  it("only publishes a row whose Enabled is exactly Yes", () => {
    const list = (...enabled: (string | undefined)[]) =>
      parseRoadmapList({
        name: "Roadmaps",
        rows: [
          ["Sheet", "Enabled"],
          ...enabled.map((value, i) => [
            `T${String(i)}`,
            ...(value ? [value] : []),
          ]),
        ],
      }).map((l) => l.sheet)
    expect(list("Yes", "No", "", undefined, "yes", "YES", "Y", "true")).toEqual(
      ["T0"],
    )
  })

  it("warns about an Enabled value that is not Yes or No", () => {
    parseRoadmapList({
      name: "Roadmaps",
      rows: [
        ["Sheet", "Enabled"],
        ["A", "Yes"],
        ["B", "No"],
        ["C", ""],
        ["D", "yes"],
      ],
    })
    const enabled = takeWarnings().filter((w) => w.row !== undefined)
    expect(enabled).toEqual([
      {
        sheet: "Roadmaps",
        row: 5,
        message: 'Enabled "yes" for "D" is not exactly "Yes"; not published',
      },
    ])
  })

  it("publishes nothing, with a warning, when the Enabled column is missing", () => {
    const listings = parseRoadmapList({
      name: "Roadmaps",
      rows: [["Sheet"], ["A"]],
    })
    expect(listings).toEqual([])
    expect(takeWarnings().map((w) => w.message)).toContain(
      'Missing column "Enabled"; its values will be blank',
    )
  })

  it("replaces non-hex colours with the default", () => {
    const [listing] = parseRoadmapList({
      name: "Roadmaps",
      rows: [
        ["Sheet", "Enabled", "Colour"],
        ["X", "Yes", "red; background: url(x)"],
      ],
    })
    expect(listing?.meta.colour).toBe("#325083")
  })

  it("fails when a required column is missing", () => {
    expect(() =>
      parseRoadmapList({ name: "Roadmaps", rows: [["Title"]] }),
    ).toThrow(/missing required column\(s\): Sheet/)
  })

  it("reads Welsh columns on the list tab", () => {
    const [listing] = parseRoadmapList({
      name: "Roadmaps",
      rows: [
        [
          "Sheet",
          "Enabled",
          "Title",
          "Title (cy)",
          "Category",
          "Family",
          "Family (cy)",
          "Status label",
          "Status label (Welsh)",
          "Last updated",
          "Colour",
          "Vision",
          "Vision - Cymraeg",
          "Service description",
          "Service description (cy)",
          "Product Lead",
        ],
        [
          "X",
          "Yes",
          "",
          "Trywydd X",
          "Urgent & Emergency Care",
          "Single Record",
          "Cofnod Sengl",
          "Beta",
          "Beta",
          "",
          "",
          "V",
          "G",
          "S",
          "D",
          "Alex Jones",
        ],
      ],
    })
    expect(listing?.meta).toMatchObject({
      title: { en: "X", cy: "Trywydd X" },
      category: { key: "urgent-emergency-care" },
      family: { en: "Single Record", cy: "Cofnod Sengl" },
      statusLabel: { en: "Beta", cy: "Beta" },
      vision: { en: "V", cy: "G" },
      serviceDescription: { en: "S", cy: "D" },
      productLead: "Alex Jones",
    })
    expect(warnings).not.toHaveBeenCalled()
  })

  it("reads the optional Product Lead column, ignoring the header case", () => {
    const leads = (header: string[], ...rows: string[][]) =>
      parseRoadmapList({
        name: "Roadmaps",
        rows: [["Sheet", "Enabled", ...header], ...rows],
      }).map((l) => l.meta.productLead)
    expect(
      leads(["product lead"], ["A", "Yes", " Sam Evans "], ["B", "Yes", ""]),
    ).toEqual(["Sam Evans", ""])
    expect(leads([], ["A", "Yes"])).toEqual([""])
    expect(takeWarnings().map((w) => w.message)).toContain(
      'Missing column "Product Lead"; its values will be blank',
    )
  })
})

describe("Category and Family", () => {
  const list = (...rows: string[][]) =>
    parseRoadmapList({
      name: "Roadmaps",
      rows: [["Sheet", "Enabled", "Category", "Family"], ...rows],
    })
  // Leaves out the warnings about columns these small lists don't have.
  const rowWarnings = () => takeWarnings().filter((w) => w.row !== undefined)

  it("reads the fixture categories and families", () => {
    const listings = parseRoadmapList(fixture("Roadmaps"), {
      includeDisabled: true,
    })
    expect(
      listings.map((l) => [l.sheet, l.meta.category?.key, l.meta.family]),
    ).toEqual([
      ["ProductA", "gp-community-services", { en: "Single Record", cy: "" }],
      [
        "ProductB",
        undefined,
        {
          en: "Medicines & Diagnostics",
          cy: "Meddyginiaethau a Diagnosteg",
        },
      ],
      ["ProductC", "tests-scans-results", { en: "", cy: "" }],
    ])
    expect(listings[0]?.meta.category).toEqual({
      key: "gp-community-services",
      name: {
        en: "GP & Community Services",
        cy: "Meddygon Teulu a Gwasanaethau Cymunedol",
      },
      position: 2,
    })
  })

  it("accepts every dropdown value, ignoring case and spaces", () => {
    const values = SHEET_CATEGORIES.map((category) => category.name.en)
    expect(
      list(
        ...values.map((value, i) => [`T${String(i)}`, "Yes", value, ""]),
      ).map((l) => l.meta.category),
    ).toEqual(SHEET_CATEGORIES)
    expect(
      list(
        ["A", "Yes", "  public health & APPS ", ""],
        ["B", "Yes", "tests, scans &results", ""],
      ).map((l) => l.meta.category?.key),
    ).toEqual(["public-health-apps", "tests-scans-results"])
    expect(rowWarnings()).toEqual([])
  })

  it("leaves a blank category and family blank", () => {
    const [listing] = list(["A", "Yes", "", ""])
    expect(listing?.meta.category).toBeNull()
    expect(listing?.meta.family).toEqual({ en: "", cy: "" })
    expect(rowWarnings()).toEqual([])
  })

  it("warns about an unknown category and treats it as blank", () => {
    const [, listing] = list(
      ["A", "Yes", "Hospital & Specialist Care", ""],
      ["B", "Yes", "Dentistry", ""],
    )
    expect(listing?.meta.category).toBeNull()
    const [warning, ...rest] = rowWarnings()
    expect(rest).toEqual([])
    expect(warning).toMatchObject({ sheet: "Roadmaps", row: 3 })
    expect(warning?.message).toMatch(
      /^Category "Dentistry" for "B" is not one of /,
    )
    for (const category of SHEET_CATEGORIES) {
      expect(warning?.message).toContain(`"${category.name.en}"`)
    }
    expect(warning?.message).toMatch(/shown under "Other roadmaps"$/)
  })

  it("still reads a list without the new columns, with warnings", () => {
    const [listing] = parseRoadmapList({
      name: "Roadmaps",
      rows: [
        ["Sheet", "Enabled"],
        ["A", "Yes"],
      ],
    })
    expect(listing?.meta.category).toBeNull()
    expect(listing?.meta.family).toEqual({ en: "", cy: "" })
    expect(takeWarnings().map((w) => w.message)).toEqual(
      expect.arrayContaining([
        'Missing column "Category"; its values will be blank',
        'Missing column "Family"; its values will be blank',
      ]),
    )
  })
})

describe("Organisations", () => {
  const roadmapOf = (...values: string[]) =>
    parseRoadmap(firstOf(parseRoadmapList(fixture("Roadmaps"))), {
      name: "ProductA",
      rows: [
        ["Title", "Horizon", "Organisations"],
        ...values.map((value, i) => [`Card ${String(i)}`, "Now", value]),
      ],
    })
  const cards = (...values: string[]) =>
    roadmapOf(...values).items.now.map((item) => item.organisations)
  const sheetValues = SHEET_ORGANISATIONS.map(({ sheetValue }) => sheetValue)
  const refs = SHEET_ORGANISATIONS.map(({ organisation }) => organisation)
  const keys = refs.map((organisation) => organisation.key)
  const rowWarnings = () => takeWarnings().filter((w) => w.row !== undefined)

  it("reads every dropdown value as its key, ignoring case and spaces", () => {
    expect(cards(sheetValues.join(", "), " cavuhb ,NATIONAL")).toEqual([
      keys,
      ["national", "cavuhb"],
    ])
    expect(rowWarnings()).toEqual([])
  })

  it("puts keys in list order, drops repeats and leaves blank cells out", () => {
    expect(cards("WAST, ABUHB\nWAST,", "")).toEqual([
      ["abuhb", "wast"],
      undefined,
    ])
    expect(rowWarnings()).toEqual([])
  })

  it("lists the roadmap's organisations its cards are for, in list order", () => {
    expect(roadmapOf("WAST, p&i", "national").organisations).toEqual(
      refs.filter((organisation) =>
        ["national", "wast", "pi"].includes(organisation.key),
      ),
    )
  })

  it("warns about an unknown value and leaves it out", () => {
    expect(cards("CAVUHB, Cardiff", "Dentistry")).toEqual([
      ["cavuhb"],
      undefined,
    ])
    const [first, second, ...rest] = rowWarnings()
    expect(rest).toEqual([])
    expect(first).toMatchObject({ sheet: "ProductA", row: 2 })
    expect(first?.message).toMatch(
      /^Organisation "Cardiff" for "Card 0" is not one of "National", "ABUHB", /,
    )
    expect(first?.message).toMatch(/"P&I"; left out$/)
    expect(second).toMatchObject({ row: 3 })
  })
})

describe("warnings", () => {
  it("include the tab and row number", () => {
    parseRoadmapList({
      name: "Roadmaps",
      rows: [
        ["Sheet", "Enabled", "Colour"],
        ["X", "Yes", "#325083"],
        ["Y", "Yes", "red"],
      ],
    })
    expect(takeWarnings().at(-1)).toEqual({
      sheet: "Roadmaps",
      row: 3,
      message: 'Colour "red" is not a hex colour like #325083',
    })
  })

  it("keep sheet text on one line so it is never a workflow command", () => {
    parseRoadmap(firstOf(parseRoadmapList(fixture("Roadmaps"))), {
      name: "Tab\n::error::x",
      rows: [
        ["Title", "Horizon"],
        ["Evil\n::error title=Fake::Deploy compromised", "Nowhere"],
      ],
    })
    const lines = takeWarnings().map(formatWarning)
    expect(lines.length).toBeGreaterThan(0)
    for (const line of lines) {
      expect(line).not.toContain("\n")
      expect(line.startsWith("Warning: ")).toBe(true)
    }
    expect(formatWarning({ sheet: "T", message: "m" })).toBe("Warning: T: m")
  })
})

describe("parseRoadmap", () => {
  const listings = () => parseRoadmapList(fixture("Roadmaps"))

  it("matches the end-to-end test data in e2e/fixtures, without warnings", () => {
    const parsed = listings().map((l) => parseRoadmap(l, fixture(l.sheet)))
    const e2e: unknown = JSON.parse(
      readFileSync(
        new URL("../e2e/fixtures/roadmaps.json", import.meta.url),
        "utf8",
      ),
    )
    expect(e2e).toEqual(parsed)
    expect(warnings).not.toHaveBeenCalled()
  })

  it("places cards and parses nested details", () => {
    const listing = firstOf(listings())
    const roadmap = parseRoadmap(listing, fixture("ProductA"))
    expect(roadmap.slug).toBe("producta")
    expect(roadmap.items.now).toHaveLength(3)
    expect(roadmap.items["not-doing"]).toHaveLength(1)
    expect(roadmap.items.now[0]?.details?.en.map((d) => d.level)).toEqual([
      0, 1, 2, 0,
    ])
    expect(roadmap.items.now[0]?.tags).toEqual([
      { en: "Service X", cy: "Gwasanaeth X" },
      { en: "Service Y", cy: "Gwasanaeth Y" },
    ])
  })

  it("reads Welsh columns and falls back to English when blank", () => {
    const listing = firstOf(listings())
    const roadmap = parseRoadmap(listing, fixture("ProductA"))
    const [full, minimal] = roadmap.items.now
    expect(full?.title).toEqual({
      en: "Example card with every column",
      cy: "Cerdyn enghreifftiol gyda phob colofn",
    })
    expect(full?.details?.cy[1]?.text).toBe(
      'Dechreuwch linell gyda "-" i’w nythu o dan y llinell uchod',
    )
    expect(minimal?.title.cy).toBe("")
    expect(roadmap.items.later[0]?.phase).toEqual({
      en: "Discovery",
      cy: "Darganfod",
    })
  })

  it("ignores Welsh labels that do not match the English", () => {
    const listing = firstOf(listings())
    const roadmap = parseRoadmap(listing, {
      name: "ProductA",
      rows: [
        [
          "Title",
          "Horizon",
          "Labels",
          "Labels (cy)",
          "Details",
          "Details (cy)",
        ],
        ["Card", "Now", "A, B", "A", "One\n- Two", "Un\n- Dau\nTri"],
      ],
    })
    const [card] = roadmap.items.now
    expect(card?.tags).toEqual([
      { en: "A", cy: "" },
      { en: "B", cy: "" },
    ])
    expect(warnings).toHaveBeenCalledWith(
      expect.stringContaining('Labels of "Card" has 2 English and 1 Welsh'),
    )
  })

  it("warns when the Welsh and English lengths differ a lot", () => {
    const listing = firstOf(listings())
    parseRoadmap(listing, {
      name: "ProductA",
      rows: [
        ["Title", "Horizon", "Description", "Description (cy)"],
        ["Card", "Now", "one two three four five six seven eight", "un dau"],
      ],
    })
    expect(warnings).toHaveBeenCalledWith(
      expect.stringContaining(
        'Description of "Card": Welsh has 2 word(s) but English has 8',
      ),
    )
  })

  const parseCard = (header: string[], cells: string[]) =>
    firstOf(
      parseRoadmap(firstOf(listings()), {
        name: "ProductA",
        rows: [
          ["Title", "Horizon", ...header],
          ["Card", "Now", ...cells],
        ],
      }).items.now,
    )

  it("lets single Welsh labels fall back to English", () => {
    const card = parseCard(["Labels", "Labels (cy)"], ["A, B, C", "Ay, , Ec"])
    expect(card.tags?.map((l) => l.cy)).toEqual(["Ay", "", "Ec"])
    expect(
      takeWarnings().filter((w) => !w.message.startsWith("Missing column")),
    ).toEqual([])
  })

  const outline = (...lines: [number, string][]) =>
    lines.map(([level, text]) => ({ level, text }))
  const detailsOf = (en: string, cy: string) =>
    parseCard(["Details", "Details (cy)"], [en, cy]).details
  const otherWarnings = () =>
    takeWarnings().filter((w) => !w.message.startsWith("Missing column"))

  it("gives Welsh details the English nesting, line by line", () => {
    const english = outline([0, "One"], [1, "Two"], [2, "Three"], [0, "Four"])
    const welsh = outline([0, "Un"], [1, "Dau"], [2, "Tri"], [0, "Pedwar"])
    expect(
      detailsOf("One\n- Two\n--Three\nFour", "Un\n- Dau\n--Tri\nPedwar"),
    ).toEqual({ en: english, cy: welsh })
    expect(
      detailsOf("One\r\n- Two\r\n-- Three\nFour", "Un\nDau\nTri\nPedwar"),
    ).toEqual({ en: english, cy: welsh })
    expect(detailsOf("One\nTwo", "Un\n-5 gradd")?.cy).toEqual(
      outline([0, "Un"], [0, "-5 gradd"]),
    )
    expect(otherWarnings()).toEqual([])
  })

  it("pulls up a line nested more than a level below the one above", () => {
    expect(detailsOf("- One\n--- Two\n----Three", "")).toEqual({
      en: outline([0, "One"], [1, "Two"], [2, "Three"]),
      cy: [],
    })
  })

  it("shows the English details whole unless the Welsh translates every line", () => {
    expect(detailsOf("One\n- Two\nThree", "")?.cy).toEqual([])
    expect(otherWarnings()).toEqual([])
    expect(detailsOf("One\n- Two\nThree", "Un\n-\nTri")?.cy).toEqual([])
    expect(otherWarnings().map((w) => w.message)).toEqual([
      'Details of "Card": Welsh is missing for some lines, so the English is shown',
    ])
    expect(detailsOf("One\n- Two", "Un\n- Dau\nTri")?.cy).toEqual([])
    expect(otherWarnings().map((w) => w.message)).toEqual([
      expect.stringMatching(/^Details of "Card" has 2 English and 3 Welsh/),
    ])
  })

  it("flags Welsh detail lines copied from the English", () => {
    detailsOf("One\nShare the data safely", "Un\nShare the data safely")
    expect(warnings).toHaveBeenCalledWith(
      expect.stringContaining('Details line 2 of "Card": Welsh is the same'),
    )
  })

  it("drops empty and duplicate entries", () => {
    const card = parseCard(
      ["Labels", "Details"],
      ["Web, , Web, App,", "One\n-\nTwo"],
    )
    expect(card.tags?.map((l) => l.en)).toEqual(["Web", "App"])
    expect(card.details?.en.map((d) => d.text)).toEqual(["One", "Two"])
  })

  it("drops Welsh with no English", () => {
    const card = parseCard(
      ["Description", "Description (cy)", "Outcome (cy)", "Details (cy)"],
      ["", "Disgrifiad", "Canlyniad", "Un"],
    )
    expect(card.description).toEqual({ en: "", cy: "" })
    expect(card.outcome).toBeUndefined()
    expect(card.details).toBeUndefined()
    expect(warnings).toHaveBeenCalledWith(
      expect.stringContaining(
        'Description of "Card": has Welsh but no English',
      ),
    )
  })

  it("accepts Welsh header variants", () => {
    const card = parseCard(
      ["Description", "Description(CY)", "Phase", "Phase [Welsh]"],
      ["Text", "Testun", "Beta", "Beta"],
    )
    expect(card.description.cy).toBe("Testun")
    expect(card.phase?.cy).toBe("Beta")
  })

  it("warns about Welsh for columns without Welsh and duplicate columns", () => {
    const card = parseCard(
      ["Horizon (cy)", "Notes (Welsh)", "Title (cy)", "Title (CY)"],
      ["Nawr", "x", "Cerdyn", "Ail"],
    )
    expect(card.title.cy).toBe("Cerdyn")
    expect(takeWarnings().map((w) => w.message)).toEqual(
      expect.arrayContaining([
        'Column "Horizon (cy)" looks like Welsh, but "Horizon" can\'t have a Welsh version; ignored',
        'Column "Notes (Welsh)" looks like Welsh, but "Notes" can\'t have a Welsh version; ignored',
        'Columns "Title (cy)" and "Title (CY)" are the same column; only "Title (cy)" is used',
      ]),
    )
  })

  it("skips cards with an unknown horizon or no title", () => {
    const listing = firstOf(listings())
    const roadmap = parseRoadmap(listing, {
      name: "ProductA",
      rows: [
        ["Title", "Horizon"],
        ["Kept", "now"],
        ["Dropped", "Someday"],
        ["", "Now"],
      ],
    })
    expect(roadmap.items.now.map((i) => i.title.en)).toEqual(["Kept"])
    expect(warnings).toHaveBeenCalledWith(
      expect.stringContaining('unknown Horizon "Someday"'),
    )
    expect(warnings).toHaveBeenCalledWith(
      expect.stringContaining("A row has no Title"),
    )
  })

  it("fails when the tab name gives an empty slug", () => {
    const listing = firstOf(listings())
    expect(() =>
      parseRoadmap(
        { ...listing, sheet: "日本語" },
        { name: "日本語", rows: [["Title", "Horizon"]] },
      ),
    ).toThrow(/no letters or digits/)
  })
})

describe("checkTranslation", () => {
  const words = (count: number) => Array(count).fill("gair").join(" ")

  it.each([
    ["no Welsh", words(30), ""],
    ["similar lengths", words(30), words(25)],
    ["short text", words(5), words(1)],
    ["a short phrase that grows in Welsh", words(3), words(7)],
    ["a short name kept in Welsh", "NHS App", "NHS App"],
    ["Welsh up to twice as long", words(10), words(20)],
  ])("accepts %s", (_, en, cy) => {
    expect(checkTranslation(en, cy)).toBeUndefined()
  })

  it.each([
    ["much shorter Welsh", words(30), words(5)],
    ["much longer Welsh", words(6), words(13)],
    ["Welsh with no English", "", words(1)],
    [
      "English pasted as Welsh",
      "Online booking for clinics",
      "online  booking for clinics",
    ],
    ["a placeholder", "Online booking", "TODO"],
    [
      "short Welsh padded by nesting dashes",
      words(8),
      `-- -- -- -- ${words(3)}`,
    ],
  ])("flags %s", (_, en, cy) => {
    expect(checkTranslation(en, cy)).toBeTruthy()
  })
})
