import type { Locator, Page } from "@playwright/test"

import { sessionMs } from "./fixtures/fake-gis"
import {
  openEditRoadmapDialog,
  openEditItemDialog,
} from "./fixtures/form-dialogs"
import { withTabItems } from "./fixtures/fake-sheets"
import {
  confirmPublish,
  publishOnce,
  reconnectDialog,
} from "./fixtures/dialogs"
import { escapeFrom } from "./fixtures/keyboard"
import {
  animationsDone,
  boxesOf,
  boxOf,
  scrollsSideways,
} from "./fixtures/layout"
import { focusColours, indicatorOf, type Language } from "./fixtures/look"
import { chooseFromMenu } from "./fixtures/moved-items"
import {
  focusClearOfBars,
  jumpFromMenu,
  jumpTo,
  LEFT_THE_CONTENT,
  namesShownInStuckRow,
  openLongRoadmap,
  openRoadmapIn,
} from "./fixtures/roadmap-page"
import { openProductDetails } from "./fixtures/product-details"
import { choosePublishedState } from "./fixtures/published-state"
import { expect, test } from "./fixtures/test"

/**
 * STY-052: as a roadmap's page scrolls, its header sticks at the top of the screen
 * and its pending changes pin at the foot; a publish's outcome shows there, and
 * nothing pinned hides what has focus. Where the screen is too short, nothing pins.
 * STY-060: the stuck strip is shaped per width, and the foot bar keeps the count and
 * its buttons on one row.
 */

const DESKTOP = { width: 1280, height: 800 }
const PHONE = { width: 375, height: 812 }

const COPY = {
  en: {
    title: "Title",
    done: "Done",
  },
  cy: {
    title: "Teitl (Saesneg)",
    done: "Gorffen",
  },
} as const satisfies Record<Language, Record<string, string>>

const LONG_TITLE =
  "Demographics and Identity: the Master Patient Index, the Welsh Demographic Service and WAMS"

/** Retitles items, leaving a change pending for each. */
async function editTitles(
  page: Page,
  titles: readonly string[],
  language: Language = "en",
) {
  const copy = COPY[language]
  for (const from of titles) {
    const form = await openEditItemDialog(page, from, language)
    await form
      .getByRole("textbox", { name: copy.title })
      .fill(`${from}, edited`)
    await form.getByRole("button", { name: copy.done }).click()
    await expect(form).toBeHidden()
  }
}

/** Retitles an item, leaving one change pending. */
function editTitle(page: Page, from: string, language: Language = "en") {
  return editTitles(page, [from], language)
}

/** Scrolls the placement heading `name` to the middle of the screen, the strip stuck. */
async function scrollToMiddle(page: Page, name: string) {
  await page
    .getByRole("heading", { level: 2, name, exact: true })
    .evaluate((heading) => {
      heading.scrollIntoView({ block: "center" })
    })
  await expect(page.locator("[data-stuck]")).toBeVisible()
}

/**
 * Scrolls the page into the placement `name`, its heading just under the stuck strip,
 * so the jump control names it.
 */
async function scrollUnderStrip(page: Page, name: string) {
  const heading = page
    .getByRole("main")
    .getByRole("heading", { level: 2, name, exact: true })
  await heading.evaluate((element) => {
    element.scrollIntoView({ block: "start" })
  })
  await expect(page.locator("[data-stuck]")).toBeVisible()
  // Again, now the strip's height keeps the heading clear of it.
  await heading.evaluate((element) => {
    element.scrollIntoView({ block: "start" })
  })
}

// On a phone, where both bars take the most room; a desktop's are held by the publish
// and session tests below.
test("keeps the title, Add an item, the pending count, Publish and Discard in view on a phone (S1, S2)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(PHONE)
  await openLongRoadmap(page, sheets)
  const main = page.getByRole("main")
  await expect(main.getByText(/unpublished change/)).toHaveCount(0)
  await editTitle(page, "Planned work 3")

  await scrollToMiddle(page, "Later")

  await expect(
    main.getByRole("heading", { level: 1, name: "Product A roadmap" }),
  ).toBeInViewport()
  await expect(
    main.getByRole("button", { name: "Add an item", exact: true }),
  ).toBeInViewport()
  await expect(main.getByText("1 unpublished change")).toBeInViewport()
  await expect(
    main.getByRole("button", { name: "Publish changes" }),
  ).toBeInViewport()
  await expect(
    main.getByRole("button", { name: "Discard all changes" }),
  ).toBeInViewport()
})

test("counts a change made far down the page at once, focus following the card clear of the bars (S3, S5)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(DESKTOP)
  await openLongRoadmap(page, sheets)
  await scrollToMiddle(page, "Later")
  const main = page.getByRole("main")

  await chooseFromMenu(page, "Planned work 3", "Next")

  await expect(main.getByText("1 unpublished change")).toBeInViewport()
  await expect(
    main.getByRole("button", { name: "Move Planned work 3", exact: true }),
  ).toBeFocused()
  expect(await focusClearOfBars(page)).toBeNull()
})

/** The scrolling notices region inside the pinned foot. */
function pinnedNotices(page: Page): Locator {
  return page.locator('[data-slot="pinned-notices"]')
}

/** Whether `region` overflows vertically. */
function overflows(region: Locator): Promise<boolean> {
  return region.evaluate((el) => el.scrollHeight > el.clientHeight)
}

/**
 * Checks that `notice` shows DHCW's 3px yellow focus ring and that its outer outline
 * edges sit within the clipping `[data-slot="pinned-notices"]` container. Pass
 * `edge: "bottom"` where the notice's top need not be in view, such as after scrolling
 * to its foot.
 */
async function expectNoticeOutlineUnclipped(
  page: Page,
  notice: Locator,
  edge: "all" | "bottom" = "all",
) {
  expect(await indicatorOf(notice, await focusColours(page))).toBe("ring")
  const region = pinnedNotices(page)
  const [noticeBox, regionBox] = await boxesOf(notice, region)
  const { reach, overflowY } = await notice.evaluate((element) => {
    const style = getComputedStyle(element)
    const container = element.closest("[data-slot=pinned-notices]")
    return {
      reach:
        Number.parseFloat(style.outlineWidth) +
        Number.parseFloat(style.outlineOffset),
      overflowY: container ? getComputedStyle(container).overflowY : "",
    }
  })
  expect(overflowY).toBe("auto")
  expect(reach).toBeGreaterThanOrEqual(3)
  expect(noticeBox.x - reach).toBeGreaterThanOrEqual(regionBox.x)
  expect(noticeBox.right + reach).toBeLessThanOrEqual(regionBox.right)
  if (edge === "all") {
    expect(noticeBox.y - reach).toBeGreaterThanOrEqual(regionBox.y)
  }
  expect(noticeBox.bottom + reach).toBeLessThanOrEqual(regionBox.bottom)
}

test("shows a publish's outcome at the foot, where it was published from, focus on it (S4, DEF-070 S1)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(DESKTOP)
  await openLongRoadmap(page, sheets)
  await editTitle(page, "Planned work 3")
  await scrollToMiddle(page, "Later")
  const later = page.getByRole("heading", { level: 2, name: "Later" })
  const before = await boxOf(later)
  const main = page.getByRole("main")

  const outcome = main
    .getByRole("status")
    .filter({ hasText: /^Changes published\./ })

  await main.getByRole("button", { name: "Publish changes" }).click()
  await confirmPublish(page, outcome, { by: "keyboard" })

  await expect(outcome).toBeInViewport()
  await expectNoticeOutlineUnclipped(page, outcome)
  await expect(main.getByText(/unpublished change/)).toHaveCount(0)
  // The page did not jump.
  expect((await boxOf(later)).y).toBe(before.y)
})

test("focuses the publish outcome notice even when confirmed before the dialog finishes opening (DEF-038 S1)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(DESKTOP)
  await openLongRoadmap(page, sheets)
  await editTitle(page, "Planned work 3")
  const main = page.getByRole("main")

  // Hold the dialog's opening animation until the write is in flight, then let it finish
  // while the dialog is still open: Base UI fires `onOpenChangeComplete(true)` mid-publish,
  // which must not clear the confirmed state before the dialog closes.
  const holdStyle = await page.addStyleTag({
    content:
      '[data-slot="alert-dialog-content"][data-open] { animation-play-state: paused !important; }',
  })

  await main.getByRole("button", { name: "Publish changes" }).click()
  const dialog = page.getByRole("alertdialog")
  const confirm = dialog.getByRole("button", { name: "Publish changes" })
  await expect(confirm).toBeVisible()

  const releaseWrite = sheets.hold()
  await confirm.click()
  await expect(confirm).toHaveAttribute("aria-busy", "true")

  const paused = await dialog.evaluate(
    (el) =>
      el.getAnimations().filter((animation) => animation.playState === "paused")
        .length,
  )
  expect(paused).toBeGreaterThan(0)

  await holdStyle.evaluate((el) => {
    el.parentNode?.removeChild(el)
  })
  await animationsDone(page)

  releaseWrite()
  await expect(dialog).toBeHidden()
  await expect(
    main.getByRole("status").filter({ hasText: /^Changes published\./ }),
  ).toBeFocused()
})

test("stacks a failed publish's notice above the bar, which stays, keeping the focus outline whole (S4, D14, DEF-070 S1)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(DESKTOP)
  await openLongRoadmap(page, sheets)
  await editTitle(page, "Planned work 3")
  await scrollToMiddle(page, "Later")
  const main = page.getByRole("main")
  sheets.failWith(403)

  const failure = main
    .getByRole("alert")
    .filter({ hasText: "Couldn't publish your changes" })

  await main.getByRole("button", { name: "Publish changes" }).click()
  await confirmPublish(page, failure, { by: "keyboard" })
  await expect(failure).toBeInViewport()
  await expectNoticeOutlineUnclipped(page, failure)
  await expect(main.getByText("1 unpublished change")).toBeInViewport()
  await expect(
    main.getByRole("button", { name: "Publish changes" }),
  ).toBeInViewport()
})

test("keeps every control focused by Tab, forwards and backwards, clear of the bars (S5)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(DESKTOP)
  await openLongRoadmap(page, sheets)
  await editTitle(page, "Planned work 3")
  await scrollToMiddle(page, "Next")
  await page
    .getByRole("main")
    .getByRole("button", { name: "Move Planned work 2", exact: true })
    .focus()

  // Down through Later, then back up to the top of the page's content.
  const hidden: string[] = []
  let stops = 0
  const tour = async (key: string, presses: number) => {
    for (let press = 0; press < presses; press++) {
      await page.keyboard.press(key)
      const problem = await focusClearOfBars(page)
      if (problem === LEFT_THE_CONTENT) return
      stops++
      if (problem) hidden.push(`${key}: ${problem}`)
    }
  }
  await tour("Tab", 20)
  await tour("Shift+Tab", 200)
  // The tour crossed the page, under both bars.
  expect(stops).toBeGreaterThan(40)
  expect(hidden).toEqual([])
})

/**
 * Puts the control named `name` behind the bar at `edge`, still on the screen, and
 * focuses the control next to it in the Tab order, on the side `key` comes from: the
 * press then lands on a control the browser need not scroll to, but for the bar.
 */
async function behindTheBar(
  page: Page,
  name: string,
  edge: "top" | "bottom",
  key: "Tab" | "Shift+Tab",
) {
  await page.evaluate(
    ({ name, edge, key }) => {
      const stops = [...document.querySelectorAll<HTMLElement>("main button")]
      const index = stops.findIndex(
        (stop) =>
          stop.getAttribute("aria-label") === name ||
          stop.textContent.trim() === name,
      )
      const target = stops[index]
      const from = stops[key === "Tab" ? index - 1 : index + 1]
      if (!target || !from) throw new Error(`No ${name}, or nothing beside it`)
      const box = target.getBoundingClientRect()
      window.scrollBy(
        0,
        edge === "top" ? box.top - 4 : box.bottom - window.innerHeight + 4,
      )
      from.focus({ preventScroll: true })
    },
    { name, edge, key },
  )
  await expect(page.locator("[data-stuck]")).toBeVisible()
}

for (const [edge, key] of [
  ["top", "Shift+Tab"],
  ["bottom", "Tab"],
] as const) {
  test(`scrolls a control reached by ${key} out from behind the bar at the ${edge} (S5, D18)`, async ({
    page,
    sheets,
  }) => {
    await page.setViewportSize(DESKTOP)
    await openLongRoadmap(page, sheets)
    await editTitle(page, "Planned work 3")
    await scrollToMiddle(page, "Later")
    await behindTheBar(page, "Move Planned work 7", edge, key)

    await page.keyboard.press(key)

    await expect(
      page
        .getByRole("main")
        .getByRole("button", { name: "Move Planned work 7", exact: true }),
    ).toBeFocused()
    expect(await focusClearOfBars(page)).toBeNull()
  })
}

test("moves Publish roadmap into Manage once the row sticks, at every width, where on a phone Add an item is an icon and Manage keeps its word (D18, STY-059 S6, D7, STY-060 D2, STY-306 S1)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(PHONE)
  await openLongRoadmap(page, sheets, { tab: "ProductC" })
  const main = page.getByRole("main")
  const publishRoadmap = main.getByRole("button", { name: "Publish roadmap" })
  const addItem = main.getByRole("button", { name: "Add an item", exact: true })
  const manage = main.getByRole("button", { name: "Manage", exact: true })
  const menuItems = page.getByRole("menu").getByRole("menuitem")
  await expect(publishRoadmap).toBeVisible()
  await manage.click()
  // The Not published notice holds Publish roadmap at the top (STY-065 S4).
  await expect(menuItems).toHaveText(["Edit product details", "Refresh"])
  await escapeFrom(page.getByRole("menu"))

  await scrollToMiddle(page, "Later")

  expect(await namesShownInStuckRow(page)).not.toContain("Publish roadmap")
  await expect(addItem).toBeInViewport()
  // Add an item a plus, its label hidden (STY-060 D2), and Manage its word.
  expect((await boxOf(addItem)).width).toBeLessThan(70)
  expect((await boxOf(manage)).width).toBeGreaterThan(70)
  await manage.click()
  await expect(menuItems).toHaveText([
    "Edit product details",
    "Refresh",
    "Publish roadmap",
  ])
  await escapeFrom(page.getByRole("menu"))

  await page.setViewportSize(DESKTOP)

  await expect(page.locator("[data-stuck]")).toBeVisible()
  expect(await namesShownInStuckRow(page)).not.toContain("Publish roadmap")
  await expect(addItem).toHaveText("Add an item")
  expect((await boxOf(manage)).width).toBeGreaterThan(70)
  await manage.click()
  await expect(menuItems).toHaveText([
    "Edit product details",
    "Refresh",
    "Publish roadmap",
  ])
})

test("keeps the count, Publish and Discard in view under a notice too long for the room at the foot of a phone (D14, DEF-070 S1)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(PHONE)
  await openLongRoadmap(page, sheets)
  await publishOnce(page)
  const removed = [1, 2, 3, 4, 5, 6].map(
    (each) => `Planned work ${String(each)}`,
  )
  for (const title of [...removed, "Planned work 7"])
    await editTitle(page, title)
  for (const title of removed) sheets.coLead("ProductA", title, "Title", null)
  const main = page.getByRole("main")

  const notice = main
    .getByRole("alert")
    .filter({ hasText: "Some changes couldn't be kept" })

  await main.getByRole("button", { name: "Publish changes" }).click()
  await confirmPublish(page, notice, { by: "keyboard" })
  await expect(notice.getByText(/^Someone else has removed/)).toHaveCount(6)
  for (const control of [
    main.getByText("1 unpublished change"),
    main.getByRole("button", { name: "Publish changes" }),
    main.getByRole("button", { name: "Discard all changes" }),
  ]) {
    await expect(control).toBeInViewport({ ratio: 1 })
  }
  // The notices scroll inside the foot, the bar below them, and scrolling to the foot
  // reveals the bottom edge of the yellow focus outline.
  const noticesRegion = pinnedNotices(page)
  expect(await overflows(noticesRegion)).toBe(true)
  await noticesRegion.evaluate((region) => {
    region.scrollTop = region.scrollHeight
  })
  await expectNoticeOutlineUnclipped(page, notice, "bottom")
})

test("scrolls the last focused notice's whole bottom outline into view when stacked notices overflow (DEF-070 S1)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize({ width: 375, height: 560 })
  await openLongRoadmap(page, sheets)
  await editTitle(page, "Planned work 3")
  sheets.failWith(403)

  const main = page.getByRole("main")
  // First leave a failed roadmap-unpublish notice at the foot, then confirm a failed
  // changes publish below it so both notices overflow the scroll region on a short phone.
  await choosePublishedState(page, "Unpublish roadmap", "menu")
  await expect(
    main.getByRole("alert").filter({ hasText: "Couldn't unpublish" }),
  ).toBeVisible()

  sheets.failWith(403)
  const failure = main
    .getByRole("alert")
    .filter({ hasText: "Couldn't publish your changes" })
  await main.getByRole("button", { name: "Publish changes" }).click()
  await confirmPublish(page, failure, { by: "keyboard" })

  expect(await overflows(pinnedNotices(page))).toBe(true)
  // Without any manual scroll, the browser's focus scroll keeps the bottom outline whole.
  await expectNoticeOutlineUnclipped(page, failure, "bottom")
})

test("pins nothing on a screen too short to spare it, as at 400% zoom, with no sideways scroll (S6)", async ({
  page,
  sheets,
}) => {
  // 1280×800 at 400% zoom.
  await page.setViewportSize({ width: 320, height: 200 })
  await openLongRoadmap(page, sheets)
  await editTitle(page, "Planned work 3")

  await page
    .getByRole("heading", { level: 2, name: "Later" })
    .evaluate((heading) => {
      heading.scrollIntoView({ block: "start" })
    })

  const main = page.getByRole("main")
  await expect(page.locator("[data-stuck]")).toHaveCount(0)
  await expect(page.locator("[data-pinned]")).toHaveCount(0)
  await expect(
    main.getByRole("heading", { level: 1, name: "Product A roadmap" }),
  ).not.toBeInViewport()
  await expect(main.getByText("1 unpublished change")).not.toBeInViewport()
  expect(await scrollsSideways(page)).toBe(false)
})

test("fits the pinned controls in Cymraeg on a 375px phone, cutting no label, the count, Publish and Discard on one row (S7, STY-060 S6)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(PHONE)
  await openLongRoadmap(page, sheets, { language: "cy" })
  await editTitles(page, ["Planned work 2", "Planned work 3"], "cy")

  await scrollUnderStrip(page, "Nesaf")

  const main = page.getByRole("main")
  const publish = main.getByRole("button", { name: "Cyhoeddi'r newidiadau" })
  const discard = main.getByRole("button", { name: "Gwaredu pob newid" })
  const controls = [
    main.getByRole("button", { name: "Rheoli", exact: true }),
    main.getByRole("button", { name: "Ychwanegu eitem", exact: true }),
    publish,
    discard,
  ]
  for (const control of controls) {
    await expect(control).toBeInViewport({ ratio: 1 })
    expect(
      await control.evaluate((each) => each.scrollWidth <= each.clientWidth),
    ).toBe(true)
  }
  const countText = page
    .locator("[data-pinned]")
    .getByText("2 newid heb eu cyhoeddi", { exact: true })
  await expect(countText).toBeInViewport({ ratio: 1 })
  await expectFootBarOnOneRow(countText, publish, discard)
  // On a phone, Publish shows no icon.
  await expect(publish.locator("svg")).toBeHidden()
  // Stuck, the title is cut with an ellipsis after two lines, its name kept (STY-060
  // S3).
  const title = main.getByRole("heading", {
    level: 1,
    name: "Product A roadmap",
  })
  await expect(title).toHaveCSS("-webkit-line-clamp", "2")
  expect(await scrollsSideways(page)).toBe(false)
})

test("keeps the count and Publish in view once the session has expired, Publish asking to reconnect (S8)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(DESKTOP)
  await page.clock.install()
  await openLongRoadmap(page, sheets)
  await editTitle(page, "Planned work 3")
  await page.clock.fastForward(sessionMs())
  // The session warning closes as the session ends, and the page says it has.
  await page.keyboard.press("Escape")
  const main = page.getByRole("main")
  await expect(main.getByText("Your session has expired")).toBeVisible()

  await scrollToMiddle(page, "Later")

  await expect(main.getByText("1 unpublished change")).toBeInViewport()
  const publish = main.getByRole("button", { name: "Publish changes" })
  await expect(publish).toBeInViewport()
  await publish.click()
  await expect(reconnectDialog(page)).toBeVisible()
})

test("keeps a phone's top to the screen's width with a long word as its status, and Product details open on a long address (STY-060 S2, STY-065 S10, STY-306 S1)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(PHONE)
  await openLongRoadmap(page, sheets)
  const dialog = await openEditRoadmapDialog(page)
  await dialog
    .getByRole("textbox", { name: "Status" })
    .fill("AwaitingInformationGovernanceAndClinicalSafetyApproval")
  await dialog
    .getByRole("textbox", { name: "Vision" })
    // With a part too long for the screen, and nowhere in it a browser would break.
    .fill(
      `See https://digitalhealth.wales/roadmaps?document=${"0123456789".repeat(6)}`,
    )
  await dialog.getByRole("button", { name: "Done" }).click()
  await expect(dialog).toBeHidden()

  await openProductDetails(page)

  await jumpTo(page).scrollIntoViewIfNeeded()
  await expect(jumpTo(page)).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)
})

test("keeps a 360px phone's top to the screen's width in Cymraeg, Jump to naming the unplaced items (STY-060 S2, S5, STY-065 S10)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await openRoadmapIn(page, sheets, {
    spreadsheet: withTabItems(
      "ProductA",
      ["Leaflets in plain language", "Soon"],
      ["Now item", "Now"],
      ["Later item", "Later"],
    ),
    tab: "ProductA",
    lastCard: "Later item",
    language: "cy",
  })

  await jumpFromMenu(page, "Ddim ar y map trywydd cyhoeddus", "cy")

  const jump = jumpTo(page, "cy")
  await expect(jump).toHaveAccessibleName(
    "Neidio i: Ddim ar y map trywydd cyhoeddus",
  )
  await expect(jump).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)
})

test("shapes a phone's stuck strip as two rows: the menu button, the title cut after two lines and +, then Manage, Jump to and Compact view (STY-060 S3, STY-067 S2, STY-306 S1)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(PHONE)
  await openLongRoadmap(page, sheets)
  const dialog = await openEditRoadmapDialog(page)
  await dialog.getByRole("textbox", { name: "Product name" }).fill(LONG_TITLE)
  await dialog.getByRole("button", { name: "Done" }).click()
  await expect(dialog).toBeHidden()
  await editTitle(page, "Planned work 2")
  await expect(
    page.getByRole("main").getByText("2 unpublished changes"),
  ).toBeVisible()

  await scrollUnderStrip(page, "Next")

  const strip = page.locator("[data-stuck]")
  const titleHeading = strip.getByRole("heading", { level: 1 })
  await expect(titleHeading).toHaveAccessibleName(LONG_TITLE)
  const manageButton = strip.getByRole("button", {
    name: "Manage",
    exact: true,
  })
  const [menuButton, title, add, manage, jump, toggle] = await boxesOf(
    strip.getByRole("button", { name: /^Menu/ }),
    titleHeading,
    strip.getByRole("button", { name: "Add an item" }),
    manageButton,
    strip.getByRole("button", { name: "Jump to: Next" }),
    strip.getByRole("button", { name: "Compact view" }),
  )
  // Row one: the menu button, the title, cut after two lines with an ellipsis, then a
  // plus alone, its label hidden.
  expect(title.x).toBeGreaterThan(menuButton.right)
  expect(title.y).toBeLessThan(menuButton.bottom)
  expect(add.x).toBeGreaterThan(title.right)
  expect(add.y).toBe(menuButton.y)
  expect(add.width).toBeLessThan(70)
  await expect(titleHeading).toHaveCSS("-webkit-line-clamp", "2")
  const lines = await titleHeading.evaluate((h1) => ({
    cut: h1.scrollHeight > h1.clientHeight,
    lines: h1.clientHeight / Number.parseFloat(getComputedStyle(h1).lineHeight),
  }))
  expect(lines.cut).toBe(true)
  expect(Math.round(lines.lines)).toBe(2)

  // Row two, in order: Manage, its word showing, "Jump to: Next", then Compact view.
  expect(manage.y).toBeGreaterThanOrEqual(
    Math.max(title.bottom, menuButton.bottom),
  )
  for (const box of [jump, toggle]) expect(box.y).toBe(manage.y)
  expect(manage.width).toBeGreaterThan(70)
  expect(jump.x).toBeGreaterThan(manage.right)
  expect(toggle.x).toBeGreaterThan(jump.right)
  expect(await scrollsSideways(page)).toBe(false)
})

// At 820px, the narrowest that takes the tablet's strip: 1280px takes its branch with
// more room.
test("shapes the stuck strip from 768px as the title with Add an item and Manage on its right, then the links (STY-060 S4, D4, STY-065 S6, D7)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize({ width: 820, height: 800 })
  await openLongRoadmap(page, sheets)

  await scrollUnderStrip(page, "Next")

  const strip = page.locator("[data-stuck]")
  const addButton = strip.getByRole("button", { name: "Add an item" })
  const manageButton = strip.getByRole("button", {
    name: "Manage",
    exact: true,
  })
  const [title, add, manage, row] = await boxesOf(
    strip.getByRole("heading", { level: 1 }),
    addButton,
    manageButton,
    strip.getByRole("navigation", { name: "Horizons and sections" }),
  )
  await expect(addButton).toHaveText("Add an item")
  await expect(manageButton).toHaveText("Manage")
  // One row: the buttons after the title, then the links under them.
  expect(add.x).toBeGreaterThan(title.right)
  expect(add.y).toBeLessThan(title.bottom)
  expect(manage.x).toBeGreaterThan(add.right)
  expect(row.y).toBeGreaterThanOrEqual(Math.max(title.bottom, add.bottom))
  await expect(strip.getByRole("link", { name: /^Next,/ })).toHaveAttribute(
    "aria-current",
    "location",
  )
  await expect(jumpTo(page)).toHaveCount(0)
})

test("keeps a stuck Jump to on one line in Cymraeg on a phone, the longest placement's name cut but whole in its name and the list (STY-060 S5)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(PHONE)
  await openLongRoadmap(page, sheets, { language: "cy" })
  const name = "Wedi'u cyflawni'n ddiweddar"

  // Into it, with the strip stuck: under the header's place, the first placement's
  // heading cannot sit just below the strip, so scroll a little past it.
  await page
    .getByRole("main")
    .getByRole("heading", { level: 2, name, exact: true })
    .evaluate((heading) => {
      heading.scrollIntoView({ block: "start" })
      window.scrollBy(0, 40)
    })
  await expect(page.locator("[data-stuck]")).toBeVisible()

  const strip = page.locator("[data-stuck]")
  const jump = strip.getByRole("button", { name: `Neidio i: ${name}` })
  await expect(jump).toBeInViewport({ ratio: 1 })
  // Its label cut with an ellipsis.
  const label = jump.locator("span").first()
  await expect(label).toHaveCSS("text-overflow", "ellipsis")
  expect(
    await label.evaluate((span) => span.scrollWidth > span.clientWidth),
  ).toBe(true)

  await jump.click()
  const item = page
    .getByRole("menu")
    .getByRole("menuitem", { name: new RegExp(`^${name},`) })
  await expect(item).toContainText(name)
  await expect(item).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)
})

/** Expects the foot bar's count beside its two buttons, on one row, on two lines at most. */
async function expectFootBarOnOneRow(
  countText: Locator,
  first: Locator,
  discardButton: Locator,
) {
  const [count, button, discard] = await boxesOf(
    countText,
    first,
    discardButton,
  )
  expect(discard.y).toBe(button.y)
  expect(button.x).toBeGreaterThan(count.right)
  expect(discard.x).toBeGreaterThan(button.right)
  expect(count.y).toBeLessThan(button.bottom)
  expect(count.bottom).toBeGreaterThan(button.y)
  const lineHeight = await countText.evaluate((text) =>
    Number.parseFloat(getComputedStyle(text).lineHeight),
  )
  expect(count.height).toBeLessThanOrEqual(2 * lineHeight + 0.5)
}

// From 640px Publish gains its icon; the phone's bar, without it, is held in Cymraeg,
// whose count is the longer, above.
test("puts the count, Publish with its icon and Discard on one row at 640px (STY-060 S6)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize({ width: 640, height: 800 })
  await openLongRoadmap(page, sheets)
  await editTitles(page, ["Planned work 1", "Planned work 2"])
  await scrollUnderStrip(page, "Next")

  const foot = page.locator("[data-pinned]")
  const countText = foot.getByText("2 unpublished changes", { exact: true })
  const publish = foot.getByRole("button", { name: "Publish changes" })
  const discard = foot.getByRole("button", { name: "Discard all changes" })
  await expectFootBarOnOneRow(countText, publish, discard)
  for (const control of [countText, publish, discard]) {
    await expect(control).toBeInViewport({ ratio: 1 })
  }
  await expect(publish.locator("svg")).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
})

test("keeps Save, for a roadmap not published, on the phone's one row, its name unchanged (STY-060 S6)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(PHONE)
  await openLongRoadmap(page, sheets, { tab: "ProductC" })
  await editTitles(page, ["Planned work 1", "Planned work 2"])
  await scrollUnderStrip(page, "Next")

  const foot = page.locator("[data-pinned]")
  const save = foot.getByRole("button", { name: "Save changes" })
  await expect(save).toHaveText("Save")
  await expectFootBarOnOneRow(
    foot.getByText("2 changes to save"),
    save,
    foot.getByRole("button", { name: "Discard all changes" }),
  )
})

// On a phone, whose two-row strip and foot bar leave the least room: a desktop's tour
// is "keeps every control focused by Tab" above, and the jump on each width is
// `placement-navigation.spec.ts`'s.
test("keeps the heading jumped to and each control tabbed to clear of the strip and the foot bar on a phone (STY-060 S7)", async ({
  page,
  sheets,
}) => {
  await page.setViewportSize(PHONE)
  await openLongRoadmap(page, sheets)
  await editTitles(page, ["Planned work 1", "Planned work 2"])

  await jumpFromMenu(page, "Later")

  await expect(
    page.getByRole("main").getByRole("heading", { level: 2, name: "Later" }),
  ).toBeFocused()
  expect(await focusClearOfBars(page)).toBeNull()
  const hidden: string[] = []
  for (const key of ["Tab", "Shift+Tab"]) {
    for (let press = 0; press < 12; press++) {
      await page.keyboard.press(key)
      const problem = await focusClearOfBars(page)
      if (problem === LEFT_THE_CONTENT) break
      if (problem) hidden.push(`${key}: ${problem}`)
    }
  }
  expect(hidden).toEqual([])
})
