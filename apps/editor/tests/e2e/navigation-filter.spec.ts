import type { Locator, Page } from "@playwright/test"

import type { FakeSheets } from "./fixtures/fake-sheets"
import { escapeFrom } from "./fixtures/keyboard"
import { boxesOf, boxOf } from "./fixtures/layout"
import { NAVIGATION_WORLD } from "./fixtures/navigation-world"
import { connect, expect, test } from "./fixtures/test"

/**
 * STY-061: the filter at the top of the shell's navigation, in a browser: its top row
 * stays in view as the list scrolls, the rail scrolls with no scrollbar, its filter button
 * still in reach, and on a phone it shares the drawer's top row with Close menu. What it
 * finds as the Product Lead types, word by word, what it tells a screen reader and what
 * is remembered are held in `navigation-filter.test.tsx`.
 */

const DESKTOP = { width: 1280, height: 800 }
const PHONE = { width: 375, height: 812 }

const COPY = {
  navigation: "Roadmaps",
  connect: "Connect Google",
  filter: "Filter roadmaps",
  last: "Staff directory",
} as const

function navigation(page: Page): Locator {
  return page.getByRole("navigation", { name: COPY.navigation })
}

function filterBox(page: Page): Locator {
  return navigation(page).getByRole("searchbox", { name: COPY.filter })
}

/** The filter input's bordered container, whose outer edge aligns with the row's button. */
function filterGroup(page: Page): Locator {
  return navigation(page).locator("[data-slot=input-group]")
}

/** The navigation's list, which scrolls under its top row. */
function navigationList(page: Page): Locator {
  return navigation(page).locator("[data-slot=navigation-list]")
}

/** Connects with the sample world's 14 roadmaps, on the home page. */
async function openWorld(page: Page, sheets: FakeSheets) {
  sheets.spreadsheet = NAVIGATION_WORLD
  await page.goto("./")
  await connect(page, COPY.connect)
  await expect(
    page.getByRole("main").getByRole("link", { name: COPY.last, exact: true }),
  ).toBeVisible()
}

test.describe("on a desktop", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(DESKTOP)
  })

  test("keeps the filter and the fold button in view as the list scrolls (S8)", async ({
    page,
    sheets,
  }) => {
    await openWorld(page, sheets)
    const fold = navigation(page).getByRole("button", {
      name: "Fold the navigation",
    })
    const before = await boxOf(filterBox(page))

    await navigationList(page).evaluate((list) => {
      list.scrollTop = list.scrollHeight
    })

    await expect(
      navigation(page).getByRole("link", {
        name: "Families, categories and organisations",
      }),
    ).toBeInViewport()
    expect(await boxOf(filterBox(page))).toEqual(before)
    await expect(filterBox(page)).toBeInViewport()
    await expect(fold).toBeInViewport()
    // On one row, the fold button to the filter's right.
    const [filter, button] = await boxesOf(filterGroup(page), fold)
    expect(button.x).toBeGreaterThan(filter.right)
    expect(Math.abs(button.y - filter.y)).toBeLessThan(1)
  })

  test("folded, scrolls its rail with no scrollbar, and its filter button opens the filter (S9)", async ({
    page,
    sheets,
  }) => {
    await openWorld(page, sheets)
    await navigation(page)
      .getByRole("button", { name: "Fold the navigation" })
      .click()

    const list = navigationList(page)
    const room = await list.evaluate((element: HTMLElement) => ({
      scrolls: element.scrollHeight > element.clientHeight,
      scrollbar: element.offsetWidth - element.clientWidth,
    }))
    expect(room).toEqual({ scrolls: true, scrollbar: 0 })
    await list.hover()
    await page.mouse.wheel(0, 2000)
    await expect
      .poll(() => list.evaluate((element) => element.scrollTop))
      .toBeGreaterThan(0)

    await navigation(page)
      .getByRole("button", { name: "Filter roadmaps" })
      .click()

    await expect(filterBox(page)).toBeFocused()
  })
})

test.describe("on a phone", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(PHONE)
  })

  test("shares the drawer's top row with Close menu, which Escape reaches once the filter is empty (S10)", async ({
    page,
    sheets,
  }) => {
    await openWorld(page, sheets)
    await page.getByRole("banner").getByRole("button", { name: "Menu" }).click()
    const drawer = page.getByRole("dialog", { name: "Menu" })

    const close = drawer.getByRole("button", { name: "Close menu" })
    await expect(close).toBeFocused()
    const [filter, button] = await boxesOf(filterGroup(page), close)
    expect(Math.abs(button.y - filter.y)).toBeLessThan(1)

    await filterBox(page).fill("care")
    await page.keyboard.press("Escape")
    await expect(filterBox(page)).toHaveValue("")
    await expect(drawer).toBeVisible()

    await escapeFrom(drawer)
  })
})
