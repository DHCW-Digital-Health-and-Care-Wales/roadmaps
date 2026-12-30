import type { Locator, Page } from "@playwright/test"

import {
  openEditRoadmapDialog,
  openEditItemDialog,
} from "./fixtures/form-dialogs"
import { fieldOf } from "./fixtures/item-locators"
import { escapeFrom, tabTo } from "./fixtures/keyboard"
import {
  boxesOf,
  boxOf,
  contentRight,
  scrollsSideways,
} from "./fixtures/layout"
import {
  linesOf,
  openWithItems,
  withItems,
  words,
} from "./fixtures/long-fields"
import type { Language } from "./fixtures/look"
import { openMenu } from "./fixtures/menus"
import { jumpTo, shownInStuckRow } from "./fixtures/roadmap-page"
import { expect, test } from "./fixtures/test"

// The compact view of a roadmap's items and the switch to it (STY-067). jsdom lays
// nothing out, so a row's one line, its cuts and where the switch sits are read here,
// at the widths the page has.

test.use({ reducedMotion: "reduce" })

const COPY = {
  en: {
    view: "View",
    compact: "Compact",
    compactView: "Compact view",
    addItem: "Add an item",
    manage: "Manage",
    show: "Show the rest of",
    later: "Later",
    unplaced: "Not on the public roadmap",
    productName: "Product name",
    done: "Done",
  },
  cy: {
    view: "Golwg",
    compact: "Cryno",
    compactView: "Golwg gryno",
    addItem: "Ychwanegu eitem",
    manage: "Rheoli",
    show: "Dangos gweddill",
    later: "Hwyrach",
    unplaced: "Ddim ar y map trywydd cyhoeddus",
    productName: "Enw'r cynnyrch (Saesneg)",
    done: "Gorffen",
  },
} as const satisfies Record<Language, Record<string, string>>

const LONG_TITLE =
  "Demographics and Identity: the Master Patient Index, the Welsh Demographic Service and WAMS"
const LONG_ITEM_TITLE = `A title longer than any line: ${words(30)}`

const ITEMS = [
  { Title: "Someday", Horizon: "Soon", Description: "Not yet placed." },
  {
    Title: "Far off",
    Horizon: "Sometime after the new financial year, once funded",
    Description: "A horizon written long.",
  },
  { Title: "Short", Description: "What this is, in a sentence." },
  { Title: "No description" },
  { Title: "Long description", Description: words(80), Phase: "Beta" },
  { Title: LONG_ITEM_TITLE, Description: "Never seen on a desktop." },
  { Title: "Long details", Details: `First\n- Second\n${words(40)}\nFourth` },
  ...Array.from({ length: 8 }, (_, at) => ({
    Title: `Later work ${String(at + 1)}`,
    Horizon: "Later",
    Description: words(20),
  })),
  { Title: "Last", Horizon: "Delivered this year", Description: "Last." },
]

function main(page: Page): Locator {
  return page.getByRole("main")
}

function button(page: Page, name: string): Locator {
  return main(page).getByRole("button", { name, exact: true })
}

/** Every item's row or card: a list item headed by its title. */
function itemsOf(page: Page): Locator {
  return main(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3 }) })
}

function rowOf(page: Page, title: string): Locator {
  return main(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name: title }) })
}

/** Chooses the compact view by the switch, at any width. */
async function chooseCompact(page: Page, language: Language = "en") {
  const copy = COPY[language]
  const wide = (page.viewportSize()?.width ?? 0) >= 768
  await button(page, wide ? copy.compact : copy.compactView).click()
  await expect(
    main(page).getByRole("button", { name: `${copy.show} Last` }),
  ).toBeVisible()
}

// At 768px, the narrowest the row takes its one line: 1024px has its room beside the
// navigation, and 1280px more.
test.describe("a desktop's row (S4)", () => {
  test("is one line at 768px: the title, the start of the description cut with an ellipsis, then Move and Edit in view, a flagged row's too", async ({
    page,
    sheets,
  }) => {
    await page.setViewportSize({ width: 768, height: 900 })
    await openWithItems(page, sheets, withItems(...ITEMS), "Last")
    await chooseCompact(page)
    const right = await contentRight(page)

    for (const row of await itemsOf(page).all()) {
      const line = await boxOf(row)
      // One line: a row no taller than its controls and padding, flagged or not.
      expect(line.height).toBeLessThanOrEqual(49)
      expect(line.right).toBeLessThanOrEqual(right + 1)
      for (const name of [/^Move /, /^Edit /]) {
        const control = row.getByRole("button", { name })
        await control.scrollIntoViewIfNeeded()
        await expect(control).toBeInViewport({ ratio: 1 })
        expect((await boxOf(control)).right).toBeLessThanOrEqual(line.right)
      }
    }

    const description = rowOf(page, "Long description").locator("p")
    await expect(description).toHaveCSS("text-overflow", "ellipsis")
    expect(
      await description.evaluate((p) => p.scrollWidth > p.clientWidth),
    ).toBe(true)
    await expect(rowOf(page, "No description").locator("p")).toHaveCount(0)

    // A title longer than the line is cut too, and named whole.
    const longTitle = rowOf(page, LONG_ITEM_TITLE).getByRole("heading")
    await expect(longTitle).toHaveCSS("text-overflow", "ellipsis")
    expect(
      await longTitle.evaluate((h3) => h3.scrollWidth > h3.clientWidth),
    ).toBe(true)
    await expect(longTitle).toHaveAccessibleName(LONG_ITEM_TITLE)
    expect(await scrollsSideways(page)).toBe(false)
  })

  test("keeps a flagged row's title in view and its Edit within the list at 768px in Cymraeg, a Changed tag beside the flag", async ({
    page,
    sheets,
  }) => {
    await page.setViewportSize({ width: 768, height: 900 })
    await openWithItems(page, sheets, withItems(...ITEMS), "Last", "cy")
    const form = await openEditItemDialog(page, "Someday", "cy")
    await form
      .getByRole("textbox", { name: "Disgrifiad (Saesneg)" })
      .fill("Changed, and not yet placed.")
    await form.getByRole("button", { name: COPY.cy.done }).click()
    await expect(form).toBeHidden()
    await chooseCompact(page, "cy")

    const row = rowOf(page, "Someday")
    const line = await boxOf(row)
    expect(line.height).toBeLessThanOrEqual(49)
    // The flag gives way, cut, before the title does.
    const title = await boxOf(row.getByRole("heading"))
    expect(title.width).toBeGreaterThan(60)
    const flag = row.getByText("Dydy'r gorwel “Soon” ddim yn cael ei adnabod")
    await expect(flag).toHaveCSS("text-overflow", "ellipsis")
    await expect(row.getByText("Wedi newid")).toBeVisible()
    // Opened, the flag shows whole.
    await row.getByRole("button", { name: "Dangos gweddill Someday" }).click()
    expect(
      await flag.evaluate((text) => text.scrollWidth <= text.clientWidth),
    ).toBe(true)
    await expect(flag).not.toHaveCSS("text-overflow", "ellipsis")
    const edit = await boxOf(
      row.getByRole("button", { name: "Golygu Someday" }),
    )
    expect(edit.right).toBeLessThanOrEqual(line.right)
    expect(await scrollsSideways(page)).toBe(false)
  })
})

test.describe("a phone's row (S5)", () => {
  test("shows the title whole on its lines, no description, the flag under it, Move and Edit as icons at its end, and fits the phone once opened", async ({
    page,
    sheets,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await openWithItems(page, sheets, withItems(...ITEMS), "Last")
    await chooseCompact(page)

    const row = rowOf(page, LONG_ITEM_TITLE)
    const title = row.getByRole("heading")
    const shown = await title.evaluate((h3) => ({
      lines: Math.round(
        h3.clientHeight / Number.parseFloat(getComputedStyle(h3).lineHeight),
      ),
      cut: h3.scrollWidth > h3.clientWidth,
    }))
    expect(shown.cut).toBe(false)
    expect(shown.lines).toBeGreaterThan(2)
    await expect(row.locator("p")).toHaveCount(0)

    const someday = rowOf(page, "Someday")
    const flag = await boxOf(
      someday.getByText("Horizon “Soon” isn't recognised"),
    )
    expect(flag.y).toBeGreaterThanOrEqual(
      (await boxOf(someday.getByRole("heading"))).bottom,
    )

    for (const each of await itemsOf(page).all()) {
      for (const name of [/^Move /, /^Edit /]) {
        const control = each.getByRole("button", { name })
        await control.scrollIntoViewIfNeeded()
        await expect(control).toBeInViewport({ ratio: 1 })
        // An icon, its label hidden.
        expect((await boxOf(control)).width).toBeLessThan(40)
      }
    }
    expect(await scrollsSideways(page)).toBe(false)

    // Opened, a row's long fields, shown whole, still fit the phone.
    await button(page, "Show the rest of Long description").click()
    await rowOf(page, "Long description")
      .getByRole("button", {
        name: "Show more of the description of Long description",
      })
      .click()
    await button(page, "Show the rest of Long details").click()
    await rowOf(page, "Long details")
      .getByRole("button", { name: "Show more of the details of Long details" })
      .click()
    await button(page, `Show the rest of ${LONG_ITEM_TITLE}`).click()
    await expect(
      button(page, `Hide the rest of ${LONG_ITEM_TITLE}`),
    ).toHaveAttribute("aria-expanded", "true")
    expect(await scrollsSideways(page)).toBe(false)
  })
})

// On a desktop, where an opened row's title also shows whole: the cut after three lines
// takes no breakpoint.
test("opens a row in place at 1280px, its long fields cut after three lines (S6, S7)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await openWithItems(page, sheets, withItems(...ITEMS), "Last")
  await chooseCompact(page)

  await button(page, "Show the rest of Long description").click()
  const row = rowOf(page, "Long description")
  await expect(
    button(page, "Hide the rest of Long description"),
  ).toHaveAttribute("aria-expanded", "true")
  const description = fieldOf(row, "Description")
  expect((await linesOf(description)).shown).toBe(3)
  await row
    .getByRole("button", {
      name: "Show more of the description of Long description",
    })
    .click()
  expect((await linesOf(description)).shown).toBeGreaterThan(3)
  // A short field shows whole, with no control.
  await expect(fieldOf(row, "Phase")).toHaveText("Beta")

  await button(page, "Show the rest of Long details").click()
  const details = rowOf(page, "Long details")
  await expect(
    details.getByRole("button", {
      name: "Show more of the details of Long details",
    }),
  ).toBeVisible()
  // On a desktop the title of an opened row shows whole.
  const title = rowOf(page, LONG_ITEM_TITLE).getByRole("heading")
  await button(page, `Show the rest of ${LONG_ITEM_TITLE}`).click()
  expect(await title.evaluate((h3) => h3.scrollWidth > h3.clientWidth)).toBe(
    false,
  )
  expect(await scrollsSideways(page)).toBe(false)
})

/**
 * Presses where `target` is drawn, as a pointer does. A row's text sits under the
 * chevron's stretch, so a locator's own click, which waits for the text to receive the
 * press, would never land: `force` presses its centre without waiting for the text to
 * receive the press, or to hold still. Playwright scrolls only to the nearest edge, which can
 * leave the target under the stuck header or the pinned foot, so a target outside the
 * room they leave is brought to the middle and left until two frames draw it in one
 * place. One already in that room is not scrolled: it needs none, and a scroll that
 * lets the header go changes what the page draws above the target.
 */
async function pressOn(target: Locator) {
  await target.evaluate(async (element) => {
    const page = getComputedStyle(document.documentElement)
    const clear = (name: string) => parseFloat(page.getPropertyValue(name)) || 0
    const { top, bottom } = element.getBoundingClientRect()
    if (
      top < clear("--pinned-top") ||
      bottom > innerHeight - clear("--pinned-bottom")
    ) {
      element.scrollIntoView({ block: "center" })
    }
    let drawn = ""
    for (let frame = 0; frame < 60; frame += 1) {
      await new Promise((frameReady) => requestAnimationFrame(frameReady))
      const now = JSON.stringify(element.getBoundingClientRect())
      if (now === drawn) return
      drawn = now
    }
    throw new Error("Never drawn in one place")
  })
  await target.click({ force: true })
}

/** A row's chevron, whatever its name says it will do. */
function rowChevron(row: Locator): Locator {
  return row.getByRole("button", { name: /^(Show|Hide) the rest of/ })
}

for (const [width, height] of [
  [1280, 900],
  [375, 812],
] as const) {
  test(`opens and closes a row by a press on its line, and not by Move or Edit, at ${String(width)}px (STY-069)`, async ({
    page,
    sheets,
  }) => {
    await page.setViewportSize({ width, height })
    await openWithItems(page, sheets, withItems(...ITEMS), "Last")
    await chooseCompact(page)
    const row = rowOf(page, "Short")
    const chevron = rowChevron(row)

    await expect(chevron).toHaveCSS("cursor", "pointer")
    await pressOn(row.getByRole("heading"))
    await expect(chevron).toHaveAttribute("aria-expanded", "true")
    // The opened row's fields are below the line, outside the stretch.
    await pressOn(fieldOf(row, "Description"))
    await expect(chevron).toHaveAttribute("aria-expanded", "true")
    await pressOn(row.getByRole("heading"))
    await expect(chevron).toHaveAttribute("aria-expanded", "false")

    if (width >= 768) {
      // The start of the description opens the row too.
      await pressOn(row.locator("p"))
      await expect(chevron).toHaveAttribute("aria-expanded", "true")
      await pressOn(row.getByRole("heading"))
      await expect(chevron).toHaveAttribute("aria-expanded", "false")
    }

    // Move and Edit leave the row as it is. Plain clicks: each waits for its button to
    // receive the press, which it would not do beneath the stretch.
    await row.getByRole("button", { name: /^Move / }).click()
    await expect(chevron).toHaveAttribute("aria-expanded", "false")
    await escapeFrom(page.getByRole("menu"))
    await row.getByRole("button", { name: /^Edit / }).click()
    await expect(page.getByRole("dialog")).toBeVisible()
    await escapeFrom(page.getByRole("dialog"))
    await expect(chevron).toHaveAttribute("aria-expanded", "false")

    // An unplaced item's flag is under the stretch too.
    const flagged = rowOf(page, "Someday")
    await pressOn(flagged.getByText(/isn't recognised/))
    await expect(rowChevron(flagged)).toHaveAttribute("aria-expanded", "true")
  })
}

/** Chooses `view` from the stuck strip's Manage, once the menu has closed. */
async function chooseFromStuckManage(page: Page, view: string) {
  const manage = page
    .locator("[data-stuck]")
    .getByRole("button", { name: "Manage", exact: true })
  const menu = await openMenu(manage)
  await menu.getByRole("menuitemradio", { name: view }).click()
  await expect(menu).toBeHidden()
  return manage
}

test("keeps the placement the page was in at the top as the view changes from the stuck strip's Manage, focus back on Manage (S3)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await openWithItems(page, sheets, withItems(...ITEMS), "Last")
  // At the top Manage has no choice of view: the switch is in the page.
  await button(page, "Manage").click()
  await expect(page.getByRole("menuitem", { name: "Refresh" })).toBeVisible()
  await expect(page.getByRole("menuitemradio")).toHaveCount(0)
  await escapeFrom(page.getByRole("menu"))
  const later = main(page).getByRole("heading", { level: 2, name: "Later" })
  await later.evaluate((heading) => {
    heading.scrollIntoView({ block: "start" })
  })
  await expect(page.locator("[data-stuck]")).toBeVisible()
  await later.evaluate((heading) => {
    heading.scrollIntoView({ block: "start" })
  })
  await page.mouse.wheel(0, 200)
  await expect(
    page.locator("[data-stuck]").getByRole("link", { name: /^Later,/ }),
  ).toHaveAttribute("aria-current", "location")

  const strip = page.locator("[data-stuck]")
  const manage = await chooseFromStuckManage(page, "Compact")

  await expect(manage).toBeFocused()
  await expect(
    main(page).getByRole("button", { name: `${COPY.en.show} Last` }),
  ).toBeAttached()
  await expect(later).toBeInViewport()
  const top = (await boxOf(strip)).bottom
  expect(Math.abs((await boxOf(later)).y - top)).toBeLessThan(4)

  await chooseFromStuckManage(page, "Cards")
  await expect(later).toBeInViewport()
  expect(Math.abs((await boxOf(later)).y - top)).toBeLessThan(4)
})

test("leaves the page where it is when the view in use is pressed, as the stuck header later changes height (S3)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await openWithItems(page, sheets, withItems(...ITEMS), "Last")
  const heading = (name: string) =>
    main(page).getByRole("heading", { level: 2, name, exact: true })
  await heading("Later").evaluate((element) => {
    element.scrollIntoView({ block: "start" })
  })
  const strip = page.locator("[data-stuck]")
  await expect(strip).toBeVisible()
  await chooseFromStuckManage(page, "Cards")

  // Back up the page, the strip still stuck.
  await page.evaluate(() => {
    window.scrollBy(0, -300)
  })
  await expect(strip).toBeVisible()
  // Narrower, the stuck links wrap onto another line and the strip grows.
  const tall = (await boxOf(strip)).height
  await page.setViewportSize({ width: 820, height: 900 })
  await expect.poll(async () => (await boxOf(strip)).height).not.toBe(tall)

  // Later stays where the scroll left it, not pulled back under the strip.
  await expect
    .poll(
      async () =>
        (await boxOf(heading("Later"))).y - (await boxOf(strip)).bottom,
    )
    .toBeGreaterThan(100)
})

test.describe("the switch with a long title (S1, S2, S13)", () => {
  // The row takes one branch below 768px and another from it, and 640px is where a stuck
  // strip stops showing icons; 1024px has 768px's room beside the navigation and 1280px
  // takes its branch. From 768px the switch ends the first section's heading row, and
  // once stuck Manage holds the choice of view. 640px and 768px run in Welsh alone, whose
  // longer copy has the least room there; 375px in English, since
  // `roadmap-header.spec.ts` holds the top of the page at 375px in Welsh and
  // `roadmap-controls.spec.ts` the stuck strip's Jump to there.
  for (const [language, width] of [
    ["en", 375],
    ["cy", 640],
    ["cy", 768],
  ] as const) {
    const copy = COPY[language]
    const tablet = width >= 768
    test(`sits ${tablet ? "at the end of the first section's heading row, Manage holding it once stuck," : "after Jump to"} at ${String(width)}px in ${language}`, async ({
      page,
      sheets,
    }) => {
      await page.setViewportSize({ width, height: 900 })
      await openWithItems(page, sheets, withItems(...ITEMS), "Last", language)
      const dialog = await openEditRoadmapDialog(page, { language })
      await dialog
        .getByRole("textbox", { name: copy.productName })
        .fill(LONG_TITLE)
      await dialog.getByRole("button", { name: copy.done }).click()
      await expect(dialog).toBeHidden()

      const check = async (within: Locator) => {
        if (tablet) {
          const stuck = (await within.getAttribute("data-stuck")) !== null
          const add = within.getByRole("button", {
            name: copy.addItem,
            exact: true,
          })
          const manage = within.getByRole("button", {
            name: copy.manage,
            exact: true,
          })
          await expect(add).toBeInViewport({ ratio: 1 })
          await expect(manage).toBeInViewport({ ratio: 1 })
          const group = within.getByRole("group", { name: copy.view })
          if (stuck) {
            await expect(group).toHaveCount(0)
          } else {
            // In the row of the first section's heading, the unplaced items'.
            const row = main(page)
              .getByRole("heading", { level: 2, name: copy.unplaced })
              .locator("..")
            await expect(
              row.getByRole("group", { name: copy.view }),
            ).toBeVisible()
          }
        } else {
          const toggle = within.getByRole("button", {
            name: copy.compactView,
            exact: true,
          })
          await toggle.scrollIntoViewIfNeeded()
          await expect(toggle).toBeInViewport({ ratio: 1 })
          const [box, jump] = await boxesOf(toggle, jumpTo(page, language))
          expect(box.x).toBeGreaterThan(jump.right)
          expect(box.y).toBe(jump.y)
        }
        expect(await scrollsSideways(page)).toBe(false)
      }

      await check(main(page))
      await chooseCompact(page, language)
      // Pressed where it may have kept the first section at the top: back to the top.
      await page.evaluate(() => {
        window.scrollTo(0, 0)
      })
      await check(main(page))

      const heading = main(page).getByRole("heading", {
        level: 2,
        name: copy.later,
        exact: true,
      })
      await heading.evaluate((element) => {
        element.scrollIntoView({ block: "start" })
      })
      const strip = page.locator("[data-stuck]")
      await expect(strip).toBeVisible()
      await check(strip)
      for (const control of await shownInStuckRow(page)) {
        await expect(control).toBeInViewport({ ratio: 1 })
      }
    })
  }
})

test.describe("the keyboard (S13)", () => {
  test("reaches the switch after Add an item, Manage and the placement links from 768px, and a row's chevron, Move and Edit in order", async ({
    page,
    sheets,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await openWithItems(page, sheets, withItems(...ITEMS), "Last")
    await main(page).getByRole("heading", { level: 1 }).focus()

    await page.keyboard.press("Tab")
    await expect(button(page, "Add an item")).toBeFocused()
    await tabTo(page, button(page, "Cards"), "Tab", 20)
    await page.keyboard.press("Tab")
    await expect(button(page, "Compact")).toBeFocused()
    await page.keyboard.press("Enter")
    await expect(button(page, "Compact")).toHaveAttribute(
      "aria-pressed",
      "true",
    )

    const row = rowOf(page, "Short")
    await tabTo(
      page,
      row.getByRole("button", { name: "Show the rest of Short" }),
      "Tab",
      40,
    )
    await page.keyboard.press("Enter")
    await expect(
      row.getByRole("button", { name: "Hide the rest of Short" }),
    ).toBeFocused()
    await page.keyboard.press("Tab")
    await expect(
      row.getByRole("button", { name: "Move Short", exact: true }),
    ).toBeFocused()
    await page.keyboard.press("Tab")
    await expect(row.getByRole("button", { name: "Edit Short" })).toBeFocused()

    const headings = await main(page)
      .getByRole("heading")
      .evaluateAll((all) => all.map((heading) => heading.tagName))
    expect(headings[0]).toBe("H1")
    expect(headings.filter((tag) => tag === "H4")).toEqual([])
  })
})
