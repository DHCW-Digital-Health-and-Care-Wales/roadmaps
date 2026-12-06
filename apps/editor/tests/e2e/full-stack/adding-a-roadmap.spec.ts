import type { Page } from "@playwright/test"

import { CARYS, HUW, expect, signInAs, test } from "./fixtures/test"

// Adding a roadmap through the real API (STY-129 S4): the dialog's live family and
// category, the write, and the new roadmap on its page, in the navigation and in its
// group. In Cwm Aur, which no other spec reads, under a short name new to each attempt,
// so parallel specs and CI's retries never meet it. The dialog's rules are held by
// `roadmaps-page-adding.test.tsx`.

/** The toolbar's "Add a roadmap", once the list has loaded. */
function addRoadmap(page: Page) {
  return page
    .getByRole("main")
    .getByRole("button", { name: "Add a roadmap" })
    .first()
}

function dialog(page: Page) {
  return page.getByRole("dialog", { name: "Add a roadmap" })
}

test("a Product Lead adds a roadmap in Cwm Aur, with its family and category, and lands on its page", async ({
  page,
}) => {
  // Letters only after the words: a short name holds no other symbol.
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10)
  const title = `Ward Rounds ${suffix}`
  const slug = `ward-rounds-${suffix}`
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto("./#/cwm-aur/")
  await signInAs(page, CARYS)

  await addRoadmap(page).click()
  const form = dialog(page)
  await form.getByRole("textbox", { name: "Product name" }).fill(title)
  await expect(form.getByRole("textbox", { name: "Short name" })).toHaveValue(
    title,
  )
  // The tenant's own lists, read from the API.
  await form
    .getByRole("combobox", { name: "Family" })
    .selectOption({ label: "Hospital Systems" })
  await form
    .getByRole("combobox", { name: "Category" })
    .selectOption({ label: "Hospital & Specialist Care" })
  await form.getByRole("textbox", { name: "Product lead" }).fill("Carys Lewis")
  await form.getByRole("button", { name: "Add roadmap" }).click()

  await expect(page).toHaveURL(new RegExp(`#/cwm-aur/roadmaps/${slug}$`))
  const main = page.getByRole("main")
  await expect(
    main.getByRole("heading", { level: 1, name: title }),
  ).toBeVisible()
  await expect(
    main.getByText(`${title} was added. It isn't published yet.`),
  ).toBeVisible()
  await expect(
    main.getByRole("list", { name: "Roadmap details", exact: true }),
  ).toContainText("Product lead: Carys Lewis")
  // Its items read by the UUID the write answered with (STY-138): none yet.
  await expect(main.getByText("No items yet")).toBeVisible()
  await expect(
    page
      .getByRole("navigation", { name: "Roadmaps" })
      .getByRole("link", { name: title, exact: true }),
  ).toBeVisible()

  await page.goto("./#/cwm-aur/")
  await expect(
    main
      .getByRole("list", { name: "Hospital Systems", exact: true })
      .getByRole("link", { name: title }),
  ).toBeVisible()
})

test("a short name whose address a retired roadmap keeps is refused in the dialog as in use", async ({
  page,
}) => {
  await page.goto("./#/cwm-aur/")
  await signInAs(page, CARYS)

  await addRoadmap(page).click()
  const form = dialog(page)
  // Cwm Aur's retired Paper Referrals keeps `paper-referrals`; the list doesn't show it.
  await form
    .getByRole("textbox", { name: "Product name" })
    .fill("Paper Referrals")
  await form.getByRole("button", { name: "Add roadmap" }).click()

  const shortName = form.getByRole("textbox", { name: "Short name" })
  await expect(shortName).toHaveAccessibleDescription(
    /This short name is already in use\. Choose another\./,
  )
  await expect(shortName).toBeFocused()
})

test("a Viewer is not offered Add a roadmap", async ({ page }) => {
  await page.goto("./#/dhcw/")
  await signInAs(page, HUW)

  const main = page.getByRole("main")
  await expect(main.getByRole("link", { name: "NHS Wales App" })).toBeVisible()
  await expect(main.getByRole("button", { name: "Refresh" })).toBeVisible()
  await expect(main.getByRole("button", { name: "Add a roadmap" })).toHaveCount(
    0,
  )
})
