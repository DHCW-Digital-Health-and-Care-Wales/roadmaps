import type { Page } from "@playwright/test"

import { boxOf, scrollsSideways } from "./fixtures/layout"
import { withTabItems } from "./fixtures/fake-sheets"
import { THEMES, tokenColour, useLanguage, useTheme } from "./fixtures/look"
import {
  openProductDetails,
  productDetailsDisclosure,
} from "./fixtures/product-details"
import { connect, expect, roadmapCards, test } from "./fixtures/test"

/**
 * A roadmap's page in a browser: "Product details" opening in place under a rule, by a
 * press across 44px, and the dashed panel of a roadmap with no items, each in both
 * themes, whose borders they take their colours from; and the empty page in Welsh on a
 * phone. What the page shows, its pending changes and their Undo included, is held by
 * `roadmap-detail-page-items.test.tsx`, `roadmap-detail-page-editing.test.tsx` and
 * `roadmap-detail-page-adding.test.tsx`.
 */

const PRODUCT_DETAILS = "Product details"

/** Opens Product A from the home page, so the list is read once before its items. */
async function openProductA(page: Page) {
  await page.goto("./")
  await connect(page)
  await roadmapCards(page).filter({ hasText: "Product A roadmap" }).click()
  await expect(
    page.getByRole("heading", { level: 1, name: "Product A roadmap" }),
  ).toBeVisible()
}

for (const theme of THEMES) {
  test(`Product details open in place under a rule, a press across 44px, in the ${theme} theme (STY-065 S3)`, async ({
    page,
  }) => {
    await useTheme(page, theme)
    await openProductA(page)
    const disclosure = productDetailsDisclosure(page)
    await expect(disclosure).toHaveAttribute("aria-expanded", "false")
    // A line of text, always underlined as a link is.
    const label = disclosure.getByText(PRODUCT_DETAILS)
    await expect(label).toHaveCSS("text-decoration-line", "underline")
    // Pressed across 44px: 20px above and below its middle still toggles it.
    const line = await boxOf(disclosure)
    const middle = line.y + line.height / 2
    const x = line.x + line.width / 2
    for (const y of [middle + 20, middle - 20]) {
      await page.mouse.click(x, y)
      await expect(disclosure).toHaveAttribute("aria-expanded", "true")
      await page.mouse.click(x, y)
      await expect(disclosure).toHaveAttribute("aria-expanded", "false")
    }

    const details = await openProductDetails(page)
    await expect(disclosure).toHaveAttribute("aria-expanded", "true")
    // The fields sit in place, behind a rule in the border's colour.
    const fields = details.locator("[data-slot=collapsible-content]")
    await expect(fields).toHaveCSS("border-left-style", "solid")
    await expect(fields).toHaveCSS(
      "border-left-color",
      await tokenColour(page, "--border"),
    )
  })

  test(`a roadmap with no items shows a dashed panel, with no picture, in the ${theme} theme (STY-042 S2, S4; STY-046 S8)`, async ({
    page,
    sheets,
  }) => {
    await useTheme(page, theme)
    sheets.spreadsheet = withTabItems("ProductA")
    await openProductA(page)
    const main = page.getByRole("main")
    const panel = main.locator("[data-slot=empty]")

    await expect(
      panel.getByRole("button", { name: "Add an item" }),
    ).toBeVisible()
    // No picture stands for the absence: the only icon is the button's.
    await expect(panel.locator("img")).toHaveCount(0)
    await expect(panel.locator("svg")).toHaveCount(1)
    await expect(panel).toHaveCSS("border-top-style", "dashed")
    // Square, as the Product details above it are (DEF-007 D1).
    await expect(panel).toHaveCSS("border-top-left-radius", "0px")
    await expect(main.getByRole("region", { name: PRODUCT_DETAILS })).toHaveCSS(
      "border-top-left-radius",
      "0px",
    )
    await expect(panel).toHaveCSS(
      "border-top-color",
      await tokenColour(page, "--border"),
    )
  })
}

test("an empty roadmap's page in Welsh fits a phone (STY-042 S4)", async ({
  page,
  sheets,
}) => {
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 375, height: 800 })
  sheets.spreadsheet = withTabItems("ProductA")
  await page.goto("./#/roadmaps/producta")
  await connect(page, "Cysylltu â Google")
  await expect(
    page.getByRole("main").getByRole("heading", { name: "Dim eitemau eto" }),
  ).toBeVisible()
  await openProductDetails(page, "cy")
  expect(await scrollsSideways(page)).toBe(false)
})
