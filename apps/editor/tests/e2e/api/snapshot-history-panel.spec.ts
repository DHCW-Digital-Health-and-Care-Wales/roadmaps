import type { Locator } from "@playwright/test"

import { clickOutside } from "../fixtures/dialogs"
import { openMenu } from "../fixtures/menus"
import { NHS_WALES_APP_DRAFT_SNAPSHOT } from "./fixtures/fake-api"
import { expect, test } from "./fixtures/test"

// Real-browser layout and focus proofs for `SnapshotHistoryPanel` that jsdom cannot
// verify (`STY-188` S6, S8, D14): `DialogBody` owns scrolling under the `pinned`
// breakpoint (`>= 40rem` and `>= 500px`) while `DialogContent` owns scrolling on
// phones (375px) and short desktop windows (< 500px), and reopening at a restored
// offset must leave keyboard focus on a visible control inside the viewport.

test.use({ reducedMotion: "reduce" })

async function activeScroll(
  panel: Locator,
  top?: number,
): Promise<{ owner: "body" | "content"; scrollTop: number }> {
  return panel.evaluate((content, targetTop) => {
    const body = content.querySelector<HTMLElement>('[data-slot="dialog-body"]')
    const bodyScrolls =
      body !== null &&
      body.scrollHeight > body.clientHeight &&
      ["auto", "scroll"].includes(getComputedStyle(body).overflowY)
    const owner = bodyScrolls ? ("body" as const) : ("content" as const)
    const container = bodyScrolls ? body : content
    if (targetTop !== null) {
      container.scrollTop = targetTop
    }
    return { owner, scrollTop: container.scrollTop }
  }, top ?? null)
}

for (const { label, width, height, expectedOwner, pinnedFilter } of [
  {
    label: "375px phone bottom sheet",
    width: 375,
    height: 812,
    expectedOwner: "content" as const,
    pinnedFilter: false,
  },
  {
    label: "short desktop window (< 500px height)",
    width: 1280,
    height: 460,
    expectedOwner: "content" as const,
    pinnedFilter: false,
  },
  {
    label: "pinned desktop side panel",
    width: 1280,
    height: 800,
    expectedOwner: "body" as const,
    pinnedFilter: true,
  },
]) {
  test(`preserves overflowing history reading position with visible focus across reopen on ${label} (STY-188 S6, S8)`, async ({
    page,
    api,
  }) => {
    api.signIn()
    api.draftAhead("nhs-wales-app")
    api.moreSnapshots(10)

    await page.setViewportSize({ width, height })
    await page.goto("./#/dhcw/roadmaps/nhs-wales-app")

    const main = page.getByRole("main")
    // On a phone it is in Manage (STY-316 S13).
    const opener = main.getByRole("button", {
      name: width < 768 ? "Manage" : "History",
      exact: true,
    })
    const openHistory = async () => {
      if (width >= 768) return opener.click()
      const menu = await openMenu(opener)
      await menu.getByRole("menuitem", { name: "History" }).click()
    }
    await openHistory()
    const panel = page.getByRole("dialog", { name: "Version history" })
    await expect(
      panel.getByRole("button", { name: "Load older versions" }),
    ).toBeVisible()

    // Scroll the real overflowing container down and verify the expected layout owner scrolled.
    const scrolled = await activeScroll(panel, 220)
    expect(scrolled.owner).toBe(expectedOwner)
    expect(scrolled.scrollTop).toBeGreaterThan(100)

    if (pinnedFilter) {
      // Under pinned desktop, the filter bar stays above the scrolling body, so switching
      // to Published versions and back to All versions preserves the All reading position.
      await panel.getByRole("button", { name: "Published versions" }).click()
      await expect(
        panel.getByRole("button", { name: "Published versions" }),
      ).toHaveAttribute("aria-pressed", "true")
      await panel.getByRole("button", { name: "All versions" }).click()
      await expect
        .poll(async () => (await activeScroll(panel)).scrollTop)
        .toBeGreaterThanOrEqual(scrolled.scrollTop - 2)
      // A click on the page beside it leaves it open, as every side panel (STY-078 S4).
      await clickOutside(page, panel)
      await expect(panel).toBeVisible()
      await panel.getByRole("button", { name: "Done" }).click()
    } else {
      // Below the pinned breakpoint, DialogContent scrolls as one piece; closing with
      // Escape leaves the reader's scroll position undisturbed.
      await page.keyboard.press("Escape")
    }
    await expect(panel).toBeHidden()

    // Reopen from the draft: active container restores scrollTop AND focus stays in viewport.
    await openHistory()
    const reopened = page.getByRole("dialog", { name: "Version history" })
    await expect(
      reopened.getByRole("list", { name: "Saved versions" }),
    ).toBeVisible()
    await expect
      .poll(async () => (await activeScroll(reopened)).scrollTop)
      .toBeGreaterThanOrEqual(scrolled.scrollTop - 2)
    await expect(reopened.locator(":focus")).toHaveCount(1)
    await expect(reopened.locator(":focus")).toBeInViewport({ ratio: 1 })

    // Closing returns focus to what opened it.
    await page.keyboard.press("Escape")
    await expect(reopened).toBeHidden()
    await expect(opener).toBeFocused()
  })
}

test("keeps focus on a visible row in viewport when reopening from a snapshot whose Viewing row was scrolled out of view (STY-188 S6, S8)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  api.moreSnapshots(10)

  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(
    `./#/dhcw/roadmaps/nhs-wales-app/snapshots/${NHS_WALES_APP_DRAFT_SNAPSHOT}`,
  )

  const main = page.getByRole("main")
  await main.getByRole("button", { name: "History", exact: true }).click()
  const panel = page.getByRole("dialog", { name: "Version history" })
  await expect(
    panel.locator('[data-slot="snapshot-row-viewing"] strong'),
  ).toBeVisible()

  // Scroll down past the top Viewing row so it leaves the visible scrollport.
  const scrolled = await activeScroll(panel, 300)
  expect(scrolled.scrollTop).toBeGreaterThan(200)
  await expect(
    panel.locator('[data-slot="snapshot-row-viewing"] strong'),
  ).not.toBeInViewport()

  await panel.getByRole("button", { name: "Done" }).click()
  await expect(panel).toBeHidden()

  // Reopen: reading position stays at ~300px AND focus lands on a visible control in viewport.
  await main.getByRole("button", { name: "History", exact: true }).click()
  const reopened = page.getByRole("dialog", { name: "Version history" })
  await expect(
    reopened.getByRole("list", { name: "Saved versions" }),
  ).toBeVisible()
  await expect
    .poll(async () => (await activeScroll(reopened)).scrollTop)
    .toBeGreaterThanOrEqual(scrolled.scrollTop - 2)
  const focused = reopened.locator(":focus")
  await expect(focused).toHaveCount(1)
  await expect(focused).toBeInViewport({ ratio: 1 })
  await expect(
    reopened.locator('[data-slot="snapshot-row-viewing"] strong'),
  ).not.toBeFocused()
})

test("preserves a saved scroll position of 0 and focuses a visible top row when the Viewing row sits below the viewport (STY-188 S6, S8)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  api.moreSnapshots(10)

  await page.setViewportSize({ width: 1280, height: 600 })
  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")

  const main = page.getByRole("main")
  await main.getByRole("button", { name: "History", exact: true }).click()
  const initialPanel = page.getByRole("dialog", { name: "Version history" })
  const rows = initialPanel
    .getByRole("list", { name: "Saved versions" })
    .getByRole("link")
  await expect(rows).toHaveCount(10)

  // Open the 10th (oldest on page 1) snapshot so its Viewing row sits below scrollTop = 0.
  await rows.nth(9).click()
  await expect(initialPanel).toBeHidden()
  await expect(
    main.getByRole("region", { name: "Earlier version" }),
  ).toBeVisible()

  await main.getByRole("button", { name: "History", exact: true }).click()
  const panel = page.getByRole("dialog", { name: "Version history" })
  const viewing = panel.locator('[data-slot="snapshot-row-viewing"] strong')
  await expect(viewing).toBeVisible()

  // Scroll back to the very top (scrollTop = 0) so the Viewing row leaves the viewport.
  const atTop = await activeScroll(panel, 0)
  expect(atTop.scrollTop).toBe(0)
  await expect(viewing).not.toBeInViewport()

  await panel.getByRole("button", { name: "Done" }).click()
  await expect(panel).toBeHidden()

  // Reopen: saved offset 0 is preserved (Base UI must not scroll back down to Viewing)
  // and keyboard focus lands on a visible control inside the viewport.
  await main.getByRole("button", { name: "History", exact: true }).click()
  const reopened = page.getByRole("dialog", { name: "Version history" })
  await expect(
    reopened.getByRole("list", { name: "Saved versions" }),
  ).toBeVisible()
  await expect
    .poll(async () => (await activeScroll(reopened)).scrollTop)
    .toBe(0)
  const focused = reopened.locator(":focus")
  await expect(focused).toHaveCount(1)
  await expect(focused).toBeInViewport({ ratio: 1 })
  await expect(
    reopened.locator('[data-slot="snapshot-row-viewing"] strong'),
  ).not.toBeFocused()
})

for (const width of [375, 1280]) {
  test(`returning from a version at ${String(width)}px keeps what opens its history in view (STY-294 S2, STY-316 S13)`, async ({
    page,
    api,
  }) => {
    api.signIn()
    api.draftAhead("nhs-wales-app")
    await page.setViewportSize({ width: 1280, height: 600 })
    await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
    const main = page.getByRole("main")
    const history = main.getByRole("button", { name: "History", exact: true })
    const header = main.locator('[data-slot="sticky-header"]')
    const now = main.getByRole("heading", { name: "Now", exact: true })
    await expect(now).toBeVisible()
    await page.evaluate(() => document.fonts.ready)

    // Just past the desktop header, the taller phone header would still be in flow.
    const offset = await header.evaluate((element) => {
      window.scrollTo(0, element.getBoundingClientRect().bottom + 6)
      return window.scrollY
    })
    await expect(header).toHaveAttribute("data-stuck", "true")
    await history.click()
    await page
      .getByRole("dialog", { name: "Version history" })
      .getByRole("link")
      .first()
      .click()
    const back = main.getByRole("link", { name: "Back to shared draft" })
    await expect(back).toBeVisible()
    await page.setViewportSize({ width, height: 600 })
    await back.click()

    await expect(now).toBeVisible()
    const opener =
      width === 1280
        ? history
        : main.getByRole("button", { name: "Manage", exact: true })
    await expect(opener).toBeFocused()
    await expect(opener).toBeInViewport({ ratio: 1 })
    if (width === 1280) {
      await expect(header).toHaveAttribute("data-stuck", "true")
      expect(await page.evaluate(() => window.scrollY)).toBe(offset)
    }
  })
}
