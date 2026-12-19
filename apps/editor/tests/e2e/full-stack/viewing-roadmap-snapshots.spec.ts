import { addItem, backToTop } from "../fixtures/form-dialogs"
import { scrollsSideways } from "../fixtures/layout"
import {
  editStatus,
  main,
  quickAdd,
  saveAndPublish,
  saveDraft,
  titlesUnder,
} from "./fixtures/roadmap-journey"
import { addRoadmapAs } from "./fixtures/roadmaps"
import { CARYS, DAFYDD, expect, IWAN, signInAs, test } from "./fixtures/test"

// Real-API browser-only proofs for shareable read-only snapshots (`STY-229`) and the
// `1B` Snapshots history panel (`STY-188` S1, S6, S7, S8):
// - Real round trip (`View published version` -> `F · Framed paper` -> `Copy link`
//   clipboard -> `Back to shared draft`) proving real browser scroll restoration, return
//   focus, and preserved live scratch edits.
// - Signed-out colleague following the copied link through mock OIDC sign-in and landing
//   directly on that exact snapshot even after another version has since been published.
// - History panel `All snapshots` / `Published versions` server filtering against the real
//   API, co-lead republish reconciliation on reopen, preserved private edits + focus on
//   return, and Welsh (`cy`) 375px phone bottom sheet with zero horizontal overflow.
// Role-based control hiding, recovery state panels and light/dark axe scans live in
// `roadmap-snapshot-page.test.tsx`, `snapshot-history-panel.test.tsx` and
// `tests/e2e/api/accessibility.spec.ts`.

test("opens published snapshot via real API, restores scroll and focus on return, copies canonical link, and preserves deep links across sign-in after republishing (STY-229 S2, S8)", async ({
  page,
  otherPage,
  context,
}) => {
  test.slow()
  await context.grantPermissions(["clipboard-read", "clipboard-write"])

  const added = await addRoadmapAs(page, CARYS, "Clinic Letters")
  const { title, suffix, slug } = added
  const itemV1 = `Letter archive v1 ${suffix}`
  const itemV2 = `Digital letters v2 ${suffix}`
  const privateItem = `Private reminder ${suffix}`
  const v1Note = `Board-approved November release ${suffix}`

  // Publish v1 with enough items so the draft scrolls for the return-scroll proof.
  await addItem(page, itemV1, "Now")
  await quickAdd(page, "Now", [
    `Clinic routing ${suffix}`,
    `Urgent flag ${suffix}`,
    `GP viewer ${suffix}`,
  ])
  await editStatus(page, "Beta")
  await saveAndPublish(page, title, { markUpdated: true, note: v1Note })

  // Save a newer shared draft v2 so v1 is older than the latest draft (framed paper).
  await addItem(page, itemV2, "Next")
  await saveDraft(page, { note: `Draft v2 ${suffix}` })

  // Hold a live private edit, scroll the draft to a non-zero Y with View published
  // version still in flow, and open the published snapshot.
  await addItem(page, privateItem, "Later")
  await expect(
    main(page).getByText(/Saved privately · \d{2}:\d{2}/),
  ).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 720 })
  await backToTop(page)
  const viewPublished = main(page).getByRole("link", {
    name: "View published version",
  })
  await expect(viewPublished).toBeVisible()
  const scrolledY = await page.evaluate(() => {
    window.scrollTo(0, 120)
    return window.scrollY
  })
  expect(scrolledY).toBeGreaterThan(0)
  await viewPublished.click()

  await expect(page).toHaveURL(
    new RegExp(`#/cwm-aur/roadmaps/${slug}/snapshots/[0-9a-f-]+$`),
  )
  const banner = main(page).getByRole("region", { name: "Published version" })
  await expect(banner).toBeVisible()
  await expect(banner).toBeFocused()
  await expect(
    main(page).locator('[data-slot="framed-paper-snapshot"]'),
  ).toBeVisible()
  await expect(main(page).getByText(v1Note)).toBeVisible()
  await expect(titlesUnder(page, "Now").first()).toHaveText(itemV1)
  await expect(main(page).getByText(itemV2)).toHaveCount(0)

  // Real clipboard write of the canonical shareable URL.
  await main(page)
    .getByRole("button", { name: "Copy link to this saved version" })
    .click()
  await expect(main(page).getByText("Link copied to clipboard.")).toBeVisible()
  const copiedUrl = await page.evaluate(() => navigator.clipboard.readText())
  expect(copiedUrl).toBe(page.url())

  // Back to shared draft restores private edit, real scroll position and trigger focus.
  await main(page).getByRole("link", { name: "Back to shared draft" }).click()
  await expect(page).toHaveURL(new RegExp(`#/cwm-aur/roadmaps/${slug}$`))
  await expect(titlesUnder(page, "Later")).toHaveText([privateItem])
  await expect(
    main(page).getByRole("link", { name: "View published version" }),
  ).toBeFocused()
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThanOrEqual(scrolledY - 2)

  // Republish v3 so v1 is no longer the active publication.
  await saveAndPublish(page, title, { note: "Published v3" })

  // Signed-out colleague follows copied v1 link, signs in through mock OIDC, and lands
  // directly on v1 read-only — not v3.
  await otherPage.setViewportSize({ width: 1280, height: 900 })
  await otherPage.goto(copiedUrl)
  await signInAs(otherPage, DAFYDD)
  await expect(otherPage).toHaveURL(copiedUrl)
  await expect(
    main(otherPage).getByRole("region", { name: "Earlier version" }),
  ).toBeVisible()
  await expect(main(otherPage).getByText(v1Note)).toBeVisible()
  await expect(titlesUnder(otherPage, "Now").first()).toHaveText(itemV1)
  await expect(main(otherPage).getByText(privateItem)).toHaveCount(0)

  // Unavailable snapshot URL against the real API shows calm non-disclosing recovery (3R1).
  await otherPage.goto(
    `./#/cwm-aur/roadmaps/${slug}/snapshots/019b0000-0000-7000-8000-000000009999`,
  )
  await expect(
    main(otherPage).getByRole("heading", {
      level: 1,
      name: "Saved version not available",
    }),
  ).toBeVisible()
})

test("pins F · Framed paper cleanly on a 375px phone in Welsh with zero horizontal overflow (STY-229 S6)", async ({
  page,
}) => {
  test.slow()
  const added = await addRoadmapAs(page, CARYS, "Referral Triage")
  const { title, suffix } = added

  await addItem(page, `Triage inbox ${suffix}`, "Recently delivered")
  await addItem(page, `Clinic routing ${suffix}`, "Now")
  await quickAdd(page, "Now", [
    `Urgent cancer flag ${suffix}`,
    `GP attachment viewer ${suffix}`,
  ])
  await addItem(page, `Waiting list sync ${suffix}`, "Next")
  await saveAndPublish(page, title, {
    markUpdated: true,
    note: `Published referral workflow ${suffix}`,
  })

  await addItem(page, `Analytics export ${suffix}`, "Later")
  await saveDraft(page, { note: `Draft analytics item ${suffix}` })

  await backToTop(page)
  await main(page).getByRole("link", { name: "View published version" }).click()
  await expect(
    main(page).getByRole("region", { name: "Published version" }),
  ).toBeVisible()

  // Switch to Welsh (`cy`) at 375px phone width (light theme; dark axe lives in api/accessibility.spec.ts).
  await page.getByRole("button", { name: "Language English" }).click()
  await page.getByRole("menuitemradio", { name: "Cymraeg" }).click()
  await page.setViewportSize({ width: 375, height: 812 })

  await expect(
    main(page).getByRole("region", { name: "Fersiwn a gyhoeddwyd" }),
  ).toBeVisible()
  await expect(main(page).locator('[data-slot="read-only-stamp"]')).toHaveText(
    "Darllen yn unig",
  )
  expect(await scrollsSideways(page)).toBe(false)

  await page.evaluate(() => {
    window.scrollTo(0, 800)
  })
  const pinnedHeader = page.locator(
    '[data-slot="snapshot-sticky-header"][data-stuck="true"]',
  )
  await expect(pinnedHeader).toBeVisible()
  await expect(
    pinnedHeader.getByRole("link", { name: "Yn ôl at y drafft a rennir" }),
  ).toBeInViewport({ ratio: 1 })
  await expect(
    pinnedHeader.getByRole("button", {
      name: "Copïo'r ddolen i'r fersiwn hon a gadwyd",
    }),
  ).toBeInViewport({ ratio: 1 })
  await expect(
    pinnedHeader.locator('[data-slot="read-only-stamp"]'),
  ).toBeInViewport({ ratio: 1 })
  expect(await scrollsSideways(page)).toBe(false)
})

test("browses All snapshots and Published versions against the real API, reconciles co-lead republishing, preserves private draft work on return, and fits a 375px Welsh bottom sheet (STY-188 S1, S6, S7, S8)", async ({
  page,
  otherPage,
}) => {
  test.slow()
  const added = await addRoadmapAs(page, CARYS, "Diagnostic Imaging")
  const { title, suffix, slug } = added
  const itemV1 = `Scan requests v1 ${suffix}`
  const itemV2 = `Radiology alerts v2 ${suffix}`
  const privateItem = `Private draft note ${suffix}`
  const v1Note = `Board-approved imaging release ${suffix}`
  const v2Note = `Interim draft ahead of publication ${suffix}`
  const coLeadNote = `Co-lead urgent republish ${suffix}`

  // Publish v1, then save unpublished draft v2 so both All snapshots and Published versions diverge.
  await addItem(page, itemV1, "Now")
  await saveAndPublish(page, title, { markUpdated: true, note: v1Note })
  await addItem(page, itemV2, "Next")
  await saveDraft(page, { note: v2Note })

  // Hold a live private edit before browsing history.
  await addItem(page, privateItem, "Later")
  await expect(
    main(page).getByText(/Saved privately · \d{2}:\d{2}/),
  ).toBeVisible()

  await page.setViewportSize({ width: 1280, height: 800 })
  await backToTop(page)
  await main(page).getByRole("button", { name: "Snapshots" }).click()
  const panel = page.getByRole("dialog", { name: "Snapshots" })
  const list = panel.getByRole("list", { name: "Snapshots" })
  await expect(list.getByText(v2Note)).toBeVisible()
  await expect(list.getByText(v1Note)).toBeVisible()
  await expect(list.getByText("Latest draft")).toBeVisible()
  await expect(list.getByText("Published", { exact: true })).toBeVisible()

  // Switch to Published versions: server returns only published snapshots.
  await panel.getByRole("button", { name: "Published versions" }).click()
  await expect(list.getByRole("listitem")).toHaveCount(1)
  await expect(list.getByText(v1Note)).toBeVisible()
  await expect(list.getByText(v2Note)).toHaveCount(0)

  // Open v1 from the panel.
  await list.getByRole("link").first().click()
  await expect(page).toHaveURL(
    new RegExp(`#/cwm-aur/roadmaps/${slug}/snapshots/[0-9a-f-]+$`),
  )
  await expect(
    main(page).getByRole("region", { name: "Published version" }),
  ).toBeVisible()
  await expect(titlesUnder(page, "Now")).toHaveText([itemV1])
  await expect(main(page).getByText(itemV2)).toHaveCount(0)

  // Meanwhile Iwan (Cwm Aur Admin) publishes a new v3 on the real API.
  await otherPage.goto(`./#/cwm-aur/roadmaps/${slug}`)
  await signInAs(otherPage, IWAN)
  await addItem(otherPage, `Pathology feed v3 ${suffix}`, "Now")
  await saveAndPublish(otherPage, title, { note: coLeadNote })

  // Carys reopens Snapshots from the read-only banner: Published versions stays selected,
  // v1 stays Viewing and focused, and v3 now carries the Published marker.
  await main(page).getByRole("button", { name: "Snapshots" }).click()
  const reopened = page.getByRole("dialog", { name: "Snapshots" })
  await expect(
    reopened.getByRole("button", { name: "Published versions" }),
  ).toHaveAttribute("aria-pressed", "true")
  const reopenedItems = reopened
    .getByRole("list", { name: "Snapshots" })
    .getByRole("listitem")
  await expect(reopenedItems).toHaveCount(2)
  await expect(reopenedItems.nth(0)).toContainText(coLeadNote)
  await expect(reopenedItems.nth(0)).toContainText("Published")
  await expect(reopenedItems.nth(1)).toContainText(v1Note)
  await expect(reopenedItems.nth(1)).toContainText("Viewing")
  await expect(
    reopened.locator('[data-slot="snapshot-row-viewing"] strong'),
  ).toBeFocused()

  // Switch to Welsh at 375px phone width: bottom sheet stays within viewport with zero overflow.
  await reopened.getByRole("button", { name: "Done" }).click()
  await expect(reopened).toBeHidden()
  await page.getByRole("button", { name: "Language English" }).click()
  await page.getByRole("menuitemradio", { name: "Cymraeg" }).click()
  await page.setViewportSize({ width: 375, height: 812 })
  await main(page).getByRole("button", { name: "Cipluniau" }).click()
  const welshSheet = page.getByRole("dialog", { name: "Cipluniau" })
  await expect(
    welshSheet.getByRole("button", { name: "Fersiynau a gyhoeddwyd" }),
  ).toHaveAttribute("aria-pressed", "true")
  await expect(welshSheet.getByText(coLeadNote)).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
  await welshSheet.getByRole("button", { name: "Wedi gorffen" }).click()
  await expect(welshSheet).toBeHidden()

  // Return to English and back to shared draft: private edit and Snapshots focus preserved.
  await page.getByRole("button", { name: "Iaith Cymraeg" }).click()
  await page.getByRole("menuitemradio", { name: "English" }).click()
  await main(page).getByRole("link", { name: "Back to shared draft" }).click()
  await expect(page).toHaveURL(new RegExp(`#/cwm-aur/roadmaps/${slug}$`))
  await expect(titlesUnder(page, "Later")).toHaveText([privateItem])
  await expect(
    main(page).getByRole("button", { name: "Snapshots" }),
  ).toBeFocused()
})
