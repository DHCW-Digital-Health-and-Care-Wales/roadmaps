import { boxOf, scrollsSideways } from "../fixtures/layout"
import { useLanguage } from "../fixtures/look"
import { expect, test } from "./fixtures/test"

// STY-139: a roadmap's page to a member who may only read it, in Cymraeg, whose copy is
// the longer: Refresh stands where More would, a labelled button from 640px and an icon
// narrower, beside the title below 768px and at the row's end from it, where 1024px
// gives the room beside the navigation. The note under the facts and Refresh stay whole
// on screen, at the top and once stuck, with no sideways scroll. What shows is held by
// the page tests.

const NOTE =
  "Dim ond gweinyddwyr ac arweinwyr cynnyrch penodedig sy'n gallu newid y map trywydd hwn."

test.use({ reducedMotion: "reduce" })

for (const width of [375, 639, 640, 767, 768, 1023, 1024]) {
  test(`keeps Refresh and the note whole at ${String(width)}px in Cymraeg, at the top and once stuck`, async ({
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
      page
        .locator("[data-stuck]")
        .getByRole("button", { name: "Adnewyddu", exact: true }),
    ).toBeInViewport({ ratio: 1 })
    expect(await scrollsSideways(page)).toBe(false)
  })
}
