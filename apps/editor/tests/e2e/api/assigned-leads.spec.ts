import type { Locator, Page } from "@playwright/test"

import { scrollsSideways } from "../fixtures/layout"
import { switchLanguage, useLanguage } from "../fixtures/look"
import { openMenu } from "../fixtures/menus"
import { expect, test } from "./fixtures/test"
import { leaveUnsyncedEdit } from "./fixtures/unsynced-edit"

// STY-168, STY-198: a roadmap's Assigned leads panel, a bottom sheet on a phone, and its
// Unassign myself question (with and without private edits), in Cymraeg, whose copy is
// the longer, fit 375px with no sideways scroll. What they show is held by the page tests.

/** Opens the panel from Manage, in Welsh. */
async function openWelshPanel(page: Page): Promise<Locator> {
  const manage = await openMenu(
    page.getByRole("main").getByRole("button", { name: "Rheoli", exact: true }),
  )
  await manage
    .getByRole("menuitem", { name: "Arweinwyr penodedig (2)" })
    .click()
  return page.getByRole("dialog", { name: "Arweinwyr penodedig" })
}

test("the Welsh Assigned leads panel and its Unassign myself question reflow at 375px", async ({
  page,
  api,
}) => {
  api.signIn()
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  const main = page.getByRole("main")
  await expect(main.getByText(/Arweinwyr penodedig:/)).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)

  const panel = await openWelshPanel(page)
  await expect(
    panel.getByText("Mae pob arweinydd cynnyrch wedi'i neilltuo'n barod."),
  ).toBeVisible()
  expect(await panel.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    false,
  )

  await panel.getByRole("button", { name: "Dad-neilltuo fy hun" }).click()
  const question = page.getByRole("alertdialog")
  await expect(question).toBeVisible()
  expect(await question.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    false,
  )
})

test("the Welsh Unassign myself question with private edits fits 375px without clipping (STY-198 S3, S4)", async ({
  page,
  api,
}) => {
  api.signIn()
  await leaveUnsyncedEdit(page)

  await switchLanguage(page, "cy")
  await page.setViewportSize({ width: 375, height: 812 })
  const panel = await openWelshPanel(page)
  await panel.getByRole("button", { name: "Dad-neilltuo fy hun" }).click()

  const question = page.getByRole("alertdialog")
  await expect(question).toBeVisible()
  await expect(
    question.getByRole("button", {
      name: "Dileu golygiadau a dad-neilltuo fy hun",
    }),
  ).toBeInViewport({ ratio: 1 })
  expect(await question.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    false,
  )
  expect(await scrollsSideways(page)).toBe(false)
})
