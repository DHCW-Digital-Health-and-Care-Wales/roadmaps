import type { Locator, Page } from "@playwright/test"

import {
  NHS_WALES_APP_DRAFT_SNAPSHOT,
  NHS_WALES_APP_PUBLISHED_SNAPSHOT,
} from "./fixtures/fake-api"
import { expect, test } from "./fixtures/test"

// Where the confirmation of a reviewed draft scrolls and starts focus, which jsdom cannot
// lay out (STY-304 S2, D3). What it says is held by roadmap-comparison-review.test.tsx.

test.use({ reducedMotion: "reduce" })

async function openConfirmation(page: Page) {
  await page.goto(
    `./#/dhcw/roadmaps/nhs-wales-app/compare/${NHS_WALES_APP_DRAFT_SNAPSHOT}/${NHS_WALES_APP_PUBLISHED_SNAPSHOT}`,
  )
  await page
    .getByRole("main")
    .getByRole("button", { name: "Publish this draft…" })
    .first()
    .click()
  const dialog = page.getByRole("dialog", { name: "Publish this draft?" })
  return {
    dialog,
    heading: dialog.getByRole("heading", { name: "Publish this draft?" }),
    summary: dialog.getByRole("heading", { name: "Changes to publish" }),
    lastRemoval: dialog.getByText("Older service 24"),
    publish: dialog.getByRole("button", { name: "Publish draft" }),
    cancel: dialog.getByRole("button", { name: "Cancel" }),
  }
}

const scrollTop = (element: Locator) =>
  element.evaluate(({ scrollTop: top }) => top)

test("opens at its top with focus on the heading where many removals push Cancel off a phone's screen, and scrolls as one piece (STY-304 S2)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  api.moreRemovals(24)
  await page.setViewportSize({ width: 375, height: 812 })
  const { dialog, heading, summary, lastRemoval, publish, cancel } =
    await openConfirmation(page)

  await expect(publish).toBeEnabled()
  await expect(heading).toBeFocused()
  await expect(summary).toBeInViewport({ ratio: 1 })
  await expect(cancel).not.toBeInViewport()
  expect(await scrollTop(dialog)).toBe(0)

  await lastRemoval.scrollIntoViewIfNeeded()
  await expect(lastRemoval).toBeInViewport({ ratio: 1 })
  await cancel.scrollIntoViewIfNeeded()
  await expect(publish).toBeInViewport({ ratio: 1 })
  await expect(cancel).toBeInViewport({ ratio: 1 })
  await expect(heading).not.toBeInViewport()
})

test("keeps its buttons in view with focus on Cancel on a wider screen, where only the text scrolls (STY-304 S2)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  api.moreRemovals(24)
  const { heading, summary, lastRemoval, publish, cancel } =
    await openConfirmation(page)

  await expect(publish).toBeEnabled()
  await expect(cancel).toBeFocused()
  await expect(summary).toBeInViewport({ ratio: 1 })
  await expect(lastRemoval).not.toBeInViewport()

  await lastRemoval.scrollIntoViewIfNeeded()
  await expect(lastRemoval).toBeInViewport({ ratio: 1 })
  await expect(heading).toBeInViewport({ ratio: 1 })
  await expect(publish).toBeInViewport({ ratio: 1 })
  await expect(cancel).toBeInViewport({ ratio: 1 })
})

test("keeps focus in sight as notices come and go while it opens (STY-304 S2)", async ({
  page,
  api,
}) => {
  api.signIn()
  api.draftAhead("nhs-wales-app")
  api.moreRemovals(2)
  api.failScratchRead("nhs-wales-app")
  await page.setViewportSize({ width: 375, height: 667 })
  let answer: (() => void) | undefined
  const answered = new Promise<void>((resolve) => {
    answer = resolve
  })
  await page.route("**/scratch", async (route) => {
    await answered
    await route.fallback()
  })
  const { dialog, heading, summary, cancel } = await openConfirmation(page)
  // The check of the publication pushes Cancel out of sight, and is over by now.
  await expect(
    dialog.getByText("Checking whether you have private edits…"),
  ).toBeVisible()
  await expect(cancel).toBeFocused()
  await expect(cancel).toBeInViewport({ ratio: 1 })

  answer?.()
  await expect(dialog.getByRole("button", { name: "Retry" })).toBeVisible()
  await expect(cancel).not.toBeInViewport({ ratio: 1 })
  await expect(heading).toBeFocused()
  await expect(summary).toBeInViewport({ ratio: 1 })
  expect(await scrollTop(dialog)).toBe(0)
})
