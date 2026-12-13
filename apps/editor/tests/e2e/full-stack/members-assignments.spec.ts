import { randomUUID } from "node:crypto"
import type { Page } from "@playwright/test"

import { addItem } from "../fixtures/form-dialogs"
import { redeemInvitation } from "./fixtures/redeem-invitation"
import { main, sendChanges } from "./fixtures/roadmap-journey"
import { addRoadmapAs, reloadRoadmap } from "./fixtures/roadmaps"
import { IWAN, expect, test } from "./fixtures/test"

// STY-169 D12: an Admin assigns and unassigns roadmaps from `Manage member`, round
// tripping through the real API, in Cwm Aur, for a colleague each test invites and a
// roadmap each test adds. Cwm Aur's roadmaps grow as parallel specs add theirs, so the
// checklist is found by its roadmap's name, whether it filters or not.

/** Invites `email` as `role` from the signed-in Admin's Members page; the link's text. */
async function invite(
  page: Page,
  email: string,
  role?: "Viewer",
): Promise<string> {
  await page.goto("./#/cwm-aur/members")
  await page.getByRole("button", { name: "Invite a member" }).click()
  const panel = page.getByRole("dialog")
  await panel.getByRole("textbox").fill(email)
  if (role)
    await panel.getByRole("radio", { name: new RegExp(`^${role}`) }).check()
  await panel.getByRole("button", { name: "Create invitation link" }).click()
  await expect(panel.getByRole("button", { name: "Copy link" })).toBeFocused()
  const link = await panel.getByRole("textbox").inputValue()
  await panel.getByRole("button", { name: "Done" }).click()
  return link
}

/** A colleague new to this attempt, as `invite` and `redeemInvitation` take them. */
function colleague() {
  const run = randomUUID().slice(0, 8)
  return {
    email: `assigned-${run}@cwm-aur.example`,
    name: `Assigned colleague ${run}`,
  }
}

/** Reloads the Admin's directory (headless Chromium fires no focus event to read it). */
async function directoryRow(page: Page, name: string) {
  await page.reload()
  const directory = page.getByRole("main")
  return {
    directory,
    row: directory.getByRole("row").filter({ hasText: name }),
    manage: directory.getByRole("button", { name: "Manage " + name }),
  }
}

test("an Admin assigns a new Product lead a roadmap they then edit, and unassigns them, leaving it view only (S2)", async ({
  page,
  otherPage,
}) => {
  // An Admin leads none of the roadmaps they add.
  const added = await addRoadmapAs(page, IWAN, "Ward Rota")
  const { email, name } = colleague()
  const link = await invite(page, email)
  await redeemInvitation(otherPage, link, email, name)
  await otherPage.keyboard.press("Escape")

  await page.bringToFront()
  const { directory, row, manage } = await directoryRow(page, name)
  await expect(row).toContainText("Not leading any roadmaps yet")
  await manage.click()
  const managing = page.getByRole("dialog", { name })
  await managing.getByRole("checkbox", { name: added.title }).check()
  await managing.getByRole("button", { name: "Save changes" }).click()
  await expect(directory.getByRole("status")).toHaveText(
    `Saved ${name}'s roadmap assignments.`,
  )
  await expect(manage).toBeFocused()
  await expect(row).toContainText(added.title)

  const item = `Night cover ${added.suffix}`
  await otherPage.goto(`./#/cwm-aur/roadmaps/${added.slug}`)
  await expect(
    main(otherPage).getByRole("heading", { level: 1, name: added.title }),
  ).toBeVisible()
  await addItem(otherPage, item, "Now")
  await sendChanges(otherPage, "Save changes", "Changes saved")

  await page.bringToFront()
  await manage.click()
  await managing.getByRole("checkbox", { name: added.title }).uncheck()
  await managing.getByRole("button", { name: "Save changes" }).click()
  const question = page.getByRole("alertdialog", {
    name: `Unassign ${name} from ${added.title}?`,
  })
  await expect(question).toContainText(
    `${added.title} will have no assigned product leads — only admins will be able to edit it until a lead is assigned.`,
  )
  await question.getByRole("button", { name: "Unassign and save" }).click()
  await expect(directory.getByRole("status")).toHaveText(
    `Saved ${name}'s roadmap assignments.`,
  )
  await expect(row).toContainText("Not leading any roadmaps yet")

  await reloadRoadmap(otherPage, added.title)
  await expect(
    main(otherPage).getByRole("heading", { name: item }),
  ).toBeVisible()
  await expect(
    main(otherPage).getByText(
      "View only — no product leads are assigned yet. Ask an admin to assign a lead.",
    ),
  ).toBeVisible()
  await expect(
    main(otherPage).getByRole("button", { name: "Add an item" }),
  ).toHaveCount(0)
})

test("an Admin makes a Viewer a Product lead with a roadmap in one save, then a Viewer again, which ends the assignment (S3)", async ({
  page,
  otherPage,
}) => {
  const added = await addRoadmapAs(page, IWAN, "Hearing Clinic")
  const { email, name } = colleague()
  const link = await invite(page, email, "Viewer")
  await redeemInvitation(otherPage, link, email, name)

  await page.bringToFront()
  const { directory, row, manage } = await directoryRow(page, name)
  await expect(row).toContainText("Viewer")
  await manage.click()
  const managing = page.getByRole("dialog", { name })
  await expect(
    managing.getByText(
      `Viewers have read-only access to all roadmaps. Change ${name}'s role to Product lead to assign specific roadmaps.`,
    ),
  ).toBeVisible()
  await managing.getByRole("radio", { name: /^Product lead/ }).check()
  await managing.getByRole("checkbox", { name: added.title }).check()
  await managing.getByRole("button", { name: "Save changes" }).click()
  await expect(directory.getByRole("status")).toHaveText(
    `${name} is now Product lead, and their roadmap assignments are saved.`,
  )
  await expect(row).toContainText("Product lead")
  await expect(row).toContainText(added.title)

  await manage.click()
  await managing.getByRole("radio", { name: /^Viewer/ }).check()
  await expect(managing).toContainText(
    `${name}'s 1 active roadmap assignment will be removed straight away.`,
  )
  await managing.getByRole("button", { name: "Save changes" }).click()
  await expect(directory.getByRole("status")).toHaveText(
    `${name} is now Viewer.`,
  )
  await expect(row).toContainText("Viewer")
  await expect(row).not.toContainText(added.title)
})
