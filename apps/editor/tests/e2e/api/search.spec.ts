import { itemOf } from "../fixtures/item-locators"
import { boxesOf, boxOf, scrollsSideways } from "../fixtures/layout"
import { useLanguage } from "../fixtures/look"
import { CARDIFF_AND_VALE, NHS_WALES_APP } from "./fixtures/fake-api/seed"
import { expect, test } from "./fixtures/test"

// Searching an organisation (STY-320), its filters (STY-322) and typed ones (STY-326). What jsdom cannot see:
// which of the header's box and its button a width shows, a phone's width, where going back
// leaves the page, and what the browser really sends. What is found and said is held by the
// page tests.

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
  // The item's page is still scrolling smoothly to it as the test goes back, and Chromium
  // adds what is left of that to the place it goes back to.
  await page.emulateMedia({ reducedMotion: "reduce" })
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

test("filters without words, from an empty box, and sends no filter in any request (STY-322 S1, S11)", async ({
  page,
  api,
}) => {
  const sent: string[] = []
  page.on("request", (request) => {
    sent.push(
      `${request.url()} ${JSON.stringify(request.headers())} ${request.postData() ?? ""}`,
    )
  })
  api.signIn()
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto("./#/dhcw/")
  await page
    .getByRole("banner")
    .getByRole("searchbox", { name: SEARCH })
    .press("Enter")

  const main = page.getByRole("main")
  const cardiff = main
    .getByRole("group", { name: "Who it's for" })
    .getByRole("checkbox", { name: /^Cardiff and Vale/ })
  await cardiff.press("Space")
  const result = main.getByRole("heading", { name: "Items (1)" })
  await expect(result).toBeVisible()
  await expect(cardiff).toBeFocused()
  await main.getByRole("link", { name: "Include All Wales" }).click()
  await expect(main.getByRole("heading", { name: "Items (4)" })).toBeVisible()

  await page.goBack()
  await page.reload()
  await expect(result).toBeVisible()
  await expect(cardiff).toBeChecked()
  expect(page.url()).toContain(CARDIFF_AND_VALE)
  expect(sent.filter((each) => each.includes(CARDIFF_AND_VALE))).toEqual([])
  expect(sent.filter((each) => each.includes("/dhcw/items"))).toHaveLength(2)
})

test("goes back from a result to the words typed in the page's own box, and to its place (STY-322 S10, S11)", async ({
  page,
  api,
}) => {
  const sent: string[] = []
  page.on("request", (request) => {
    sent.push(`${request.url()} ${request.postData() ?? ""}`)
  })
  api.signIn()
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.setViewportSize({ width: 1280, height: 300 })
  await page.goto("./#/dhcw/search")
  const main = page.getByRole("main")
  await main.getByRole("searchbox").pressSequentially("consultations")
  const result = main.getByRole("link", {
    name: "Video consultations in the app",
  })
  await result.scrollIntoViewIfNeeded()
  const place = await page.evaluate(() => window.scrollY)
  expect(place).toBeGreaterThan(0)
  expect(page.url()).not.toContain("consultations")

  // The press takes focus from the box, which puts the words in the address.
  await result.click()
  await expect(itemOf(page, "Video consultations in the app")).toBeFocused()

  await page.goBack()
  await expect(result).toBeVisible()
  await expect(main.getByRole("searchbox")).toHaveValue("consultations")
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(place)
  expect(sent.filter((each) => /consultations/i.test(each))).toEqual([])
})

test("has its filters on a screen of their own on a 320px phone in Cymraeg, with what has focus never under its foot (STY-322 S9)", async ({
  page,
  api,
}) => {
  api.signIn()
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto("./#/dhcw/search?q=ap")
  const opener = page.getByRole("button", { name: "Hidlyddion", exact: true })
  await opener.click()
  const screen = page.getByRole("dialog", { name: "Hidlyddion" })
  await expect(
    screen.getByRole("heading", { name: "Hidlyddion" }),
  ).toBeFocused()
  expect(await boxOf(screen)).toMatchObject({ x: 0, width: 320, bottom: 640 })
  expect(await scrollsSideways(page)).toBe(false)

  const show = screen.getByRole("button", { name: /^Dangos \d/ })
  await expect(show).toBeInViewport({ ratio: 1 })
  const choices = screen.getByRole("checkbox")
  await choices.first().focus()
  for (let pressed = 0; pressed < 20; pressed += 1) {
    const focused = screen.locator(":focus")
    if (await show.evaluate((each) => each === document.activeElement)) break
    const [foot, control] = await boxesOf(show, focused)
    expect(control.bottom).toBeLessThanOrEqual(foot.y)
    await page.keyboard.press("Tab")
  }
  await expect(show).toBeFocused()
  await choices.first().press("Space")
  await show.click()
  await expect(screen).toBeHidden()
  await expect(opener).toBeFocused()
  expect(await scrollsSideways(page)).toBe(false)
})

test("sends no filter typed in either box, or its name, in any request (STY-326 S7)", async ({
  page,
  api,
}) => {
  const sent: string[] = []
  page.on("request", (request) => {
    sent.push(
      `${request.url()} ${JSON.stringify(request.headers())} ${request.postData() ?? ""}`,
    )
  })
  api.signIn()
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto("./#/dhcw/")
  await page
    .getByRole("banner")
    .getByRole("searchbox", { name: SEARCH })
    .fill(
      'title:consultations roadmap:"nhs wales app" -tag:hygyrchedd -in:now tag:unheard',
    )
  await page.keyboard.press("Enter")

  const main = page.getByRole("main")
  const chosen = main.getByRole("list", { name: "Chosen filters" })
  await expect(chosen.getByRole("button")).toHaveText([
    "Remove Roadmap: NHS Wales App",
    "Remove Title: consultations",
    "Remove Horizon or section: not Now",
    "Remove Tag: not Accessibility",
  ])
  await expect(main.getByText(/^There's no “unheard”/)).toBeVisible()
  const box = main.getByRole("searchbox")
  await expect(box).toHaveValue("tag:unheard")
  await box.fill('-missing:cymraeg title:"video"')
  await expect(
    main.getByRole("heading", { name: "Video consultations in the app" }),
  ).toBeVisible()
  await page.keyboard.press("Enter")
  await expect(chosen.getByRole("button")).toHaveCount(6)

  await page.reload()
  await expect(chosen.getByRole("button")).toHaveCount(6)
  await expect(
    main.getByRole("heading", { name: "Video consultations in the app" }),
  ).toBeVisible()
  const typed =
    /consultations|nhs(%20|\+| )wales(%20|\+| )app|hygyrchedd|unheard|cymraeg|video|(title|roadmap|tag|in|missing)(:|%3A|=)/i
  expect(page.url()).toMatch(typed)
  // The roadmap's and the tag's IDs are in the address, too.
  const ids = [
    NHS_WALES_APP,
    new URL(page.url().replace("#/", "")).searchParams.get("-tag") ?? "none",
  ]
  expect(page.url()).toContain(ids[1])
  expect(
    sent.filter(
      (each) => typed.test(each) || ids.some((id) => each.includes(id)),
    ),
  ).toEqual([])
})

test("shows typed filters, and what it found none of, on a 320px phone in Cymraeg (STY-326 S6)", async ({
  page,
  api,
}) => {
  api.signIn()
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 320, height: 640 })
  const typed = `-for:"Iechyd a Gofal Digidol Cymru" title:${"llythyrau".repeat(5)} tag:anhysbys`
  await page.goto(`./#/dhcw/search?q=${encodeURIComponent(typed)}`)
  const main = page.getByRole("main")
  await expect(main.getByText(/^Does dim “anhysbys”/)).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)

  const chosen = main.getByRole("list", { name: "Hidlyddion a ddewiswyd" })
  const buttons = chosen.getByRole("button")
  await expect(buttons).toHaveCount(2)
  await buttons.first().focus()
  await page.keyboard.press("Enter")
  await expect(buttons).toHaveCount(1)
  await expect(buttons.first()).toBeFocused()
})
