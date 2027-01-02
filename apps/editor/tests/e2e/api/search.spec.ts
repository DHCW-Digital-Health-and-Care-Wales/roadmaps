import { itemOf } from "../fixtures/item-locators"
import { boxesOf, boxOf, scrollsSideways } from "../fixtures/layout"
import { useLanguage } from "../fixtures/look"
import { CARDIFF_AND_VALE, NHS_WALES_APP } from "./fixtures/fake-api/seed"
import { expect, test } from "./fixtures/test"

// Searching an organisation (STY-320), its filters (STY-322), typed ones (STY-326) and the
// list under the header's box (STY-323). What jsdom cannot see: which of the header's box and
// its button a width shows, a phone's width, how the list scrolls, where going back leaves
// the page, and what the browser really sends. What is found and said is held by the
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
  await banner.getByRole("combobox", { name: SEARCH }).fill("consultations")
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

test("goes straight to an item by keyboard from the list under the box, and offers the search again, reading items at the first letter and sending none (STY-323 S1–S6, S9)", async ({
  page,
  api,
}) => {
  const sent: string[] = []
  page.on("request", (request) => {
    sent.push(
      `${request.url()} ${JSON.stringify(request.headers())} ${request.postData() ?? ""}`,
    )
  })
  const itemReads = () => sent.filter((each) => each.includes("/dhcw/items"))
  api.signIn()
  // Too short for the list, which scrolls.
  await page.setViewportSize({ width: 1280, height: 320 })
  await page.goto("./#/dhcw/")
  const box = page.getByRole("banner").getByRole("combobox", { name: SEARCH })
  const options = page.getByRole("listbox").getByRole("option")
  await expect(
    page.getByRole("main").getByRole("link", { name: "NHS Wales App" }),
  ).toBeVisible()

  await page.keyboard.press("Control+k")
  await expect(box).toBeFocused()
  await expect(options.last()).toHaveText("Members")
  await page.keyboard.press("Escape")
  await expect(options).toHaveCount(0)
  expect(itemReads()).toHaveLength(0)

  await page.keyboard.type("app")
  const all = options.filter({ hasText: /^See all results \(/ })
  await expect(all).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)
  const last = options.nth(-2)
  await expect(last).not.toBeInViewport({ ratio: 1 })
  // Past the row for all the results, which stays in view, to the one above it.
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("ArrowUp")
  await expect(last).toHaveAttribute("data-highlighted", "")
  await expect(last).toBeInViewport({ ratio: 1 })
  const [chosen, foot] = await boxesOf(last, all)
  expect(chosen.bottom).toBeLessThanOrEqual(foot.y)

  await page.keyboard.press("Enter")
  await expect(itemOf(page, "Video consultations in the app")).toBeFocused()
  await expect(options).toHaveCount(0)

  await page.reload()
  await box.click()
  await expect(options.first()).toHaveText("app")
  expect(itemReads()).toHaveLength(1)
  expect(
    sent.filter((each) => /(?<![a-z])app(?![a-z])|recent/i.test(each)),
  ).toEqual([])
})

test("keeps the box open, its words and focus as the window is narrowed, and leaves the shortcut alone in a dialog (STY-323 S2, S3)", async ({
  page,
  api,
}) => {
  api.signIn()
  await page.setViewportSize({ width: 1280, height: 700 })
  await page.goto("./#/dhcw/")
  const box = page.getByRole("combobox", { name: SEARCH })
  const screen = page.getByRole("dialog", { name: "Search" })
  await expect(box).toBeVisible()
  await page.keyboard.press("Control+k")
  await page.keyboard.type("app")

  await page.setViewportSize({ width: 1279, height: 700 })
  await expect(screen).toBeVisible()
  await expect(box).toBeFocused()
  await page.keyboard.type("o")
  await page.setViewportSize({ width: 1280, height: 700 })
  await expect(screen).toBeHidden()
  await expect(box).toBeFocused()
  await expect(box).toHaveValue("appo")
  await expect(page.getByRole("listbox")).toBeVisible()

  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Add a roadmap" }).click()
  const dialog = page.getByRole("dialog", { name: "Add a roadmap" })
  await expect(dialog).toBeVisible()
  await page.keyboard.press("Control+k")
  await expect(dialog.locator(":focus")).toBeVisible()
  await expect(page.getByRole("listbox")).toHaveCount(0)
})

test("on a 320px phone in Cymraeg, fills the screen with its box and list, and nothing scrolls sideways (S1, S13, STY-323 S9)", async ({
  page,
  api,
}) => {
  api.signIn()
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto("./#/dhcw/")
  const button = page
    .getByRole("banner")
    .getByRole("button", { name: "Chwilio", exact: true })
  const screen = page.getByRole("dialog", { name: "Chwilio" })
  const box = screen.getByRole("combobox")
  const options = screen.getByRole("option")
  expect(await scrollsSideways(page)).toBe(false)

  await button.click()
  await expect(box).toBeFocused()
  expect(await boxOf(screen)).toMatchObject({
    x: 0,
    y: 0,
    width: 320,
    bottom: 640,
  })
  await expect(box).toBeInViewport({ ratio: 1 })
  const close = screen.getByRole("button", { name: "Cau" })
  await expect(close).toBeInViewport({ ratio: 1 })
  // For a narrow window of a computer: a touch screen has no such key.
  await expect(screen.getByText("Ctrl+K")).toBeInViewport({ ratio: 1 })
  await expect(options.last()).toHaveText("Aelodau")
  expect(await scrollsSideways(page)).toBe(false)
  await close.click()
  await expect(screen).toBeHidden()
  await expect(button).toBeFocused()

  await button.click()
  await box.fill("ap")
  await options.filter({ hasText: "Ymgynghoriadau fideo" }).click()
  await expect(screen).toBeHidden()
  await expect(itemOf(page, "Ymgynghoriadau fideo yn yr ap")).toBeFocused()

  await button.click()
  await box.fill("ap")
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("main").getByRole("heading", { name: /^Eitemau \(/ }),
  ).toBeVisible()
  await expect(screen).toBeHidden()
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
    .getByRole("combobox", { name: SEARCH })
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

test("has its filters on a screen of their own on a 320px phone in Cymraeg, with what has focus never under its foot, and room for those typed (STY-322 S9, STY-326 S6)", async ({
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

  const main = page.getByRole("main")
  await main
    .getByRole("searchbox")
    .fill(
      `-for:"Iechyd a Gofal Digidol Cymru" title:${"llythyrau".repeat(5)} tag:anhysbys`,
    )
  await page.keyboard.press("Enter")
  await expect(main.getByText(/^Does dim “anhysbys”/)).toBeVisible()
  await expect(
    main
      .getByRole("list", { name: "Hidlyddion a ddewiswyd" })
      .getByRole("button"),
  ).toHaveCount(3)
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
    .getByRole("combobox", { name: SEARCH })
    .fill(
      'title:consultations roadmap:"nhs wales app" -tag:hygyrchedd -in:now tag:unheard',
    )
  await page.keyboard.press("Enter")

  const main = page.getByRole("main")
  const chosen = main.getByRole("list", { name: "Chosen filters" })
  await expect(chosen.getByRole("button")).toHaveText([
    "Remove Roadmap: NHS Wales App",
    "Remove Title: consultations",
    "Remove Horizon or section: except Now",
    "Remove Tag: except Accessibility",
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

test("keeps a link's words, panel filters and typed ones through signing in, in this tab alone, and uses them once (STY-321 S1, S2, S4, STY-322 S11, STY-326 S7)", async ({
  page,
  api,
}) => {
  const sent: Promise<string>[] = []
  page.on("request", (request) => {
    sent.push(
      request
        .allHeaders()
        .then(
          (headers) =>
            `${request.url()} ${JSON.stringify(headers)} ${request.postData() ?? ""}`,
        ),
    )
  })
  const link = (q: string) =>
    `./#/dhcw/search?${new URLSearchParams({
      q,
      for: CARDIFF_AND_VALE,
      "-missing": "tags",
    }).toString()}&token=secret`
  const stored = () =>
    page.evaluate(() => sessionStorage.getItem("roadmaps.search.kept"))
  const signIn = page
    .getByRole("main")
    .getByRole("button", { name: "Sign in with the test provider" })

  // Another link, whose sign-in is cancelled.
  api.nextRefusal = "sign_in_cancelled"
  await page.goto(link("pharmacy"))
  await expect.poll(stored).toContain("pharmacy")
  await signIn.click()
  await expect(page).toHaveURL(/error=sign_in_cancelled$/)
  await expect(signIn).toBeVisible()
  expect(await stored()).toBeNull()

  await page.goto(
    link(
      'appointments title:practice title:"book gp" roadmap:"nhs wales app" -in:later',
    ),
  )
  await expect(page).toHaveURL(/#\/sign-in\?returnTo=%2Fdhcw%2Fsearch$/)
  // Loaded again before signing in, as a tab put to sleep may be.
  await page.reload()
  await expect(signIn).toBeVisible()
  expect(await stored()).not.toContain("secret")
  await signIn.click()

  const main = page.getByRole("main")
  await expect(
    main.getByRole("heading", { name: "Book GP appointments" }),
  ).toBeVisible()
  await expect(main.getByRole("searchbox")).toHaveValue("appointments")
  await expect(
    main.getByRole("list", { name: "Chosen filters" }).getByRole("button"),
  ).toHaveText([
    "Remove Who it's for: Cardiff and Vale",
    "Remove Roadmap: NHS Wales App",
    "Remove Title: practice",
    "Remove Title: book gp",
    "Remove Horizon or section: except Later",
    "Remove Missing: except Tags",
  ])
  expect(await stored()).toBeNull()
  expect(api.returnPaths).toEqual(["/dhcw/search", "/dhcw/search"])
  await page.getByRole("banner").getByRole("combobox", { name: SEARCH }).click()
  await expect(page.getByRole("listbox").getByRole("option").last()).toHaveText(
    "Members",
  )
  await expect(page.getByRole("listbox")).not.toContainText("appointments")

  // The link's own page again, which is now only its path's.
  await page.goto("./#/sign-in?returnTo=%2Fdhcw%2Fsearch")
  await expect(page).toHaveURL(/#\/dhcw\/search$/)
  await expect(main.getByRole("searchbox")).toHaveValue("")

  const requests = await Promise.all(sent)
  expect(requests.some((each) => each.includes("/authorize?"))).toBe(true)
  expect(
    requests.filter(
      (each) =>
        /pharmacy|appointments|practice|book|nhs(%20|\+| )wales(%20|\+| )app|secret|(title|roadmap|in|for|missing)(:|%3A|=)/i.test(
          each,
        ) || each.includes(CARDIFF_AND_VALE),
    ),
  ).toEqual([])
})

test("on a 320px phone in Cymraeg, asks for a link again where the browser kept no search, once (STY-321 S5, S6)", async ({
  page,
}) => {
  await useLanguage(page, "cy")
  await page.addInitScript(() => {
    Object.defineProperty(window, "sessionStorage", {
      get: () => {
        throw new DOMException("Refused", "SecurityError")
      },
    })
  })
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto("./#/dhcw/search?q=llythyrau")
  await page
    .getByRole("main")
    .getByRole("button", { name: /^Mewngofnodi/ })
    .click()

  const main = page.getByRole("main")
  const notice = main.getByText(/^Os gwnaethoch chi ddilyn dolen i chwiliad/)
  await expect(notice).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)

  await page.reload()
  await expect(main.getByRole("searchbox")).toBeVisible()
  await expect(notice).toBeHidden()
})
