import { expectNoAxeViolations } from "../fixtures/axe"
import { openEditItemDialog } from "../fixtures/form-dialogs"
import { scrollsSideways } from "../fixtures/layout"
import { useLanguage } from "../fixtures/look"
import { INVITATION_TOKEN } from "./fixtures/fake-api"
import { expect, test } from "./fixtures/test"

// The Welsh Accept button's wrapping at 375px, which jsdom cannot see (STY-112 D13), and
// the Welsh unsynced-edits discard dialog reflow + axe check (STY-198 S4). The token
// leaving the address on first load and the round trip through the provider run against
// the real API (`full-stack/invitation-redemption.spec.ts`); each screen's copy and
// states are held by the page tests.

const LINK = `./#/invitations/accept?token=${INVITATION_TOKEN}`

test("the Welsh button wraps within a 375px screen, unclipped (D13)", async ({
  page,
  api,
}) => {
  api.invite()
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(LINK)

  const accept = page.getByRole("main").getByRole("button", {
    name: "Derbyn a mewngofnodi gyda'r darparwr prawf",
  })
  await expect(accept).toBeVisible()
  const fits = await accept.evaluate((button) => {
    const box = button.getBoundingClientRect()
    return {
      unclipped: button.scrollWidth <= button.clientWidth,
      inside: box.left >= 0 && box.right <= window.innerWidth,
      wrapped: box.height > 40,
    }
  })
  expect(fits).toEqual({ unclipped: true, inside: true, wrapped: true })
})

test("the Welsh unsynced-edits discard dialog passes axe and fits 375px without clipping (STY-198 S2, S4)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.invite()
  await page.route("**/roadmaps/*/scratch", async (route) => {
    if (route.request().method() === "PUT") {
      await route.abort("failed")
      return
    }
    await route.fallback()
  })

  // Create one unsynced edit in this tab before opening the invitation link in-app.
  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  const editDialog = await openEditItemDialog(page, "Book GP appointments")
  await editDialog.getByRole("textbox", { name: "Title" }).fill("GP booking")
  await editDialog.getByRole("button", { name: "Done" }).click()
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Couldn't sync your private edits",
  )

  await page.getByRole("button", { name: "Language English" }).click()
  await page.getByRole("menuitemradio", { name: "Cymraeg" }).click()
  await page.setViewportSize({ width: 375, height: 812 })
  await page.evaluate((token) => {
    window.location.hash = `#/invitations/accept?token=${token}`
  }, INVITATION_TOKEN)

  await page
    .getByRole("main")
    .getByRole("button", { name: "Derbyn a mewngofnodi gyda'r darparwr prawf" })
    .click()

  const dialog = page.getByRole("alertdialog", {
    name: "Taflu golygiadau heb eu cysoni?",
  })
  await expect(dialog).toBeVisible()
  await expect(
    dialog.getByRole("button", { name: "Taflu golygiadau a derbyn" }),
  ).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)
  await expectNoAxeViolations(page, "light")
})
