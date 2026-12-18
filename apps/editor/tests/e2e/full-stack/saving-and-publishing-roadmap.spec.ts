import type { Page } from "@playwright/test"

import { chooseFromAccountMenu } from "../fixtures/account-menu"
import { expectNoAxeViolations } from "../fixtures/axe"
import { addItem, backToTop, openAddItemDialog } from "../fixtures/form-dialogs"
import { scrollsSideways } from "../fixtures/layout"
import {
  editStatus,
  main,
  move,
  publishNow,
  quickAdd,
  roadmapFact,
  saveDraft,
  shownToday,
  titlesUnder,
} from "./fixtures/roadmap-journey"
import { addRoadmapAs, openRoadmapAs, reloadRoadmap } from "./fixtures/roadmaps"
import { CARYS, HUW, IWAN, expect, signInAs, test } from "./fixtures/test"

// API-mode Save to shared draft (`2A1`), co-lead conflict review (`2B3`/`2C3`) keeping
// note and date choice, post-save `2C2` `Publish now…` with `409` publication-conflict
// handling, standalone `"Publish roadmap"` with private-edits warning and focus return,
// lost-answer replay withholding `Publish now…`, non-publisher hiding and Welsh/axe
// checks through the real API (STY-187 S1, S2, S5, S6).

function notPublished(page: Page) {
  return main(page).getByText("Not published", { exact: true })
}

test("saves to shared draft with optional note (never in PUT scratch), warns on standalone Publish roadmap with focus return, publishes via Publish now… and handles 409 publication conflict (STY-187 S1, S6, D8–D10)", async ({
  page,
  otherPage,
}) => {
  test.slow()
  const added = await addRoadmapAs(page, CARYS, "Bed Board")
  const { title, suffix } = added
  const board = `Ward board ${suffix}`
  const secretNote = `Board review note ${suffix}`

  const scratchPutBodies: string[] = []
  page.on("request", (request) => {
    if (request.method() === "PUT" && request.url().endsWith("/scratch")) {
      scratchPutBodies.push(request.postData() ?? "")
    }
  })

  await expect(notPublished(page)).toBeVisible()
  // D5: ItemDialog add-item note names the shared draft.
  const addDialog = await openAddItemDialog(page)
  await expect(addDialog).toContainText(
    "It stays private until you save to the shared draft.",
  )
  await addDialog.getByRole("textbox", { name: "Title" }).fill(board)
  await addDialog
    .getByRole("combobox", { name: "Horizon or section" })
    .selectOption({ label: "Now" })
  await addDialog.getByRole("button", { name: "Add item", exact: true }).click()
  await expect(addDialog).toBeHidden()
  await editStatus(page, "Beta")

  // Standalone "Publish roadmap" with private edits held warns that private edits stay
  // private, offers "Save to shared draft first…", and Cancel returns focus to the trigger.
  await backToTop(page)
  const publishTrigger = main(page).getByRole("button", {
    name: "Publish roadmap",
  })
  await publishTrigger.click()
  const standaloneDialog = page.getByRole("alertdialog", {
    name: `Publish ${title}?`,
  })
  await expect(standaloneDialog).toContainText(
    "Your 2 private edits stay private and won't be included in this publication.",
  )
  await expect(standaloneDialog).toContainText(
    "This publishes the shared draft at this saved version, including any changes co-leads merged or saved to it.",
  )
  await expect(
    standaloneDialog.getByRole("checkbox", { name: "Mark as updated today" }),
  ).toHaveCount(0)

  await standaloneDialog
    .getByRole("button", { name: "Save to shared draft first…" })
    .click()
  const saveDialog = page.getByRole("dialog", { name: "Save to shared draft?" })
  await expect(saveDialog).toBeVisible()
  await expect(saveDialog).toContainText(
    "Everyone in Cwm Aur Health Board, including Viewers, can read this note.",
  )
  await saveDialog.getByRole("button", { name: "Cancel" }).click()
  await expect(saveDialog).toBeHidden()
  await expect(publishTrigger).toBeFocused()

  // Save to shared draft with note + Mark as updated today, then publish via 2C2 Publish now…
  const firstNotice = await saveDraft(page, {
    markUpdated: true,
    note: secretNote,
  })
  for (const body of scratchPutBodies) {
    expect(body).not.toContain(secretNote)
  }
  await publishNow(page, firstNotice, title)

  await reloadRoadmap(page, title)
  await expect(notPublished(page)).toHaveCount(0)
  const today = await shownToday(page)
  for (const fact of ["Status: Beta", `Updated ${today}`]) {
    await expect(roadmapFact(page, fact)).toHaveText(fact)
  }
  await expect(titlesUnder(page, "Now")).toHaveText([board])

  // Pinned Publish now… conflict guard (409 roadmap.publication_conflict):
  // Carys saves a draft on the published roadmap (pinning expectedPublishedSnapshotId = SNAP_1),
  // while co-lead Iwan saves and publishes SNAP_3 first.
  await openRoadmapAs(otherPage, IWAN, added)
  await editStatus(page, "Live")
  const carysPostSave = await saveDraft(page, { note: "Carys draft update" })

  // Co-lead Iwan makes a non-overlapping edit (merges cleanly into the shared draft, S2)
  // and publishes SNAP_3 first.
  await addItem(otherPage, `Discharge summary ${suffix}`, "Next")
  const iwanPostSave = await saveDraft(otherPage, {
    note: "Iwan draft and publish",
  })
  await publishNow(otherPage, iwanPostSave, title)

  // Carys clicks Publish now… -> 409 roadmap.publication_conflict -> refreshes page + info notice.
  await carysPostSave.getByRole("button", { name: "Publish now…" }).click()
  const conflictPublishDialog = page.getByRole("alertdialog", {
    name: `Publish ${title}?`,
  })
  await conflictPublishDialog
    .getByRole("button", { name: "Publish roadmap" })
    .click()
  await expect(conflictPublishDialog).toBeHidden()
  await expect(
    main(page)
      .getByRole("status")
      .filter({
        hasText: `Someone else changed what's published for ${title}. Nothing was published. The page has been refreshed.`,
      }),
  ).toBeVisible()
})

test("co-lead conflict review (2B3 -> 2C3 -> 2A1) frames in shared-draft terms and preserves note and Mark as updated today (STY-187 S2, D10)", async ({
  page,
  otherPage,
}) => {
  test.slow()
  const added = await addRoadmapAs(page, CARYS, "Bed Board")
  const { title, suffix } = added
  const [admissions, transfers, discharges] = [
    "Admissions",
    "Transfers",
    "Discharges",
  ].map((name) => `${name} ${suffix}`) as [string, string, string]
  await addItem(page, admissions, "Now")
  await quickAdd(page, "Now", [transfers, discharges])
  await saveDraft(page)

  // The Admin, a co-lead, opens it as saved, then saves and publishes Status and order.
  await openRoadmapAs(otherPage, IWAN, added)
  await expect(titlesUnder(otherPage, "Now")).toHaveText([
    admissions,
    transfers,
    discharges,
  ])
  await editStatus(otherPage, "Live")
  await move(otherPage, discharges, "To the top")
  const iwanNotice = await saveDraft(otherPage)
  await publishNow(otherPage, iwanNotice, title)

  // The Product Lead, on the stale page, changes both too, enters a note and ticks
  // Mark as updated today, and hits 409 roadmap.conflict.
  await editStatus(page, "Beta")
  await move(page, transfers, "To the top")
  await main(page).getByRole("button", { name: "Save to shared draft" }).click()
  const draftDialog = page.getByRole("dialog", {
    name: "Save to shared draft?",
  })
  const preservedNote = `Reconciled transfer order ${suffix}`
  await draftDialog
    .getByRole("textbox", { name: "Note for version history (optional)" })
    .fill(preservedNote)
  await draftDialog
    .getByRole("checkbox", { name: "Mark as updated today" })
    .click()
  await draftDialog
    .getByRole("button", { name: "Save to shared draft" })
    .click()
  await expect(draftDialog).toBeHidden()

  const refusal = main(page)
    .getByRole("alert")
    .filter({ hasText: "Someone else saved changes to the shared draft" })
  await expect(refusal).toBeFocused()
  await expect(refusal).toContainText("Nothing was saved to the shared draft.")
  await expect(
    main(page).getByRole("button", { name: "Save to shared draft" }),
  ).toHaveAttribute("aria-disabled", "true")

  await refusal.getByRole("button", { name: "Review the changes" }).click()
  const review = page.getByRole("dialog", {
    name: "Someone else saved changes to the shared draft",
  })
  await expect(review.getByRole("button").first()).toBeFocused()
  await expect(review.getByRole("listitem").first()).toContainText(
    /Status.*Your private edit.*Beta.*Shared draft.*Live/,
  )

  await review
    .getByRole("button", { name: "Use theirs Product details: Status" })
    .click()
  await review.getByRole("button", { name: "Keep mine Now: Order" }).click()
  await expect(review).toContainText(
    "Every change is decided. Save to the shared draft when you're ready.",
  )
  // Save to shared draft from 2C3 always reopens 2A1 pre-filled with preserved note & tick!
  await review.getByRole("button", { name: "Save to shared draft" }).click()
  await expect(review).toBeHidden()

  const reopened = page.getByRole("dialog", { name: "Save to shared draft?" })
  await expect(
    reopened.getByRole("textbox", {
      name: "Note for version history (optional)",
    }),
  ).toHaveValue(preservedNote)
  await expect(
    reopened.getByRole("checkbox", { name: "Mark as updated today" }),
  ).toBeChecked()
  await reopened.getByRole("button", { name: "Save to shared draft" }).click()
  await expect(reopened).toBeHidden()

  const postSave = main(page)
    .getByRole("status")
    .filter({ hasText: "Saved to shared draft" })
  await expect(postSave).toBeFocused()
  await publishNow(page, postSave, title)

  // Theirs for Status, mine for order, published and updated today.
  const today = await shownToday(page)
  for (const each of [page, otherPage]) {
    await reloadRoadmap(each, title)
    await expect(notPublished(each)).toHaveCount(0)
    await expect(roadmapFact(each, "Status: Live")).toHaveText("Status: Live")
    await expect(roadmapFact(each, `Updated ${today}`)).toHaveText(
      `Updated ${today}`,
    )
    await expect(titlesUnder(each, "Now")).toHaveText([
      transfers,
      admissions,
      discharges,
    ])
  }
})

test("lost-answer save replays once under its Idempotency-Key and withholds Publish now… on replay (STY-187 D9, D11)", async ({
  page,
}) => {
  const { title, suffix } = await addRoadmapAs(page, CARYS, "Bed Board")
  const board = `Ward board ${suffix}`
  await addItem(page, board, "Now")

  const keys: (string | null)[] = []
  let kept: number | undefined
  await page.route("**/api/v1/tenants/*/roadmaps/*/save", async (route) => {
    keys.push(await route.request().headerValue("idempotency-key"))
    if (keys.length > 1) return route.continue()
    kept = (await route.fetch()).status()
    return route.abort("connectionreset")
  })

  const postSave = await saveDraft(page)

  expect(kept).toBe(200)
  expect(keys).toHaveLength(2)
  expect(keys[1]).toBe(keys[0])
  // Replayed save never offers pinned Publish now… (D9).
  await expect(
    postSave.getByRole("button", { name: "Publish now…" }),
  ).toHaveCount(0)

  await reloadRoadmap(page, title)
  await expect(titlesUnder(page, "Now")).toHaveText([board])
})

test("passes axe light/dark, 375px Welsh reflow with zero scratch wording, and hides Publish controls for Viewer (STY-187 S5, S6)", async ({
  page,
  otherPage,
}) => {
  test.slow()
  const { suffix } = await addRoadmapAs(page, CARYS, "Welsh Draft")
  await addItem(page, `Triage ${suffix}`, "Now")

  // Light and dark axe on SaveDraftDialog (2A1) and post-save 2C2.
  await main(page).getByRole("button", { name: "Save to shared draft" }).click()
  const dialog = page.getByRole("dialog", { name: "Save to shared draft?" })
  await expect(dialog).toBeVisible()
  await expectNoAxeViolations(page, "light")
  await dialog.getByRole("button", { name: "Cancel" }).click()

  await chooseFromAccountMenu(page, "Switch to dark theme")
  await main(page).getByRole("button", { name: "Save to shared draft" }).click()
  await expect(dialog).toBeVisible()
  await expectNoAxeViolations(page, "dark")
  await dialog.getByRole("button", { name: "Cancel" }).click()

  // Switch to Welsh (cy) at 375px phone viewport and verify zero horizontal overflow & zero "scratch".
  await page.getByRole("button", { name: "Language English" }).click()
  await page.getByRole("menuitemradio", { name: "Cymraeg" }).click()
  await page.setViewportSize({ width: 375, height: 812 })
  await expect(
    main(page).getByRole("button", { name: "Cadw i'r drafft a rennir" }),
  ).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
  expect(await page.locator("body").textContent()).not.toMatch(/\bscratch\b/i)

  await main(page)
    .getByRole("button", { name: "Cadw i'r drafft a rennir" })
    .click()
  const cyDialog = page.getByRole("dialog", {
    name: "Cadw i'r drafft a rennir?",
  })
  await expect(cyDialog).toBeVisible()
  await cyDialog
    .getByRole("button", { name: "Cadw i'r drafft a rennir" })
    .click()
  await expect(cyDialog).toBeHidden()
  const cyNotice = main(page)
    .getByRole("status")
    .filter({ hasText: "Wedi'i gadw i'r drafft a rennir" })
  await expect(
    cyNotice.getByRole("button", { name: "Cyhoeddi nawr…" }),
  ).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
  expect(await page.locator("body").textContent()).not.toMatch(/\bscratch\b/i)

  // Non-publisher (Viewer in DHCW on unpublished National Data Resource) sees neither
  // "Publish roadmap" nor "Publish now…".
  await otherPage.goto("./#/dhcw/roadmaps/national-data-resource")
  await signInAs(otherPage, HUW)
  await expect(
    main(otherPage).getByRole("heading", {
      level: 1,
      name: "National Data Resource",
    }),
  ).toBeVisible()
  await expect(
    main(otherPage).getByRole("button", { name: /^Publish/ }),
  ).toHaveCount(0)
})
