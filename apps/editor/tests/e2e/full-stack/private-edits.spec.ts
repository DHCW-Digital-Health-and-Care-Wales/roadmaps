import type { Locator, Page } from "@playwright/test"

import { expectNoAxeViolations } from "../fixtures/axe"
import {
  addItem,
  openEditItemDialog,
  openEditRoadmapDialog,
} from "../fixtures/form-dialogs"
import { fieldOf, itemOf } from "../fixtures/item-locators"
import { scrollsSideways } from "../fixtures/layout"
import { main, roadmapFact, sendChanges } from "./fixtures/roadmap-journey"
import { addRoadmapAs, reloadRoadmap } from "./fixtures/roadmaps"
import { CARYS, expect, test } from "./fixtures/test"

/** Types `tag` into the item dialog's open Tags field, and adds it. */
async function typeTag(dialog: Locator, tag: string): Promise<void> {
  const field = dialog
    .getByRole("group", { name: "Tags" })
    .getByRole("textbox", { name: "Add a tag" })
  await field.fill(tag)
  await field.press("Enter")
  await expect(field).toHaveValue("")
}

async function editStatus(page: Page, status: string): Promise<void> {
  const about = await openEditRoadmapDialog(page)
  await about.getByRole("textbox", { name: "Status" }).fill(status)
  await about.getByRole("button", { name: "Done" }).click()
  await expect(about).toBeHidden()
}

test("syncs private edits live, hydrates dormant edits and private tags across reload with zero POST /tags, and deletes server scratch on Discard (STY-186 S1, S2, S4)", async ({
  page,
}) => {
  test.slow()
  const { title, suffix } = await addRoadmapAs(page, CARYS, "Private Sync")
  const initialItem = `Ward handovers ${suffix}`
  const editedTitle = `Digital handovers ${suffix}`
  const privateTag = `Private tag ${suffix}`

  // Seed one saved item on the roadmap first.
  await addItem(page, initialItem, "Now")
  await sendChanges(page, "Save changes", "Changes saved")

  // Watch network: live private sync must never call POST /tags before Save (D2, D9).
  const tagPosts: string[] = []
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/tags")) {
      tagPosts.push(request.url())
    }
  })

  // Edit the roadmap Status, edit the item with a private tag, then remove the item
  // (leaving a dormant edit + private tag beneath the removal).
  await editStatus(page, "Beta")
  const editDialog = await openEditItemDialog(page, initialItem)
  await editDialog.getByRole("textbox", { name: "Title" }).fill(editedTitle)
  await editDialog.getByRole("button", { name: "Add tags" }).click()
  await typeTag(editDialog, privateTag)
  await editDialog.getByRole("button", { name: "Done" }).click()
  await expect(editDialog).toBeHidden()

  await main(page)
    .getByRole("button", { name: `Remove ${editedTitle}`, exact: true })
    .click()
  const removal = page.getByRole("dialog", {
    name: `Remove “${editedTitle}”?`,
  })
  await removal.getByRole("button", { name: "Remove", exact: true }).click()
  await expect(removal).toBeHidden()

  // Quiet 1A1 sync confirmation; zero POST /tags; never exposes "scratch".
  await expect(
    main(page).getByText(/Saved privately · \d{2}:\d{2}/),
  ).toBeVisible()
  expect(tagPosts).toEqual([])
  expect(await page.locator("body").textContent()).not.toMatch(/\bscratch\b/i)

  // Reload the page: private edits hydrate quietly with zero welcome-back banner.
  await reloadRoadmap(page, title)
  await expect(roadmapFact(page, "Status: Beta")).toBeVisible()
  await expect(
    main(page).getByText(/Saved privately · \d{2}:\d{2}/),
  ).toBeVisible()
  await expect(main(page).getByRole("alert")).toHaveCount(0)

  // Undo removal restores the dormant title edit AND private tag intact after reload.
  await main(page)
    .getByRole("button", { name: `Undo removal ${editedTitle}`, exact: true })
    .click()
  const restored = itemOf(page, editedTitle)
  await expect(restored).toBeVisible()
  await expect(fieldOf(restored, "Tags")).toHaveText(privateTag)
  await expect(
    main(page).getByText(/Saved privately · \d{2}:\d{2}/),
  ).toBeVisible()
  expect(tagPosts).toEqual([])

  // Confirmed 1A5 Discard deletes the server scratch so reload shows the clean saved roadmap.
  await main(page)
    .getByRole("button", { name: "Discard private edits" })
    .click()
  const discardDialog = page.getByRole("alertdialog", {
    name: "Discard your private edits?",
  })
  await discardDialog
    .getByRole("button", { name: "Discard private edits" })
    .click()
  await expect(discardDialog).toBeHidden()
  await expect(main(page).getByText(/private edit/)).toHaveCount(0)

  await reloadRoadmap(page, title)
  await expect(main(page).getByText(/private edit/)).toHaveCount(0)
  await expect(
    main(page).getByRole("heading", { level: 3, name: initialItem }),
  ).toBeVisible()
  await expect(main(page).getByText("Status: Beta")).toHaveCount(0)
})

test("stale second-tab 409 enters 1A3 inline hold, passes axe light/dark and 375px Welsh, and recovers via Load latest (STY-186 S3, S6)", async ({
  page,
}) => {
  test.slow()
  const { title, slug } = await addRoadmapAs(page, CARYS, "Second Tab")

  // Open the same roadmap in a second tab sharing Carys's real session before any edit.
  const tabB = await page.context().newPage()
  await tabB.setViewportSize({ width: 1280, height: 900 })
  await tabB.goto(`./#/cwm-aur/roadmaps/${slug}`)
  await expect(
    main(tabB).getByRole("heading", { level: 1, name: title }),
  ).toBeVisible()
  await expect(
    main(tabB).getByRole("button", { name: "Add an item" }).first(),
  ).not.toHaveAttribute("aria-disabled", "true")

  // Tab A writes and syncs Status: Alpha (version V1).
  await editStatus(page, "Alpha")
  await expect(
    main(page).getByText(/Saved privately · \d{2}:\d{2}/),
  ).toBeVisible()

  // Tab B (stale expectedVersion: null) edits Status: Beta -> 409 -> 1A3 inline warning.
  await editStatus(tabB, "Beta")
  const conflictAlert = main(tabB).getByRole("alert")
  await expect(conflictAlert).toContainText(
    "You changed your private edits in another tab",
  )
  await expect(conflictAlert).toContainText(
    "1 unsynced edit in this tab will be replaced",
  )
  await expect(
    main(tabB).getByRole("button", { name: "Add an item" }).first(),
  ).toHaveAttribute("aria-disabled", "true")
  await expect(
    main(tabB).getByRole("button", { name: "Discard private edits" }),
  ).toHaveAttribute("aria-disabled", "true")
  await expect(
    main(tabB).getByRole("button", { name: "Save changes" }),
  ).toHaveAttribute("aria-disabled", "true")

  // Accessibility in light and dark themes.
  await expectNoAxeViolations(tabB, "light")
  await tabB.getByRole("button", { name: /Account, Carys Lewis/ }).click()
  await tabB.getByRole("menuitem", { name: "Switch to dark theme" }).click()
  await expectNoAxeViolations(tabB, "dark")

  // Welsh locale at 375px phone viewport with zero horizontal scroll.
  await tabB.getByRole("button", { name: "Language English" }).click()
  await tabB.getByRole("menuitemradio", { name: "Cymraeg" }).click()
  await tabB.setViewportSize({ width: 375, height: 812 })
  await expect(
    conflictAlert.getByRole("button", { name: "Llwytho'r diweddaraf" }),
  ).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(tabB)).toBe(false)

  // Load latest adopts Tab A's private edits and releases editing holds.
  await conflictAlert
    .getByRole("button", { name: "Llwytho'r diweddaraf" })
    .click()
  await expect(main(tabB).getByRole("alert")).toHaveCount(0)
  await expect(main(tabB).getByText("Statws: Alpha")).toBeVisible()
  await expect(
    main(tabB).getByRole("button", { name: "Ychwanegu eitem" }).first(),
  ).not.toHaveAttribute("aria-disabled", "true")

  await tabB.close()
})
