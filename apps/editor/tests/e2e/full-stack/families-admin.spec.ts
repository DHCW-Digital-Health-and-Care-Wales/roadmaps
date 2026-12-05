import { IWAN, expect, signInAs, test } from "./fixtures/test"

// An Admin's family writes through the real API (STY-134 S4): adding a family, then
// renaming and recolouring it, each kept across a reload, and a name another tab took,
// refused by the API. In Cwm Aur, under names new to each attempt, so parallel specs and
// CI's retries never meet them; the seed's families, which `adding-a-roadmap.spec.ts`
// chooses, are never changed. The forms' rules are held by `families-page.test.tsx`.

test("an Admin adds a family in Cwm Aur, renames and recolours it, and can't take another's name", async ({
  page,
  context,
}) => {
  const suffix = crypto.randomUUID().slice(0, 8)
  const added = `Theatre Systems ${suffix}`
  const renamed = `Theatres ${suffix}`
  await page.goto("./#/cwm-aur/families")
  await signInAs(page, IWAN)
  const main = page.getByRole("main")
  /** The family's entry, by its name. */
  const entry = (name: string) =>
    main
      .getByRole("listitem")
      .filter({ has: page.getByRole("heading", { level: 3, name }) })

  await main.getByRole("button", { name: "Add a family" }).click()
  const add = main.getByRole("form", { name: "Add a family" })
  await add.getByLabel("Name").fill(added)
  await add.getByLabel("Colour").fill("#a0522d")
  await add.getByRole("button", { name: "Add family" }).click()
  await expect(main.getByRole("status")).toHaveText(
    new RegExp(`${added} added`),
  )
  await page.reload()
  await expect(entry(added)).toContainText("#a0522d")

  await main.getByRole("button", { name: `Change ${added}` }).click()
  const change = main.getByRole("form", { name: `Change ${added}` })
  await change.getByLabel("Name").fill(renamed)
  await change.getByLabel("Colour").fill("#5b2d8e")
  await change.getByRole("button", { name: "Save changes" }).click()
  await expect(main.getByRole("status")).toHaveText(
    new RegExp(`${renamed} changed`),
  )
  await page.reload()
  await expect(entry(renamed)).toContainText("#5b2d8e")
  await expect(entry(added)).toHaveCount(0)

  // A name another tab takes while this one's form is open, so the API refuses it.
  await main.getByRole("button", { name: "Add a family" }).click()
  const late = main.getByRole("form", { name: "Add a family" })
  const other = await context.newPage()
  await other.goto("./#/cwm-aur/families")
  const otherMain = other.getByRole("main")
  await otherMain.getByRole("button", { name: "Add a family" }).click()
  const otherAdd = otherMain.getByRole("form", { name: "Add a family" })
  await otherAdd.getByLabel("Name").fill(`Clinics ${suffix}`)
  await otherAdd.getByLabel("Colour").fill("#00796b")
  await otherAdd.getByRole("button", { name: "Add family" }).click()
  await expect(otherMain.getByRole("status")).toHaveText(/added/)
  await late.getByLabel("Name").fill(`clinics ${suffix}`)
  await late.getByLabel("Colour").fill("#00796b")
  const refusal = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/families"),
  )
  await late.getByRole("button", { name: "Add family" }).click()
  // The API's own refusal, not the form's check against a list read since.
  expect((await refusal).status()).toBe(409)
  await expect(late.getByText("Another family has this name")).toBeVisible()
})
