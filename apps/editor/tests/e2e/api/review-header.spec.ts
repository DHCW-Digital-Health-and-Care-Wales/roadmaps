import type { Page } from "@playwright/test"

import { boxesOf, scrollsSideways } from "../fixtures/layout"
import { useLanguage } from "../fixtures/look"
import {
  NHS_WALES_APP_DRAFT_SNAPSHOT,
  NHS_WALES_APP_PUBLISHED_SNAPSHOT,
} from "./fixtures/fake-api"
import { expect, test } from "./fixtures/test"

// Where the top of a review puts its tabs and buttons, which jsdom cannot lay out
// (STY-303). What they do is held by roadmap-comparison-review.test.tsx and
// compare-with.test.tsx.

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

test("on the narrowest phone, its tabs are equal and on one row, and its buttons share a row above the briefing (cy, STY-303 S1, S2, S8)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  await page.setViewportSize({ width: 320, height: 812 })
  const { main, tabs, publish, compare } = await openReview(page)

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

  // A full version's top is another paper, with the same buttons.
  await tabs[1]?.click()
  await expect(main.getByRole("region", { name: PAGES[1] })).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
})

test("beside the widest navigation, its tabs keep to one row and its buttons go under the versions, then in a column beside them as the window widens, where the keyboard stops comparing from the foot of the menu (cy, STY-303 S2, S7, S8)", async ({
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

  await compare.press("Enter")
  await expect(page.getByRole("menuitem").first()).toBeFocused()
  await page.keyboard.press("End")
  await expect(
    page.getByRole("menuitem", { name: "Rhoi'r gorau i gymharu" }),
  ).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(main.getByRole("region", { name: PAGES[2] })).toBeFocused()
})
