import { itemOf } from "../fixtures/item-locators"
import { scrollsSideways } from "../fixtures/layout"
import { useLanguage } from "../fixtures/look"
import { inRoom } from "../fixtures/moved-items"
import { expect, test } from "./fixtures/test"

// An item's own address (STY-315). What jsdom cannot see: the page scrolling to the item
// clear of its pinned bars, its focus ring, and a phone's width. What it marks, when it
// goes to the item and what it says without one are held by the page tests.

const address = (at: number) =>
  `./#/dhcw/roadmaps/nhs-wales-app/items/c0ffee00-0000-4000-8000-000000000${String(at)}`

test("signs in, then glides to the item below the screen and focuses it (S1, S2)", async ({
  page,
  api,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(address(107))

  await page
    .getByRole("main")
    .getByRole("button", { name: "Sign in with the test provider" })
    .click()

  const item = itemOf(page, "Video consultations in the app")
  await expect(item).toBeFocused()
  await expect.poll(() => inRoom(item)).toBe(true)
  await expect(item.getByText("From your link")).toBeVisible()
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  expect(api.returnPaths).toEqual([address(107).slice("./#".length)])
})

test("on a 320px phone in Cymraeg, without motion, shows the row open and clear of the pinned bar, then a notice at the top for an item that isn't there (S6, S8), and for one removed since (STY-319 S6)", async ({
  page,
  api,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  api.signIn()
  api.draftAhead("nhs-wales-app")
  api.readOnly("nhs-wales-app")
  await useLanguage(page, "cy")
  await page.addInitScript(() => {
    localStorage.setItem("roadmaps.items.view", "compact")
  })
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(address(104))

  const item = itemOf(page, "Mynediad dirprwy i ofalwyr")
  await expect(item).toBeFocused()
  await expect(item.getByRole("button", { name: /^Cuddio/ })).toBeVisible()
  await expect.poll(() => inRoom(item)).toBe(true)
  await expect(item.getByText("O'ch dolen")).toBeVisible()
  await expect(item).toHaveAccessibleName(
    "Mynediad dirprwy i ofalwyr, o'ch dolen",
  )
  expect(await scrollsSideways(page)).toBe(false)

  await page.goto(address(999))
  await expect(
    page.getByText("Dydy'r eitem hon ddim ar y map trywydd hwn"),
  ).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)

  await page.goto(address(103))
  const notice = page
    .getByRole("main")
    .getByRole("status")
    .filter({ hasText: "Tynnodd Carys Evans “Anfon neges at eich practis”" })
  await expect(notice).toBeFocused()
  await expect(notice).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)
})
