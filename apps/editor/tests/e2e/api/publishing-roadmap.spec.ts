import type { Page } from "@playwright/test"

import { expect, test } from "./fixtures/test"

// STY-142: a roadmap published, then unpublished, from its page in API mode, each by
// one bodyless write the fake API takes (S3). What the page shows of each outcome is
// held by the page tests, the request by the repository's; the round trip against the
// real API is `full-stack/publishing-roadmap.spec.ts`.

/** Chooses `action`, from the page or its More menu, then confirms it in its dialog. */
async function choose(page: Page, action: string, from: "page" | "menu") {
  const main = page.getByRole("main")
  if (from === "page") {
    await main.getByRole("button", { name: action }).click()
  } else {
    await main.getByRole("button", { name: "More", exact: true }).click()
    await page.getByRole("menuitem", { name: action }).click()
  }
  const dialog = page.getByRole("alertdialog")
  await dialog.getByRole("button", { name: action }).click()
  await expect(dialog).toBeHidden()
}

test("a Product Lead publishes a roadmap, then unpublishes it, each written once", async ({
  page,
  api,
}) => {
  api.signIn()
  const choosePharmacy = () =>
    api.roadmaps.get("dhcw")?.find(({ slug }) => slug === "choose-pharmacy")
  await page.goto("./#/dhcw/roadmaps/choose-pharmacy")
  const notPublished = page
    .getByRole("main")
    .getByText("Not published", { exact: true })
  await expect(notPublished).toBeVisible()

  await choose(page, "Publish roadmap", "page")

  await expect(notPublished).toHaveCount(0)
  expect(choosePharmacy()).toMatchObject({ published: true, revision: 2 })

  await choose(page, "Unpublish roadmap", "menu")

  await expect(notPublished).toBeVisible()
  expect(choosePharmacy()).toMatchObject({ published: false, revision: 3 })
})
