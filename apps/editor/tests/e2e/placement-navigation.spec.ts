import type { Locator, Page } from "@playwright/test"

import { openEditItemDialog } from "./fixtures/form-dialogs"
import { type FakeTab, withTabItems } from "./fixtures/fake-sheets"
import { escapeFrom } from "./fixtures/keyboard"
import { boxOf, scrollsSideways } from "./fixtures/layout"
import type { Language } from "./fixtures/look"
import {
  focusClearOfBars,
  jumpTo,
  openLongRoadmap,
  openRoadmapIn,
  placementLinks,
  shownInStuckRow,
} from "./fixtures/roadmap-page"
import { expect, test } from "./fixtures/test"

/**
 * STY-053: a roadmap's page reaches any placement from its header, by "Jump to"
 * narrower than a tablet or a row of links from one (768px, STY-065 S6, S7), each with
 * its count and pending mark; the page marks which placement it is in; and "Product
 * details" folds to one line.
 */

const DESKTOP = { width: 1280, height: 800 }
const IPAD = { width: 820, height: 1180 }
const PHONE = { width: 375, height: 812 }

const COPY = {
  en: {
    jumpTo: "Jump to",
    more: "More",
  },
  cy: {
    jumpTo: "Neidio i",
    more: "Mwy",
  },
} as const satisfies Record<Language, Record<string, string>>

function placementHeading(page: Page, name: string): Locator {
  return page
    .getByRole("main")
    .getByRole("heading", { level: 2, name, exact: true })
}

/** Chooses `target` from "Jump to", by the start of its name. */
async function jumpFromMenu(
  page: Page,
  target: string,
  language: Language = "en",
) {
  await jumpTo(page, language).click()
  await page
    .getByRole("menu")
    .getByRole("menuitem", { name: new RegExp(`^${target},`) })
    .click()
  await expect(page.getByRole("menu")).toBeHidden()
}

/** A small roadmap: one unplaced item, seven in Now, two in Next, one in Later. */
function openSmallRoadmap(
  page: Page,
  sheets: { spreadsheet: readonly FakeTab[] },
) {
  return openRoadmapIn(page, sheets, {
    spreadsheet: withTabItems(
      "ProductA",
      ["Leaflets in plain language", "Soon"],
      ...Array.from({ length: 7 }, (_, index): [string, string] => [
        `Now item ${String(index + 1)}`,
        "Now",
      ]),
      ["Next item 1", "Next"],
      ["Next item 2", "Next"],
      ["Later item", "Later"],
    ),
    tab: "ProductA",
    lastCard: "Later item",
  })
}

/** The top of `locator`'s box, in the viewport. */
async function topOf(locator: Locator): Promise<number> {
  return (await boxOf(locator)).y
}

for (const [device, size] of [
  ["a desktop", DESKTOP],
  ["an iPad", IPAD],
  ["a phone", PHONE],
] as const) {
  // The links from 768px, "Jump to" narrower (STY-065 S6, S7, D7).
  const tablet = size.width >= 768
  test(`jumps to Later from ${tablet ? "its link" : '"Jump to"'}, its heading under the stuck row, focused, the address unchanged, on ${device} (S1, D8, STY-065 D7)`, async ({
    page,
    sheets,
  }) => {
    await page.setViewportSize(size)
    await openLongRoadmap(page, sheets)
    const address = page.url()

    if (tablet) {
      await placementLinks(page)
        .getByRole("link", { name: /^Later,/ })
        .click()
    } else {
      // By keyboard, the one run that does: Base UI gives focus back to "Jump to" as
      // the menu closes, which the heading must take after (jsdom has no animation to
      // race it).
      await jumpTo(page).focus()
      await page.keyboard.press("Enter")
      await page.getByRole("menuitem", { name: /^Later,/ }).focus()
      await page.keyboard.press("Enter")
      await expect(page.getByRole("menu")).toBeHidden()
    }

    const later = placementHeading(page, "Later")
    await expect(later).toBeFocused()
    expect(await focusClearOfBars(page)).toBeNull()
    // Under the stuck row, not further down: Later's items are in view under it.
    const row = page.locator("[data-stuck]")
    const rowBottom = await row.evaluate(
      (element) => element.getBoundingClientRect().bottom,
    )
    expect(Math.abs((await topOf(later)) - rowBottom)).toBeLessThanOrEqual(1)
    await expect(
      page.getByRole("list", { name: "Later" }).getByRole("listitem").first(),
    ).toBeInViewport()
    if (tablet) {
      await expect(row.getByRole("link", { name: /^Later,/ })).toHaveAttribute(
        "aria-current",
        "location",
      )
    } else {
      await expect(jumpTo(page)).toHaveAccessibleName("Jump to: Later")
    }
    expect(page.url()).toBe(address)
  })
}

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" })

  test("jumps to a heading clear of the stuck row, as it sticks for the first time (S1)", async ({
    page,
    sheets,
  }) => {
    await page.setViewportSize(DESKTOP)
    await openLongRoadmap(page, sheets)

    await placementLinks(page)
      .getByRole("link", { name: /^Later,/ })
      .click()

    await expect(placementHeading(page, "Later")).toBeFocused()
    expect(await focusClearOfBars(page)).toBeNull()
  })
})

test("jumps from the links at the top, and from the stuck row's links on to the next (S1, STY-060 S1)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(DESKTOP)
  await openLongRoadmap(page, sheets)

  await placementLinks(page)
    .getByRole("link", { name: /^Next,/ })
    .click()
  await expect(placementHeading(page, "Next")).toBeFocused()
  expect(await focusClearOfBars(page)).toBeNull()

  await page
    .locator("[data-stuck]")
    .getByRole("link", { name: /^Delivered this year,/ })
    .click()
  await expect(placementHeading(page, "Delivered this year")).toBeFocused()
  expect(await focusClearOfBars(page)).toBeNull()
})

/** Retitles `title`'s item, leaving a change pending where it stands. */
async function retitle(page: Page, title: string) {
  const form = await openEditItemDialog(page, title)
  await form.getByRole("textbox", { name: "Title" }).fill(`${title} edited`)
  await form.getByRole("button", { name: "Done" }).click()
  await expect(form).toBeHidden()
}

for (const motion of ["reduce", "no-preference"] as const) {
  test.describe(`the open menu, reducedMotion ${motion}`, () => {
    test.use({ reducedMotion: motion })

    test("lines up the open menu's names, counts and dots whatever is edited, on a phone (STY-084 S1, S3)", async ({
      page,
      sheets,
    }) => {
      await page.setViewportSize(PHONE)
      await openSmallRoadmap(page, sheets)
      await retitle(page, "Next item 1")
      await retitle(page, "Later item")

      await jumpTo(page).click()
      const items = page.getByRole("menu").getByRole("menuitem")
      await expect(items).toHaveCount(7)
      // Each row's name, count and dot's place, by their left and right edges; the dot's
      // place is kept hidden on the rows with nothing pending.
      const edges = await items.evaluateAll((rows) =>
        rows.map((row) => {
          const dot = row.querySelector('[data-slot="unpublished-dot"]')
          const spans = [...row.querySelectorAll("span:not(.sr-only)")]
          const name = spans.find((span) => /\D/.test(span.textContent))
          const count = spans.find((span) => /^\d+$/.test(span.textContent))
          if (!dot || !count || !name) throw new Error("A row lacks a mark")
          return {
            name: name.getBoundingClientRect().left,
            count: count.getBoundingClientRect().right,
            dot: dot.getBoundingClientRect().left,
          }
        }),
      )
      expect(edges).toHaveLength(7)
      for (const column of ["name", "count", "dot"] as const) {
        const [first, ...rest] = edges.map((row) => row[column])
        for (const edge of rest) expect(edge).toBeCloseTo(first ?? 0, 1)
      }
    })
  })
}

test("marks the placement the page is in, in Jump to, and none at the top (S3, D8)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(PHONE)
  await openLongRoadmap(page, sheets)
  await expect(jumpTo(page)).toHaveAccessibleName("Jump to")

  // Scrolled by hand: Next's heading just under the stuck row, as it sticks.
  await placementHeading(page, "Next").evaluate((heading) => {
    heading.scrollIntoView({ block: "start" })
  })
  await expect(jumpTo(page)).toHaveAccessibleName("Jump to: Next")
  await jumpTo(page).click()
  await expect(
    page.getByRole("menu").getByRole("menuitem", { name: /^Next,/ }),
  ).toHaveAttribute("aria-current", "location")
  await escapeFrom(page.getByRole("menu"))

  await page.evaluate(() => {
    window.scrollTo(0, 0)
  })
  await expect(jumpTo(page)).toHaveAccessibleName("Jump to")
})

test("marks the placement the page is in, in the links, and none at the top (S3, D8)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(DESKTOP)
  await openLongRoadmap(page, sheets)
  const next = placementLinks(page).getByRole("link", { name: /^Next,/ })
  await expect(next).not.toHaveAttribute("aria-current")

  // Scrolled by hand: Next's heading just under the stuck row, as it sticks.
  await placementHeading(page, "Next").evaluate((heading) => {
    heading.scrollIntoView({ block: "start" })
  })
  await expect(next).toHaveAttribute("aria-current", "location")
  await expect(next).toHaveCSS("font-weight", "700")

  await page.evaluate(() => {
    window.scrollTo(0, 0)
  })
  await expect(next).not.toHaveAttribute("aria-current")
})

test("reaches an empty placement, which offers its first item, and keeps it the current one (S5, STY-080 S1)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(DESKTOP)
  await openSmallRoadmap(page, sheets)

  await placementLinks(page)
    .getByRole("link", { name: /^Not doing,/ })
    .click()
  await expect(placementHeading(page, "Not doing")).toBeFocused()
  await expect(
    page
      .getByRole("main")
      .getByRole("button", { name: "Add the first item to Not doing" }),
  ).toBeInViewport()
  await expect(
    placementLinks(page).getByRole("link", { name: /^Not doing,/ }),
  ).toHaveAttribute("aria-current", "location")
})

// The longest name but the first placement's, which sits too close under the header
// for a jump to it to stick the row; S5 of STY-060 holds the first in the strip.
for (const { width, language, placement, publish } of [
  {
    width: 768,
    language: "cy",
    placement: "Wedi'u cyflawni eleni",
    publish: "Cyhoeddi'r map trywydd",
  },
  {
    width: 640,
    language: "cy",
    placement: "Wedi'u cyflawni eleni",
    publish: "Cyhoeddi'r map trywydd",
  },
  {
    width: 640,
    language: "en",
    placement: "Delivered this year",
    publish: "Publish roadmap",
  },
] as const) {
  test(`keeps every control of the stuck row on screen at ${String(width)}px, in ${language}, for a roadmap not published (S7, STY-065 S6, S10)`, async ({
    page,
    sheets,
  }) => {
    await page.setViewportSize({ width, height: 1024 })
    await openLongRoadmap(page, sheets, { tab: "ProductC", language })
    const row = page.locator("[data-stuck]")

    // A long placement name, so "Jump to" is at its widest; from 768px the link.
    if (width >= 768) {
      await placementLinks(page, language)
        .getByRole("link", { name: new RegExp(`^${placement},`) })
        .click()
      await expect(
        row.getByRole("link", { name: new RegExp(`^${placement},`) }),
      ).toHaveAttribute("aria-current", "location")
      await expect(jumpTo(page, language)).toHaveCount(0)
    } else {
      await jumpFromMenu(page, placement, language)
      await expect(jumpTo(page, language)).toHaveAccessibleName(
        `${COPY[language].jumpTo}: ${placement}`,
      )
    }
    const shown = await shownInStuckRow(page)
    // Once stuck, More holds it (STY-059 D7).
    const names = await Promise.all(shown.map((button) => button.innerText()))
    expect(names).toContain(COPY[language].more)
    expect(names).not.toContain(publish)
    await row
      .getByRole("button", { name: COPY[language].more, exact: true })
      .click()
    await expect(
      page.getByRole("menu").getByRole("menuitem", { name: publish }),
    ).toBeVisible()
    await escapeFrom(page.getByRole("menu"))

    // The stuck row is `position: fixed`: a control past its edge never widens the
    // page, so the `scrollWidth` check below passes over it.
    for (const control of shown) {
      await expect(control, await control.innerText()).toBeInViewport({
        ratio: 1,
      })
    }
    expect(await scrollsSideways(page)).toBe(false)
  })
}
