import { openEditItemDialog } from "./fixtures/form-dialogs"
import { goToList } from "./fixtures/roadmap-page"
import { connect, expect, test } from "./fixtures/test"

// Real SvelteKit hash-router behaviour in the built Sheets bundle: route-set
// isolation against API-only paths, pre-router invitation token stripping, and
// browser history navigation across pending edits.

test("API-only routes render 404, and the home link returns to the start page", async ({
  page,
}) => {
  for (const path of [
    "./#/sign-in",
    "./#/auth/callback",
    "./#/auth/signed-in",
    "./#/account",
    "./#/dhcw/",
  ]) {
    await page.goto(path)
    await expect(
      page.getByRole("heading", { level: 1, name: "Page not found" }),
    ).toBeVisible()
  }

  await page.getByRole("link", { name: "Go to the home page" }).click()
  await expect(
    page.getByRole("heading", { level: 1, name: "DHCW Roadmap Editor" }),
  ).toBeVisible()
})

test("an invitation URL strips its token before rendering 404", async ({
  page,
}) => {
  await page.goto("./#/invitations/accept?token=sheets-secret")

  await expect(
    page.getByRole("heading", { level: 1, name: "Page not found" }),
  ).toBeVisible()
  expect(page.url()).not.toContain("sheets-secret")
})

test("browser Back and Forward keep pending edits across pages", async ({
  page,
}) => {
  await page.goto("./#/roadmaps/producta")
  await connect(page)
  const main = page.getByRole("main")
  const form = await openEditItemDialog(page, "Minimal card")
  await form
    .getByRole("textbox", { name: "Title" })
    .fill("Minimal card, edited")
  await form.getByRole("button", { name: "Done" }).click()
  await expect(form).toBeHidden()
  await expect(main.getByText("1 unpublished change")).toBeVisible()

  await goToList(page)
  await main.getByRole("link", { name: "Product B roadmap" }).click()
  await expect(
    main.getByRole("heading", { level: 1, name: "Product B roadmap" }),
  ).toBeVisible()

  await page.goBack()
  await expect(
    main.getByRole("heading", { level: 1, name: "Your roadmaps" }),
  ).toBeVisible()
  await expect(
    main
      .getByRole("listitem")
      .filter({
        has: page.getByRole("link", { name: "Product A roadmap" }),
      })
      .getByText("Unpublished changes"),
  ).toBeVisible()

  await page.goBack()
  await expect(
    main.getByRole("heading", { level: 3, name: "Minimal card, edited" }),
  ).toBeVisible()
  await expect(main.getByText("1 unpublished change")).toBeVisible()

  await page.goForward()
  await expect(
    main.getByRole("heading", { level: 1, name: "Your roadmaps" }),
  ).toBeVisible()
})
