import type { Locator, Page } from "@playwright/test"

import { chooseFromAccountMenu } from "../fixtures/account-menu"
import { addItem, backToTop } from "../fixtures/form-dialogs"
import {
  closeAssignedLeads,
  openAssignedLeads,
  unassignLead,
} from "./fixtures/assigned-leads"
import { createInvitationLink } from "./fixtures/invite"
import { redeemInvitation } from "./fixtures/redeem-invitation"
import {
  main,
  publishRoadmap,
  saveDraft,
  unpublishRoadmap,
} from "./fixtures/roadmap-journey"
import { addRoadmapAs, openRoadmapAs } from "./fixtures/roadmaps"
import { CARYS, IWAN, expect, signInAs, test } from "./fixtures/test"

// End-to-end Pass 3 Design 1C card cues through the real API and PostgreSQL 18
// (`STY-189` S1, S4, S5):
// - Reloading RoadmapsPage preserves Your private edits from server `hasScratch` across
//   All and Assigned views while omitting product-stage tags from API-mode cards.
// - Save, publish latest, rollback to an earlier version and unpublish update the shared
//   cue and Not published independently while keeping Your private edits intact.
// - A Viewer in Cwm Aur sees Unpublished draft changes and never another person's private
//   edits.
// - A second tab (Tab B) that hydrated Carys's synced edits drops the stale private cue
//   on Refresh once Tab A saves them to the shared draft, and losing edit access removes
//   Your private edits immediately on Refresh.

function cardFor(page: Page, title: string): Locator {
  return main(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: title, exact: true }) })
}

async function openRoadmapsList(page: Page, title: string): Promise<Locator> {
  await page.goto("./#/cwm-aur/")
  const card = cardFor(page, title)
  await expect(card).toBeVisible()
  return card
}

async function openSnapshotsPanel(page: Page): Promise<Locator> {
  await backToTop(page)
  await main(page).getByRole("button", { name: "Snapshots" }).click()
  const panel = page.getByRole("dialog", { name: "Snapshots" })
  await expect(panel.getByRole("list", { name: "Snapshots" })).toBeVisible()
  return panel
}

test("shows 1C card cues across reloads, All/Assigned, Viewer isolation, publication transitions, Tab B refresh and access loss (STY-189 S1, S4, S5)", async ({
  page,
  otherPage,
}) => {
  test.slow()

  const added = await addRoadmapAs(page, CARYS, "Care Triage")
  const { title, slug, suffix } = added
  const v1Item = `Clinic triage ${suffix}`
  const v2Item = `Discharge letters ${suffix}`
  const v3PrivateItem = `Follow-up call ${suffix}`
  const afterAccessItem = `Post-save draft ${suffix}`
  const noteV1 = `Board v1 ${suffix}`
  const noteV2 = `Winter draft v2 ${suffix}`

  // 1. S1 — Never published card shows Not published and no change-status line.
  const initialCard = await openRoadmapsList(page, title)
  await expect(
    initialCard.getByText("Not published", { exact: true }),
  ).toBeVisible()
  await expect(
    initialCard.getByText("Unpublished draft changes", { exact: true }),
  ).toHaveCount(0)
  await expect(
    initialCard.getByText("Your private edits", { exact: true }),
  ).toHaveCount(0)

  // Add a private edit, confirm server sync, navigate back to RoadmapsPage, verify both
  // All and Assigned views, and reload to prove server `hasScratch` persistence.
  await initialCard.getByRole("link", { name: title, exact: true }).click()
  await expect(
    main(page).getByRole("heading", { level: 1, name: title }),
  ).toBeVisible()
  await addItem(page, v1Item, "Now")
  await expect(main(page).getByText(/Saved privately/)).toBeVisible()

  await page.getByRole("link", { name: "All roadmaps" }).click()
  const syncedCard = cardFor(page, title)
  await expect(
    syncedCard.getByText("Not published", { exact: true }),
  ).toBeVisible()
  await expect(
    syncedCard.getByText("Your private edits", { exact: true }),
  ).toBeVisible()

  await main(page)
    .getByRole("button", { name: /^Assigned to you/ })
    .click()
  await expect(
    cardFor(page, title).getByText("Your private edits", { exact: true }),
  ).toBeVisible()

  await page.reload()
  await expect(
    cardFor(page, title).getByText("Your private edits", { exact: true }),
  ).toBeVisible()
  await main(page)
    .getByRole("button", { name: /^All roadmaps/ })
    .click()

  // 2. S4 — Save v1 and publish v1 -> published up to date (no Not published, no cues).
  await cardFor(page, title)
    .getByRole("link", { name: title, exact: true })
    .click()
  await saveDraft(page, { note: noteV1 })
  await publishRoadmap(page, title)

  const publishedCard = await openRoadmapsList(page, title)
  await expect(
    publishedCard.getByText("Not published", { exact: true }),
  ).toHaveCount(0)
  await expect(
    publishedCard.getByText("Unpublished draft changes", { exact: true }),
  ).toHaveCount(0)
  await expect(
    publishedCard.getByText("Your private edits", { exact: true }),
  ).toHaveCount(0)

  // Save v2 + add a private v3 edit -> Carys sees BOTH cues on the card.
  await publishedCard.getByRole("link", { name: title, exact: true }).click()
  await addItem(page, v2Item, "Next")
  await saveDraft(page, { note: noteV2 })
  await addItem(page, v3PrivateItem, "Later")
  await expect(main(page).getByText(/Saved privately/)).toBeVisible()

  const bothCuesCard = await openRoadmapsList(page, title)
  await expect(
    bothCuesCard.getByText("Unpublished draft changes", { exact: true }),
  ).toBeVisible()
  await expect(
    bothCuesCard.getByText("Your private edits", { exact: true }),
  ).toBeVisible()

  // Invite a real Viewer in Cwm Aur: Viewer sees Unpublished draft changes ONLY, never
  // Carys's private edits.
  await otherPage.setViewportSize({ width: 1280, height: 900 })
  await otherPage.goto("./#/cwm-aur/members")
  await signInAs(otherPage, IWAN)
  const viewerEmail = `viewer-cards-${suffix}@cwm-aur.example`
  const invitePanel = await createInvitationLink(
    otherPage,
    viewerEmail,
    "Viewer",
  )
  const inviteLink = await invitePanel.getByRole("textbox").inputValue()
  await invitePanel.getByRole("button", { name: "Done" }).click()
  await chooseFromAccountMenu(otherPage, "Sign out")
  await expect(
    otherPage.getByRole("button", { name: "Sign in with the test provider" }),
  ).toBeVisible()

  await redeemInvitation(otherPage, inviteLink, viewerEmail, "Sian Viewer")
  await otherPage.keyboard.press("Escape")
  const viewerCard = await openRoadmapsList(otherPage, title)
  await expect(
    viewerCard.getByText("Unpublished draft changes", { exact: true }),
  ).toBeVisible()
  await expect(
    viewerCard.getByText("Your private edits", { exact: true }),
  ).toHaveCount(0)

  // Publish latest (v2) -> removes only shared cue; Carys's private cue stays.
  await page.goto(`./#/cwm-aur/roadmaps/${slug}`)
  await expect(
    main(page).getByRole("link", { name: "Publish latest" }),
  ).toBeVisible()
  await main(page).getByRole("link", { name: "Publish latest" }).click()
  await main(page)
    .getByRole("button", { name: /^Publish this version/ })
    .click()
  const publishV2Dialog = page.getByRole("dialog", {
    name: "Publish the latest draft?",
  })
  await publishV2Dialog.getByRole("button", { name: "Publish version" }).click()
  await expect(publishV2Dialog).toBeHidden()
  await expect(
    main(page)
      .getByRole("status")
      .filter({ hasText: "The public site shows it after its next update." }),
  ).toBeVisible()

  const afterPublishLatest = await openRoadmapsList(page, title)
  await expect(
    afterPublishLatest.getByText("Unpublished draft changes", { exact: true }),
  ).toHaveCount(0)
  await expect(
    afterPublishLatest.getByText("Your private edits", { exact: true }),
  ).toBeVisible()

  // Publish earlier version (v1) -> brings shared cue back; private cue stays.
  await page.goto(`./#/cwm-aur/roadmaps/${slug}`)
  const snapshotsPanel = await openSnapshotsPanel(page)
  await snapshotsPanel
    .getByRole("listitem")
    .filter({ hasText: noteV1 })
    .getByRole("link")
    .click()
  await main(page)
    .getByRole("button", { name: /^Publish this version/ })
    .click()
  const rollbackDialog = page.getByRole("dialog", {
    name: "Publish an earlier version?",
  })
  await rollbackDialog
    .getByRole("button", { name: "Publish earlier version" })
    .click()
  await expect(rollbackDialog).toBeHidden()
  await expect(
    main(page)
      .getByRole("status")
      .filter({ hasText: "The public site shows it after its next update." }),
  ).toBeVisible()

  const afterRollback = await openRoadmapsList(page, title)
  await expect(
    afterRollback.getByText("Unpublished draft changes", { exact: true }),
  ).toBeVisible()
  await expect(
    afterRollback.getByText("Your private edits", { exact: true }),
  ).toBeVisible()

  // Unpublish -> replaces shared cue with Not published; private cue stays.
  await page.goto(`./#/cwm-aur/roadmaps/${slug}`)
  await unpublishRoadmap(page, title)
  const afterUnpublish = await openRoadmapsList(page, title)
  await expect(
    afterUnpublish.getByText("Not published", { exact: true }),
  ).toBeVisible()
  await expect(
    afterUnpublish.getByText("Unpublished draft changes", { exact: true }),
  ).toHaveCount(0)
  await expect(
    afterUnpublish.getByText("Your private edits", { exact: true }),
  ).toBeVisible()

  // 3. S5 — Tab B hydrates Carys's synced copy; Tab A saves it; Refresh in Tab B clears
  //    the stale private cue. Then Iwan removes Carys's edit access and Refresh removes
  //    her new private cue immediately.
  const tabB = await page.context().newPage()
  try {
    await tabB.setViewportSize({ width: 1280, height: 900 })
    await tabB.goto(`./#/cwm-aur/roadmaps/${slug}`)
    await expect(main(tabB).getByText(/Saved privately/)).toBeVisible()
    await tabB.getByRole("link", { name: "All roadmaps" }).click()
    await expect(
      cardFor(tabB, title).getByText("Your private edits", { exact: true }),
    ).toBeVisible()

    // Tab A saves the private edits to the shared draft.
    await page.goto(`./#/cwm-aur/roadmaps/${slug}`)
    await expect(main(page).getByText(/Saved privately/)).toBeVisible()
    await saveDraft(page)

    // Tab B clicks Refresh: stale previously synced copy no longer qualifies.
    await main(tabB).getByRole("button", { name: "Refresh" }).click()
    await expect(
      cardFor(tabB, title).getByText("Your private edits", { exact: true }),
    ).toHaveCount(0)

    // Carys makes a new private edit in Tab B, then Iwan unassigns her in otherPage.
    await cardFor(tabB, title)
      .getByRole("link", { name: title, exact: true })
      .click()
    await addItem(tabB, afterAccessItem, "Now")
    await expect(main(tabB).getByText(/Saved privately/)).toBeVisible()
    await tabB.getByRole("link", { name: "All roadmaps" }).click()
    await expect(
      cardFor(tabB, title).getByText("Your private edits", { exact: true }),
    ).toBeVisible()

    await chooseFromAccountMenu(otherPage, "Sign out")
    await expect(
      otherPage.getByRole("button", { name: "Sign in with the test provider" }),
    ).toBeVisible()
    await openRoadmapAs(otherPage, IWAN, added)
    const leadsDialog = await openAssignedLeads(otherPage)
    await unassignLead(otherPage, leadsDialog, CARYS.displayName)
    await closeAssignedLeads(leadsDialog)

    // Refresh in Tab B drops Your private edits immediately once canEdit becomes false.
    await main(tabB).getByRole("button", { name: "Refresh" }).click()
    await expect(
      cardFor(tabB, title).getByText("Your private edits", { exact: true }),
    ).toHaveCount(0)
  } finally {
    await tabB.close()
  }
})
