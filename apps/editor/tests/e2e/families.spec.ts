import type { Locator, Page } from "@playwright/test"

import { expectNoAxeViolations } from "./fixtures/axe"
import {
  EXAMPLE_INDEX_ROWS,
  EXAMPLE_LISTS,
  withRoadmapIndex,
  type FakeTab,
} from "./fixtures/fake-sheets"
import { fillCustomColour } from "./fixtures/family-colour"
import { scrollsSideways } from "./fixtures/layout"
import { connect, expect, test } from "./fixtures/test"

/**
 * STY-029, STY-033: adding a family, and renaming or recolouring one with its roadmaps in
 * one write: the round trip through the fakes, the rows and cells written. What the page
 * lists and refuses is held by `families-page.test.tsx`, and a co-lead's change by it and
 * the repository contract.
 */

const [header = []] = EXAMPLE_INDEX_ROWS

/** The example index with Product C (not published) in Single Record too. */
const INDEX_ROWS = EXAMPLE_INDEX_ROWS.map((row) =>
  row[0] === "ProductC"
    ? row.map((cell, column) =>
        header[column] === "Family" ? "Single Record" : cell,
      )
    : row,
)

function tab(sheets: { spreadsheet: readonly FakeTab[] }, title: string) {
  const found = sheets.spreadsheet.find((each) => each.title === title)
  if (!found) throw new Error(`No ${title} tab`)
  return found
}

/** A cell of the roadmap index by its `Sheet` and its column's header. */
function indexCell(
  sheets: { spreadsheet: readonly FakeTab[] },
  sheet: string,
  column: string,
): string | undefined {
  const [names = [], ...rows] = tab(sheets, "Roadmaps").rows
  return rows.find((row) => row[0] === sheet)?.[names.indexOf(column)]
}

async function openPage(page: Page) {
  await page.goto("./")
  await connect(page)
  // The navigation leads here; the list no longer links to it (STY-058).
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Families, categories and organisations" })
    .click()
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Families, categories and organisations",
    }),
  ).toBeVisible()
  return page.getByRole("main")
}

test.beforeEach(({ sheets }) => {
  sheets.spreadsheet = [...withRoadmapIndex(INDEX_ROWS), ...EXAMPLE_LISTS]
})

test("adds a family as a new Families row, then confirms a rename naming each roadmap and writes the family and its roadmaps at once (S2, S3, S4, S9)", async ({
  page,
  sheets,
}) => {
  const main = await openPage(page)
  const index = tab(sheets, "Roadmaps").rows

  // Adding: one write, a new Families row, no roadmap changed.
  await main.getByRole("button", { name: "Add a family" }).click()
  const add = page.getByRole("form", { name: "Add a family" })
  await add.getByRole("textbox", { name: "Name" }).fill("Screening")
  await add
    .locator("label", {
      has: page.getByRole("radio", { name: "Teal", exact: true }),
    })
    .click()
  await add.getByRole("button", { name: "Add family" }).click()

  await expect(main.getByRole("status")).toHaveText("Screening added")
  await expect(
    main.getByRole("heading", { level: 3, name: "Screening" }),
  ).toBeVisible()
  expect(sheets.writes).toHaveLength(1)
  const rows = tab(sheets, "Families").rows
  expect(rows).toHaveLength(4)
  expect(rows[3]).toEqual([
    expect.stringMatching(/^[a-z0-9]{8}$/),
    "Screening",
    "",
    "#047c71",
  ])
  expect(tab(sheets, "Roadmaps").rows).toEqual(index)

  // Changing: confirmed first, naming each roadmap, then one write for the family and them.
  await main.getByRole("button", { name: "Change Single Record" }).click()
  const form = page.getByRole("form", { name: "Change Single Record" })
  await form.getByRole("textbox", { name: "Name" }).fill("Shared Care Record")
  await fillCustomColour(form, "#00796b")
  await form.getByRole("button", { name: "Save changes" }).click()

  // The panel asks in place of the form, which "Back to edit" shows again.
  const dialog = page.getByRole("dialog", {
    name: "Change Single Record on its roadmaps?",
  })
  await expect(
    dialog
      .getByRole("region", { name: "Published roadmaps" })
      .getByRole("listitem"),
  ).toHaveText(["Product A roadmap"])
  await expect(
    dialog.getByRole("region", { name: "Not published" }).getByRole("listitem"),
  ).toHaveText(["Product C roadmap"])
  await expect(dialog).toContainText("after its next nightly update")
  await expect(dialog).not.toContainText("Welsh")
  await dialog.getByRole("button", { name: "Back to edit" }).click()
  expect(sheets.writes).toHaveLength(1)

  await form.getByRole("button", { name: "Save changes" }).click()
  await dialog.getByRole("button", { name: "Change family" }).click()

  await expect(main.getByRole("status")).toHaveText(
    "Shared Care Record changed. The public site shows it after its next nightly update.",
  )
  await expect(
    main.getByRole("heading", { level: 3, name: "Shared Care Record" }),
  ).toBeVisible()
  expect(sheets.writes).toHaveLength(2)
  expect(tab(sheets, "Families").rows[1]).toEqual([
    "fc29g5b9",
    "Shared Care Record",
    "Cofnod Sengl",
    "#00796b",
  ])
  for (const sheet of ["ProductA", "ProductC"]) {
    expect(indexCell(sheets, sheet, "Family ID")).toBe("fc29g5b9")
    expect(indexCell(sheets, sheet, "Family")).toBe("Shared Care Record")
    expect(indexCell(sheets, sheet, "Family (cy)")).toBe("Cofnod Sengl")
    expect(indexCell(sheets, sheet, "Colour")).toBe("#00796b")
  }
  expect(indexCell(sheets, "ProductB", "Family")).toBe(
    "Medicines & Diagnostics",
  )
})

test("keeps the colours and the dots in forced colours (STY-277 S7)", async ({
  page,
  sheets,
}) => {
  sheets.coLead("Families", "vdkxj63m", "Colour", "#7c2855")
  // On a dark page, where a dot that lost its white would be lost itself.
  await page.emulateMedia({ colorScheme: "dark", forcedColors: "active" })
  const main = await openPage(page)
  await main.getByRole("button", { name: "Change Single Record" }).click()
  const form = page.getByRole("form", { name: "Change Single Record" })

  await expect
    .soft(form.locator("fieldset > div [data-slot=roadmap-swatch]").first())
    .toHaveCSS("background-color", "rgb(18, 163, 201)")
  await expect
    .soft(form.locator("[data-slot=used-colour-dot]"))
    .toHaveCSS("background-color", "rgb(255, 255, 255)")
  // The dot in the line that explains them: all border, in its text's colour.
  const line = form.getByText(/^Another family uses/)
  const ink = await line.evaluate((element) => getComputedStyle(element).color)
  await expect
    .soft(line.locator("span"))
    .toHaveCSS("border-top", `4px solid ${ink}`)
})

test("keeps one-word family names inside the page and the panel on a phone, and a long confirmation in reach of the keyboard, back at its top when asked again (STY-248)", async ({
  page,
  sheets,
}) => {
  const name = "DigitalClinicalServicesForThePeopleOfWales"
  const other = "MedicinesAndDiagnostics".repeat(3)
  const [, productA = []] = EXAMPLE_INDEX_ROWS
  const members = Array.from({ length: 15 }, (_, index) =>
    productA.map((cell, column) => {
      if (header[column] === "Sheet") return `Extra${String(index)}`
      if (header[column] === "Family") return name
      return cell
    }),
  )
  sheets.spreadsheet = [
    ...withRoadmapIndex([header, ...members]),
    ...EXAMPLE_LISTS,
  ]
  sheets.coLead("Families", "fc29g5b9", "Name", name)
  sheets.coLead("Families", "fc29g5b9", "Name (cy)", name.repeat(2))
  sheets.coLead("Families", "vdkxj63m", "Name", other)
  const overflowsAcross = (box: Locator) =>
    box.evaluate((element) => element.scrollWidth > element.clientWidth)

  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto("./#/families")
  await connect(page)
  const change = page
    .getByRole("main")
    .getByRole("button", { name: `Change ${name}` })
  await expect(change).toBeVisible()
  expect.soft(await scrollsSideways(page)).toBe(false)
  await change.click()
  const dialog = page.getByRole("dialog")
  const form = page.getByRole("form", { name: `Change ${name}` })
  // The other family's colour, so the form names that family (STY-277 S7).
  await fillCustomColour(form, "#006747")
  await expect(form.getByRole("status")).toHaveText(`Used by ${other}`)
  expect.soft(await overflowsAcross(dialog)).toBe(false)
  await form.getByRole("button", { name: "Save changes" }).click()
  await expect(dialog.getByRole("listitem")).toHaveCount(15)
  expect.soft(await overflowsAcross(dialog)).toBe(false)

  // The shortest window that pins the panel's buttons, so its middle scrolls alone.
  await page.setViewportSize({ width: 640, height: 500 })
  await expectNoAxeViolations(page, "light", { only: "[role=dialog]" })
  await dialog.getByRole("region", { name: `Change ${name}` }).focus()
  await page.keyboard.press("End")
  await expect(dialog.getByRole("listitem").last()).toBeInViewport()

  // Someone moves a roadmap out of the family before this is confirmed.
  sheets.coLead("Roadmaps", "Extra0", "Family", "Medicines & Diagnostics")
  await dialog.getByRole("button", { name: "Change family" }).click()
  await expect(
    dialog.getByText("The roadmaps in this family have changed."),
  ).toBeInViewport({ ratio: 1 })
  await expect(dialog.getByRole("listitem")).toHaveCount(14)
})
