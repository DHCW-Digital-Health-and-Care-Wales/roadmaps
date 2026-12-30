import { boxOf, scrollsSideways } from "../fixtures/layout"
import { type Language, useLanguage } from "../fixtures/look"
import { openMenu } from "../fixtures/menus"
import { jumpTo, shownInStuckRow } from "../fixtures/roadmap-page"
import { expect, test } from "./fixtures/test"

// STY-139, STY-180, STY-306: a roadmap's header by what the member may do with it. One who
// may only read it has Refresh where others have Manage, a labelled button from 640px and an
// icon narrower, beside the title below 768px and at the row's end from it, where 1024px
// gives the room beside the navigation. The note under the facts, naming the roadmap's
// lead and whom to ask, and Refresh stay whole
// on screen, at the top and once stuck, with no sideways scroll, in Cymraeg, whose copy is
// the longer; from 768px, once stuck, the Cards and Compact switch is beside Refresh. Each
// layout runs once, at its narrowest width. What shows is held by the page tests.

const NOTE =
  "Gweld yn unig — dan arweiniad Gareth Davies. Gofynnwch i Gareth Davies neu weinyddwr os oes angen mynediad golygu arnoch chi."

test.use({ reducedMotion: "reduce" })

for (const [width, navigation] of [
  [375, null],
  [640, null],
  [768, null],
  [1024, null],
  // The least room of all: the navigation dragged to its widest.
  [1024, 400],
] as const) {
  const tablet = width >= 768
  test(`keeps Refresh and the note whole at ${String(width)}px${navigation ? " beside the widest navigation" : ""} in Cymraeg, at the top and once stuck${tablet ? ", with the choice of view" : ""}`, async ({
    page,
    api,
  }) => {
    api.signIn()
    api.readOnly("nhs-wales-app")
    await useLanguage(page, "cy")
    if (navigation) {
      await page.addInitScript((px) => {
        localStorage.setItem("roadmaps.navigation.width", String(px))
      }, navigation)
    }
    await page.setViewportSize({ width, height: 800 })
    await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
    const main = page.getByRole("main")
    const refresh = main.getByRole("button", { name: "Adnewyddu", exact: true })

    await expect(main.getByText(NOTE)).toBeInViewport({ ratio: 1 })
    await expect(refresh).toBeInViewport({ ratio: 1 })
    // An icon alone below 640px, as on the roadmap list.
    expect((await boxOf(refresh)).width === 40).toBe(width < 640)
    expect(await scrollsSideways(page)).toBe(false)

    await main
      .getByRole("heading", { level: 2, name: "Ddim yn bwrw ymlaen" })
      .scrollIntoViewIfNeeded()
    const stuck = page.locator("[data-stuck]")
    await expect(stuck).toBeVisible()
    await expect(
      stuck.getByRole("button", { name: "Rheoli", exact: true }),
    ).toHaveCount(0)
    await expect(refresh).toBeInViewport({ ratio: 1 })
    const view = stuck.getByRole("group", { name: "Golwg" })
    await expect(view).toHaveCount(tablet ? 1 : 0)
    if (tablet) {
      await expect(view).toBeInViewport({ ratio: 1 })
      // Whole, though its row is the fuller for the switch.
      const title = stuck.getByRole("heading", { level: 1 })
      expect(
        await title.evaluate((h1) => h1.scrollHeight <= h1.clientHeight + 1),
      ).toBe(true)
    }
    expect(await scrollsSideways(page)).toBe(false)
  })
}

// Beside History, which only API mode has, and "Add an item", whose Welsh is the longest.
for (const [language, manage] of [
  ["en", "Manage"],
  ["cy", "Rheoli"],
] as const satisfies readonly (readonly [Language, string])[]) {
  test(`shows a lead the word ${manage} at 320px, at the top and once stuck, with every control on screen (STY-306 S1)`, async ({
    page,
    api,
  }) => {
    api.signIn()
    await useLanguage(page, language)
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
    const header = page.locator("[data-slot=sticky-header]")
    const button = header.getByRole("button", { name: manage, exact: true })

    await expect(jumpTo(page, language)).toBeVisible()
    for (const control of await header.getByRole("button").all()) {
      await control.scrollIntoViewIfNeeded()
      await expect(control).toBeInViewport({ ratio: 1 })
    }
    // Wider than an icon alone, so the word shows.
    expect((await boxOf(button)).width).toBeGreaterThan(70)
    expect(await scrollsSideways(page)).toBe(false)

    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight)
    })
    // The menu button, History, Add an item, Manage, Jump to and Compact view.
    const shown = await shownInStuckRow(page)
    expect(shown).toHaveLength(6)
    for (const control of shown) {
      await expect(control).toBeInViewport({ ratio: 1 })
    }
    expect((await boxOf(button)).width).toBeGreaterThan(70)
  })
}

test("keeps focus on the view a reader chooses from the stuck header, which marks it, and on the page's switch where the shorter page lets the header go (STY-306 S2)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.readOnly("nhs-wales-app")
  await page.setViewportSize({ width: 1024, height: 700 })
  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  await page
    .getByRole("main")
    .getByRole("heading", { level: 2, name: "Not doing" })
    .scrollIntoViewIfNeeded()
  const stuck = page.locator("[data-stuck]")
  const compact = stuck.getByRole("button", { name: "Compact", exact: true })
  await expect(
    stuck.getByRole("button", { name: "Cards", exact: true }),
  ).toHaveAttribute("aria-pressed", "true")

  await compact.focus()
  await page.keyboard.press("Enter")

  await expect(compact).toHaveAttribute("aria-pressed", "true")
  await expect(compact).toBeFocused()

  // A taller screen holds the whole compact page, so there is nothing left to scroll.
  await page.setViewportSize({ width: 1024, height: 1366 })

  await expect(stuck).toHaveCount(0)
  await expect(
    page
      .getByRole("main")
      .getByRole("button", { name: "Compact", exact: true }),
  ).toBeFocused()
})

for (const from of ["the menu's button", "the open menu"] as const) {
  test(`hands focus from ${from} to Refresh as a lead loses their access, the header stuck (STY-306 S3)`, async ({
    page,
    api,
  }) => {
    api.signIn()
    await page.setViewportSize({ width: 1024, height: 700 })
    await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
    await page
      .getByRole("main")
      .getByRole("heading", { level: 2, name: "Not doing" })
      .scrollIntoViewIfNeeded()
    const stuck = page.locator("[data-stuck]")
    const manage = stuck.getByRole("button", { name: "Manage", exact: true })
    const menu = await openMenu(manage)
    // The next read of the roadmaps answers once focus is where this test wants it.
    let release: (() => void) | undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route(/\/tenants\/dhcw\/roadmaps$/, async (route) => {
      await held
      await route.fallback()
    })
    await menu.getByRole("menuitem", { name: "Refresh" }).click()
    await expect(menu).toBeHidden()
    await expect(manage).toBeFocused()
    if (from === "the open menu") {
      await page.keyboard.press("Enter")
      await expect(
        menu.getByRole("menuitem", { name: "Edit product details" }),
      ).toBeFocused()
    }

    api.readOnly("nhs-wales-app")
    release?.()

    await expect(manage).toHaveCount(0)
    await expect(menu).toHaveCount(0)
    await expect(
      stuck.getByRole("button", { name: "Refresh", exact: true }),
    ).toBeFocused()
  })
}
