import type { Page } from "@playwright/test"

import { boxesOf, scrollsSideways } from "../fixtures/layout"
import { openMenu } from "../fixtures/menus"
import {
  NHS_WALES_APP_DRAFT_SNAPSHOT,
  NHS_WALES_APP_PUBLISHED_SNAPSHOT,
} from "./fixtures/fake-api"
import { expect, test } from "./fixtures/test"

// Where the top of a review puts its tabs and buttons, which jsdom cannot lay out
// (STY-303). What they do is held by roadmap-comparison-review.test.tsx and
// compare-with.test.tsx.

const WORDS = {
  en: {
    pages: ["Changes", "Latest draft", "Published version"],
    publish: "Publish this draft…",
    compare: "Compare with…",
    briefing: "Briefing",
    title: "Review changes",
  },
  cy: {
    pages: ["Newidiadau", "Drafft diweddaraf", "Fersiwn a gyhoeddwyd"],
    publish: "Cyhoeddi'r drafft hwn…",
    compare: "Cymharu â…",
    briefing: "Crynodeb",
    title: "Adolygu'r newidiadau",
  },
} as const

/** Opens the review, started from the published version so that it offers to stop. */
async function openReview(page: Page, language: keyof typeof WORDS) {
  const words = WORDS[language]
  await page.addInitScript((chosen) => {
    localStorage.setItem("roadmaps.language", chosen)
  }, language)
  await page.goto(
    `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_PUBLISHED_SNAPSHOT}/compare/${NHS_WALES_APP_DRAFT_SNAPSHOT}`,
  )
  const main = page.getByRole("main")
  const top = main.getByRole("region", { name: words.title })
  await expect(top).toBeVisible()
  return {
    main,
    top,
    tabs: words.pages.map((name) => main.getByRole("tab", { name })),
    heading: main.getByRole("heading", { level: 1, name: words.title }),
    publish: top.getByRole("button", { name: words.publish }),
    compare: top.getByRole("button", { name: words.compare }),
    briefing: main.getByRole("region", { name: words.briefing }),
    latestDraft: main.getByRole("region", { name: words.pages[1] }),
  }
}

for (const { language, width } of [
  { language: "en", width: 375 },
  { language: "cy", width: 320 },
] as const) {
  test(`on a phone ${String(width)}px wide, its tabs are equal and on one row, and its buttons share a row above the briefing (${language}, STY-303 S1, S2, S8)`, async ({
    page,
    api,
  }) => {
    api.signIn()
    api.draftAhead("nhs-wales-app")
    await page.setViewportSize({ width, height: 812 })
    const { tabs, heading, publish, compare, briefing, latestDraft } =
      await openReview(page, language)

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
      heading,
      publish,
      compare,
      briefing,
    )
    expect(first.bottom).toBeLessThanOrEqual(title.y)
    expect(compareBox.y).toBe(publishBox.y)
    expect(compareBox.x).toBeGreaterThanOrEqual(publishBox.right)
    expect(publishBox.bottom).toBeLessThanOrEqual(note.y)
    expect(await scrollsSideways(page)).toBe(false)

    // A full version's top is another paper, with the same buttons.
    await tabs[1]?.click()
    await expect(latestDraft).toBeVisible()
    expect(await scrollsSideways(page)).toBe(false)
  })
}

test("beside the widest navigation, its tabs keep to one row and its buttons go under the versions, then in a column beside them as it narrows (cy, STY-303 S2, S8)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  await page.addInitScript(() => {
    localStorage.setItem("roadmaps.navigation.width", "400")
  })
  await page.setViewportSize({ width: 1024, height: 768 })
  const { tabs, publish, compare } = await openReview(page, "cy")

  const [first, , last] = await boxesOf(...tabs)
  expect(last?.y).toBe(first?.y)
  const [publishRow, compareRow] = await boxesOf(publish, compare)
  expect(compareRow.x).toBeGreaterThanOrEqual(publishRow.right)
  expect(await scrollsSideways(page)).toBe(false)

  await page.setViewportSize({ width: 1280, height: 900 })
  await expect
    .poll(async () => {
      const [publishBox, compareBox] = await boxesOf(publish, compare)
      return compareBox.y >= publishBox.bottom && compareBox.x === publishBox.x
    })
    .toBe(true)
})

test("stops comparing from the foot of its menu by the keyboard, back on the version it was started from (STY-303 S7)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  const { main, compare } = await openReview(page, "en")
  const menu = await openMenu(compare)
  await page.keyboard.press("End")
  const stop = menu.getByRole("menuitem", { name: "Stop comparing" })
  await expect(stop).toBeFocused()
  const [another, stopBox] = await boxesOf(
    menu.getByRole("menuitem", { name: "Another version…" }),
    stop,
  )
  expect(stopBox.y).toBeGreaterThan(another.bottom)
  await page.keyboard.press("Enter")
  await expect(
    main.getByRole("region", { name: "Published version" }),
  ).toBeFocused()
})
