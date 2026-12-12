import { boxOf, scrollsSideways } from "../fixtures/layout"
import { useLanguage } from "../fixtures/look"
import { openMenu } from "../fixtures/menus"
import { expect, test } from "./fixtures/test"

// STY-139, STY-180: a roadmap's page to a member who may only read it, in Cymraeg, whose
// copy is the longer: Refresh stands where More would, a labelled button from 640px and an icon
// narrower, beside the title below 768px and at the row's end from it, where 1024px
// gives the room beside the navigation. The note under the facts, naming the roadmap's
// lead and whom to ask, and Refresh stay whole
// on screen, at the top and once stuck, with no sideways scroll; from 768px, once stuck,
// More stands there instead, holding Refresh and the choice of view. Each layout runs
// once, at its narrowest width. What shows is held by the page tests.

const NOTE =
  "Gweld yn unig — dan arweiniad Gareth Davies. Gofynnwch i Gareth Davies neu weinyddwr os oes angen mynediad golygu arnoch chi."

test.use({ reducedMotion: "reduce" })

for (const width of [375, 640, 768, 1024]) {
  const tablet = width >= 768
  test(`keeps Refresh and the note whole at ${String(width)}px in Cymraeg, at the top, and ${tablet ? "More" : "Refresh"} once stuck`, async ({
    page,
    api,
  }) => {
    api.signIn()
    api.readOnly("nhs-wales-app")
    await useLanguage(page, "cy")
    await page.setViewportSize({ width, height: 800 })
    await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
    const main = page.getByRole("main")
    const refresh = main.getByRole("button", { name: "Adnewyddu", exact: true })

    await expect(main.getByText(NOTE)).toBeInViewport({ ratio: 1 })
    await expect(refresh).toBeInViewport({ ratio: 1 })
    // An icon alone below 640px, as on the roadmap list.
    expect((await boxOf(refresh)).width === 40).toBe(width < 640)
    expect(await scrollsSideways(page)).toBe(false)

    await main
      .getByRole("heading", { level: 2, name: "Ddim yn bwrw ymlaen" })
      .scrollIntoViewIfNeeded()
    await expect(page.locator("[data-stuck]")).toBeVisible()
    await expect(
      page.locator("[data-stuck]").getByRole("button", {
        name: tablet ? "Mwy" : "Adnewyddu",
        exact: true,
      }),
    ).toBeInViewport({ ratio: 1 })
    expect(await scrollsSideways(page)).toBe(false)
  })
}

test("offers Refresh and the choice of view in More once stuck from 768px, a view chosen there taken, focus back on More", async ({
  page,
  api,
}) => {
  api.signIn()
  api.readOnly("nhs-wales-app")
  await page.setViewportSize({ width: 1024, height: 800 })
  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  const main = page.getByRole("main")
  await expect(
    main.getByRole("button", { name: "Refresh", exact: true }),
  ).toBeVisible()
  await expect(
    main.getByRole("button", { name: "More", exact: true }),
  ).toHaveCount(0)

  await main
    .getByRole("heading", { level: 2, name: "Not doing" })
    .scrollIntoViewIfNeeded()
  const stuck = page.locator("[data-stuck]")
  const more = stuck.getByRole("button", { name: "More", exact: true })
  const menu = await openMenu(more)
  await expect(menu.getByRole("menuitem")).toHaveText(["Refresh"])
  await menu.getByRole("menuitemradio", { name: "Compact" }).click()

  await expect(menu).toBeHidden()
  await expect(more).toBeFocused()
  await more.click()
  await expect(
    menu.getByRole("menuitemradio", { name: "Compact" }),
  ).toBeChecked()
})

test("hands focus from Refresh to More as the header sticks from 768px, and back as it lets go", async ({
  page,
  api,
}) => {
  api.signIn()
  api.readOnly("nhs-wales-app")
  await page.setViewportSize({ width: 1024, height: 800 })
  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  const main = page.getByRole("main")
  const refresh = main.getByRole("button", { name: "Refresh", exact: true })
  await refresh.focus()

  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight)
  })
  const stuck = page.locator("[data-stuck]")
  await expect(stuck).toBeVisible()
  await expect(
    stuck.getByRole("button", { name: "More", exact: true }),
  ).toBeFocused()

  await page.evaluate(() => {
    window.scrollTo(0, 0)
  })
  await expect(stuck).toHaveCount(0)
  await expect(refresh).toBeFocused()
})
