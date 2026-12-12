import { randomUUID } from "node:crypto"
import type { Page } from "@playwright/test"

import { expectNoAxeViolations } from "../fixtures/axe"
import { useLanguage, useTheme } from "../fixtures/look"
import {
  recordPersistence,
  snapshotPersistence,
} from "../fixtures/persistence-recorder"
import { redeemInvitation } from "./fixtures/redeem-invitation"
import { IWAN, expect, signInAs, test } from "./fixtures/test"

async function createLink(page: Page, email: string, welsh = false) {
  await page.goto("./#/cwm-aur/members")
  await signInAs(page, IWAN)
  if (welsh) {
    await useLanguage(page, "cy")
    await page.reload()
  }
  await page
    .getByRole("button", { name: /^(Invite a member|Gwahodd aelod)$/ })
    .click()
  const panel = page.getByRole("dialog")
  await panel.getByRole("textbox").fill(email)
  await panel
    .getByRole("button", {
      name: /^(Create invitation link|Creu dolen wahoddiad)$/,
    })
    .click()
  await expect(
    panel.getByRole("button", { name: /^(Copy link|Copïo'r ddolen)$/ }),
  ).toBeFocused()
  return panel
}

test("an Admin copies a private link and the new Product lead joins and reads the directory", async ({
  page,
  otherPage,
  context,
}) => {
  const persisted = await recordPersistence(page)
  const run = randomUUID().slice(0, 8)
  const email = `member-${run}@cwm-aur.example`
  const name = `New colleague ${run}`
  await context.grantPermissions(["clipboard-write", "clipboard-read"])
  const panel = await createLink(page, email)
  await expectNoAxeViolations(page, "light")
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
})

test("an Admin replaces a working link, with the Welsh sharing panel at 375px", async ({
  page,
}) => {
  const email = `reissue-${randomUUID().slice(0, 8)}@cwm-aur.example`
  await useTheme(page, "dark")
  const panel = await createLink(page, email, true)
  const first = await panel.getByRole("textbox").inputValue()
  await panel.getByRole("button", { name: "Wedi gorffen" }).click()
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
  await expectNoAxeViolations(page, "dark")
  expect(await panel.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    false,
  )
  await page.mouse.click(5, 5)
  await expect(panel).toBeVisible()
})
