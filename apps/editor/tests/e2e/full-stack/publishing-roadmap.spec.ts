import type { Page } from "@playwright/test"

import { choosePublishedState } from "../fixtures/published-state"
import { addRoadmapAs, reloadRoadmap } from "./fixtures/roadmaps"
import { CARYS, expect, test } from "./fixtures/test"

// Publishing and unpublishing a roadmap through the real API (STY-142 S4): each state
// read back after a reload, and the published one on the list. Each test adds its own
// roadmap in Cwm Aur, under a short name new to each attempt, so parallel specs and
// CI's retries never meet it, and DHCW's seeded list stays as `seeded-roadmaps.spec.ts`
// reads it. Its Product Lead is assigned the roadmap they add. One write's round trip
// each way: who may publish is the API's rule (ADR-019), held by its own tests, and
// that its answer reaches the page by `roadmap-rights.spec.ts`. What the page shows of
// each outcome is held by the page tests.

function main(page: Page) {
  return page.getByRole("main")
}

function notPublished(page: Page) {
  return main(page).getByText("Not published", { exact: true })
}

/** The roadmap's entry in the tenant's list. */
function listEntry(page: Page, title: string) {
  return main(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: title }) })
}

test("a Product Lead publishes a roadmap they added, then unpublishes it, each kept after a reload", async ({
  page,
}) => {
  const { title } = await addRoadmapAs(page, CARYS, "Bed Board")
  await expect(notPublished(page)).toBeVisible()

  await choosePublishedState(page, "Publish roadmap", "page")

  await expect(notPublished(page)).toHaveCount(0)
  await reloadRoadmap(page, title)
  await expect(notPublished(page)).toHaveCount(0)
  await page.goto("./#/cwm-aur/")
  await expect(listEntry(page, title)).toBeVisible()
  await expect(listEntry(page, title).getByText("Not published")).toHaveCount(0)
  await listEntry(page, title).getByRole("link", { name: title }).click()

  await choosePublishedState(page, "Unpublish roadmap", "menu")

  await expect(notPublished(page)).toBeVisible()
  await reloadRoadmap(page, title)
  await expect(notPublished(page)).toBeVisible()
  await page.goto("./#/cwm-aur/")
  await expect(listEntry(page, title).getByText("Not published")).toBeVisible()
})
