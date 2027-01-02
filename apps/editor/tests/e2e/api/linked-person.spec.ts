import { scrollsSideways } from "../fixtures/layout"
import { focusColours, indicatorOf, useLanguage } from "../fixtures/look"
import { inRoom } from "../fixtures/moved-items"
import { BETHAN } from "./fixtures/fake-api"
import { expect, test } from "./fixtures/test"

// A member's own address (STY-327). What jsdom cannot see: the page scrolling to them, their
// focus ring, staying at them as the window narrows, a phone's width and its search closing over
// the page. Whom it marks, when it goes
// to them and what it says without one are held by `members-page-linked-person.test.tsx`.

const HUW = "9c4d2e18-6b7a-4c3d-8e5f-1a2b3c4d5e60"
const address = (personId: string) => `./#/dhcw/members/${personId}`

test("signs in, then scrolls to the person's row in the table and focuses it (S1, S2)", async ({
  page,
  api,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.setViewportSize({ width: 1280, height: 480 })
  await page.goto(address(HUW))

  await page
    .getByRole("main")
    .getByRole("button", { name: "Sign in with the test provider" })
    .click()

  const row = page.getByRole("row", { name: "Huw Owen, from your link" })
  await expect(row).toBeFocused()
  await expect.poll(() => inRoom(row)).toBe(true)
  await expect(row.getByText("From your link")).toBeVisible()
  expect(await indicatorOf(row, await focusColours(page))).toBe("ring")
  expect(api.returnPaths).toEqual([address(HUW).slice("./#".length)])

  await page.setViewportSize({ width: 320, height: 480 })
  const card = page.getByRole("listitem", { name: "Huw Owen, from your link" })
  await expect(card).toBeFocused()
  await expect(card).toBeInViewport()
})

test("on a 320px phone in Cymraeg, goes to a person chosen in the search over the page, then says at the top that a link leads to nobody (S1, S3, S4)", async ({
  page,
  api,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  api.signIn(BETHAN)
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto("./#/dhcw/members")
  const list = page.getByRole("main").getByRole("list", { name: "Aelodau" })
  await expect(list).toBeVisible()

  await page.getByRole("button", { name: "Chwilio", exact: true }).click()
  await page.keyboard.type("huw")
  await page.getByRole("option", { name: /^Huw Owen/ }).click()

  const card = page.getByRole("listitem", { name: "Huw Owen, o'ch dolen" })
  await expect(card).toBeFocused()
  await expect(page).toHaveURL(new RegExp(`/members/${HUW}$`))
  await expect.poll(() => inRoom(card)).toBe(true)
  await expect(card.getByText("O'ch dolen")).toBeVisible()
  expect(await indicatorOf(card, await focusColours(page))).toBe("ring")
  expect(await scrollsSideways(page)).toBe(false)

  await page.goto(address("0190f1c2-0000-7000-8000-00000000dead"))
  await expect(
    page.getByText(
      "Dydy'r ddolen hon ddim yn arwain at unrhyw un sy'n aelod nawr.",
    ),
  ).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)
})
