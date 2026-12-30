import type { Locator, Page } from "@playwright/test"

import { boxesOf, scrollsSideways, shareRow } from "../fixtures/layout"
import { useLanguage } from "../fixtures/look"
import {
  NHS_WALES_APP_DRAFT_SNAPSHOT,
  NHS_WALES_APP_PUBLISHED_SNAPSHOT,
} from "./fixtures/fake-api"
import { expect, test } from "./fixtures/test"

// Where a review puts its tabs, buttons and reading bar, and what of them stays as the page
// scrolls, which jsdom cannot lay out (STY-303, STY-307, STY-308). What they do is held by
// roadmap-comparison-review.test.tsx, compare-with.test.tsx and
// roadmap-comparison-page.test.tsx, but for the pages in View, offered only once the bar
// pins.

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

test("on the narrowest phone, its tabs are equal and on one row, its buttons share a row above the briefing, and its reading bar is one row between that and the changes, which counts the last change at the end of the page (cy, STY-303 S1, S2, S8, STY-307 S4, S6, STY-308 S3)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  // Tall enough that the last change can't reach the pinned bars.
  await page.setViewportSize({ width: 320, height: 940 })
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

  const view = main.getByRole("button", { name: "Golwg: Wedi'u marcio" })
  await expect(view.locator("svg").first()).toBeHidden()
  const [viewBox, count, previous, next, firstChange] = await boxesOf(
    view,
    main.getByText("5 newid", { exact: true }),
    main.getByRole("button", { name: "Y newid blaenorol" }),
    main.getByRole("button", { name: "Y newid nesaf" }),
    main.getByRole("region", { name: "Manylion y cynnyrch" }),
  )
  expect(viewBox.right).toBeLessThanOrEqual(count.x)
  expect(count.right).toBeLessThanOrEqual(previous.x)
  expect(previous.right).toBeLessThanOrEqual(next.x)
  expect(shareRow(viewBox, count, previous, next)).toBe(true)
  expect(note.bottom).toBeLessThanOrEqual(viewBox.y)
  expect(next.bottom).toBeLessThanOrEqual(firstChange.y)

  await page.mouse.move(160, 600)
  await page.mouse.wheel(0, 20_000)
  await expect(main.getByText("Newid 5 o 5", { exact: true })).toBeVisible()

  // A full version's top is another paper, with the same buttons.
  await tabs[1]?.click()
  await expect(main.getByRole("region", { name: PAGES[1] })).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
})

test("beside the widest navigation, its tabs keep to one row and its buttons go under the versions, then in a column beside them as the window widens, its reading bar opens out as the navigation narrows, and the keyboard stops comparing from the foot of the menu (cy, STY-303 S2, S7, S8, STY-307 S4)", async ({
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

  const view = main.getByRole("button", { name: "Golwg: Wedi'u marcio" })
  await expect(view.locator("svg").first()).toBeVisible()
  await page.getByRole("separator").press("Home")
  await expect(view).toHaveCount(0)
  const opened = await boxesOf(
    main.getByRole("button", { name: "Wedi'u marcio" }),
    main.getByRole("button", { name: "Dangos beth sydd yr un fath" }),
    main.getByRole("button", { name: "Y newid nesaf" }),
  )
  expect(shareRow(...opened)).toBe(true)
  await compare.press("Enter")
  await expect(page.getByRole("menuitem").first()).toBeFocused()
  await page.keyboard.press("End")
  await expect(
    page.getByRole("menuitem", { name: "Rhoi'r gorau i gymharu" }),
  ).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(main.getByRole("region", { name: PAGES[2] })).toBeFocused()
})

test("as it scrolls, only the strip and one row under it stay: the reading bar, with the tabs in the strip or its pages in View, or a full version's tabs, and focus goes with what moves (cy, STY-308 S5, S6)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.setViewportSize({ width: 1280, height: 700 })
  const { main } = await openReview(page)
  const slot = (name: string) => main.locator(`[data-slot="${name}"]`)
  const pinned = main.locator('[data-stuck="true"]').filter({ visible: true })
  /** What is pinned: the strip and `row` alone, meeting, in just the room kept clear. */
  const expectPinned = (row: string) =>
    expect(async () => {
      await expect(pinned).toHaveCount(2)
      const [strip, under] = await boxesOf(
        pinned.and(slot("paper-strip")),
        pinned.and(slot(row)),
      )
      expect(strip.y).toBe(0)
      expect(under.y).toBe(strip.bottom)
      const kept = await page.evaluate(() =>
        Number.parseFloat(
          getComputedStyle(document.documentElement).scrollPaddingTop,
        ),
      )
      expect(Math.abs(under.bottom - kept)).toBeLessThanOrEqual(1)
      expect(await scrollsSideways(page)).toBe(false)
    }).toPass()
  /** Scrolls once the page has kept still, as a new size puts back a scroll made with it. */
  const scrollTo = (top: number) =>
    page.evaluate(async (to) => {
      const frame = () => new Promise(requestAnimationFrame)
      for (let still = 0, last = NaN; still < 10; last = window.scrollY) {
        await frame()
        still = window.scrollY === last ? still + 1 : 0
      }
      window.scrollTo({ top: to, behavior: "instant" })
    }, top)
  /** `tab` whole and in view, under the strip and not behind it. */
  const expectClearOfStrip = (tab: Locator) =>
    expect(async () => {
      await expect(tab).toBeInViewport({ ratio: 1 })
      const [strip, box] = await boxesOf(slot("paper-strip"), tab)
      expect(box.y).toBeGreaterThanOrEqual(strip.bottom)
    }).toPass()

  // The page's own tabs go under the strip, which takes them in, focus and all.
  const changes = main.getByRole("tab", { name: PAGES[0] })
  await changes.focus()
  await scrollTo(1000)
  await expectPinned("reading-bar")
  await expect(slot("paper-strip").getByRole("tab")).toHaveText([...PAGES])
  await expect(changes).toBeFocused()

  // Where one row of the strip can't hold them, View offers the other two, and gives focus
  // back once there is room again.
  const phone = { width: 375, height: 700 }
  await page.setViewportSize(phone)
  const view = main.getByRole("button", { name: "Golwg: Wedi'u marcio" })
  await expect(view).toBeFocused()
  await page.setViewportSize({ width: 1280, height: 700 })
  await expect(changes).toBeFocused()
  // The strip takes the tabs as they reach it, before it covers any of the one with focus.
  await scrollTo(0)
  await expect(pinned).toHaveCount(0)
  const [strip, tab] = await boxesOf(slot("paper-strip"), changes)
  await scrollTo(tab.y - strip.height + 1)
  await expect(slot("paper-strip").getByRole("tab")).toHaveCount(3)
  await expect(changes).toBeFocused()
  // Where it can't, and the bar isn't there yet, the page comes to them: just behind it,
  await scrollTo(tab.bottom - strip.height + 8)
  await page.setViewportSize({ width: 768, height: 700 })
  await expect(slot("paper-strip").getByRole("tab")).toHaveCount(0)
  await expect(changes).toBeFocused()
  await expectClearOfStrip(changes)
  // or well above the window.
  await page.setViewportSize({ width: 1280, height: 700 })
  await scrollTo(420)
  await expect(pinned).toHaveCount(1)
  await expect(slot("paper-strip").getByRole("tab")).toHaveCount(3)
  await page.setViewportSize(phone)
  await expect(changes).toBeFocused()
  await expectClearOfStrip(changes)
  await scrollTo(1300)
  await expect(view).toBeFocused()
  await expectPinned("reading-bar")

  // From there the keyboard goes on up the page, though that lets the bar go.
  const briefing = main.getByRole("button", { name: "Dangos y crynodeb llawn" })
  await page.keyboard.press("Shift+Tab")
  await expect(pinned.and(slot("reading-bar"))).toHaveCount(0)
  await expect(briefing).toBeFocused()

  // The bar pins after one jump past it from well above, and lets go after one back.
  await page.keyboard.press("Enter")
  await scrollTo(0)
  await expect(slot("reading-bar")).not.toBeInViewport()
  await scrollTo(2500)
  await expectPinned("reading-bar")
  await scrollTo(0)
  await expect(pinned).toHaveCount(0)

  const next = main.getByRole("button", { name: "Y newid nesaf" })
  await next.click()
  await next.click()
  const expectAtSecond = () =>
    expect(async () => {
      const [bar, change] = await boxesOf(
        slot("reading-bar"),
        main.getByRole("article", { name: "Trefnu apwyntiadau meddyg teulu" }),
      )
      expect(change.y).toBeGreaterThanOrEqual(bar.bottom)
      expect(change.y).toBeLessThan(bar.bottom + 40)
      await expect(main.getByText("Newid 2 o 5", { exact: true })).toBeVisible()
      await expectPinned("reading-bar")
    }).toPass()
  await expectAtSecond()

  // The strip grows to say what became of the link, and the change stays clear of it.
  const [short] = await boxesOf(slot("paper-strip"))
  await main
    .getByRole("button", { name: "Copïo'r ddolen i'r gymhariaeth hon" })
    .click()
  await expect
    .poll(async () => (await boxesOf(slot("paper-strip")))[0].height)
    .toBeGreaterThan(short.height)
  await expectAtSecond()

  await view.press("Enter")
  await page.getByRole("menuitem", { name: PAGES[2] }).press("Enter")

  // A full version keeps its tabs under the strip instead.
  const published = main.getByRole("tab", { name: PAGES[2] })
  await expect(main.getByRole("region", { name: PAGES[2] })).toBeVisible()
  await expect(published).toBeFocused()
  await scrollTo(700)
  await expectPinned("paper-tabs")
  await expect(published).toBeFocused()

  // They go to the strip and back with the room for them, leaving the reader's place.
  await page.setViewportSize({ width: 1280, height: 700 })
  await expect(pinned).toHaveCount(1)
  await expect(published).toBeFocused()
  await expect(published).toBeInViewport({ ratio: 1 })
  await page.setViewportSize(phone)
  await expectPinned("paper-tabs")
  await expect(published).toBeFocused()

  // Back at the change they were at, on what chooses the page there, though the window has
  // changed since.
  await page.setViewportSize({ width: 320, height: 700 })
  await changes.press("Enter")
  await expect(view).toBeFocused()
  await expectAtSecond()
})
