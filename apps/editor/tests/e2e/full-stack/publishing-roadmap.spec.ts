import type { Page } from "@playwright/test"

import {
  CARYS,
  IWAN,
  type SeededPerson,
  expect,
  signInAs,
  test,
} from "./fixtures/test"

// Publishing and unpublishing a roadmap through the real API (STY-142 S4): each state
// read back after a reload, and the published one on the list. Each test adds its own
// roadmap in Cwm Aur, under a short name new to each attempt, so parallel specs and
// CI's retries never meet it, and DHCW's seeded list stays as `seeded-roadmaps.spec.ts`
// reads it. Its Product Lead is assigned the roadmap they add. What the page shows of
// each outcome is held by the page tests.

function main(page: Page) {
  return page.getByRole("main")
}

function notPublished(page: Page) {
  return main(page).getByText("Not published", { exact: true })
}

/** Adds a roadmap with no family as `person`, and lands on its page. */
async function addRoadmapAs(page: Page, person: SeededPerson) {
  // Letters only after the words: a short name holds no other symbol.
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10)
  const title = `Bed Board ${suffix}`
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto("./#/cwm-aur/")
  await signInAs(page, person)
  await main(page)
    .getByRole("button", { name: "Add a roadmap" })
    .first()
    .click()
  const form = page.getByRole("dialog", { name: "Add a roadmap" })
  await form.getByRole("textbox", { name: "Product name" }).fill(title)
  await form.getByRole("button", { name: "Add roadmap" }).click()
  await expect(page).toHaveURL(
    new RegExp(`#/cwm-aur/roadmaps/bed-board-${suffix}$`),
  )
  await expect(
    main(page).getByRole("heading", { level: 1, name: title }),
  ).toBeVisible()
  return title
}

/** Chooses `action`, from the page or its More menu, then confirms it in its dialog. */
async function choose(page: Page, action: string, from: "page" | "menu") {
  if (from === "page") {
    await main(page).getByRole("button", { name: action }).click()
  } else {
    await main(page).getByRole("button", { name: "More", exact: true }).click()
    await page.getByRole("menuitem", { name: action }).click()
  }
  const dialog = page.getByRole("alertdialog")
  await dialog.getByRole("button", { name: action }).click()
  await expect(dialog).toBeHidden()
}

/** The roadmap's entry in the tenant's list. */
function listEntry(page: Page, title: string) {
  return main(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: title }) })
}

/** Reloads the roadmap's page, read again from the API, and waits for it. */
async function reload(page: Page, title: string) {
  await page.reload()
  await expect(
    main(page).getByRole("heading", { level: 1, name: title }),
  ).toBeVisible()
}

for (const [role, person] of [
  ["an Admin", IWAN],
  ["a Product Lead", CARYS],
] as const) {
  test(`${role} publishes a roadmap they added, then unpublishes it, each kept after a reload`, async ({
    page,
  }) => {
    const title = await addRoadmapAs(page, person)
    await expect(notPublished(page)).toBeVisible()

    await choose(page, "Publish roadmap", "page")

    await expect(notPublished(page)).toHaveCount(0)
    await reload(page, title)
    await expect(notPublished(page)).toHaveCount(0)
    await page.goto("./#/cwm-aur/")
    await expect(listEntry(page, title)).toBeVisible()
    await expect(listEntry(page, title).getByText("Not published")).toHaveCount(
      0,
    )
    await listEntry(page, title).getByRole("link", { name: title }).click()

    await choose(page, "Unpublish roadmap", "menu")

    await expect(notPublished(page)).toBeVisible()
    await reload(page, title)
    await expect(notPublished(page)).toBeVisible()
    await page.goto("./#/cwm-aur/")
    await expect(
      listEntry(page, title).getByText("Not published"),
    ).toBeVisible()
  })
}
