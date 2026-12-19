import type { Locator, Page } from "@playwright/test"

import { addItem } from "../fixtures/form-dialogs"
import { main, publishRoadmap, saveDraft } from "./fixtures/roadmap-journey"
import { addRoadmapAs } from "./fixtures/roadmaps"
import { CARYS, expect, test } from "./fixtures/test"

// Real-API round trip for Pass 3 Design 1C roadmap card cues (`STY-189` S1, S4):
// proves what jsdom cannot — that a confirmed private edit persists as `hasScratch: true`
// across a full browser reload, that saving clears `hasScratch`, and that a published
// roadmap with a newer saved draft surfaces `hasUnpublishedChanges: true` on reload.
// Publication rollback and unpublish list-cache patches are held by
// `use-snapshot-publication-review.test.tsx`, `use-unpublish-roadmap.test.tsx`,
// `roadmap-change-cues.test.ts` and `choosing-published-version.spec.ts`; Tab B stale
// refresh and access loss are held by `use-roadmap-change-cues.test.tsx` and
// `held-state.test.ts`; Viewer isolation is held by `roadmaps-page-change-cues.test.tsx`
// and the API authorisation suite.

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

test("persists private-edit and unpublished-draft card cues across reloads against the real API (STY-189 S1, S4)", async ({
  page,
}) => {
  const { title, suffix } = await addRoadmapAs(page, CARYS, "Care Triage")
  const v1Item = `Clinic triage ${suffix}`
  const v2Item = `Discharge letters ${suffix}`

  // Never published: Not published only, no change cues.
  const initialCard = await openRoadmapsList(page, title)
  await expect(
    initialCard.getByText("Not published", { exact: true }),
  ).toBeVisible()
  await expect(
    initialCard.getByText("Your private edits", { exact: true }),
  ).toHaveCount(0)

  // Confirmed private edit persists across reload from server `hasScratch: true`.
  await initialCard.getByRole("link", { name: title, exact: true }).click()
  await expect(
    main(page).getByRole("heading", { level: 1, name: title }),
  ).toBeVisible()
  await addItem(page, v1Item, "Now")
  await expect(main(page).getByText(/Saved privately/)).toBeVisible()

  await page.getByRole("link", { name: "All roadmaps" }).click()
  await expect(
    cardFor(page, title).getByText("Your private edits", { exact: true }),
  ).toBeVisible()
  await page.reload()
  await expect(
    cardFor(page, title).getByText("Your private edits", { exact: true }),
  ).toBeVisible()

  // Save v1 + publish v1 clears both Not published and Your private edits.
  await cardFor(page, title)
    .getByRole("link", { name: title, exact: true })
    .click()
  await saveDraft(page)
  await publishRoadmap(page, title)

  const publishedCard = await openRoadmapsList(page, title)
  await expect(
    publishedCard.getByText("Not published", { exact: true }),
  ).toHaveCount(0)
  await expect(
    publishedCard.getByText("Your private edits", { exact: true }),
  ).toHaveCount(0)
  await expect(
    publishedCard.getByText("Unpublished draft changes", { exact: true }),
  ).toHaveCount(0)

  // Save v2 after publishing v1 surfaces Unpublished draft changes on reload.
  await publishedCard.getByRole("link", { name: title, exact: true }).click()
  await addItem(page, v2Item, "Next")
  await saveDraft(page)

  await openRoadmapsList(page, title)
  await page.reload()
  const draftAheadCard = cardFor(page, title)
  await expect(
    draftAheadCard.getByText("Unpublished draft changes", { exact: true }),
  ).toBeVisible()
  await expect(
    draftAheadCard.getByText("Your private edits", { exact: true }),
  ).toHaveCount(0)
})
