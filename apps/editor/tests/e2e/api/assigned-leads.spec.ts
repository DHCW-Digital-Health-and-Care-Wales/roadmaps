import { openEditItemDialog } from "../fixtures/form-dialogs"
import { scrollsSideways } from "../fixtures/layout"
import { useLanguage } from "../fixtures/look"
import { expect, test } from "./fixtures/test"

// STY-168, STY-198: a roadmap's Assigned leads panel, a bottom sheet on a phone, and its
// Unassign myself question (with and without private edits), in Cymraeg, whose copy is
// the longer, fit 375px with no sideways scroll. What they show is held by the page tests.

test("the Welsh Assigned leads panel and its Unassign myself question reflow at 375px", async ({
  page,
  api,
}) => {
  api.signIn()
  await useLanguage(page, "cy")
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  const main = page.getByRole("main")
  await expect(main.getByText(/Arweinwyr penodedig:/)).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)

  await main.getByRole("button", { name: "Mwy", exact: true }).click()
  await page.getByRole("menuitem", { name: "Arweinwyr penodedig (2)" }).click()
  const panel = page.getByRole("dialog", { name: "Arweinwyr penodedig" })
  await expect(
    panel.getByText("Mae pob arweinydd cynnyrch wedi'i neilltuo'n barod."),
  ).toBeVisible()
  expect(await panel.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    false,
  )

  await panel.getByRole("button", { name: "Dad-neilltuo fy hun" }).click()
  const question = page.getByRole("alertdialog")
  await expect(question).toBeVisible()
  expect(await question.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    false,
  )
})

test("the Welsh Unassign myself question with private edits fits 375px without clipping (STY-198 S3, S4)", async ({
  page,
  api,
}) => {
  api.signIn()
  await page.route("**/roadmaps/*/scratch", async (route) => {
    if (route.request().method() === "PUT") {
      await route.abort("failed")
      return
    }
    await route.fallback()
  })

  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  const editDialog = await openEditItemDialog(page, "Book GP appointments")
  await editDialog.getByRole("textbox", { name: "Title" }).fill("GP booking")
  await editDialog.getByRole("button", { name: "Done" }).click()
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Couldn't sync your private edits",
  )

  await page.getByRole("button", { name: "Language English" }).click()
  await page.getByRole("menuitemradio", { name: "Cymraeg" }).click()
  await page.setViewportSize({ width: 375, height: 812 })
  await page
    .getByRole("main")
    .getByRole("button", { name: "Mwy", exact: true })
    .click()
  await page.getByRole("menuitem", { name: "Arweinwyr penodedig (2)" }).click()
  const panel = page.getByRole("dialog", { name: "Arweinwyr penodedig" })
  await panel.getByRole("button", { name: "Dad-neilltuo fy hun" }).click()

  const question = page.getByRole("alertdialog")
  await expect(question).toBeVisible()
  await expect(
    question.getByRole("button", {
      name: "Dileu golygiadau a dad-neilltuo fy hun",
    }),
  ).toBeInViewport({ ratio: 1 })
  expect(await question.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    false,
  )
  expect(await scrollsSideways(page)).toBe(false)
})
