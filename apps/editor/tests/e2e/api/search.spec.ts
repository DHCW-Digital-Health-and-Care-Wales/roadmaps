import { itemOf } from "../fixtures/item-locators"
import { scrollsSideways } from "../fixtures/layout"
import { useLanguage } from "../fixtures/look"
import { expect, test } from "./fixtures/test"

// Searching an organisation (STY-320). What jsdom cannot see: which of the header's box
// and its button a width shows, a phone's width, where going back leaves the page, and
// what the browser really sends. What is found and said is held by the page tests.

const SEARCH = "Search roadmaps, items and people"

test("from the header, opens a result at its item and goes back to the same place, sending none of its words (S1, S6, S9)", async ({
  page,
  api,
}) => {
  const sent: string[] = []
  page.on("request", (request) => {
    sent.push(`${request.url()} ${request.postData() ?? ""}`)
  })
  api.signIn()
  // The widest sidebar leaves the header its least room with the box in it.
  await page.addInitScript(() => {
    localStorage.setItem("roadmaps.navigation.width", "400")
  })
  await page.setViewportSize({ width: 1280, height: 300 })
  await page.goto("./#/dhcw/")
  const banner = page.getByRole("banner")
  await expect(
    banner.getByRole("button", { name: "Search", exact: true }),
  ).toBeHidden()
  expect(await scrollsSideways(page)).toBe(false)

  // A word that nothing but the search would send.
  await banner.getByRole("searchbox", { name: SEARCH }).fill("consultations")
  await page.keyboard.press("Enter")
  const result = page
    .getByRole("main")
    .getByRole("link", { name: "Video consultations in the app" })
  await result.scrollIntoViewIfNeeded()
  await page.evaluate(() => {
    window.scrollBy({ top: 40, behavior: "instant" })
  })
  const place = await page.evaluate(() => window.scrollY)
  expect(place).toBeGreaterThan(0)
  await result.click()
  await expect(itemOf(page, "Video consultations in the app")).toBeFocused()

  await page.goBack()
  await expect(result).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(place)
  // Opened as a link, when the browser asks a server for the page itself.
  await page.reload()
  await expect(result).toBeVisible()
  expect(sent.filter((each) => /consultations/i.test(each))).toEqual([])
  expect(sent.filter((each) => each.includes("/dhcw/items"))).toHaveLength(2)
})

test("on a 320px phone in Cymraeg, opens its box from a button, and nothing scrolls sideways (S1, S13)", async ({
  page,
  api,
}) => {
  api.signIn()
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto("./#/dhcw/")
  const banner = page.getByRole("banner")
  const button = banner.getByRole("button", { name: "Chwilio", exact: true })
  const box = banner.getByRole("searchbox")
  await expect(box).toBeHidden()
  expect(await scrollsSideways(page)).toBe(false)

  await button.click()
  await expect(box).toBeFocused()
  await expect(box).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)

  await box.fill("ap")
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("main").getByRole("heading", { name: /^Eitemau \(/ }),
  ).toBeVisible()
  await expect(box).toBeHidden()
  await expect(page.getByRole("main")).toBeFocused()
  expect(await scrollsSideways(page)).toBe(false)
})
