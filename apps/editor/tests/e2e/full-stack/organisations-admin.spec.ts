import type { Locator, Page } from "@playwright/test"

import { openAddItemDialog } from "../fixtures/form-dialogs"
import { addRoadmapAs } from "./fixtures/roadmaps"
import { IWAN, expect, test } from "./fixtures/test"

// An Admin adds an organisation through the real API (STY-246 S4) and changes it (STY-275
// S4), in Cwm Aur, under names new to each attempt, so parallel specs and CI's retries
// never meet them; the seed's organisations are never changed. The forms' rules, and a
// change's confirmation and conflicts, are held by `families-page-organisations.test.tsx`.

test("an Admin adds an organisation, offered to a roadmap's items, then changes it, and can't give either a name or an abbreviation in use", async ({
  page,
  context,
}) => {
  const { suffix } = await addRoadmapAs(page, IWAN, "Eye Clinics")
  const roadmapUrl = page.url()
  const organisation = {
    "Full name": [`Eye Care ${suffix}`, `Gofal Llygaid ${suffix}`],
    "Short name": [`Eyes ${suffix}`, `Llygaid ${suffix}`],
    "Abbreviation (optional)": [`EC${suffix}`, `GL${suffix}`],
  } as const
  const main = page.getByRole("main")

  await openOrganisations(page)
  const add = await openAdd(page)
  await fill(add, organisation)
  await expect(add.getByText(`Eyes ${suffix} (EC${suffix})`)).toBeVisible()
  await expect(add.getByText(`Llygaid ${suffix} (GL${suffix})`)).toBeVisible()
  await submit(add)
  await expect(main.getByRole("status")).toHaveText(`Eye Care ${suffix} added`)
  await expect(main.getByRole("status")).toBeFocused()

  await page.reload()
  await openOrganisations(page)
  await expect(
    main.getByRole("row").filter({ hasText: `Eye Care ${suffix}` }),
  ).toHaveText(
    [
      `Eye Care ${suffix} Welsh: Gofal Llygaid ${suffix}`,
      `Eyes ${suffix}Welsh: Llygaid ${suffix}`,
      `EC${suffix}Welsh: GL${suffix}`,
      `Change Eye Care ${suffix}Retire Eye Care ${suffix}`,
    ].join(""),
  )

  await page.goto(roadmapUrl)
  const item = await openAddItemDialog(page)
  await item.getByRole("button", { name: "Add organisations" }).click()
  await expect(
    item.getByRole("checkbox", { name: `Eyes ${suffix} (EC${suffix})` }),
  ).toBeVisible()
  await item.getByRole("button", { name: "Cancel" }).click()

  // Another organisation, added in another tab once this one's form has read the list,
  // so the API refuses its abbreviation, as the Welsh screens show it.
  await openOrganisations(page)
  await openAdd(page)
  const other = await context.newPage()
  await openOrganisations(other)
  const otherAdd = await openAdd(other)
  await fill(otherAdd, {
    "Full name": [`Clinics ${suffix}`],
    "Short name": [`Clinics ${suffix}`],
    "Abbreviation (optional)": [`CL${suffix}`],
  })
  await submit(otherAdd)
  await expect(other.getByRole("main").getByRole("status")).toHaveText(/added/)

  await fill(add, {
    "Full name": [`Outpatients ${suffix}`],
    "Short name": [`Outpatients ${suffix}`],
    "Abbreviation (optional)": [`OP${suffix}`, `cl${suffix}`],
  })
  const refusal = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/organisations"),
  )
  await submit(add)
  expect((await refusal).status()).toBe(409)
  await expect(
    add.getByText("This abbreviation is already in use. Choose another."),
  ).toBeVisible()
  await expect(
    field(add, "Abbreviation (optional)", "Welsh (optional)"),
  ).toBeFocused()

  await field(add, "Full name", "English").fill(`clinics ${suffix}`)
  await submit(add)
  await expect(
    add.getByText("This name is already in use. Choose another."),
  ).toBeVisible()
  await expect(field(add, "Full name", "English")).toBeFocused()
  await add.getByRole("button", { name: "Cancel" }).click()

  // The first organisation, which no item is for, changed without being asked about.
  const change = await openChange(page, `Eye Care ${suffix}`)
  await fill(change, {
    "Full name": [`Optometry ${suffix}`],
    "Abbreviation (optional)": [`OPT${suffix}`, ""],
  })
  await change.getByRole("checkbox", { name: "National organisation" }).click()
  await save(change)
  await expect(main.getByRole("status")).toHaveText(
    `Optometry ${suffix} changed`,
  )
  await expect(main.getByRole("status")).toBeFocused()

  await page.reload()
  await openOrganisations(page)
  await expect(
    main.getByRole("row").filter({ hasText: `Optometry ${suffix}` }),
  ).toHaveText(
    [
      `Optometry ${suffix} National`,
      `Welsh: Gofal Llygaid ${suffix}`,
      `Eyes ${suffix}Welsh: Llygaid ${suffix}`,
      `OPT${suffix}`,
      `Change Optometry ${suffix}Retire Optometry ${suffix}`,
    ].join(""),
  )

  // The other tab hasn't read that change, so the API refuses its organisation the new
  // abbreviation; the list is then read again, so the form refuses it the name.
  const otherChange = await openChange(other, `Clinics ${suffix}`)
  await fill(otherChange, { "Abbreviation (optional)": [`opt${suffix}`] })
  const refusedChange = other.waitForResponse(
    (response) => response.request().method() === "PATCH",
  )
  await save(otherChange)
  expect((await refusedChange).status()).toBe(409)
  await expect(
    otherChange.getByText(
      "This abbreviation is already in use. Choose another.",
    ),
  ).toBeVisible()
  await expect(
    field(otherChange, "Abbreviation (optional)", "English"),
  ).toBeFocused()

  await field(otherChange, "Full name", "English").fill(`optometry ${suffix}`)
  await save(otherChange)
  await expect(
    otherChange.getByText("This name is already in use. Choose another."),
  ).toBeVisible()
  await expect(field(otherChange, "Full name", "English")).toBeFocused()
})

/** Opens Cwm Aur's organisations, as someone signed in. */
async function openOrganisations(page: Page) {
  await page.goto("./#/cwm-aur/families")
  await page
    .getByRole("main")
    .getByRole("tab", { name: /^Organisations/ })
    .click()
}

async function openAdd(page: Page) {
  const name = "Add an organisation"
  await page.getByRole("main").getByRole("button", { name }).click()
  return page.getByRole("form", { name })
}

async function openChange(page: Page, organisation: string) {
  const name = `Change ${organisation}`
  await page.getByRole("main").getByRole("button", { name }).click()
  return page.getByRole("form", { name })
}

function field(form: Locator, pair: string, language: string) {
  return form
    .getByRole("group", { name: pair })
    .getByRole("textbox", { name: language })
}

/** Fills in each pair's English and, where given, its Welsh. */
async function fill(
  form: Locator,
  texts: Record<string, readonly [en: string, cy?: string]>,
) {
  for (const [pair, [en, cy]] of Object.entries(texts)) {
    await field(form, pair, "English").fill(en)
    if (cy !== undefined) await field(form, pair, "Welsh (optional)").fill(cy)
  }
}

function submit(form: Locator) {
  return form.getByRole("button", { name: "Add organisation" }).click()
}

function save(form: Locator) {
  return form.getByRole("button", { name: "Save changes" }).click()
}
