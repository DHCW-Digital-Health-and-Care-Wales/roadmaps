import type { Page } from "@playwright/test"

import { chooseFromAccountMenu } from "../fixtures/account-menu"
import { addItem, backToTop } from "../fixtures/form-dialogs"
import { scrollsSideways } from "../fixtures/layout"
import { switchLanguage } from "../fixtures/look"
import { openMenu } from "../fixtures/menus"
import { openAssignedLeads, unassignLead } from "./fixtures/assigned-leads"
import { createInvitationLink } from "./fixtures/invite"
import { readPublicRoadmaps } from "./fixtures/public-read"
import { redeemInvitation } from "./fixtures/redeem-invitation"
import {
  main,
  publishRoadmap,
  saveDraft,
  titlesUnder,
  unpublishRoadmap,
} from "./fixtures/roadmap-journey"
import { addRoadmapAs, openRoadmapAs, reloadRoadmap } from "./fixtures/roadmaps"
import { CARYS, IWAN, expect, signInAs, test } from "./fixtures/test"

// End-to-end Pass 2 snapshot publication and unpublishing through the real API,
// PostgreSQL 18 and public-mode `GET /api/v1/public/{tenantSlug}/roadmaps` (`STY-218`
// S5, S6, D1, D9): scratch hydration across reload, save v1 -> publish v1 -> save v2
// (public stays v1, Viewer sees 3A2 and v1 read-only with zero publish/unpublish
// controls) -> publish v2 via Review changes -> revert to v1 (draft stays v2, both
// history filters reconcile with v1 first in Published versions) -> unpublish via Manage
// (public omits roadmap, saved versions & draft remain intact) -> mid-edit 403 access
// loss recovery (3W3) and 375px Welsh dialog reflow.

async function publicRoadmapFor(slug: string) {
  const response = await readPublicRoadmaps("cwm-aur")
  return response.roadmaps.find((roadmap) => roadmap.slug === slug)
}

async function openSnapshotsPanel(page: Page) {
  await backToTop(page)
  await main(page).getByRole("button", { name: "History", exact: true }).click()
  const panel = page.getByRole("dialog", { name: "Version history" })
  await expect(
    panel.getByRole("list", { name: "Saved versions" }),
  ).toBeVisible()
  return panel
}

test("publishes v1, keeps v1 public while v2 is drafted (verified by a Viewer), publishes v2 via Review changes, reverts to v1 keeping v2 draft, and unpublishes via Manage — checking GET /api/v1/public/cwm-aur/roadmaps at every step (STY-218 S5, D1, D9)", async ({
  page,
  otherPage,
}) => {
  test.slow()
  const added = await addRoadmapAs(page, CARYS, "Care Plan")
  const { title, slug, suffix } = added
  const v1Item = `Clinic triage ${suffix}`
  const v2Item = `Discharge letters ${suffix}`
  const noteV1 = `Programme board v1 ${suffix}`
  const noteV2 = `Winter draft v2 ${suffix}`

  // 1. Add an item (auto-syncing private scratch), reload to prove scratch hydration,
  //    save v1 to shared draft, then publish v1 via Review draft -> Publish this version.
  await addItem(page, v1Item, "Now")
  await expect(main(page).getByText(/Saved privately/)).toBeVisible()

  await reloadRoadmap(page, title)
  await expect(titlesUnder(page, "Now")).toHaveText([v1Item])
  await expect(main(page).getByText(/Saved privately/)).toBeVisible()

  await saveDraft(page, { note: noteV1 })
  await publishRoadmap(page, title)

  const publicV1 = await publicRoadmapFor(slug)
  expect(publicV1?.items.map((item) => item.title.en)).toEqual([v1Item])

  // 2. Save a second draft change (v2): public read MUST stay v1.
  await addItem(page, v2Item, "Next")
  const notice = await saveDraft(page, { note: noteV2 })
  await notice.getByRole("button", { name: "Dismiss" }).click()
  await expect(
    main(page).getByText("Unpublished draft changes", { exact: true }),
  ).toBeVisible()
  await expect(
    main(page).getByRole("link", { name: "Review changes" }),
  ).toBeVisible()

  const stillV1 = await publicRoadmapFor(slug)
  expect(stillV1?.items.map((item) => item.title.en)).toEqual([v1Item])

  // Invite a real Viewer in Cwm Aur and verify read-only 3A2 + read-only v1 snapshot
  // with zero publish/unpublish controls.
  await otherPage.setViewportSize({ width: 1280, height: 900 })
  await otherPage.goto("./#/cwm-aur/members")
  await signInAs(otherPage, IWAN)
  const viewerEmail = `viewer-${suffix}@cwm-aur.example`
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
  await otherPage.goto(`./#/cwm-aur/roadmaps/${slug}`)
  await expect(
    main(otherPage).getByRole("heading", { level: 1, name: title }),
  ).toBeVisible()
  await expect(
    main(otherPage).getByText("Unpublished draft changes", { exact: true }),
  ).toBeVisible()
  await expect(
    main(otherPage).getByRole("link", { name: "Review changes" }),
  ).toHaveCount(0)
  await expect(
    main(otherPage).getByRole("button", { name: /Publish|Unpublish/i }),
  ).toHaveCount(0)

  await expect(
    main(otherPage).getByRole("link", { name: "See what's changed" }),
  ).toBeVisible()
  await main(otherPage)
    .getByRole("link", { name: "View published version" })
    .click()
  await expect(
    main(otherPage).getByRole("region", { name: "Published version" }),
  ).toBeVisible()
  await expect(titlesUnder(otherPage, "Now")).toHaveText([v1Item])
  await expect(main(otherPage).getByText(v2Item)).toHaveCount(0)
  await expect(
    main(otherPage).getByRole("button", { name: /Publish this version/i }),
  ).toHaveCount(0)

  // 3. Review v2 against v1 and confirm publication once.
  await backToTop(page)
  await main(page).getByRole("link", { name: "Review changes" }).click()
  await expect(main(page).getByRole("article").getByRole("heading")).toHaveText(
    v2Item,
  )
  await main(page)
    .getByRole("button", { name: "Publish this draft…" })
    .first()
    .click()
  const publishV2Dialog = page.getByRole("dialog", {
    name: "Publish this draft?",
  })
  await expect(publishV2Dialog).toContainText(noteV2)
  await expect(publishV2Dialog).toContainText("2 public items")
  await publishV2Dialog.getByRole("button", { name: "Publish draft" }).click()
  await expect(
    main(page).getByText(/Published the version saved on/),
  ).toBeVisible()
  await main(page).getByRole("link", { name: "Back to shared draft" }).click()
  await expect(
    main(page).getByRole("heading", { level: 1, name: title }),
  ).toBeFocused()

  const publicV2 = await publicRoadmapFor(slug)
  expect(publicV2?.items.map((item) => item.title.en)).toEqual([v1Item, v2Item])

  // 4. Browse history: published latest draft v2 omits the Latest draft badge (STY-250 D3),
  //    then open v1 (framed paper) and publish v1 to revert public site while keeping shared
  //    draft at v2; verify both history filters reconcile (D9) and Latest draft reappears on v2.
  const panelForRollback = await openSnapshotsPanel(page)
  const v2RowWhilePublished = panelForRollback
    .getByRole("listitem")
    .filter({ hasText: noteV2 })
  await expect(v2RowWhilePublished).toContainText("Published")
  await expect(v2RowWhilePublished).not.toContainText("Latest draft")
  await panelForRollback
    .getByRole("listitem")
    .filter({ hasText: noteV1 })
    .getByRole("link")
    .click()
  await expect(
    main(page).getByRole("region", { name: "Earlier version" }),
  ).toBeVisible()
  await main(page)
    .getByRole("button", { name: /^Publish this version/ })
    .click()
  const rollbackDialog = page.getByRole("dialog", {
    name: "Publish an earlier version?",
  })
  await expect(rollbackDialog).toContainText(noteV1)
  await expect(rollbackDialog).toContainText("The shared draft stays unchanged")
  await rollbackDialog
    .getByRole("button", { name: "Publish earlier version" })
    .click()
  await expect(rollbackDialog).toBeHidden()
  await expect(
    main(page).getByRole("region", { name: "Published version" }),
  ).toBeVisible()

  const revertedPublic = await publicRoadmapFor(slug)
  expect(revertedPublic?.items.map((item) => item.title.en)).toEqual([v1Item])

  // Both history filters reconcile: v1 is first in Published versions and marked Published,
  // while All versions keeps v2 as Latest draft and v1 as Published (D9).
  const panelAfterRollback = await openSnapshotsPanel(page)
  const allRows = panelAfterRollback.getByRole("listitem")
  await expect(allRows.filter({ hasText: noteV2 })).toContainText(
    "Latest draft",
  )
  await expect(allRows.filter({ hasText: noteV1 })).toContainText("Published")
  await panelAfterRollback
    .getByRole("button", { name: "Published versions" })
    .click()
  const publishedRows = panelAfterRollback.getByRole("listitem")
  await expect(publishedRows.first()).toContainText(noteV1)
  await expect(publishedRows.first()).toContainText("Published")
  await panelAfterRollback.getByRole("button", { name: "Done" }).click()

  // Shared draft still holds v2 unchanged!
  await main(page).getByRole("link", { name: "Back to shared draft" }).click()
  await expect(titlesUnder(page, "Now")).toHaveText([v1Item])
  await expect(titlesUnder(page, "Next")).toHaveText([v2Item])
  await expect(
    main(page).getByText("Unpublished draft changes", { exact: true }),
  ).toBeVisible()

  // 5. Unpublish via Manage -> Unpublish roadmap: public read omits the roadmap while
  //    shared draft and all saved versions stay intact.
  await unpublishRoadmap(page, title)
  await expect(
    main(page).getByText("Not published", { exact: true }),
  ).toBeVisible()
  expect(await publicRoadmapFor(slug)).toBeUndefined()
  await expect(titlesUnder(page, "Now")).toHaveText([v1Item])
  await expect(titlesUnder(page, "Next")).toHaveText([v2Item])

  const panelAfterUnpublish = await openSnapshotsPanel(page)
  await expect(
    panelAfterUnpublish.getByRole("listitem").filter({ hasText: noteV2 }),
  ).toBeVisible()
  await expect(
    panelAfterUnpublish.getByRole("listitem").filter({ hasText: noteV1 }),
  ).toBeVisible()
  await panelAfterUnpublish
    .getByRole("button", { name: "Published versions" })
    .click()
  await expect(
    panelAfterUnpublish.getByRole("listitem").filter({ hasText: noteV1 }),
  ).toBeVisible()
})

test("recovers cleanly from mid-edit 403 access loss on publish (3W3) and passes 375px Welsh dialog reflow (STY-218 S5, S6)", async ({
  page,
  otherPage,
}) => {
  test.slow()
  const added = await addRoadmapAs(page, CARYS, "Access Check")
  const { title, suffix } = added
  const itemV1 = `Initial item ${suffix}`
  const privateEdit = `Private item ${suffix}`

  await addItem(page, itemV1, "Now")
  await saveDraft(page, { note: `Saved v1 ${suffix}` })

  // Carys holds a private edit and opens PublishVersionDialog on the saved snapshot.
  await addItem(page, privateEdit, "Next")
  await expect(main(page).getByText(/Saved privately/)).toBeVisible()
  // The sticky menu keeps the same destination when the notice has scrolled away.
  await page.setViewportSize({ width: 375, height: 600 })
  const review = main(page).getByRole("link", { name: "Review draft" })
  const destination = await review.getAttribute("href")
  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight)
  })
  const sticky = page.locator('[data-slot="sticky-header"][data-stuck]')
  const menu = await openMenu(
    sticky.getByRole("button", { name: "Manage", exact: true }),
  )
  const item = menu.getByRole("menuitem", { name: "Review draft" })
  await expect(item).toHaveAttribute("href", destination ?? "")
  await expect(item).toHaveCSS("text-decoration-line", "underline")
  await item.press("Enter")
  await main(page)
    .getByRole("button", { name: /^Publish this version/ })
    .click()
  const publishDialog = page.getByRole("dialog", { name: `Publish ${title}?` })
  await expect(
    publishDialog.getByText(/private edit stays private/i),
  ).toBeVisible()

  // Admin Iwan revokes Carys's assignment while her confirmation dialog is open!
  await openRoadmapAs(otherPage, IWAN, added)
  const leadsPanel = await openAssignedLeads(otherPage)
  await unassignLead(otherPage, leadsPanel, CARYS.displayName)
  await leadsPanel.getByRole("button", { name: "Done" }).click()

  // Carys confirms publish -> real 403 -> clean 3W3 / STY-181 recovery.
  await publishDialog.getByRole("button", { name: "Publish version" }).click()
  await expect(publishDialog).toBeHidden()
  const forbiddenAlert = main(page)
    .getByRole("alert")
    .filter({ hasText: "You can no longer edit or publish this roadmap." })
  await expect(forbiddenAlert).toBeVisible()
  await expect(forbiddenAlert).toContainText(
    /deleted when your editing access ended/i,
  )
  await expect(
    main(page).getByRole("button", { name: /^Publish this version/ }),
  ).toHaveCount(0)

  // Returning to the shared draft via the 3W3 alert link keeps Carys's tab-only private edit visible for copy/discard (STY-181).
  await forbiddenAlert
    .getByRole("link", { name: "Back to shared draft" })
    .click()
  await expect(main(page).getByText("View only")).toBeVisible()
  await expect(titlesUnder(page, "Next")).toHaveText([privateEdit])

  // Welsh (cy) 375px phone reflow on PublishVersionDialog and UnpublishRoadmapDialog as Iwan.
  await switchLanguage(otherPage, "cy")
  await otherPage.setViewportSize({ width: 375, height: 812 })
  await backToTop(otherPage)

  await main(otherPage).getByRole("link", { name: "Adolygu'r drafft" }).click()
  await main(otherPage)
    .getByRole("button", { name: /^Cyhoeddi'r fersiwn hon/ })
    .click()
  const cyPublishDialog = otherPage.getByRole("dialog", {
    name: `Cyhoeddi ${title}?`,
  })
  await expect(cyPublishDialog).toBeVisible()
  await expect(
    cyPublishDialog.getByRole("button", { name: "Cyhoeddi'r fersiwn" }),
  ).toBeInViewport({ ratio: 1 })
  await expect(
    cyPublishDialog.getByRole("button", { name: "Canslo" }),
  ).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(otherPage)).toBe(false)

  await cyPublishDialog
    .getByRole("button", { name: "Cyhoeddi'r fersiwn" })
    .click()
  await expect(cyPublishDialog).toBeHidden()
  await main(otherPage)
    .getByRole("link", { name: "Yn ôl at y drafft a rennir" })
    .click()

  await backToTop(otherPage)
  const cyManage = await openMenu(
    main(otherPage).getByRole("button", { name: "Rheoli", exact: true }),
  )
  await cyManage
    .getByRole("menuitem", { name: "Dad-gyhoeddi'r map trywydd" })
    .click()
  const cyUnpublishDialog = otherPage.getByRole("dialog", {
    name: `Dad-gyhoeddi ${title}?`,
  })
  await expect(cyUnpublishDialog).toBeVisible()
  await expect(
    cyUnpublishDialog.getByRole("button", {
      name: "Dad-gyhoeddi'r map trywydd",
    }),
  ).toBeInViewport({ ratio: 1 })
  await expect(
    cyUnpublishDialog.getByRole("button", { name: "Canslo" }),
  ).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(otherPage)).toBe(false)
})
