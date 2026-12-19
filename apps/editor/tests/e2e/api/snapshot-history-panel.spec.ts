import type { Locator } from "@playwright/test"

import { expect, test } from "./fixtures/test"

// Real-browser layout proofs for `SnapshotHistoryPanel` that jsdom cannot verify
// (`STY-188` S6, S8, D14): `DialogBody` owns scrolling under the `pinned` breakpoint
// (`>= 40rem` and `>= 500px`) while `DialogContent` owns scrolling on phones (375px)
// and short desktop windows (< 500px).

test.use({ reducedMotion: "reduce" })

async function activeScrollOwner(
  panel: Locator,
): Promise<{ owner: "body" | "content"; scrollTop: number }> {
  return panel.evaluate((content) => {
    const body = content.querySelector<HTMLElement>('[data-slot="dialog-body"]')
    if (
      body &&
      body.scrollHeight > body.clientHeight &&
      ["auto", "scroll"].includes(getComputedStyle(body).overflowY)
    ) {
      return { owner: "body" as const, scrollTop: body.scrollTop }
    }
    return { owner: "content" as const, scrollTop: content.scrollTop }
  })
}

async function scrollActiveContainer(
  panel: Locator,
  targetTop: number,
): Promise<{ owner: "body" | "content"; scrollTop: number }> {
  return panel.evaluate((content, top) => {
    const body = content.querySelector<HTMLElement>('[data-slot="dialog-body"]')
    if (
      body &&
      body.scrollHeight > body.clientHeight &&
      ["auto", "scroll"].includes(getComputedStyle(body).overflowY)
    ) {
      body.scrollTop = top
      return { owner: "body" as const, scrollTop: body.scrollTop }
    }
    content.scrollTop = top
    return { owner: "content" as const, scrollTop: content.scrollTop }
  }, targetTop)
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
  test(`preserves overflowing history reading position across reopen on ${label} (STY-188 S6, S8)`, async ({
    page,
    api,
  }) => {
    api.signIn()
    api.draftAhead("nhs-wales-app")
    api.moreSnapshots(10)

    await page.setViewportSize({ width, height })
    await page.goto("./#/dhcw/roadmaps/nhs-wales-app")

    const main = page.getByRole("main")
    await main.getByRole("button", { name: "Snapshots" }).click()
    const panel = page.getByRole("dialog", { name: "Snapshots" })
    await expect(
      panel.getByRole("button", { name: "Load older snapshots" }),
    ).toBeVisible()

    // Scroll the real overflowing container down and verify the expected layout owner scrolled.
    const scrolled = await scrollActiveContainer(panel, 220)
    expect(scrolled.owner).toBe(expectedOwner)
    expect(scrolled.scrollTop).toBeGreaterThan(100)

    if (pinnedFilter) {
      // Under pinned desktop, the filter bar stays above the scrolling body, so switching
      // to Published versions and back to All snapshots preserves the All reading position.
      await panel.getByRole("button", { name: "Published versions" }).click()
      await expect(
        panel.getByRole("button", { name: "Published versions" }),
      ).toHaveAttribute("aria-pressed", "true")
      await panel.getByRole("button", { name: "All snapshots" }).click()
      await expect
        .poll(async () => (await activeScrollOwner(panel)).scrollTop)
        .toBeGreaterThanOrEqual(scrolled.scrollTop - 2)
      await panel.getByRole("button", { name: "Done" }).click()
    } else {
      // Below the pinned breakpoint, DialogContent scrolls as one piece; closing with
      // Escape leaves the reader's scroll position undisturbed.
      await page.keyboard.press("Escape")
    }
    await expect(panel).toBeHidden()

    // Reopen from the draft: active container restores scrollTop and keeps focus inside.
    await main.getByRole("button", { name: "Snapshots" }).click()
    const reopened = page.getByRole("dialog", { name: "Snapshots" })
    await expect(
      reopened.getByRole("list", { name: "Snapshots" }),
    ).toBeVisible()
    await expect
      .poll(async () => (await activeScrollOwner(reopened)).scrollTop)
      .toBeGreaterThanOrEqual(scrolled.scrollTop - 2)
    await expect(reopened.locator(":focus")).toHaveCount(1)

    // Closing returns focus to the draft header's Snapshots trigger.
    await page.keyboard.press("Escape")
    await expect(reopened).toBeHidden()
    await expect(main.getByRole("button", { name: "Snapshots" })).toBeFocused()
  })
}
