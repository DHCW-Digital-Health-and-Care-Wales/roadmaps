import type { Page } from "@playwright/test"

import { chooseFromAccountMenu } from "../fixtures/account-menu"
import { expectNoAxeViolations } from "../fixtures/axe"
import { addItem, backToTop } from "../fixtures/form-dialogs"
import { scrollsSideways } from "../fixtures/layout"
import {
  editStatus,
  main,
  move,
  publishNow,
  quickAdd,
  roadmapFact,
  saveAndPublish,
  saveDraft,
  shownToday,
  titlesUnder,
} from "./fixtures/roadmap-journey"
import { addRoadmapAs, openRoadmapAs, reloadRoadmap } from "./fixtures/roadmaps"
import { CARYS, DAFYDD, IWAN, expect, test } from "./fixtures/test"

// API-mode Save to shared draft (`2A1`), atomic Save and publish (`2A2`/`2B1`/`2B4`),
// co-lead conflict review (`2B3`/`2C3`) keeping note and date choice, post-save `2C2`
// `Publish now…` with `409` publication-conflict handling, standalone `"Publish roadmap"`
// `"Save and publish instead…"` focus return, lost-answer replays, real-API `3A` header
// status updates and axe + 375px Welsh reflow through the real API (STY-187, STY-228,
// STY-217). Copy, unpublish transitions and full role matrices are held by page tests.

function notPublished(page: Page) {
  return main(page).getByText("Not published", { exact: true })
}

function draftAhead(page: Page) {
  return main(page).getByText("Unpublished draft changes", { exact: true })
}

function draftAheadNote(today: string) {
  return `You're viewing the shared draft. The public site shows the version published on ${today}.`
}

test("saves to shared draft with optional note (never in PUT scratch), offers Save and publish instead… on standalone Publish roadmap with focus return, publishes via Publish now… and handles 409 publication conflict (STY-187 S1, S6, D8–D10; STY-217 D2)", async ({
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

  // Standalone "Publish roadmap" with private edits held offers "Save and publish
  // instead…", opening 2A2 directly without Back; Cancel returns focus to trigger.
  await backToTop(page)
  const publishTrigger = main(page).getByRole("button", {
    name: "Publish roadmap",
  })
  await publishTrigger.click()
  const standaloneDialog = page.getByRole("alertdialog", {
    name: `Publish ${title}?`,
  })

  await standaloneDialog
    .getByRole("button", { name: "Save and publish instead…" })
    .click()
  const publishStepDialog = page.getByRole("dialog", {
    name: `Save and publish ${title}?`,
  })
  await expect(publishStepDialog).toBeVisible()
  await expect(
    publishStepDialog.getByRole("button", { name: "Back" }),
  ).toHaveCount(0)
  await publishStepDialog.getByRole("button", { name: "Cancel" }).click()
  await expect(publishStepDialog).toBeHidden()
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

  const today = await shownToday(page)
  const upToDateText = `Published · ${today} · No unpublished draft changes.`
  await expect(main(page).getByText(upToDateText)).toBeVisible()

  await reloadRoadmap(page, title)
  await expect(notPublished(page)).toHaveCount(0)
  await expect(main(page).getByText(upToDateText)).toBeVisible()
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
  await expect(draftAhead(page)).toBeVisible()
  await expect(main(page).getByText(draftAheadNote(today))).toBeVisible()

  // Co-lead Iwan makes a non-overlapping edit (merges cleanly into the shared draft, S2)
  // and publishes SNAP_3 first.
  await addItem(otherPage, `Discharge summary ${suffix}`, "Next")
  const iwanPostSave = await saveDraft(otherPage, {
    note: "Iwan draft and publish",
  })
  await expect(draftAhead(otherPage)).toBeVisible()
  await publishNow(otherPage, iwanPostSave, title)
  await expect(main(otherPage).getByText(upToDateText)).toBeVisible()
  await expect(draftAhead(otherPage)).toHaveCount(0)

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

test("saves and publishes atomically from 2A1 -> 2A2, 2B1 SplitButton and NotPublishedNotice hand-off, handles co-lead 409 conflict and lost-answer replay (STY-217 S1, D2)", async ({
  page,
  otherPage,
}) => {
  test.slow()
  const added = await addRoadmapAs(page, CARYS, "Atomic Flow")
  const { title, suffix } = added
  const firstItem = `First publish ${suffix}`
  const coLeadItem = `Co-lead draft ${suffix}`
  const splitItem = `Split shortcut ${suffix}`

  // 1. First publication directly via NotPublishedNotice -> "Save and publish instead…" -> 2A2.
  await addItem(page, firstItem, "Now")
  await backToTop(page)
  await main(page).getByRole("button", { name: "Publish roadmap" }).click()
  const standalone = page.getByRole("alertdialog", {
    name: `Publish ${title}?`,
  })
  await standalone
    .getByRole("button", { name: "Save and publish instead…" })
    .click()
  const directStep2 = page.getByRole("dialog", {
    name: `Save and publish ${title}?`,
  })
  await expect(directStep2.getByRole("button", { name: "Back" })).toHaveCount(0)
  await directStep2
    .getByRole("textbox", { name: "Note for version history (optional)" })
    .fill(`Initial atomic publish ${suffix}`)
  await directStep2
    .getByRole("checkbox", { name: "Mark as updated today" })
    .click()
  await directStep2.getByRole("button", { name: "Save and publish" }).click()
  await expect(directStep2).toBeHidden()

  const firstB4 = main(page).getByRole("status").filter({
    hasText:
      "Changes saved and published. The public site shows them after its next update.",
  })
  await expect(firstB4).toBeFocused()
  await expect(
    firstB4.getByRole("button", { name: "Publish now…" }),
  ).toHaveCount(0)
  const today = await shownToday(page)
  const upToDateText = `Published · ${today} · No unpublished draft changes.`
  await expect(main(page).getByText(upToDateText)).toBeVisible()

  // 2. Co-lead Iwan saves a non-overlapping draft change; Carys saves and publishes via
  //    2B1 SplitButton -> 2A2, merging Iwan's draft change and publishing both together.
  await openRoadmapAs(otherPage, IWAN, added)
  await addItem(otherPage, coLeadItem, "Next")
  await saveDraft(otherPage, { note: "Co-lead shared draft edit" })

  await addItem(page, splitItem, "Later")
  const splitB4 = await saveAndPublish(page, title, {
    via: "split-button",
    note: `Split publish ${suffix}`,
  })
  await expect(splitB4).toBeVisible()
  await expect(main(page).getByText(upToDateText)).toBeVisible()
  await reloadRoadmap(page, title)
  await expect(titlesUnder(page, "Now")).toHaveText([firstItem])
  await expect(titlesUnder(page, "Next")).toHaveText([coLeadItem])
  await expect(titlesUnder(page, "Later")).toHaveText([splitItem])

  // 3. Co-lead 409 roadmap.conflict on POST .../save-and-publish (via 2A1 -> 2A2) routes
  //    to 2C3 ConflictReviewDialog and reopens 2A1 with note & date tick preserved.
  await reloadRoadmap(otherPage, title)
  await editStatus(otherPage, "Live")
  await saveDraft(otherPage)

  await editStatus(page, "Beta")
  const conflictNote = `Atomic conflict note ${suffix}`
  await main(page).getByRole("button", { name: "Save to shared draft" }).click()
  const step1 = page.getByRole("dialog", { name: "Save to shared draft?" })
  await step1
    .getByRole("textbox", { name: "Note for version history (optional)" })
    .fill(conflictNote)
  await step1.getByRole("checkbox", { name: "Mark as updated today" }).click()
  await step1.getByRole("button", { name: "Save and publish…" }).click()
  const step2 = page.getByRole("dialog", { name: `Save and publish ${title}?` })
  await expect(
    step2.getByRole("heading", { name: `Save and publish ${title}?` }),
  ).toBeFocused()
  await step2.getByRole("button", { name: "Save and publish" }).click()
  await expect(step2).toBeHidden()

  const refusal = main(page)
    .getByRole("alert")
    .filter({ hasText: "Someone else saved changes to the shared draft" })
  await expect(refusal).toBeFocused()
  await expect(
    main(page).getByRole("button", { name: "More save options" }),
  ).toHaveAttribute("aria-disabled", "true")
  await refusal.getByRole("button", { name: "Review the changes" }).click()
  const review = page.getByRole("dialog", {
    name: "Someone else saved changes to the shared draft",
  })
  await review
    .getByRole("button", { name: "Keep mine Product details: Status" })
    .click()
  await review.getByRole("button", { name: "Save to shared draft" }).click()
  await expect(review).toBeHidden()

  const reopenedStep1 = page.getByRole("dialog", {
    name: "Save to shared draft?",
  })
  await expect(
    reopenedStep1.getByRole("textbox", {
      name: "Note for version history (optional)",
    }),
  ).toHaveValue(conflictNote)
  await expect(
    reopenedStep1.getByRole("checkbox", { name: "Mark as updated today" }),
  ).toBeChecked()

  // 4. Lost-answer replay on POST .../save-and-publish reuses its Idempotency-Key and settles cleanly.
  const atomicKeys: (string | null)[] = []
  let firstStatus: number | undefined
  await page.route(
    "**/api/v1/tenants/*/roadmaps/*/save-and-publish",
    async (route) => {
      atomicKeys.push(await route.request().headerValue("idempotency-key"))
      if (atomicKeys.length > 1) return route.continue()
      firstStatus = (await route.fetch()).status()
      return route.abort("connectionreset")
    },
  )

  await reopenedStep1.getByRole("button", { name: "Save and publish…" }).click()
  const replayStep2 = page.getByRole("dialog", {
    name: `Save and publish ${title}?`,
  })
  await replayStep2.getByRole("button", { name: "Save and publish" }).click()
  await expect(replayStep2).toBeHidden()

  await expect(
    main(page).getByRole("status").filter({
      hasText:
        "Changes saved and published. The public site shows them after its next update.",
    }),
  ).toBeVisible()
  expect(firstStatus).toBe(200)
  expect(atomicKeys).toHaveLength(2)
  expect(atomicKeys[1]).toBe(atomicKeys[0])
  await reloadRoadmap(page, title)
  await expect(roadmapFact(page, "Status: Beta")).toHaveText("Status: Beta")
  await expect(main(page).getByText(upToDateText)).toBeVisible()
})

test("passes axe light/dark, 375px Welsh foot-bar and 3A header reflow, and read-only 3A3 from the real API (STY-187 S5, STY-228 S2, S3)", async ({
  page,
  otherPage,
}) => {
  test.slow()
  const added = await addRoadmapAs(page, CARYS, "Welsh Draft")
  const { title, suffix } = added
  const today = await shownToday(page)
  await addItem(page, `Triage ${suffix}`, "Now")
  const firstNotice = await saveDraft(page)
  await publishNow(page, firstNotice, title)
  await editStatus(page, "Beta")

  // Light and dark axe on SaveDraftDialog (2A1) and Step 2 Save and publish (2A2).
  await main(page).getByRole("button", { name: "Save to shared draft" }).click()
  const dialog = page.getByRole("dialog", { name: "Save to shared draft?" })
  await expect(dialog).toBeVisible()
  await expectNoAxeViolations(page, "light")
  await dialog.getByRole("button", { name: "Save and publish…" }).click()
  const step2Dialog = page.getByRole("dialog", {
    name: `Save and publish ${title}?`,
  })
  await expect(step2Dialog).toBeVisible()
  await expectNoAxeViolations(page, "light")
  await step2Dialog.getByRole("button", { name: "Cancel" }).click()

  await chooseFromAccountMenu(page, "Switch to dark theme")
  await main(page).getByRole("button", { name: "Save to shared draft" }).click()
  await expect(dialog).toBeVisible()
  await expectNoAxeViolations(page, "dark")
  await dialog.getByRole("button", { name: "Save and publish…" }).click()
  await expect(step2Dialog).toBeVisible()
  await expectNoAxeViolations(page, "dark")
  await step2Dialog.getByRole("button", { name: "Cancel" }).click()
  await chooseFromAccountMenu(page, "Switch to light theme")

  // Switch to Welsh (cy) at 375px phone viewport (light theme): 3A1/3A2 cues and two-row
  // phone foot bar with SplitButton stay whole in viewport without horizontal overflow.
  await page.getByRole("button", { name: "Language English" }).click()
  await page.getByRole("menuitemradio", { name: "Cymraeg" }).click()
  await page.setViewportSize({ width: 375, height: 812 })
  await backToTop(page)
  await expect(
    main(page).getByText(
      /Cyhoeddwyd · .+ · Dim newidiadau drafft heb eu cyhoeddi\./,
    ),
  ).toBeInViewport({ ratio: 1 })
  await expect(
    main(page).getByRole("button", { name: "Cadw i'r drafft a rennir" }),
  ).toBeInViewport({ ratio: 1 })
  await expect(
    main(page).getByRole("button", { name: "Rhagor o ddewisiadau cadw" }),
  ).toBeInViewport({ ratio: 1 })
  await expect(
    main(page).getByRole("button", { name: "Gwaredu golygiadau preifat" }),
  ).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)

  // Open Welsh SplitButton menu -> 2A2 at 375px without horizontal overflow, then Cancel.
  await main(page)
    .getByRole("button", { name: "Rhagor o ddewisiadau cadw" })
    .click()
  const cyMenuItem = page.getByRole("menuitem", { name: "Cadw a chyhoeddi…" })
  await expect(cyMenuItem).toBeInViewport({ ratio: 1 })
  await cyMenuItem.click()
  const cyStep2 = page.getByRole("dialog", {
    name: `Cadw a chyhoeddi ${title}?`,
  })
  await expect(cyStep2).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
  await cyStep2.getByRole("button", { name: "Canslo" }).click()
  await expect(cyStep2).toBeHidden()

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
  await backToTop(page)
  await expect(
    main(page).getByText("Newidiadau drafft heb eu cyhoeddi", { exact: true }),
  ).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)

  // An unassigned Product Lead reads the same draft-ahead roadmap (3A3) from the real API.
  // Role-based control hiding is held by roadmap-detail-page-read-only.test.tsx and
  // roadmap-rights.spec.ts.
  await openRoadmapAs(otherPage, DAFYDD, added)
  await expect(draftAhead(otherPage)).toBeVisible()
  await expect(main(otherPage).getByText(draftAheadNote(today))).toBeVisible()
})
