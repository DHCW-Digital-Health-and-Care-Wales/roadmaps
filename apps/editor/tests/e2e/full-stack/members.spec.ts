import { randomUUID } from "node:crypto"
import type { Page } from "@playwright/test"

import { expectNoAxeViolations } from "../fixtures/axe"
import { useLanguage, useTheme } from "../fixtures/look"
import {
  recordPersistence,
  snapshotPersistence,
} from "../fixtures/persistence-recorder"
import { redeemInvitation } from "./fixtures/redeem-invitation"
import { CARYS, IWAN, expect, signInAs, test } from "./fixtures/test"

async function createLink(page: Page, email: string) {
  await page.goto("./#/cwm-aur/members")
  await signInAs(page, IWAN)
  await page.getByRole("button", { name: "Invite a member" }).click()
  const panel = page.getByRole("dialog")
  await panel.getByRole("textbox").fill(email)
  await panel
    .getByRole("button", {
      name: "Create invitation link",
    })
    .click()
  await expect(panel.getByRole("button", { name: "Copy link" })).toBeFocused()
  return panel
}

test("an Admin copies a private link, the new Product lead joins and reads the directory, and the Admin changes their role and removes them", async ({
  page,
  otherPage,
  context,
}) => {
  await useTheme(page, "dark")
  const persisted = await recordPersistence(page)
  const run = randomUUID().slice(0, 8)
  const email = `member-${run}@cwm-aur.example`
  const name = `New colleague ${run}`
  await context.grantPermissions(["clipboard-write", "clipboard-read"])
  const panel = await createLink(page, email)
  await expectNoAxeViolations(page, "dark")
  await page.bringToFront()
  await panel.getByRole("button", { name: "Copy link" }).click()
  await expect(panel.getByText("Copied")).toBeVisible()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  expect(link).toBe(await panel.getByRole("textbox").inputValue())
  const token = new URLSearchParams(new URL(link).hash.split("?")[1]).get(
    "token",
  )
  if (!token) throw new Error("No token copied")
  await panel.getByRole("button", { name: "Done" }).click()
  await expect(
    page.getByRole("button", { name: "Re-invite " + email }),
  ).toBeVisible()
  expect(
    [...persisted, ...(await snapshotPersistence(page))].join("\n"),
  ).not.toContain(token)
  await redeemInvitation(otherPage, link, email, name)
  await otherPage.keyboard.press("Escape")
  await otherPage.getByRole("link", { name: "Members" }).click()
  const main = otherPage.getByRole("main")
  await expect(main.getByRole("row").filter({ hasText: name })).toContainText(
    "Product lead",
  )
  await expect(
    main.getByRole("button", { name: "Invite a member" }),
  ).toHaveCount(0)
  await expect(main).not.toContainText(email)

  await page.bringToFront()
  // Headless Chromium fires no focus event to read the directory again, so reload it.
  await page.reload()
  const directory = page.getByRole("main")
  const row = directory.getByRole("row").filter({ hasText: name })
  await expect(row).toContainText("Not leading any roadmaps yet")
  const manage = directory.getByRole("button", { name: "Manage " + name })
  await manage.click()
  const managing = page.getByRole("dialog", { name })
  await managing.getByRole("radio", { name: /^Viewer/ }).check()
  await expect(managing).toContainText(
    `${name} will be unassigned from their roadmaps straight away.`,
  )
  await managing.getByRole("button", { name: "Save changes" }).click()
  await expect(directory.getByRole("status")).toHaveText(
    `${name} is now Viewer.`,
  )
  await expect(row).toContainText("Viewer")
  await expect(row).toContainText("Read-only")
  await manage.click()
  await managing.getByRole("button", { name: "Remove member" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove member" })
    .click()
  await expect(directory.getByRole("status")).toHaveText(
    `Removed ${name} from Cwm Aur Health Board.`,
  )
  await expect(
    directory.getByRole("row").filter({ hasText: name }),
  ).toHaveCount(0)
})

test("an Admin replaces a working link, with the Welsh sharing panel at 375px, then revokes it", async ({
  page,
}) => {
  const email = `reissue-${randomUUID().slice(0, 8)}@cwm-aur.example`
  const panel = await createLink(page, email)
  await expectNoAxeViolations(page, "light")
  const first = await panel.getByRole("textbox").inputValue()
  await panel.getByRole("button", { name: "Done" }).click()
  await useLanguage(page, "cy")
  await page.reload()
  await page.getByRole("button", { name: "Ailwahodd " + email }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Creu dolen newydd" })
    .click()
  await expect(
    panel.getByRole("button", { name: "Copïo'r ddolen" }),
  ).toBeFocused()
  const link = await panel.getByRole("textbox").inputValue()
  expect(link).not.toBe(first)
  expect(link).toContain("#/invitations/accept?token=")
  await page.setViewportSize({ width: 375, height: 800 })
  await panel.getByRole("checkbox").click()
  await expect(panel.getByText(/Diolch,/)).toBeVisible()
  expect(await panel.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    false,
  )
  await page.mouse.click(5, 5)
  await expect(panel).toBeVisible()
  await panel.getByRole("button", { name: "Wedi gorffen" }).click()
  await page.getByRole("button", { name: "Dirymu " + email }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Dirymu'r gwahoddiad" })
    .click()
  await expect(page.getByRole("main").getByRole("status")).toContainText(email)
  await expect(
    page.getByRole("button", { name: "Dirymu " + email }),
  ).toHaveCount(0)
  await page.goto(link)
  await expect(
    page.getByRole("heading", {
      name: "Does dim modd defnyddio'r ddolen wahoddiad hon",
    }),
  ).toBeVisible()
})

test("a Product Lead sees who leads which roadmaps and follows one of theirs to its page", async ({
  page,
}) => {
  await page.goto("./#/cwm-aur/members")
  await signInAs(page, CARYS)
  const main = page.getByRole("main")
  await expect(main.getByRole("columnheader")).toHaveText([
    "Member",
    "Role",
    "Assigned roadmaps",
  ])
  await expect(
    main.getByRole("row").filter({ hasText: IWAN.displayName }),
  ).toContainText("All roadmaps (Admin)")
  const mine = main.getByRole("row").filter({ hasText: CARYS.displayName })
  await expect(mine.getByRole("link").first()).toBeVisible()
  // Parallel specs add roadmaps Carys leads, which may put hers past the first three.
  const showAll = mine.getByRole("button", { name: /^Show all \d+ roadmaps/ })
  if ((await showAll.count()) > 0) await showAll.click()

  await mine.getByRole("link", { name: "District Nursing" }).click()

  await expect(page).toHaveURL(/#\/cwm-aur\/roadmaps\/district-nursing$/)
  await expect(
    main.getByRole("heading", { level: 1, name: "District Nursing" }),
  ).toBeVisible()
})
