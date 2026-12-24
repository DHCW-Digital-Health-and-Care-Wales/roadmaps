import { IWAN, expect, signInAs, test } from "./fixtures/test"

// An Admin's category writes through the real API (STY-245 S4), in Cwm Aur, under names
// new to each attempt, so parallel specs and CI's retries never meet them; the seed's
// categories are never changed. The forms' rules are held by
// `families-page-categories.test.tsx`.

test("an Admin adds a category, offered to roadmaps, changes and clears its Welsh name, and can't take a name in use", async ({
  page,
  context,
}) => {
  const suffix = crypto.randomUUID().slice(0, 8)
  const english = `Dental & Eye Care ${suffix}`
  await page.goto("./#/cwm-aur/families")
  await signInAs(page, IWAN)
  const main = page.getByRole("main")
  const openTab = (of = main) =>
    of.getByRole("tab", { name: /^Categories/ }).click()
  /** The category's row, by its name. */
  const row = main.getByRole("row").filter({ hasText: english })
  const reload = async () => {
    await page.reload()
    await openTab()
  }

  await openTab()
  await main.getByRole("button", { name: "Add a category" }).click()
  const add = page.getByRole("form", { name: "Add a category" })
  await add.getByLabel("English").fill(english)
  await add.getByLabel("Welsh (optional)").fill(`Gofal Llygaid ${suffix}`)
  await add.getByRole("button", { name: "Add category" }).click()
  await expect(main.getByRole("status")).toHaveText(`${english} added`)
  await expect(main.getByRole("status")).toBeFocused()

  // Offered at once, from the list read again, then across a reload.
  await page.getByRole("link", { name: "All roadmaps" }).click()
  await main.getByRole("button", { name: "Add a roadmap" }).first().click()
  const roadmap = page.getByRole("dialog")
  await roadmap
    .getByRole("combobox", { name: "Category" })
    .selectOption({ label: english })
  await roadmap.getByRole("button", { name: "Cancel" }).click()
  await page.goto("./#/cwm-aur/families")
  await reload()
  await expect(row).toContainText(`Welsh: Gofal Llygaid ${suffix}`)

  const form = page.getByRole("form", { name: `Change ${english}` })
  for (const { welsh, line } of [
    { welsh: `Deintyddol ${suffix}`, line: `Welsh: Deintyddol ${suffix}` },
    { welsh: "", line: "No Welsh name" },
  ]) {
    await main.getByRole("button", { name: `Change ${english}` }).click()
    await form.getByLabel("Welsh (optional)").fill(welsh)
    // Nothing uses the category yet, as the API's usage says, so nothing is asked.
    await form.getByRole("button", { name: "Save changes" }).click()
    await expect(main.getByRole("status")).toHaveText(`${english} changed`)
    await reload()
    await expect(row).toContainText(line)
  }

  // A name another tab takes while this one's form is open, so the API refuses it.
  await main.getByRole("button", { name: "Add a category" }).click()
  const other = await context.newPage()
  await other.goto("./#/cwm-aur/families")
  const otherMain = other.getByRole("main")
  await openTab(otherMain)
  await otherMain.getByRole("button", { name: "Add a category" }).click()
  const otherAdd = other.getByRole("form", { name: "Add a category" })
  await otherAdd.getByLabel("English").fill(`Clinics ${suffix}`)
  await otherAdd.getByRole("button", { name: "Add category" }).click()
  await expect(otherMain.getByRole("status")).toHaveText(/added/)
  await add.getByLabel("English").fill(`clinics ${suffix}`)
  const refusal = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/categories"),
  )
  await add.getByRole("button", { name: "Add category" }).click()
  // The API's own refusal, not the form's check against a list read since.
  expect((await refusal).status()).toBe(409)
  await expect(
    add.getByText("This name is already in use. Choose another."),
  ).toBeVisible()
})
