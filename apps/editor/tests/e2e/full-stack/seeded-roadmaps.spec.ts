import { escapeRegExp } from "../../fixtures/escape-regexp"
import { LOWRI, expect, signInAs, test } from "./fixtures/test"

// The tenant's roadmaps, read from the real API (STY-117 S4): the seed's DHCW roadmaps
// (`apps/api/tools/seed/tenants/dhcw.py`), through the proxy and the API's tenant scope,
// none of them retired and none of another tenant's.

test("a Product Lead sees DHCW's roadmaps by family, and opens one (S4)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto("./#/dhcw/")
  await signInAs(page, LOWRI)
  const main = page.getByRole("main")
  await expect(main.getByText("15 roadmaps, 6 not published")).toBeVisible()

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
    {
      heading: "Data & Analytics",
      titles: ["Cancer Informatics Platform", "Population Health Analytics"],
    },
    {
      heading: "Digital Services for the Public",
      titles: [
        "NHS Wales App",
        "Outpatient Appointment Booking",
        "Patient Messaging",
      ],
    },
    {
      heading: "Medicines & Diagnostics",
      titles: [
        "Choose Pharmacy",
        "Electronic Prescribing and Medicines Administration",
        "Laboratory Information Network",
      ],
    },
    {
      heading: "Primary & Community Care",
      titles: [
        "Community Pharmacy Referrals",
        "GP Clinical Systems Modernisation",
      ],
    },
    {
      heading: "Single Record",
      titles: [
        "Shared Care Record",
        "Welsh Clinical Portal",
        "Welsh Nursing Care Record",
      ],
    },
    {
      heading: "Urgent & Clinical Platforms",
      titles: ["Urgent Care Triage & Handover"],
    },
    { heading: "No product family", titles: ["National Data Resource"] },
  ])
  await expect(main.getByText("Not published", { exact: true })).toHaveCount(6)
  // Neither retired roadmaps nor another tenant's.
  for (const other of [
    "Welsh Patient Administration",
    "Fax Referral Gateway",
    "District Nursing",
    "Systemic Anti-Cancer Therapy Prescribing",
  ]) {
    await expect(page.getByText(other)).toHaveCount(0)
  }
  const navigation = page.getByRole("navigation", { name: "Roadmaps" })
  for (const { titles } of groups) {
    for (const title of titles) {
      await expect(
        navigation.getByRole("link", {
          name: new RegExp(
            `^${escapeRegExp(title ?? "")}(?:, Unpublished draft changes)?$`,
          ),
        }),
      ).toBeVisible()
    }
  }
  await expect(
    navigation.getByRole("link", {
      name: "Patient Messaging, Unpublished draft changes",
      exact: true,
    }),
  ).toBeVisible()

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
