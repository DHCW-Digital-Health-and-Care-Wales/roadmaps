import type { Page } from "@playwright/test"

import { expectNoAxeViolations } from "../fixtures/axe"
import { addItem } from "../fixtures/form-dialogs"
import { scrollsSideways } from "../fixtures/layout"
import { useTheme } from "../fixtures/look"
import { openAssignedLeads, unassignLead } from "./fixtures/assigned-leads"
import { main } from "./fixtures/roadmap-journey"
import { addRoadmapAs, openRoadmapAs } from "./fixtures/roadmaps"
import { CARYS, IWAN, expect, test } from "./fixtures/test"

/** The Admin unassigns the roadmap's one lead from its `Assigned leads` panel (STY-168). */
async function unassign(admin: Page) {
  await unassignLead(admin, await openAssignedLeads(admin), "Carys Lewis")
}

async function loseAccess(page: Page, admin: Page) {
  const added = await addRoadmapAs(page, CARYS, "Ward Board")
  const item = `Bed alerts ${added.suffix}`
  await addItem(page, item, "Now")
  // Wait for live private sync to finish before the Admin revokes Carys's access.
  await expect(
    main(page).getByText(/Saved privately · \d{2}:\d{2}/),
  ).toBeVisible()
  await openRoadmapAs(admin, IWAN, added)
  await unassign(admin)
  return {
    item,
    save: page.waitForResponse("**/roadmaps/*/save"),
  }
}

test("Save to shared draft after unassignment leaves only Discard, with the Welsh notice in view at 375px (STY-181, STY-186, STY-187)", async ({
  page,
  otherPage,
}) => {
  await useTheme(page, "light")
  const { item, save } = await loseAccess(page, otherPage)
  await main(page).getByRole("button", { name: "Save to shared draft" }).click()
  await page
    .getByRole("dialog", { name: "Save to shared draft?" })
    .getByRole("button", { name: "Save to shared draft" })
    .press("Enter")
  expect((await save).status()).toBe(403)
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
    notice.getByText(/Allwch chi ddim golygu'r map trywydd hwn mwyach/),
  ).toBeInViewport({ ratio: 1 })
  await expect(
    main(page).getByRole("button", { name: "Gwaredu golygiadau preifat" }),
  ).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)
})

test("Save to shared draft after unassignment takes keyboard focus from the notice through Discard to the heading in dark theme (STY-181, STY-186, STY-187)", async ({
  page,
  otherPage,
}) => {
  await useTheme(page, "dark")
  const { item, save } = await loseAccess(page, otherPage)
  await main(page).getByRole("button", { name: "Save to shared draft" }).click()
  await page
    .getByRole("dialog", { name: "Save to shared draft?" })
    .getByRole("button", { name: "Save to shared draft" })
    .click()
  expect((await save).status()).toBe(403)
  const notice = main(page).getByRole("alert")
  await expect(notice).toBeFocused()
  await expect(notice).toContainText(
    "Your saved private edits were deleted when your editing access ended.",
  )
  await expectNoAxeViolations(page, "dark")

  await page.keyboard.press("Tab")
  await expect(
    notice.getByRole("button", { name: "Dismiss message" }),
  ).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(
    main(page).getByRole("button", { name: "Discard private edits" }),
  ).toBeFocused()
  await page.keyboard.press("Enter")
  const confirm = page.getByRole("alertdialog")
  await expect(
    confirm.getByRole("button", { name: "Discard edits" }),
  ).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(main(page).getByRole("heading", { level: 1 })).toBeFocused()
  await expect(main(page).getByRole("heading", { name: item })).toHaveCount(0)
})
