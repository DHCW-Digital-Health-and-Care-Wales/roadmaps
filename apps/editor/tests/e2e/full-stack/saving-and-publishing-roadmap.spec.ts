import type { Page } from "@playwright/test"

import { addItem, openEditRoadmapDialog } from "../fixtures/form-dialogs"
import {
  main,
  move,
  quickAdd,
  roadmapFact,
  saveAndPublish,
  sendChanges,
  shownToday,
  titlesUnder,
} from "./fixtures/roadmap-journey"
import { addRoadmapAs, openRoadmapAs, reloadRoadmap } from "./fixtures/roadmaps"
import { CARYS, IWAN, expect, test } from "./fixtures/test"

// A roadmap's changes saved and published in one write through the real API ("Save and
// publish", STY-150 S4), a co-lead's conflicting changes reviewed, decided and published
// again, and a save whose answer is lost replayed under its key. Each test adds its own
// roadmap in Cwm Aur, its items under names new to each attempt. What the page shows of
// each outcome is held by the page tests; here, that each makes the round trip whole.

function notPublished(page: Page) {
  return main(page).getByText("Not published", { exact: true })
}

/** Sets the roadmap's Status in "Edit product details". */
async function editStatus(page: Page, status: string): Promise<void> {
  const about = await openEditRoadmapDialog(page)
  await about.getByRole("textbox", { name: "Status" }).fill(status)
  await about.getByRole("button", { name: "Done" }).click()
  await expect(about).toBeHidden()
}

test("a Product Lead saves and publishes a roadmap's changes, marked as updated today, each kept after a reload (S4)", async ({
  page,
}) => {
  const { title, suffix } = await addRoadmapAs(page, CARYS, "Bed Board")
  const board = `Ward board ${suffix}`
  await expect(notPublished(page)).toBeVisible()
  await editStatus(page, "Beta")
  await addItem(page, board, "Now")

  await saveAndPublish(page, { markUpdated: true })

  await expect(
    main(page)
      .getByRole("status")
      .filter({
        hasText: `Changes saved and ${title} published. The public site shows it after its next update.`,
      }),
  ).toBeVisible()
  await expect(
    main(page).getByText(/unpublished change|to save|private edit/),
  ).toHaveCount(0)
  await reloadRoadmap(page, title)
  await expect(notPublished(page)).toHaveCount(0)
  const today = await shownToday(page)
  for (const fact of ["Status: Beta", `Updated ${today}`]) {
    await expect(roadmapFact(page, fact)).toHaveText(fact)
  }
  await expect(titlesUnder(page, "Now")).toHaveText([board])
})

test("a co-lead's changes published first: the Product Lead's conflicting ones are reviewed, one kept and one theirs taken, and published again, kept after a reload (S4)", async ({
  page,
  otherPage,
}) => {
  // Two people, each in a browser of their own, and three writes read back.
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
  await sendChanges(page, "Save changes", "Changes saved")

  // The Admin, a co-lead, opens it as saved, then saves and publishes a Status and an
  // order of their own.
  await openRoadmapAs(otherPage, IWAN, added)
  await expect(titlesUnder(otherPage, "Now")).toHaveText([
    admissions,
    transfers,
    discharges,
  ])
  await editStatus(otherPage, "Live")
  await move(otherPage, discharges, "To the top")
  await saveAndPublish(otherPage)
  await expect(
    main(otherPage)
      .getByRole("status")
      .filter({ hasText: `Changes saved and ${title} published.` }),
  ).toBeVisible()

  // The Product Lead, on the page as it was, changes both too and is refused.
  await editStatus(page, "Beta")
  await move(page, transfers, "To the top")
  await saveAndPublish(page)

  const refusal = main(page)
    .getByRole("alert")
    .filter({ hasText: "Someone else has changed this roadmap too" })
  await expect(refusal).toBeFocused()
  await refusal.getByRole("button", { name: "Review the changes" }).click()
  const review = page.getByRole("dialog", {
    name: "Someone else has changed this roadmap too",
  })
  await expect(review.getByRole("button").first()).toBeFocused()
  await expect(review.getByRole("listitem").first()).toContainText(
    /Status.*Your change.*Beta.*Current text.*Live/,
  )

  await review
    .getByRole("button", { name: "Use theirs Product details: Status" })
    .click()
  await review.getByRole("button", { name: "Keep mine Now: Order" }).click()
  await expect(review).toContainText(
    "Every change is decided. Publish when you're ready.",
  )
  // The Close in its foot, after the corner's.
  await review
    .getByRole("button", { name: "Close", exact: true })
    .last()
    .click()
  await expect(review).toBeHidden()

  await sendChanges(
    page,
    "Publish changes",
    "Changes published. The public site shows them after its next update.",
  )

  // Theirs for the Status, mine for the order, published, as the API keeps them.
  for (const each of [page, otherPage]) {
    await reloadRoadmap(each, title)
    await expect(notPublished(each)).toHaveCount(0)
    await expect(roadmapFact(each, "Status: Live")).toHaveText("Status: Live")
    await expect(titlesUnder(each, "Now")).toHaveText([
      transfers,
      admissions,
      discharges,
    ])
  }
})

test("a save whose answer is lost after the API kept it is sent once more under its key, and kept once after a reload", async ({
  page,
}) => {
  const { title, suffix } = await addRoadmapAs(page, CARYS, "Bed Board")
  const board = `Ward board ${suffix}`
  await addItem(page, board, "Now")
  // The first save reaches the API, which keeps it and its key, and its answer is then
  // lost on the way back; any later one goes through untouched.
  const keys: (string | null)[] = []
  let kept: number | undefined
  await page.route("**/api/v1/tenants/*/roadmaps/*/save", async (route) => {
    keys.push(await route.request().headerValue("idempotency-key"))
    if (keys.length > 1) return route.continue()
    kept = (await route.fetch()).status()
    return route.abort("connectionreset")
  })

  await sendChanges(page, "Save changes", "Changes saved")

  expect(kept).toBe(200)
  expect(keys).toHaveLength(2)
  expect(keys[1]).toBe(keys[0])
  await reloadRoadmap(page, title)
  await expect(titlesUnder(page, "Now")).toHaveText([board])
})
