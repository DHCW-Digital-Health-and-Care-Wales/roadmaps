import { fillCustomColour } from "../fixtures/family-colour"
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
  const add = page.getByRole("form", { name: "Add a family" })
  await add.getByLabel("English").fill(added)
  await fillCustomColour(add, "#a0522d")
  await add.getByRole("button", { name: "Add family" }).click()
  await expect(main.getByRole("status")).toHaveText(
    new RegExp(`${added} added`),
  )
  await page.reload()
  await expect(entry(added)).toContainText("#a0522d")

  await main.getByRole("button", { name: `Change ${added}` }).click()
  const change = page.getByRole("form", { name: `Change ${added}` })
  await change.getByLabel("English").fill(renamed)
  await fillCustomColour(change, "#5b2d8e")
  await change.getByRole("button", { name: "Save changes" }).click()
  await expect(main.getByRole("status")).toHaveText(
    new RegExp(`${renamed} changed`),
  )
  await page.reload()
  await expect(entry(renamed)).toContainText("#5b2d8e")
  await expect(entry(added)).toHaveCount(0)

  // A name another tab takes while this one's form is open, so the API refuses it.
  await main.getByRole("button", { name: "Add a family" }).click()
  const late = page.getByRole("form", { name: "Add a family" })
  const other = await context.newPage()
  await other.goto("./#/cwm-aur/families")
  const otherMain = other.getByRole("main")
  await otherMain.getByRole("button", { name: "Add a family" }).click()
  const otherAdd = other.getByRole("form", { name: "Add a family" })
  await otherAdd.getByLabel("English").fill(`Clinics ${suffix}`)
  await fillCustomColour(otherAdd, "#00796b")
  await otherAdd.getByRole("button", { name: "Add family" }).click()
  await expect(otherMain.getByRole("status")).toHaveText(/added/)
  await late.getByLabel("English").fill(`clinics ${suffix}`)
  await fillCustomColour(late, "#00796b")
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

test("an Admin gives a family a Welsh name, changes it and clears it, each kept across a reload (STY-274)", async ({
  page,
}) => {
  const suffix = crypto.randomUUID().slice(0, 8)
  const english = `Pathology ${suffix}`
  await page.goto("./#/cwm-aur/families")
  await signInAs(page, IWAN)
  const main = page.getByRole("main")
  const entry = main
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name: english }) })
  await main.getByRole("button", { name: "Add a family" }).click()
  const add = page.getByRole("form", { name: "Add a family" })
  await add.getByLabel("English").fill(english)
  await add.getByLabel("Welsh (optional)").fill(`Patholeg ${suffix}`)
  await fillCustomColour(add, "#a0522d")
  await add.getByRole("button", { name: "Add family" }).click()
  await expect(main.getByRole("status")).toHaveText(`${english} added`)
  await page.reload()
  await expect(entry).toContainText(`Welsh: Patholeg ${suffix}`)

  const form = page.getByRole("form", { name: `Change ${english}` })
  for (const { welsh, line } of [
    { welsh: `Profion ${suffix}`, line: `Welsh: Profion ${suffix}` },
    { welsh: "", line: "No Welsh name" },
  ]) {
    await main.getByRole("button", { name: `Change ${english}` }).click()
    await form.getByLabel("Welsh (optional)").fill(welsh)
    // Nothing uses the family yet, as the API's usage says, so nothing is asked.
    await form.getByRole("button", { name: "Save changes" }).click()
    await expect(main.getByRole("status")).toHaveText(`${english} changed`)
    await page.reload()
    await expect(entry).toContainText(line)
  }
})

test("recolouring a family part-way down the list says so in view, where focus goes, and leaves the page where it was, on a desktop and a phone (STY-248)", async ({
  page,
}) => {
  // Among the seed's five in the list's order, new to each attempt.
  const name = `Maternity ${crypto.randomUUID().slice(0, 8)}`
  await page.goto("./#/cwm-aur/families")
  await signInAs(page, IWAN)
  const main = page.getByRole("main")
  await main.getByRole("button", { name: "Add a family" }).click()
  const add = page.getByRole("form", { name: "Add a family" })
  await add.getByLabel("English").fill(name)
  await fillCustomColour(add, "#a0522d")
  await add.getByRole("button", { name: "Add family" }).click()
  const notice = main.getByRole("status")
  const change = main.getByRole("button", { name: `Change ${name}` })
  const form = page.getByRole("form", { name: `Change ${name}` })
  // Its place on screen, not `scrollY`, which the browser corrects as a test beside this
  // one adds a family above it.
  const top = () =>
    change.evaluate((button) => button.getBoundingClientRect().top)

  for (const { viewport, colour } of [
    { viewport: { width: 1280, height: 800 }, colour: "#5b2d8e" },
    { viewport: { width: 375, height: 812 }, colour: "#00796b" },
  ]) {
    await expect(notice).toBeFocused()
    await notice.getByRole("button", { name: "Dismiss message" }).click()
    await expect(notice).toHaveCount(0)
    await page.setViewportSize(viewport)
    await change.evaluate((button) => {
      button.scrollIntoView({ block: "center" })
    })
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
    const before = await top()
    await change.click()
    await fillCustomColour(form, colour)
    await form.getByRole("button", { name: "Save changes" }).click()

    await expect(notice).toHaveText(`${name} changed`)
    await expect(notice).toBeFocused()
    await expect(notice).toBeInViewport({ ratio: 1 })
    expect(await top()).toBeCloseTo(before, 0)
  }
})
