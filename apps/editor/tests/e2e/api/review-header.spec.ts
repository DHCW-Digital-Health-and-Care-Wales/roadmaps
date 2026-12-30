import type { Page } from "@playwright/test"

import { boxesOf, boxOf, scrollsSideways, shareRow } from "../fixtures/layout"
import { useLanguage } from "../fixtures/look"
import {
  NHS_WALES_APP_DRAFT_SNAPSHOT,
  NHS_WALES_APP_PUBLISHED_SNAPSHOT,
} from "./fixtures/fake-api"
import { expect, test } from "./fixtures/test"

// Where the top of a review puts its tabs, buttons and reading bar, which jsdom cannot lay
// out (STY-303, STY-307). What they do is held by roadmap-comparison-review.test.tsx,
// compare-with.test.tsx and roadmap-comparison-page.test.tsx.

const PAGES = [
  "Newidiadau",
  "Drafft diweddaraf",
  "Fersiwn a gyhoeddwyd",
] as const

/** Opens the review in Welsh, started from the published version so that it offers to stop. */
async function openReview(page: Page) {
  await useLanguage(page, "cy")
  await page.goto(
    `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_PUBLISHED_SNAPSHOT}/compare/${NHS_WALES_APP_DRAFT_SNAPSHOT}`,
  )
  const main = page.getByRole("main")
  const top = main.getByRole("region", { name: "Adolygu'r newidiadau" })
  await expect(top).toBeVisible()
  return {
    main,
    top,
    tabs: PAGES.map((name) => main.getByRole("tab", { name })),
    publish: top.getByRole("button", { name: "Cyhoeddi'r drafft hwn…" }),
    compare: top.getByRole("button", { name: "Cymharu â…" }),
  }
}

test("on the narrowest phone, its tabs are equal and on one row, its buttons share a row above the briefing, and its reading bar is one row, which counts the last change at the end of the page (cy, STY-303 S1, S2, S8, STY-307 S4, S6)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  // Tall enough that the last change can't reach the pinned header.
  await page.setViewportSize({ width: 320, height: 940 })
  const { main, top, tabs, publish, compare } = await openReview(page)

  const [first, ...others] = await boxesOf(...tabs)
  if (!first) throw new Error("No tabs")
  for (const box of others) {
    expect(box.y).toBe(first.y)
    expect(box.width).toBeCloseTo(first.width, 0)
  }
  // The longest word of a label fits its tab.
  for (const tab of tabs) {
    expect(
      await tab.evaluate((each) => each.scrollWidth <= each.clientWidth),
    ).toBe(true)
  }
  const [title, publishBox, compareBox, note] = await boxesOf(
    main.getByRole("heading", { level: 1 }),
    publish,
    compare,
    main.getByRole("region", { name: "Crynodeb" }),
  )
  expect(first.bottom).toBeLessThanOrEqual(title.y)
  expect(compareBox.y).toBe(publishBox.y)
  expect(compareBox.x).toBeGreaterThanOrEqual(publishBox.right)
  expect(publishBox.bottom).toBeLessThanOrEqual(note.y)
  expect(await scrollsSideways(page)).toBe(false)

  const view = top.getByRole("button", { name: "Golwg: Wedi'u marcio" })
  await expect(view.locator("svg").first()).toBeHidden()
  const [viewBox, count, previous, next] = await boxesOf(
    view,
    top.getByText("5 newid", { exact: true }),
    top.getByRole("button", { name: "Y newid blaenorol" }),
    top.getByRole("button", { name: "Y newid nesaf" }),
  )
  expect(viewBox.right).toBeLessThanOrEqual(count.x)
  expect(count.right).toBeLessThanOrEqual(previous.x)
  expect(previous.right).toBeLessThanOrEqual(next.x)
  expect(shareRow(viewBox, count, previous, next)).toBe(true)

  await page.mouse.move(160, 600)
  await page.mouse.wheel(0, 20_000)
  await expect(top.getByText("Newid 5 o 5", { exact: true })).toBeVisible()

  // A full version's top is another paper, with the same buttons.
  await tabs[1]?.click()
  await expect(main.getByRole("region", { name: PAGES[1] })).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
})

test("beside the widest navigation, its tabs keep to one row and its buttons go under the versions, then in a column beside them as the window widens, its reading bar opens out as the navigation narrows and pins at its new height, and the keyboard stops comparing from the foot of the menu (cy, STY-303 S2, S7, S8, STY-307 S4)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  await page.addInitScript(() => {
    localStorage.setItem("roadmaps.navigation.width", "400")
  })
  await page.setViewportSize({ width: 1024, height: 768 })
  const { main, top, tabs, publish, compare } = await openReview(page)

  const [first, , last] = await boxesOf(...tabs)
  expect(last?.y).toBe(first?.y)
  const [publishRow, compareRow] = await boxesOf(publish, compare)
  expect(compareRow.x).toBeGreaterThanOrEqual(publishRow.right)
  expect(await scrollsSideways(page)).toBe(false)

  await page.setViewportSize({ width: 1280, height: 900 })
  await expect
    .poll(async () => {
      const [saved, publishBox, compareBox] = await boxesOf(
        top.locator("time").last(),
        publish,
        compare,
      )
      return (
        publishBox.x >= saved.right &&
        publishBox.y < saved.bottom &&
        compareBox.y >= publishBox.bottom
      )
    })
    .toBe(true)

  const view = top.getByRole("button", { name: "Golwg: Wedi'u marcio" })
  await expect(view.locator("svg").first()).toBeVisible()
  await page.getByRole("separator").press("Home")
  await expect(view).toHaveCount(0)
  const opened = await boxesOf(
    top.getByRole("button", { name: "Wedi'u marcio" }),
    top.getByRole("button", { name: "Dangos beth sydd yr un fath" }),
    top.getByRole("button", { name: "Y newid nesaf" }),
  )
  expect(shareRow(...opened)).toBe(true)
  // With motion on, a button still changing size as the header is measured would leave
  // the old height kept clear until it pins.
  const kept = await page.evaluate(
    () => getComputedStyle(document.documentElement).scrollPaddingTop,
  )
  await page.mouse.move(800, 600)
  await page.mouse.wheel(0, 20_000)
  const pinned = page.locator(
    '[data-slot="snapshot-sticky-header"][data-stuck="true"]',
  )
  await expect(pinned).toBeVisible()
  expect(`${String((await boxOf(pinned)).height)}px`).toBe(kept)
  await page.mouse.wheel(0, -20_000)
  await expect(pinned).toHaveCount(0)

  await compare.press("Enter")
  await expect(page.getByRole("menuitem").first()).toBeFocused()
  await page.keyboard.press("End")
  await expect(
    page.getByRole("menuitem", { name: "Rhoi'r gorau i gymharu" }),
  ).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(main.getByRole("region", { name: PAGES[2] })).toBeFocused()
})
