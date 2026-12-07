import { describe, expect, it } from "vitest"

import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { isAppError } from "@/lib/errors"

import productACsv from "../../../../../fixtures/sheets/ProductA.csv?raw"
import { parseCsv } from "../../../tests/fixtures/sheets/parse-csv"
import {
  parseRoadmapTab,
  roadmapTabColumns,
  type RoadmapTabProblem,
} from "./roadmap-tab-parser"

/** Every column a roadmap tab has, in the Template's order. */
const HEADER = [
  "Title",
  "Description",
  "Outcome",
  "Horizon",
  "Phase",
  "Labels",
  "Organisations",
  "Details",
  "Title (cy)",
  "Description (cy)",
  "Outcome (cy)",
  "Phase (cy)",
  "Labels (cy)",
  "Details (cy)",
] as const

type Cells = Partial<Record<(typeof HEADER)[number], string>>

/** Parses rows under `header`, each given by its non-blank cells. */
function parseUnder(header: readonly string[], ...rows: Cells[]) {
  return parseRoadmapTab([
    [...header],
    ...rows.map((cells) =>
      header.map((column) => cells[column as keyof Cells] ?? ""),
    ),
  ])
}

/** Parses rows under the full header. */
const parseRows = (...rows: Cells[]) => parseUnder(HEADER, ...rows)

/** The full header without `columns`. */
const headerWithout = (...columns: string[]) =>
  HEADER.filter((name) => !columns.includes(name))

function problem(
  code: RoadmapTabProblem["code"],
  { row = null, column = null, value = null }: Partial<RoadmapTabProblem>,
): RoadmapTabProblem {
  return { code, row, column, value }
}

function parseFailure(rows: string[][]): unknown {
  try {
    parseRoadmapTab(rows)
  } catch (error) {
    return error
  }
  throw new Error("Expected the roadmap tab to fail")
}

describe("parseRoadmapTab", () => {
  describe("the example roadmap tab (S1)", () => {
    const tab = parseRoadmapTab(parseCsv(productACsv))

    it("returns its nine items in row order, with their placements", () => {
      expect(tab.items.map((item) => item.placement)).toEqual([
        "now",
        "now",
        "now",
        "next",
        "later",
        "later",
        "recently-delivered",
        "delivered-this-year",
        "not-doing",
      ])
      expect(tab.problems).toEqual([])
    })

    it("reads every column of the first item", () => {
      expect(tab.items[0]).toEqual({
        id: null,
        title: {
          en: "Example card with every column",
          cy: "Cerdyn enghreifftiol gyda phob colofn",
        },
        placement: "now",
        writtenHorizon: null,
        description: {
          en: "What this work is. Keep it to a sentence or two.",
          cy: "Beth yw’r gwaith hwn. Cadwch ef i frawddeg neu ddwy.",
        },
        expectedOutcome: {
          en: "What changes for users when it is done.",
          cy: "Beth sy’n newid i ddefnyddwyr pan fydd wedi’i gwblhau.",
        },
        phase: { en: "Beta", cy: "Beta" },
        tags: [
          { id: null, en: "Service X", cy: "Gwasanaeth X" },
          { id: null, en: "Service Y", cy: "Gwasanaeth Y" },
        ],
        hasWelshTags: true,
        organisationIds: ["cavuhb", "sbuhb"],
        unknownOrganisationCodes: [],
        details: {
          en: [
            { text: "First bullet point", level: 0 },
            {
              text: 'Start a line with "-" to nest it under the line above',
              level: 1,
            },
            { text: "Use two dashes to nest it again", level: 2 },
            { text: "Another top-level bullet point", level: 0 },
          ],
          cy: [
            { text: "Pwynt bwled cyntaf", level: 0 },
            {
              text: 'Dechreuwch linell gyda "-" i’w nythu o dan y llinell uchod',
              level: 1,
            },
            { text: "Defnyddiwch ddau gysylltnod i’w nythu eto", level: 2 },
            { text: "Pwynt bwled lefel uchaf arall", level: 0 },
          ],
        },
        hasWelshDetails: true,
        writtenWelshDetails: null,
      })
    })

    it("reads a minimal item with nothing but its title, horizon and description", () => {
      expect(tab.items[1]).toEqual(
        createTestRoadmapItem("Minimal card", {
          description: {
            en: "Only Title and Horizon are required; everything else is optional.",
            cy: "",
          },
        }),
      )
    })

    it("reads a Welsh description and outcome", () => {
      const discovery = tab.items[4]
      expect(discovery?.title.en).toBe("Discovery card")
      expect(discovery?.description?.cy).toBe(
        "Mae’r golofn Phase yn dag testun rhydd a ddangosir uwchben y teitl.",
      )
      expect(discovery?.expectedOutcome).toEqual({
        en: "A clear understanding of the problem.",
        cy: "Dealltwriaeth glir o’r broblem.",
      })
    })
  })

  describe("headers (S2)", () => {
    it("finds each column by its header, in any order and spelling", () => {
      const tab = parseRoadmapTab([
        [
          "Notes",
          "Labels - Cymraeg",
          "outcome",
          "Title",
          "Phase (Welsh)",
          "HORIZON",
          "Labels",
          "Phase",
        ],
        [
          "A note",
          "Tag Cymraeg",
          "An outcome",
          "An item",
          "Darganfod",
          "Next",
          "A tag",
          "Discovery",
        ],
      ])
      expect(tab.items).toEqual([
        createTestRoadmapItem("An item", {
          placement: "next",
          expectedOutcome: { en: "An outcome", cy: "" },
          phase: { en: "Discovery", cy: "Darganfod" },
          tags: [{ id: null, en: "A tag", cy: "Tag Cymraeg" }],
          hasWelshTags: true,
        }),
      ])
    })

    it("reads the first of two headers for a column and records the second", () => {
      const tab = parseRoadmapTab([
        ["Title", "Horizon", "Phase", "phase", "Phase (cy)", "Phase - Welsh"],
        ["An item", "Now", "Beta", "Alpha", "Beta cy", "Alffa"],
      ])
      expect(tab.items[0]?.phase).toEqual({ en: "Beta", cy: "Beta cy" })
      expect(tab.problems).toContainEqual(
        problem("duplicate-column", { row: 1, column: "phase" }),
      )
      expect(tab.problems).toContainEqual(
        problem("duplicate-column", { row: 1, column: "Phase - Welsh" }),
      )
    })

    it("ignores and records a Welsh header for Horizon or Organisations", () => {
      const tab = parseRoadmapTab([
        [
          "Title",
          "Horizon",
          "Organisations",
          "Horizon (cy)",
          "Organisations (cy)",
        ],
        ["An item", "Now", "PHW", "Nawr", "ICC"],
      ])
      expect(tab.items[0]).toEqual(
        createTestRoadmapItem("An item", { organisationIds: ["phw"] }),
      )
      expect(tab.problems).toEqual(
        expect.arrayContaining([
          problem("welsh-column-not-allowed", {
            row: 1,
            column: "Horizon (cy)",
          }),
          problem("welsh-column-not-allowed", {
            row: 1,
            column: "Organisations (cy)",
          }),
        ]),
      )
    })
  })

  describe("horizons (S3, S9)", () => {
    it("keeps an item with a blank or unknown horizon, unplaced, with its horizon as written", () => {
      const tab = parseRows(
        { Title: "Blank" },
        { Title: "Unknown", Horizon: "Soon" },
        { Title: "Spaced", Horizon: "recently  delivered" },
        { Title: "Shouted", Horizon: "NOT-DOING" },
      )
      expect(
        tab.items.map(({ placement, writtenHorizon }) => [
          placement,
          writtenHorizon,
        ]),
      ).toEqual([
        [null, ""],
        [null, "Soon"],
        ["recently-delivered", null],
        ["not-doing", null],
      ])
      expect(tab.problems).toEqual([
        problem("missing-horizon", { row: 2, column: "Horizon", value: "" }),
        problem("unknown-horizon", {
          row: 3,
          column: "Horizon",
          value: "Soon",
        }),
      ])
    })

    it("keeps a placed item's written horizon null (S9)", () => {
      const tab = parseRows(
        { Title: "Soon", Horizon: "Soon" },
        { Title: "Blank" },
        { Title: "Now", Horizon: "Now" },
      )
      expect(tab.items.map((item) => item.writtenHorizon)).toEqual([
        "Soon",
        "",
        null,
      ])
      expect(tab.items[2]?.placement).toBe("now")
    })

    it("leaves every item unplaced, recording one problem, when there is no Horizon column", () => {
      const tab = parseUnder(
        headerWithout("Horizon"),
        { Title: "One" },
        { Title: "Two" },
      )
      expect(
        tab.items.map(({ placement, writtenHorizon }) => [
          placement,
          writtenHorizon,
        ]),
      ).toEqual([
        [null, ""],
        [null, ""],
      ])
      expect(tab.problems).toEqual([
        problem("missing-column", { column: "Horizon" }),
      ])
    })
  })

  describe("item IDs (S1 to S5, STY-022)", () => {
    const ID_HEADER = ["Item ID", ...HEADER]
    const withIds = (...rows: (Cells & { "Item ID"?: string })[]) =>
      parseRoadmapTab([
        ID_HEADER,
        ...rows.map((cells) =>
          ID_HEADER.map(
            (column) => (cells as Record<string, string>)[column] ?? "",
          ),
        ),
      ])

    it("reads the ID by header, wherever the column is, trimmed", () => {
      const tab = parseUnder(
        [...HEADER.slice(0, 3), "  item id ", ...HEADER.slice(3)],
        { Title: "First", Horizon: "Now", "  item id ": "  k7q2xw " } as Cells,
      )
      expect(tab.items[0]?.id).toBe("k7q2xw")
      expect(tab.items[0]?.title.en).toBe("First")
      expect(tab.problems).toEqual([])
    })

    it("gives an item with no column, or a blank cell, no ID and records nothing", () => {
      expect(parseRows({ Title: "A", Horizon: "Now" }).items[0]?.id).toBeNull()
      const tab = withIds({ Title: "B", Horizon: "Now" })
      expect(tab.items[0]?.id).toBeNull()
      expect(tab.problems).toEqual([])
    })

    it("leaves a repeated ID with the first row", () => {
      const tab = withIds(
        { "Item ID": "k7q2xw", Title: "First", Horizon: "Now" },
        { "Item ID": "k7q2xw", Title: "Second", Horizon: "Now" },
      )
      expect(tab.items.map((item) => item.id)).toEqual(["k7q2xw", null])
      expect(tab.problems).toEqual([
        problem("duplicate-item-id", {
          row: 3,
          column: "Item ID",
          value: "k7q2xw",
        }),
      ])
    })

    it("treats a row with only an ID as having no title, and does not count its ID", () => {
      const tab = withIds(
        { "Item ID": "k7q2xw" },
        { "Item ID": "k7q2xw", Title: "Kept", Horizon: "Now" },
      )
      expect(tab.items.map((item) => item.id)).toEqual(["k7q2xw"])
      expect(tab.problems).toEqual([
        problem("missing-title", { row: 2, column: "Title", value: "" }),
      ])
    })

    it("returns the spreadsheet row of each kept item", () => {
      const tab = parseRows(
        { Title: "A", Horizon: "Now" },
        {},
        { Title: "B", Horizon: "Now" },
        { Title: "C", Horizon: "Now" },
      )
      expect(tab.rows).toEqual([2, 4, 5])
    })

    it("returns where each English column is, found by header", () => {
      const tab = parseUnder(["Outcome", "Title (cy)", " title ", "Item ID"], {
        " title ": "A",
      } as Cells)
      expect(tab.columns).toEqual(
        new Map([
          ["Title", 2],
          ["Item ID", 3],
          ["Outcome", 0],
        ]),
      )
    })
  })

  describe("skipped rows (S4)", () => {
    it("skips a blank row silently and a row with no English title with a problem", () => {
      const tab = parseRows(
        {},
        { Description: "No title", Horizon: "Now" },
        { "Title (cy)": "Teitl yn unig" },
        { Title: "Kept", Horizon: "Now" },
      )
      expect(tab.items.map((item) => item.title.en)).toEqual(["Kept"])
      expect(tab.problems).toEqual([
        problem("missing-title", { row: 3, column: "Title", value: "" }),
        problem("missing-title", { row: 4, column: "Title", value: "" }),
      ])
    })

    it("treats a row of spaces, or shorter than the header, as blank", () => {
      const tab = parseRoadmapTab([[...HEADER], ["  ", " "], []])
      expect(tab).toMatchObject({ items: [], rows: [], problems: [] })
    })
  })

  describe("tags, organisations and details (S5, S10)", () => {
    it("drops blank and repeated tags, ignoring Welsh whose count differs", () => {
      const tab = parseRows({
        Title: "An item",
        Horizon: "Now",
        Labels: "Service X, , Service Y, Service X,",
        "Labels (cy)": "-, Gwasanaeth Y",
      })
      expect(tab.items[0]?.tags).toEqual([
        { id: null, en: "Service X", cy: "" },
        { id: null, en: "Service Y", cy: "" },
      ])
      expect(tab.problems).toEqual([
        problem("welsh-count-mismatch", {
          row: 2,
          column: "Labels (cy)",
          value: "-, Gwasanaeth Y",
        }),
      ])
    })

    it.each([
      [
        "paired with the English",
        "Patients, Carers",
        "Cleifion, Gofalwyr",
        true,
      ],
      ["of another count", "Patients, Carers", "Cleifion", true],
      ["of dashes alone", "Patients", "-", true],
      ["with no English", "", "Cleifion", true],
      ["blank", "Patients", "  ", false],
    ])(
      "says whether an item has Welsh tags, shown or not: a Welsh cell %s (STY-037 D16)",
      (_, labels, welsh, expected) => {
        const tab = parseRows({
          Title: "An item",
          Horizon: "Now",
          Labels: labels,
          "Labels (cy)": welsh,
        })

        expect(tab.items[0]?.hasWelshTags).toBe(expected)
      },
    )

    it("says an item has no Welsh tags in a tab with no Welsh tags column", () => {
      const tab = parseUnder(headerWithout("Labels (cy)"), {
        Title: "An item",
        Horizon: "Now",
        Labels: "Patients",
      })

      expect(tab.items[0]?.hasWelshTags).toBe(false)
    })

    it.each([
      ["that pairs with the English", "One\n- Two", "Un\n- Dau", true],
      ["with another count of lines", "One\n- Two", "Un", true],
      ["of hyphens alone", "One", "-", true],
      ["with no English", "", "Un", true],
      ["blank", "One", "  ", false],
    ])(
      "says whether an item has Welsh details, shown or not: a Welsh cell %s (STY-039 D8)",
      (_, details, welsh, expected) => {
        const tab = parseRows({
          Title: "An item",
          Horizon: "Now",
          Details: details,
          "Details (cy)": welsh,
        })

        expect(tab.items[0]?.hasWelshDetails).toBe(expected)
      },
    )

    it("says an item has no Welsh details in a tab with no Welsh details column", () => {
      const tab = parseUnder(headerWithout("Details (cy)"), {
        Title: "An item",
        Horizon: "Now",
        Details: "One",
      })

      expect(tab.items[0]?.hasWelshDetails).toBe(false)
    })

    // A spreadsheet names a tag by its text alone: no tag has an ID (STY-155 S1).
    it("pairs tags by position, a `-` or blank Welsh tag showing the English", () => {
      const tab = parseRows({
        Title: "An item",
        Horizon: "Now",
        Labels: "A\nB, C",
        "Labels (cy)": "Y\n, -",
      })
      expect(tab.items[0]?.tags).toEqual([
        { id: null, en: "A", cy: "Y" },
        { id: null, en: "B", cy: "" },
        { id: null, en: "C", cy: "" },
      ])
      expect(tab.problems).toEqual([])
    })

    it("names known organisations by id in the built-in order, recording an unknown code and keeping it as written (S3)", () => {
      const tab = parseRows({
        Title: "An item",
        Horizon: "Now",
        Organisations: "sbuhb, National, CAVUHB, Mars",
      })
      expect(tab.items[0]?.organisationIds).toEqual([
        "national",
        "cavuhb",
        "sbuhb",
      ])
      expect(tab.items[0]?.unknownOrganisationCodes).toEqual(["Mars"])
      expect(tab.problems).toEqual([
        problem("unknown-organisation", {
          row: 2,
          column: "Organisations",
          value: "Mars",
        }),
      ])
    })

    it("matches organisations like headers, line separated, without repeats", () => {
      const tab = parseRows({
        Title: "An item",
        Horizon: "Now",
        Organisations: " heiw\nC.A.V.U.H.B,, cavuhb, p&i, D.H.C.W",
      })
      expect(tab.items[0]?.organisationIds).toEqual([
        "cavuhb",
        "heiw",
        "dhcw",
        "pi",
      ])
      expect(tab.items[0]?.unknownOrganisationCodes).toEqual([])
      expect(tab.problems).toEqual([])
    })

    it("holds `c.a.v.u.h.b` as cavuhb and `CAVHB` as an unknown code, kept as written (S3)", () => {
      const tab = parseRows({
        Title: "An item",
        Horizon: "Now",
        Organisations: "c.a.v.u.h.b, CAVHB",
      })
      expect(tab.items[0]?.organisationIds).toEqual(["cavuhb"])
      expect(tab.items[0]?.unknownOrganisationCodes).toEqual(["CAVHB"])
      expect(tab.problems).toEqual([
        problem("unknown-organisation", {
          row: 2,
          column: "Organisations",
          value: "CAVHB",
        }),
      ])
    })

    it.each([
      {
        welsh: "that translate every English line",
        details: "One\n- Two",
        cell: "Un\n- Dau",
        cy: [
          { text: "Un", level: 0 },
          { text: "Dau", level: 1 },
        ],
        written: null,
      },
      {
        welsh: "that borrow a line's English with `-`",
        details: "One\n- Two",
        cell: "Un\n-",
        cy: [],
        written: "Un\n-",
      },
      {
        welsh: "that leave a line blank",
        details: "One\nTwo\nThree",
        cell: "Un\n\nTri",
        cy: [],
        written: "Un\n\nTri",
      },
      {
        welsh: "with another count of lines",
        details: "One\n- Two\nThree",
        cell: "Un\nDau",
        cy: [],
        written: "Un\nDau",
      },
      {
        welsh: "with no English",
        details: "",
        cell: "Un",
        cy: [],
        written: "Un",
      },
      { welsh: "blank", details: "One", cell: "  ", cy: [], written: null },
    ])(
      "reads Welsh details $welsh as a whole Welsh outline only when they translate every English line, keeping any other as written (STY-151 S1)",
      ({ details, cell, cy, written }) => {
        const tab = parseRows({
          Title: "An item",
          Horizon: "Now",
          Details: details,
          "Details (cy)": cell,
        })

        expect(tab.items[0]?.details.cy).toEqual(cy)
        expect(tab.items[0]?.writtenWelshDetails).toBe(written)
      },
    )

    it("ignores Welsh details whose count differs", () => {
      const tab = parseRows({
        Title: "An item",
        Horizon: "Now",
        Details: "One\n- Two",
        "Details (cy)": "Un",
      })
      expect(tab.items[0]?.details).toEqual({
        en: [
          { text: "One", level: 0 },
          { text: "Two", level: 1 },
        ],
        cy: [],
      })
      expect(tab.problems).toEqual([
        problem("welsh-count-mismatch", {
          row: 2,
          column: "Details (cy)",
          value: "Un",
        }),
      ])
    })

    it("strips only the Welsh dashes that nest, so `-5 gradd` keeps its dash", () => {
      const tab = parseRows({
        Title: "An item",
        Horizon: "Now",
        Details: "Below zero\n- Nested\n--Deeper\nTop",
        "Details (cy)": "-5 gradd\n- Nythu\n--Dyfnach\nBrig",
      })
      expect(tab.items[0]?.details.cy).toEqual([
        { text: "-5 gradd", level: 0 },
        { text: "Nythu", level: 1 },
        { text: "Dyfnach", level: 2 },
        { text: "Brig", level: 0 },
      ])
    })

    it("shows a partly translated outline whole in English, its Welsh borrowing a line's English with `-` (STY-151 S1)", () => {
      const tab = parseRows({
        Title: "An item",
        Horizon: "Now",
        Details: "Below zero\n- Nested\n--Deeper\nTop",
        "Details (cy)": "-5 gradd\n- Nythu\n--Dyfnach\n-",
      })
      expect(tab.items[0]?.details).toEqual({
        en: [
          { text: "Below zero", level: 0 },
          { text: "Nested", level: 1 },
          { text: "Deeper", level: 2 },
          { text: "Top", level: 0 },
        ],
        cy: [],
      })
      expect(tab.items[0]?.writtenWelshDetails).toBe(
        "-5 gradd\n- Nythu\n--Dyfnach\n-",
      )
    })

    it("keeps a blank middle entry's place while pairing, then drops it (S10)", () => {
      const tab = parseRows({
        Title: "An item",
        Horizon: "Now",
        Labels: "A,,B",
        "Labels (cy)": "Y,,Z",
        Details: "First\n\n- Third",
        "Details (cy)": "Cyntaf\n\n- Trydydd",
      })
      expect(tab.items[0]?.tags).toEqual([
        { id: null, en: "A", cy: "Y" },
        { id: null, en: "B", cy: "Z" },
      ])
      expect(tab.items[0]?.details).toEqual({
        en: [
          { text: "First", level: 0 },
          { text: "Third", level: 1 },
        ],
        cy: [
          { text: "Cyntaf", level: 0 },
          { text: "Trydydd", level: 1 },
        ],
      })
      expect(tab.problems).toEqual([])
    })
  })

  describe("optional text (S6)", () => {
    it("is null with no English, dropping and recording Welsh with no English", () => {
      const tab = parseUnder(
        headerWithout("Phase", "Phase (cy)", "Details", "Details (cy)"),
        {
          Title: "An item",
          Horizon: "Now",
          "Outcome (cy)": "Canlyniad",
        },
      )
      expect(tab.items[0]).toEqual(createTestRoadmapItem("An item"))
      expect(tab.problems).toEqual([
        problem("missing-column", { column: "Phase" }),
        problem("missing-column", { column: "Details" }),
        problem("welsh-without-english", {
          row: 2,
          column: "Outcome (cy)",
          value: "Canlyniad",
        }),
      ])
    })

    it("records each missing optional column once, however many rows", () => {
      const tab = parseRoadmapTab([
        ["Title", "Horizon"],
        ["One", "Now"],
        ["Two", "Next"],
      ])
      expect(tab.problems).toEqual(
        [
          "Description",
          "Outcome",
          "Phase",
          "Labels",
          "Organisations",
          "Details",
        ].map((column) => problem("missing-column", { column })),
      )
    })

    it("drops Welsh tags and details with no English", () => {
      const tab = parseRows({
        Title: "An item",
        Horizon: "Now",
        "Labels (cy)": "Tag",
        "Details (cy)": "Manylyn",
      })
      expect(tab.items[0]).toEqual(
        createTestRoadmapItem("An item", {
          hasWelshTags: true,
          hasWelshDetails: true,
          writtenWelshDetails: "Manylyn",
        }),
      )
      expect(tab.problems.map(({ code, column }) => [code, column])).toEqual([
        ["welsh-without-english", "Labels (cy)"],
        ["welsh-without-english", "Details (cy)"],
      ])
    })

    it("trims a cell's surrounding spaces and keeps its inner line breaks", () => {
      const tab = parseRows({
        Title: "  An item \n",
        Horizon: " Now ",
        Description: "\n First line\nSecond line  ",
      })
      expect(tab.items[0]?.title.en).toBe("An item")
      expect(tab.items[0]?.description?.en).toBe("First line\nSecond line")
    })
  })

  describe("an unreadable tab (S7)", () => {
    it.each([
      ["no rows", []],
      [
        "no Title column",
        [
          ["Horizon", "Description"],
          ["Now", "Work"],
        ],
      ],
    ])("fails with invalid-data for %s", (_, rows) => {
      const error = parseFailure(rows)
      expect(isAppError(error) && error.kind).toBe("invalid-data")
    })

    it("gives no items and no failure for a header alone", () => {
      expect(parseRoadmapTab([[...HEADER]])).toMatchObject({
        items: [],
        rows: [],
        problems: [],
      })
    })
  })
})

describe("roadmapTabColumns (STY-035)", () => {
  it("names the columns the header has, matched as the parser matches them", () => {
    expect([
      ...roadmapTabColumns([["  title ", "HORIZON", "Title (cy)", "Other"]]),
    ]).toEqual(["Title", "Horizon"])
  })

  it("names none, without failing, for a tab with no Title column or no rows", () => {
    expect([...roadmapTabColumns([["Name", "Horizon"]])]).toEqual(["Horizon"])
    expect([...roadmapTabColumns([])]).toEqual([])
  })
})
