import { scrollsSideways } from "../fixtures/layout"
import { expectNoAxeViolations } from "../fixtures/axe"
import { escapeFrom } from "../fixtures/keyboard"
import {
  useLanguage,
  THEMES,
  useTheme,
  indicatorOf,
  focusColours,
} from "../fixtures/look"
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

for (const theme of THEMES) {
  test(`pending, expired and platform invitations, confirmation and Invite pass axe in ${theme}`, async ({
    page,
    api,
  }) => {
    api.signIn(BETHAN)
    await useTheme(page, theme)
    await page.goto("./#/dhcw/members")
    const list = page.getByRole("region", { name: "Pending invitations (3)" })
    await expect(list.getByText("Expired", { exact: true })).toBeVisible()
    await expect(list.getByText(/Issued by a platform/)).toBeVisible()
    await expectNoAxeViolations(page, theme)
    const active = list.getByRole("button", { name: /Re-invite sian/ })
    await active.click()
    const question = page.getByRole("alertdialog")
    await expect(question.getByRole("button", { name: "Cancel" })).toBeFocused()
    await expectNoAxeViolations(page, theme)
    await escapeFrom(question)
    await expect(active).toBeFocused()
    const invite = page.getByRole("button", { name: "Invite a member" })
    await invite.press("Enter")
    const panel = page.getByRole("dialog")
    const email = panel.getByRole("textbox")
    await expect(email).toBeFocused()
    await email.press("Tab")
    const selected = panel.getByRole("radio", { checked: true })
    await expect(selected).toBeFocused()
    expect(await indicatorOf(selected, await focusColours(page), 1)).toBe(
      "ring",
    )
    await expectNoAxeViolations(page, theme)
    await escapeFrom(panel)
    await expect(invite).toBeFocused()
  })
  test(`an invitation load failure and a confirmed empty list pass axe in ${theme}`, async ({
    page,
    api,
  }) => {
    api.signIn(BETHAN)
    api.invitations = []
    await useTheme(page, theme)
    await page.route("**/dhcw/invitations", (route) =>
      route.fulfill({ status: 400 }),
    )
    await page.goto("./#/dhcw/members")
    const main = page.getByRole("main")
    await expect(
      main.getByText("Couldn't load pending invitations"),
    ).toBeVisible()
    await expect(main).not.toContainText("No pending invitations")
    await expectNoAxeViolations(page, theme)
    await page.unroute("**/dhcw/invitations")
    await main.getByRole("button", { name: "Try again" }).click()
    await expect(main).toContainText("No pending invitations")
    await expectNoAxeViolations(page, theme)
  })
}

test("the Welsh invitation list, confirmation and role cards reflow at 375px", async ({
  page,
  api,
}) => {
  api.signIn(BETHAN)
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto("./#/dhcw/members")
  const active = page.getByRole("button", { name: /Ailwahodd sian/ })
  await expect(active).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
  await active.click()
  const question = page.getByRole("alertdialog")
  await expect(question).toBeVisible()
  expect(await question.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    false,
  )
  await escapeFrom(question)
  await page.getByRole("button", { name: "Gwahodd aelod" }).click()
  const panel = page.getByRole("dialog")
  await expect(panel.getByRole("radio")).toHaveCount(3)
  await panel.getByRole("button", { name: "Creu dolen wahoddiad" }).click()
  await expect(panel.getByRole("textbox")).toHaveAttribute(
    "aria-invalid",
    "true",
  )
  expect(await panel.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    false,
  )
})
