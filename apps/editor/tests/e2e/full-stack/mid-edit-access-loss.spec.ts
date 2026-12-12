import type { Page } from "@playwright/test"

import { expectNoAxeViolations } from "../fixtures/axe"
import { addItem } from "../fixtures/form-dialogs"
import { scrollsSideways } from "../fixtures/layout"
import { useTheme } from "../fixtures/look"
import { confirmUnassign, openAssignedLeads } from "./fixtures/assigned-leads"
import { main, saveAndPublish } from "./fixtures/roadmap-journey"
import { addRoadmapAs, openRoadmapAs } from "./fixtures/roadmaps"
import { CARYS, IWAN, expect, test } from "./fixtures/test"

/** The Admin unassigns the roadmap's one lead from its `Assigned leads` panel (STY-168). */
async function unassign(admin: Page) {
  const panel = await openAssignedLeads(admin)
  await panel.getByRole("button", { name: "Unassign Carys Lewis" }).click()
  await confirmUnassign(admin, "Unassign Carys Lewis")
}

async function loseAccess(page: Page, admin: Page) {
  const added = await addRoadmapAs(page, CARYS, "Ward Board")
  const item = `Bed alerts ${added.suffix}`
  await addItem(page, item, "Now")
  await openRoadmapAs(admin, IWAN, added)
  await unassign(admin)
  return { item, scratch: page.waitForResponse("**/roadmaps/*/scratch") }
}

test("Save changes after unassignment leaves only Discard, with the Welsh notice in view at 375px (STY-181)", async ({
  page,
  otherPage,
}) => {
  await useTheme(page, "light")
  const { item, scratch } = await loseAccess(page, otherPage)
  await main(page).getByRole("button", { name: "Save changes" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Save changes" })
    .press("Enter")
  expect((await scratch).status()).toBe(403)
  const notice = main(page).getByRole("alert")
  await expect(notice).toBeFocused()
  await expect(
    main(page).getByText(/no product leads are assigned yet/),
  ).toBeVisible()
  await expect(
    main(page).getByRole("button", { name: /^(Save|Publish)/ }),
  ).toHaveCount(0)
  await expect(main(page).getByRole("heading", { name: item })).toBeVisible()
  await expectNoAxeViolations(page, "light")

  await page.getByRole("button", { name: "Language English" }).click()
  await page.getByRole("menuitemradio", { name: "Cymraeg" }).click()
  await page.setViewportSize({ width: 375, height: 812 })
  await expect(
    notice.getByText(/Allwch chi ddim newid y map trywydd hwn/),
  ).toBeInViewport({ ratio: 1 })
  await expect(
    main(page).getByRole("button", { name: "Gwaredu pob newid" }),
  ).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)
})

test("Save and publish after unassignment takes keyboard focus from the notice through Discard to the heading (STY-181)", async ({
  page,
  otherPage,
}) => {
  await useTheme(page, "dark")
  const { item, scratch } = await loseAccess(page, otherPage)
  await saveAndPublish(page)
  expect((await scratch).status()).toBe(403)
  const notice = main(page).getByRole("alert")
  await expect(notice).toBeFocused()
  await expect(notice).toContainText(
    "You can no longer change this roadmap. Ask an assigned lead or an admin for access.",
  )
  await expectNoAxeViolations(page, "dark")

  await page.keyboard.press("Tab")
  await expect(
    notice.getByRole("button", { name: "Dismiss message" }),
  ).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(
    main(page).getByRole("button", { name: "Discard all changes" }),
  ).toBeFocused()
  await page.keyboard.press("Enter")
  const confirm = page.getByRole("alertdialog")
  await expect(
    confirm.getByRole("button", { name: "Discard all changes" }),
  ).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(main(page).getByRole("heading", { level: 1 })).toBeFocused()
  await expect(main(page).getByRole("heading", { name: item })).toHaveCount(0)
})
