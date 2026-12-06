import { LOWRI, expect, signInAs, test } from "./fixtures/test"

// The tenant's roadmaps, read from the real API (STY-117 S4): the seed's DHCW roadmaps
// (`apps/api/tools/seed/roadmaps.py`), through the proxy and the API's tenant scope,
// none of them retired and none of another tenant's.

test("a Product Lead sees DHCW's roadmaps by family, and opens one (S4)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto("./#/dhcw/")
  await signInAs(page, LOWRI)
  const main = page.getByRole("main")
  await expect(main.getByText("6 roadmaps, 2 not published")).toBeVisible()

  const groups = []
  for (const heading of await main
    .getByRole("heading", { level: 2 })
    .allTextContents()) {
    const titles = await main
      .getByRole("list", { name: heading, exact: true })
      .getByRole("link")
      .evaluateAll((links) => links.map((link) => link.getAttribute("title")))
    groups.push({ heading, titles })
  }
  expect(groups).toEqual([
    { heading: "Digital Services for the Public", titles: ["NHS Wales App"] },
    {
      heading: "Medicines & Diagnostics",
      titles: ["Choose Pharmacy", "Laboratory Information Network"],
    },
    {
      heading: "Single Record",
      titles: ["Welsh Clinical Portal", "Welsh Nursing Care Record"],
    },
    { heading: "No product family", titles: ["National Data Resource"] },
  ])
  await expect(main.getByText("Not published", { exact: true })).toHaveCount(2)
  // Neither the retired roadmap nor Cwm Aur's.
  for (const other of ["Welsh Patient Administration", "District Nursing"]) {
    await expect(page.getByText(other)).toHaveCount(0)
  }
  const navigation = page.getByRole("navigation", { name: "Roadmaps" })
  for (const { titles } of groups) {
    for (const title of titles) {
      await expect(
        navigation.getByRole("link", { name: title ?? "", exact: true }),
      ).toBeVisible()
    }
  }

  await main.getByRole("link", { name: "NHS Wales App" }).click()

  await expect(page).toHaveURL(/#\/dhcw\/roadmaps\/nhs-wales-app$/)
  await expect(
    main.getByRole("heading", { level: 1, name: "NHS Wales App" }),
  ).toBeVisible()
  // Its items, read from the API (STY-138): `roadmap-items.spec.ts` reads them whole.
  await expect(
    main.getByRole("heading", { level: 3, name: "Book GP appointments" }),
  ).toBeVisible()
})
