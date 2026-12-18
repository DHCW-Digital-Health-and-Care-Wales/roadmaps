import { chooseFromAccountMenu } from "../fixtures/account-menu"
import { expectNoAxeViolations } from "../fixtures/axe"
import { addItem, openEditItemDialog } from "../fixtures/form-dialogs"
import { fieldOf, itemOf } from "../fixtures/item-locators"
import { scrollsSideways } from "../fixtures/layout"
import {
  editStatus,
  main,
  roadmapFact,
  sendChanges,
  typeTag,
} from "./fixtures/roadmap-journey"
import { addRoadmapAs, openRoadmapAs, reloadRoadmap } from "./fixtures/roadmaps"
import { accountTrigger, CARYS, expect, test } from "./fixtures/test"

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
  await chooseFromAccountMenu(tabB, "Switch to dark theme")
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

test("lets synced private edits close and sign out cleanly, warns only while unsynced, and passes axe and 375px Welsh (STY-198 S1, S4)", async ({
  page,
}) => {
  test.slow()
  const added = await addRoadmapAs(page, CARYS, "Leave Warning")

  // Synced private edits do not trigger a real browser beforeunload dialog on tab close.
  const syncedTab = await page.context().newPage()
  await syncedTab.goto(`./#/cwm-aur/roadmaps/${added.slug}`)
  await editStatus(syncedTab, "Beta")
  await expect(
    main(syncedTab).getByText(/Saved privately · \d{2}:\d{2}/),
  ).toBeVisible()
  const syncedDialogs: string[] = []
  syncedTab.on("dialog", (dialog) => {
    syncedDialogs.push(dialog.type())
    void dialog.dismiss()
  })
  const syncedClosed = syncedTab.waitForEvent("close")
  await syncedTab.close({ runBeforeUnload: true })
  await syncedClosed
  expect(syncedDialogs).toEqual([])
  expect(syncedTab.isClosed()).toBe(true)

  // Sign out proceeds without a discard warning when all private edits are synced.
  await reloadRoadmap(page, added.title)
  await expect(roadmapFact(page, "Status: Beta")).toBeVisible()
  await expect(
    main(page).getByText(/Saved privately · \d{2}:\d{2}/),
  ).toBeVisible()
  await accountTrigger(page).click()
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click()
  await expect(page.getByRole("alertdialog")).toHaveCount(0)
  await expect(page).toHaveURL(/#\/sign-in/)

  // Signing back in hydrates the saved private edits intact (zero DELETE on sign-out).
  await openRoadmapAs(page, CARYS, added)
  await expect(roadmapFact(page, "Status: Beta")).toBeVisible()
  await expect(
    main(page).getByText(/Saved privately · \d{2}:\d{2}/),
  ).toBeVisible()

  // Block scratch PUT so the next edit stays unsynced in this tab.
  await page.route("**/roadmaps/*/scratch", async (route) => {
    if (route.request().method() === "PUT") {
      await route.abort("failed")
      return
    }
    await route.continue()
  })

  await editStatus(page, "Live")
  await expect(main(page).getByRole("alert")).toContainText(
    "Couldn't sync your private edits",
  )

  // Real browser beforeunload warning fires while an unsynced edit remains.
  const unsyncedDialogs: string[] = []
  page.on("dialog", (dialog) => {
    unsyncedDialogs.push(dialog.type())
    void dialog.dismiss()
  })
  await page.close({ runBeforeUnload: true })
  await expect.poll(() => unsyncedDialogs).toEqual(["beforeunload"])
  expect(page.isClosed()).toBe(false)

  // Sign out warns about the unsynced roadmap, with clean axe and 375px Welsh reflow.
  await accountTrigger(page).click()
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click()
  const dialog = page.getByRole("alertdialog", {
    name: "Discard unsynced edits and sign out?",
  })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText(
    "1 roadmap has unsynced edits in this tab that signing out will discard, and this can't be undone. Edits saved privately stay safe on your account.",
  )
  await expect(dialog.getByRole("link", { name: added.title })).toBeVisible()
  expect(await page.locator("body").textContent()).not.toMatch(/\bscratch\b/i)

  await expectNoAxeViolations(page, "light")
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole("button", { name: "Language English" }).click()
  await page.getByRole("menuitemradio", { name: "Cymraeg" }).click()
  await page.setViewportSize({ width: 375, height: 812 })
  await page
    .getByRole("banner")
    .getByRole("button", { name: /^Cyfrif/ })
    .click()
  await page.getByRole("menuitem", { name: "Allgofnodi", exact: true }).click()

  const welshDialog = page.getByRole("alertdialog", {
    name: "Taflu golygiadau heb eu cysoni ac allgofnodi?",
  })
  await expect(welshDialog).toBeVisible()
  await expect(
    welshDialog.getByRole("button", {
      name: "Taflu golygiadau ac allgofnodi",
    }),
  ).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)

  await welshDialog
    .getByRole("button", {
      name: "Taflu golygiadau ac allgofnodi",
    })
    .click()
  await expect(page).toHaveURL(/#\/sign-in/)
})
