import type { Page } from "@playwright/test"

import { chooseFromAccountMenu } from "../fixtures/account-menu"
import { expectNoAxeViolations } from "../fixtures/axe"
import { addItem, backToTop } from "../fixtures/form-dialogs"
import { scrollsSideways } from "../fixtures/layout"
import { choosePublishedState } from "../fixtures/published-state"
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
import { CARYS, DAFYDD, IWAN, expect, test } from "./fixtures/test"

// API-mode Save to shared draft (`2A1`), co-lead conflict review (`2B3`/`2C3`) keeping
// note and date choice, post-save `2C2` `Publish now…` with `409` publication-conflict
// handling, standalone `"Publish roadmap"` `"Save to shared draft first…"` focus return,
// lost-answer replay withholding `Publish now…`, and axe + 375px Welsh reflow through the
// real API (STY-187 S1, S2, S5, S6). Copy and role visibility are held by the page tests.

function notPublished(page: Page) {
  return main(page).getByText("Not published", { exact: true })
}

test("saves to shared draft with optional note (never in PUT scratch), offers Save to shared draft first… on standalone Publish roadmap with focus return, publishes via Publish now… and handles 409 publication conflict (STY-187 S1, S6, D8–D10)", async ({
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
  await addItem(page, board, "Now")
  await editStatus(page, "Beta")

  // Standalone "Publish roadmap" with private edits held offers "Save to shared draft
  // first…", opening 2A1 without carrying publish intent; Cancel returns focus to trigger.
  await backToTop(page)
  const publishTrigger = main(page).getByRole("button", {
    name: "Publish roadmap",
  })
  await publishTrigger.click()
  const standaloneDialog = page.getByRole("alertdialog", {
    name: `Publish ${title}?`,
  })

  await standaloneDialog
    .getByRole("button", { name: "Save to shared draft first…" })
    .click()
  const saveDialog = page.getByRole("dialog", { name: "Save to shared draft?" })
  await expect(saveDialog).toBeVisible()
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
  await publishNow(
    page,
    carysPostSave,
    title,
    `Someone else changed what's published for ${title}. Nothing was published. The page has been refreshed.`,
  )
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

test("passes axe light/dark and 375px Welsh foot-bar reflow in viewport (STY-187 S5)", async ({
  page,
}) => {
  test.slow()
  const { suffix } = await addRoadmapAs(page, CARYS, "Welsh Draft")
  await addItem(page, `Triage ${suffix}`, "Now")

  // Light and dark axe on SaveDraftDialog (2A1).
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

  // Switch to Welsh (cy) at 375px phone viewport: fixed foot bar buttons stay whole in viewport.
  await page.getByRole("button", { name: "Language English" }).click()
  await page.getByRole("menuitemradio", { name: "Cymraeg" }).click()
  await page.setViewportSize({ width: 375, height: 812 })
  await expect(
    main(page).getByRole("button", { name: "Cadw i'r drafft a rennir" }),
  ).toBeInViewport({ ratio: 1 })
  await expect(
    main(page).getByRole("button", { name: "Gwaredu golygiadau preifat" }),
  ).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)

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
  ).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)
})

test("updates 3A header draft and publication status across publish, draft save, read-only view, unpublish, dark theme and Welsh 375px phone (STY-228 S2, S3)", async ({
  page,
  otherPage,
}) => {
  test.slow()
  const added = await addRoadmapAs(page, CARYS, "Status Header")
  const { title, suffix } = added
  const today = await shownToday(page)
  const upToDateText = `Published · ${today} · No unpublished draft changes.`
  const draftAheadNote = `You're viewing the shared draft. The public site shows the version published on ${today}.`
  const readOnlyChanges =
    /^(Add|Edit|Move|Remove|Undo|Publish|Unpublish|Make|Manage)\b/

  // 1. Unpublished (3A4) for both assigned lead and unassigned read-only Product Lead.
  await expect(notPublished(page)).toBeVisible()
  await openRoadmapAs(otherPage, DAFYDD, added)
  await expect(notPublished(otherPage)).toBeVisible()
  await expect(
    otherPage.getByRole("main").getByRole("button", { name: readOnlyChanges }),
  ).toHaveCount(0)

  // 2. Save & publish -> immediately transitions to 3A1 (published & up to date).
  await addItem(page, `Triage ${suffix}`, "Now")
  const firstNotice = await saveDraft(page)
  await publishNow(page, firstNotice, title)
  await expect(main(page).getByText(upToDateText)).toBeVisible()
  await expect(notPublished(page)).toHaveCount(0)
  await expectNoAxeViolations(page, "light")

  await reloadRoadmap(otherPage, title)
  await expect(main(otherPage).getByText(upToDateText)).toBeVisible()
  await expect(
    main(otherPage).getByRole("button", { name: readOnlyChanges }),
  ).toHaveCount(0)

  // 3. Edit and save to shared draft on a published roadmap -> immediately updates to 3A2.
  await editStatus(page, "Beta")
  const secondNotice = await saveDraft(page)
  await expect(
    main(page).getByText("Unpublished draft changes", { exact: true }),
  ).toBeVisible()
  await expect(main(page).getByText(draftAheadNote)).toBeVisible()
  await expectNoAxeViolations(page, "light")

  // Read-only unassigned Product Lead sees 3A3 with zero edit/publish clutter and zero axe violations.
  await reloadRoadmap(otherPage, title)
  await expect(
    main(otherPage).getByText("Unpublished draft changes", { exact: true }),
  ).toBeVisible()
  await expect(main(otherPage).getByText(draftAheadNote)).toBeVisible()
  await expect(
    main(otherPage).getByRole("button", { name: readOnlyChanges }),
  ).toHaveCount(0)
  await expectNoAxeViolations(otherPage, "light")

  // 4. Publish via 2C2 Publish now… -> immediately returns to 3A1.
  await publishNow(page, secondNotice, title)
  await expect(main(page).getByText(upToDateText)).toBeVisible()
  await expect(
    main(page).getByText("Unpublished draft changes", { exact: true }),
  ).toHaveCount(0)
  await expect(main(page).getByText(draftAheadNote)).toHaveCount(0)

  // 5. Save another draft edit -> check 3A2 in dark theme (3A6) and Welsh 375px phone (3A5).
  await editStatus(page, "Live")
  await saveDraft(page)
  await expect(
    main(page).getByText("Unpublished draft changes", { exact: true }),
  ).toBeVisible()
  await chooseFromAccountMenu(page, "Switch to dark theme")
  await expectNoAxeViolations(page, "dark")

  await page.getByRole("button", { name: "Language English" }).click()
  await page.getByRole("menuitemradio", { name: "Cymraeg" }).click()
  await page.setViewportSize({ width: 375, height: 812 })
  await backToTop(page)
  await expect(
    main(page).getByText("Newidiadau drafft heb eu cyhoeddi", { exact: true }),
  ).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)
  await expectNoAxeViolations(page, "dark")

  // 6. Return to desktop English and unpublish -> immediately returns to 3A4 Not published.
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.getByRole("button", { name: "Iaith Cymraeg" }).click()
  await page.getByRole("menuitemradio", { name: "English" }).click()
  await choosePublishedState(page, "Unpublish roadmap", "menu")
  await expect(notPublished(page)).toBeVisible()
  await expect(
    main(page).getByText("Unpublished draft changes", { exact: true }),
  ).toHaveCount(0)
  await expect(main(page).getByText(upToDateText)).toHaveCount(0)
})
