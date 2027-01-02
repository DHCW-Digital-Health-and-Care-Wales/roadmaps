import type { Page } from "@playwright/test"

import { addItem, backToTop } from "../fixtures/form-dialogs"
import { boxesOf, scrollsSideways } from "../fixtures/layout"
import { switchLanguage } from "../fixtures/look"
import { openMenu } from "../fixtures/menus"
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
// `1B` Version history panel (`STY-188` S1, S6, S7, S8; `STY-251` S1–S2):
// - Real round trip (`View published version` -> `F · Framed paper` -> `Copy link`
//   clipboard -> `Back to shared draft`) proving real browser scroll restoration, return
//   focus, and preserved live scratch edits.
// - Signed-out colleague following the copied link through mock OIDC sign-in and landing
//   directly on that exact snapshot even after another version has since been published.
// - History panel `All versions` / `Published versions` server filtering against the real
//   API, co-lead republish reconciliation on reopen, preserved private edits + focus on
//   return, and Welsh (`cy`) 375px phone bottom sheet with zero horizontal overflow.
// Role-based control hiding, recovery state panels and light/dark axe scans live in
// `roadmap-snapshot-page.test.tsx`, `snapshot-history-panel.test.tsx` and
// `tests/e2e/api/accessibility.spec.ts`.

test("opens published snapshot via real API, restores scroll and focus on return, copies canonical link, and preserves deep links across sign-in after republishing (STY-229 S2, S8; STY-278 S7, S11)", async ({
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

  // What the public sees against that draft, and back (STY-278 S7, S11).
  await backToTop(page)
  const seeChanges = main(page)
    .locator("[data-slot=sticky-header]")
    .getByRole("link", { name: "Review changes" })
  await seeChanges.click()
  await expect(
    main(page).getByRole("region", { name: "Review changes" }),
  ).toBeFocused()
  const changed = main(page).getByRole("article")
  await expect(changed).toHaveCount(1)
  await expect(changed.getByRole("heading")).toHaveText(itemV2)
  await expect(changed.getByText("Added", { exact: true })).toBeVisible()
  const comparisonUrl = page.url()
  await main(page).getByRole("link", { name: "Back to shared draft" }).click()
  await expect(seeChanges).toBeFocused()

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

  // From v1, what the public sees now, then any other save, and back to v1 (STY-286).
  const compareWith = main(otherPage).getByRole("button", {
    name: "Compare with…",
  })
  const versionAdded = main(otherPage)
    .getByRole("article")
    .filter({ hasText: "Added" })
    .getByRole("heading")
  await (
    await openMenu(compareWith)
  )
    .getByRole("menuitem", { name: /^What the public sees now/ })
    .click()
  await expect(versionAdded).toHaveText([itemV2, privateItem])
  await (
    await openMenu(compareWith)
  )
    .getByRole("menuitem", { name: "Another version…" })
    .click()
  await otherPage
    .getByRole("dialog", { name: "Version history" })
    .getByRole("listitem")
    .filter({ hasText: `Draft v2 ${suffix}` })
    .getByRole("link")
    .click()
  await expect(versionAdded).toHaveText([itemV2])
  await (
    await openMenu(compareWith)
  )
    .getByRole("menuitem", { name: "Stop comparing" })
    .click()
  await expect(otherPage).toHaveURL(copiedUrl)

  // The comparison's link still opens those two versions, not v3 (STY-278 S7).
  await otherPage.goto(comparisonUrl)
  await expect(
    main(otherPage).getByRole("article").getByRole("heading"),
  ).toHaveText(itemV2)

  await expect(
    main(otherPage).getByRole("button", { name: /Publish this draft/ }),
  ).toHaveCount(0)

  // Publish the reviewed save against the previous publication (STY-293 S3).
  await addItem(page, `Reminders ${suffix}`, "Next")
  await saveDraft(page, { note: "Review reminders" })
  await backToTop(page)
  // Publishing removes Review changes. Restore visible focus even from a partial scroll.
  const heading = main(page).getByRole("heading", { level: 1 })
  await heading.evaluate((el) => {
    window.scrollBy(0, el.getBoundingClientRect().bottom + 4)
  })
  await expect(heading).not.toBeInViewport()
  await expect(seeChanges).toBeInViewport()
  await seeChanges.click()
  await main(page)
    .getByRole("button", { name: "Publish this draft…" })
    .first()
    .click()
  const confirmation = page.getByRole("dialog", { name: "Publish this draft?" })
  await confirmation.getByRole("button", { name: "Publish draft" }).click()
  await expect(
    main(page).getByText(/Published the version saved on/),
  ).toBeVisible()
  await expect(
    main(page).getByRole("button", { name: "Publish this draft…" }),
  ).toHaveCount(0)
  await main(page).getByRole("link", { name: "Back to shared draft" }).click()
  await expect(seeChanges).toHaveCount(0)
  await expect(heading).toBeFocused()
  await expect(heading).toBeInViewport({ ratio: 1 })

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

const SM_BREAKPOINT = 640

interface PinnedHeaderWords {
  expectedHeading: string
  readOnly: string
  backLabel: string
  copyLabel: string
  viewportWidth: number
}

/** **Read only** sits beside **Copy link**, or on a phone after the save time until stuck. */
async function expectReadOnlyWords(
  page: Page,
  options: PinnedHeaderWords,
  { stuck }: { stuck: boolean },
) {
  const banner = main(page).getByRole("region", {
    name: options.expectedHeading,
  })
  const heading = banner.getByText(options.expectedHeading, { exact: true })
  const savedTime = banner.locator("time")
  const header = main(page).locator('[data-slot="snapshot-sticky-header"]')
  const words = main(page).getByText(options.readOnly, { exact: true })
  const back = main(page).getByRole("link", { name: options.backLabel })
  const copy = main(page).getByRole("button", { name: options.copyLabel })

  // Once in what a screen reader is given, in sight or not.
  await expect
    .poll(async () => (await header.ariaSnapshot()).split(options.readOnly))
    .toHaveLength(2)
  expect(await scrollsSideways(page)).toBe(false)

  if (options.viewportWidth >= SM_BREAKPOINT) {
    await expect(words).toBeInViewport({ ratio: 1 })
    const [backBox, wordsBox, copyBox] = await boxesOf(back, words, copy)
    // One row: back to the draft, then the words, then Copy link.
    expect(wordsBox.x).toBeGreaterThanOrEqual(backBox.right)
    expect(copyBox.x).toBeGreaterThanOrEqual(wordsBox.right)
    expect(wordsBox.y).toBeLessThan(backBox.bottom)
    expect(backBox.y).toBeLessThan(wordsBox.bottom)
    expect(wordsBox.y).toBeLessThan(copyBox.bottom)
    expect(copyBox.y).toBeLessThan(wordsBox.bottom)
    return
  }

  const [timeBox, wordsBox] = await boxesOf(savedTime, words)
  if (stuck) {
    await expect(heading).toBeInViewport({ ratio: 1 })
    await expect(savedTime).toBeInViewport({ ratio: 1 })
    // Out of sight, so the header is no taller, but still there for a screen reader.
    expect(wordsBox.width).toBeLessThanOrEqual(2)
    expect(wordsBox.height).toBeLessThanOrEqual(2)
    return
  }
  await expect(words).toBeInViewport({ ratio: 1 })
  const follows = wordsBox.x >= timeBox.right || wordsBox.y >= timeBox.bottom
  expect(follows).toBe(true)
}

async function expectSlimPinnedHeader(page: Page, options: PinnedHeaderWords) {
  await backToTop(page)
  await expectReadOnlyWords(page, options, { stuck: false })

  await page.evaluate(() => {
    window.scrollTo(0, 800)
  })
  const pinnedHeader = page.locator(
    '[data-slot="snapshot-sticky-header"][data-stuck="true"]',
  )
  await expect(pinnedHeader).toBeVisible()
  await expect(
    pinnedHeader.getByRole("link", { name: options.backLabel }),
  ).toBeInViewport({ ratio: 1 })
  await expect(
    pinnedHeader.getByRole("button", { name: options.copyLabel }),
  ).toBeInViewport({ ratio: 1 })
  await expectReadOnlyWords(page, options, { stuck: true })

  // S4 (D5): title, navigation menu, Refresh, placement links, Jump to and Compact/Card view stay out of the pinned header.
  await expect(pinnedHeader.getByRole("heading", { level: 1 })).toHaveCount(0)
  await expect(
    pinnedHeader.getByRole("button", { name: /^(Menu|Dewislen)\b/ }),
  ).toHaveCount(0)
  await expect(
    pinnedHeader.getByRole("button", { name: /^(Refresh|Adnewyddu)$/ }),
  ).toHaveCount(0)
  await expect(pinnedHeader.getByRole("navigation")).toHaveCount(0)
  await expect(
    pinnedHeader.getByRole("button", { name: /^(Jump to|Neidio i)\b/ }),
  ).toHaveCount(0)
  await expect(
    pinnedHeader.getByRole("button", {
      name: /^(Compact view|Card view|Golwg gryno|Golwg cardiau)$/,
    }),
  ).toHaveCount(0)

  // Title scrolled out of view and usePinnedInset set --pinned-top to the slim header's height.
  const [pinnedBox, titleBox] = await boxesOf(
    pinnedHeader,
    main(page).getByRole("heading", { level: 1 }),
  )
  expect(titleBox.bottom).toBeLessThanOrEqual(pinnedBox.bottom)
  const pinnedTop = await page.evaluate(() =>
    Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue(
        "--pinned-top",
      ),
    ),
  )
  expect(Math.abs(pinnedTop - pinnedBox.height)).toBeLessThanOrEqual(2)
  expect(await scrollsSideways(page)).toBe(false)
}

test("says Read only beside Copy link, or after the save time on a phone, under a slim pinned header (STY-229 S6; STY-250 S3–S5; STY-305 S1–S3)", async ({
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
    `Consultant review ${suffix}`,
    `Discharge summary ${suffix}`,
  ])
  await addItem(page, `Waiting list sync ${suffix}`, "Next")
  await addItem(page, `Analytics export ${suffix}`, "Later")
  await saveAndPublish(page, title, {
    markUpdated: true,
    note: `Published referral workflow ${suffix}`,
  })

  // S1 (D1–D2): a published latest draft (no newer draft save) still uses F · Framed paper
  // with heading "Published version" and zero "Latest draft" text.
  await backToTop(page)
  await main(page).getByRole("link", { name: "View published version" }).click()
  const publishedLatestBanner = main(page).getByRole("region", {
    name: "Published version",
  })
  await expect(publishedLatestBanner).toBeVisible()
  await expect(
    main(page).locator('[data-slot="framed-paper-snapshot"]'),
  ).toBeVisible()
  await expect(publishedLatestBanner.getByText("Latest draft")).toHaveCount(0)

  const englishHeader = {
    expectedHeading: "Published version",
    readOnly: "Read only",
    backLabel: "Back to shared draft",
    copyLabel: "Copy link to this saved version",
  }

  // Desktop 1280px (en).
  await page.setViewportSize({ width: 1280, height: 800 })
  await expectSlimPinnedHeader(page, { ...englishHeader, viewportWidth: 1280 })

  // 1024px with sidebar open, then collapsed (en).
  await page.setViewportSize({ width: 1024, height: 800 })
  await expectSlimPinnedHeader(page, { ...englishHeader, viewportWidth: 1024 })
  await page.getByRole("button", { name: "Fold the navigation" }).click()
  await expectSlimPinnedHeader(page, { ...englishHeader, viewportWidth: 1024 })
  await page.getByRole("button", { name: "Open the navigation" }).click()

  // Tablet, then the narrowest phone (en).
  await page.setViewportSize({ width: 768, height: 900 })
  await expectSlimPinnedHeader(page, { ...englishHeader, viewportWidth: 768 })

  await page.setViewportSize({ width: 320, height: 700 })
  await expectSlimPinnedHeader(page, { ...englishHeader, viewportWidth: 320 })

  // The same two in Welsh, whose words are longer.
  await backToTop(page)
  await switchLanguage(page, "cy")

  const welshHeader = {
    expectedHeading: "Fersiwn a gyhoeddwyd",
    readOnly: "Darllen yn unig",
    backLabel: "Yn ôl at y drafft a rennir",
    copyLabel: "Copïo'r ddolen i'r fersiwn hon a gadwyd",
  }

  await page.setViewportSize({ width: 768, height: 900 })
  await expectSlimPinnedHeader(page, { ...welshHeader, viewportWidth: 768 })

  await page.setViewportSize({ width: 320, height: 700 })
  await expectSlimPinnedHeader(page, { ...welshHeader, viewportWidth: 320 })
})

test("filters Published versions against the real API, reconciles co-lead republishing with focus intact, and fits a 375px Welsh bottom sheet (STY-188 S1, S6, S7, S8)", async ({
  page,
  otherPage,
}) => {
  const added = await addRoadmapAs(page, CARYS, "Diagnostic Imaging")
  const { title, suffix, slug } = added
  const itemV1 = `Scan requests v1 ${suffix}`
  const itemV2 = `Radiology alerts v2 ${suffix}`
  const v1Note = `Board-approved imaging release ${suffix}`
  const v2Note = `Interim draft ahead of publication ${suffix}`
  const coLeadNote = `Co-lead urgent republish ${suffix}`

  // Publish v1, then save unpublished draft v2 so All versions and Published versions diverge.
  await addItem(page, itemV1, "Now")
  await saveAndPublish(page, title, { markUpdated: true, note: v1Note })
  await addItem(page, itemV2, "Next")
  await saveDraft(page, { note: v2Note })

  await page.setViewportSize({ width: 1280, height: 800 })
  await backToTop(page)
  await main(page).getByRole("button", { name: "History", exact: true }).click()
  const panel = page.getByRole("dialog", { name: "Version history" })
  const list = panel.getByRole("list", { name: "Saved versions" })
  await expect(list.getByRole("listitem")).toHaveCount(3)

  // Real-API server filtering (`publishedOnly=true`): only published v1 is returned.
  await panel.getByRole("button", { name: "Published versions" }).click()
  await expect(list.getByRole("listitem")).toHaveCount(1)
  await list.getByRole("link").first().click()
  await expect(page).toHaveURL(
    new RegExp(`#/cwm-aur/roadmaps/${slug}/snapshots/[0-9a-f-]+$`),
  )
  await expect(
    main(page).getByRole("region", { name: "Published version" }),
  ).toBeVisible()

  // The item's own history on it, from the real API: the save that added it (STY-282).
  await main(page)
    .getByRole("button", { name: `History of ${itemV1}` })
    .click()
  const itemHistory = page.getByRole("dialog", { name: "Item history" })
  const saves = itemHistory
    .getByRole("list", { name: "Saved versions" })
    .getByRole("listitem")
  await expect(saves).toHaveCount(1)
  await expect(saves.getByText("Added to Now")).toBeVisible()
  await expect(saves.getByText("Viewing", { exact: true })).toBeVisible()
  await expect(saves.getByText(v1Note)).toBeVisible()
  await itemHistory.getByRole("button", { name: "Done" }).click()
  await expect(itemHistory).toBeHidden()

  // The product details', which this version left alone but for Last updated (STY-289 S8).
  await main(page)
    .getByRole("button", { name: "Product details", exact: true })
    .click()
  await main(page)
    .getByRole("button", { name: "History of the product details" })
    .click()
  const productHistory = page.getByRole("dialog", {
    name: "Product details history",
  })
  const versions = productHistory
    .getByRole("list", { name: "Saved versions" })
    .getByRole("listitem")
  await expect(versions).toHaveCount(2)
  await expect(versions.first()).toContainText(
    "No change to the product details.",
  )
  await expect(versions.last()).toContainText("Roadmap created")
  await expect(versions.last()).toContainText(title)
  await productHistory.getByRole("button", { name: "Done" }).click()
  await expect(productHistory).toBeHidden()

  // Meanwhile Iwan (Cwm Aur Admin) publishes v3 against the real API.
  await otherPage.goto(`./#/cwm-aur/roadmaps/${slug}`)
  await signInAs(otherPage, IWAN)
  await addItem(otherPage, `Pathology feed v3 ${suffix}`, "Now")
  await saveAndPublish(otherPage, title, { note: coLeadNote })

  // Reopen History: server returns both published versions and real browser focuses Viewing row.
  await main(page).getByRole("button", { name: "History", exact: true }).click()
  const reopened = page.getByRole("dialog", { name: "Version history" })
  await expect(
    reopened
      .getByRole("list", { name: "Saved versions" })
      .getByRole("listitem"),
  ).toHaveCount(2)
  await expect(
    reopened.locator('[data-slot="snapshot-row-viewing"] strong'),
  ).toBeFocused()
  await reopened.getByRole("button", { name: "Done" }).click()
  await expect(reopened).toBeHidden()

  // Welsh 375px phone bottom sheet: fits viewport with zero horizontal overflow.
  await switchLanguage(page, "cy")
  await page.setViewportSize({ width: 375, height: 812 })
  await main(page).getByRole("button", { name: "Hanes", exact: true }).click()
  const welshSheet = page.getByRole("dialog", { name: "Hanes fersiynau" })
  await expect(welshSheet.getByText(coLeadNote)).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)
  await welshSheet.getByRole("button", { name: "Wedi gorffen" }).click()
  await expect(welshSheet).toBeHidden()

  // Return to shared draft restores keyboard focus to Manage, which holds History on a phone.
  await switchLanguage(page, "en")
  await main(page).getByRole("link", { name: "Back to shared draft" }).click()
  await expect(page).toHaveURL(new RegExp(`#/cwm-aur/roadmaps/${slug}$`))
  await expect(
    main(page).getByRole("button", { name: "Manage", exact: true }),
  ).toBeFocused()
})
