import { scrollsSideways } from "../fixtures/layout"
import { useLanguage } from "../fixtures/look"
import { BETHAN } from "./fixtures/fake-api"
import { expect, test } from "./fixtures/test"

// The tenant's Members directory (STY-178): what jsdom cannot see, the folded rail's
// tooltip and focus moving to the page, the table and the phone's cards reflowing in
// Welsh, and the phone's navigation drawer. Its rows, states and copy are held by the
// page tests (`members-page.test.tsx`).

test.use({ reducedMotion: "reduce" })

test("the folded rail names Members in a tooltip, and its link moves focus to the page", async ({
  page,
  api,
}) => {
  api.signIn()
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto("./#/dhcw/families")
  await page.getByRole("button", { name: "Fold the navigation" }).click()
  const navigation = page.getByRole("navigation", { name: "Roadmaps" })
  const members = navigation.getByRole("link", { name: "Members" })

  await members.hover()
  await expect(page.locator("[data-slot=tooltip-content]")).toHaveText(
    "Members",
  )
  await members.focus()
  await page.keyboard.press("Enter")

  await expect(page).toHaveURL(/#\/dhcw\/members$/)
  await expect(
    page.getByRole("heading", { level: 1, name: "Members" }),
  ).toBeVisible()
  await expect(page.getByRole("main")).toBeFocused()
  await expect(members).toHaveAttribute("aria-current", "page")
})

test("an Admin's table of members fits beside the navigation at 1024px, in Welsh", async ({
  page,
  api,
}) => {
  api.signIn(BETHAN)
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 1024, height: 800 })
  await page.goto("./#/dhcw/members")

  const table = page.getByRole("main").getByRole("table", { name: "Aelodau" })
  await expect(table.getByRole("row")).toHaveCount(5)
  await expect(
    table.getByRole("columnheader", { name: "Mewngofnodi diwethaf" }),
  ).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
})

test("a phone reaches Members from its navigation drawer, listing an Admin's cards in Welsh at 375px", async ({
  page,
  api,
}) => {
  api.signIn(BETHAN)
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto("./#/dhcw/")

  await page.getByRole("button", { name: "Dewislen" }).click()
  await page.getByRole("dialog").getByRole("link", { name: "Aelodau" }).click()

  await expect(page.getByRole("dialog")).toBeHidden()
  const cards = page
    .getByRole("main")
    .getByRole("list", { name: "Aelodau" })
    .getByRole("listitem")
  await expect(cards).toHaveCount(4)
  await expect(cards.first()).toContainText(
    "bethan.hughes@example.test +1 arall",
  )
  expect(await scrollsSideways(page)).toBe(false)
})
