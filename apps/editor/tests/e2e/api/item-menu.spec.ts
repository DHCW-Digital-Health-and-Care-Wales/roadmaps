import type { Locator, Page } from "@playwright/test"

import { itemOf } from "../fixtures/item-locators"
import { escapeFrom } from "../fixtures/keyboard"
import { boxesOf, boxOf, scrollsSideways } from "../fixtures/layout"
import { useLanguage } from "../fixtures/look"
import { chooseFromItemMenu, itemMenuButton, openMenu } from "../fixtures/menus"
import { NHS_WALES_APP, NHS_WALES_APP_ITEMS } from "./fixtures/fake-api/seed"
import { expect, test } from "./fixtures/test"

// An item's … menu on the roadmap's own page (STY-316). What jsdom cannot see: where its
// tooltip falls, a 320px phone, and focus as the page crosses the widths its buttons come and
// go at. What the menu offers, and what each choice does, are held by the page tests.

test.use({ reducedMotion: "reduce", permissions: ["clipboard-write"] })

const ABOVE = "Book GP appointments"
const ITEM = "Order repeat prescriptions"
/** The last item on the page. */
const FAR_DOWN = "Video consultations in the app"

/** Opens the roadmap in the compact view, `ITEM` in the row under `ABOVE`. */
async function openCompact(page: Page, width: number, height = 800) {
  const moved = NHS_WALES_APP_ITEMS.filter(({ title }) => title.en === ITEM)
  await page.route(`**/roadmaps/${NHS_WALES_APP}/items`, (route) =>
    route.fulfill({
      json: {
        items: [
          ...NHS_WALES_APP_ITEMS.filter((item) => !moved.includes(item)),
          ...moved.map((item) => ({ ...item, placement: "now", position: 2 })),
        ],
        revision: 3,
      },
    }),
  )
  await page.addInitScript(() => {
    localStorage.setItem("roadmaps.items.view", "compact")
  })
  await page.setViewportSize({ width, height })
  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  await expect(itemOf(page, ITEM)).toBeVisible()
}

const tooltip = (page: Page, text: string) =>
  page.locator('[data-slot="tooltip-content"]', { hasText: text })

/** Whether a press at the middle of `button` reaches it. */
async function takesAPress(button: Locator): Promise<boolean> {
  await boxOf(button)
  return button.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect()
    return element.contains(
      document.elementFromPoint(x + width / 2, y + height / 2),
    )
  })
}

test("keeps its tooltip off the … of the row above, and lets a press through it, on hover, focus, Escape and a copied link (S4, D11)", async ({
  page,
  api,
}) => {
  api.signIn()
  await openCompact(page, 768)
  const above = itemMenuButton(page, ABOVE)
  const button = itemMenuButton(page, ITEM)
  const clear = async (text: string) => {
    const tip = tooltip(page, text)
    await expect(tip).toBeVisible()
    expect(await takesAPress(above)).toBe(true)
    const [tipBox, aboveBox] = await boxesOf(tip, above)
    expect(tipBox.right <= aboveBox.x || tipBox.y >= aboveBox.bottom).toBe(true)
  }

  await button.hover()
  await clear("More")
  const menu = await openMenu(button)
  await expect(tooltip(page, "More")).toHaveCount(0)
  await escapeFrom(menu)
  await expect(button).toBeFocused()
  expect(await takesAPress(above)).toBe(true)

  await chooseFromItemMenu(page, ITEM, "Copy link")
  await expect(button).toBeFocused()
  await clear("Link copied")
  // What is under the tooltip is the row's own line, which a press there still opens.
  const tip = await boxOf(tooltip(page, "Link copied"))
  await page.mouse.click(tip.x + tip.width / 2, tip.y + tip.height / 2)
  await expect(
    page.getByRole("button", { name: `Hide the rest of ${ITEM}` }),
  ).toBeVisible()
  await openMenu(above)
})

test("doesn't cover Edit as focus goes on to it from a link just copied (S3, S11)", async ({
  page,
  api,
}) => {
  api.signIn()
  await openCompact(page, 1280)
  await chooseFromItemMenu(page, ITEM, "Copy link")
  await expect(tooltip(page, "Link copied")).toBeVisible()
  await page.keyboard.press("Shift+Tab")
  await expect(
    page.getByRole("button", { name: `Edit ${ITEM}`, exact: true }),
  ).toBeFocused()
  await expect(tooltip(page, "Link copied")).toHaveCount(0)
  // The tick stays for its four seconds.
  await expect(
    itemMenuButton(page, ITEM).locator(".lucide-check"),
  ).toBeVisible()
})

test("comes back to the … in view from a version opened from the item's History, far down the page (S2)", async ({
  page,
  api,
}) => {
  api.signIn()
  await openCompact(page, 375, 480)
  const more = itemMenuButton(page, FAR_DOWN)
  await chooseFromItemMenu(page, FAR_DOWN, "History")
  await page
    .getByRole("dialog", { name: "Item history" })
    .getByRole("link")
    .first()
    .click()
  await page.getByRole("link", { name: "Back to shared draft" }).click()
  await expect(more).toBeFocused()
  await expect(more).toBeInViewport({ ratio: 1 })
  expect(await takesAPress(more)).toBe(true)
})

test("fits a 320px phone in Cymraeg, Move's choices and the copied link's tooltip too, and never opens the row (S6, S12)", async ({
  page,
  api,
}) => {
  api.signIn()
  await useLanguage(page, "cy")
  await page.addInitScript(() => {
    localStorage.setItem("roadmaps.items.view", "compact")
  })
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  const button = page.getByRole("button", {
    name: "Rhagor ar gyfer Trefnu apwyntiadau meddyg teulu",
  })
  const menu = await openMenu(button)
  await expect(menu).toBeInViewport({ ratio: 1 })
  await menu.getByRole("menuitem", { name: "Symud" }).click()
  await expect(menu.getByRole("menuitem", { name: "Yn ôl" })).toBeFocused()
  await expect(menu).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)

  await menu.getByRole("menuitem", { name: "Yn ôl" }).click()
  await menu.getByRole("menuitem", { name: "Copïo'r ddolen" }).click()
  await expect(tooltip(page, "Wedi copïo'r ddolen")).toBeInViewport({
    ratio: 1,
  })
  expect(await scrollsSideways(page)).toBe(false)
  await expect(page.getByRole("button", { name: /^Cuddio/ })).toHaveCount(0)
})

test("takes focus from a row's Move and Edit, and Manage from the header's History, as the page narrows past them (S11, S13)", async ({
  page,
  api,
}) => {
  api.signIn()
  await openCompact(page, 1280)
  const main = page.getByRole("main")
  const more = itemMenuButton(page, ITEM)

  await main.getByRole("button", { name: `Edit ${ITEM}`, exact: true }).focus()
  await page.setViewportSize({ width: 1000, height: 800 })
  await expect(more).toBeFocused()

  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(more).toBeFocused()
  await openMenu(
    main.getByRole("button", { name: `Move ${ITEM}`, exact: true }),
  )
  await page.setViewportSize({ width: 1000, height: 800 })
  await expect(page.getByRole("menu")).toHaveCount(0)
  await expect(more).toBeFocused()

  const history = main.getByRole("button", { name: "History", exact: true })
  const manage = main.getByRole("button", { name: "Manage", exact: true })
  await history.focus()
  await page.setViewportSize({ width: 700, height: 800 })
  await expect(manage).toBeFocused()

  // The panel, opened from the header's button, finds Manage in its place.
  await page.setViewportSize({ width: 800, height: 800 })
  await history.click()
  const panel = page.getByRole("dialog", { name: "Version history" })
  await expect(panel.getByRole("button", { name: "Done" })).toBeVisible()
  await page.setViewportSize({ width: 700, height: 800 })
  await escapeFrom(panel)
  await expect(manage).toBeFocused()
})
