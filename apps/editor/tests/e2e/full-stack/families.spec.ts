import { LOWRI, expect, signInAs, test } from "./fixtures/test"

// The tenant's families, categories and organisations, read from the real API (STY-133
// S3): the seed's DHCW lists (`apps/api/tools/seed/lists.py`), read-only to a Product
// Lead, whose role may not change them (ADR-019).

test("a Product Lead sees DHCW's families, categories and organisations, read-only (S3)", async ({
  page,
}) => {
  await page.goto("./#/dhcw/families")
  await signInAs(page, LOWRI)
  const main = page.getByRole("main")
  const section = (name: string) =>
    main.getByRole("region", { name, exact: true })

  const families = section("Families")
  await expect(
    families.getByText("Only admins can add or change families."),
  ).toBeVisible()
  const entries = []
  for (const entry of await families
    .getByRole("listitem")
    .filter({
      has: page.getByRole("heading", { level: 3 }),
    })
    .all()) {
    entries.push({
      name: await entry.getByRole("heading", { level: 3 }).textContent(),
      details: await entry
        .getByRole("paragraph")
        .evaluateAll((lines) => lines.map((line) => line.textContent)),
      roadmaps: await entry.getByRole("link").allTextContents(),
    })
  }
  // Active families only (not retired Legacy Hospital Records) and active roadmaps only.
  expect(entries).toEqual([
    {
      name: "Data & Analytics",
      details: ["Welsh: Data a Dadansoddeg", "#005aa8"],
      roadmaps: ["Cancer Informatics Platform", "Population Health Analytics"],
    },
    {
      name: "Digital Services for the Public",
      details: ["Welsh: Gwasanaethau Digidol Cyhoeddus", "#7b2d8e"],
      roadmaps: [
        "Outpatient Appointment Booking",
        "NHS Wales App",
        "Patient Messaging",
      ],
    },
    {
      name: "Digital Standards & Interoperability",
      details: [
        "Welsh: Safonau Digidol a Rhyngweithrededd",
        "#475569",
        "No roadmaps",
      ],
      roadmaps: [],
    },
    {
      name: "Medicines & Diagnostics",
      details: ["Welsh: Meddyginiaethau a Diagnosteg", "#006747"],
      roadmaps: [
        "Choose Pharmacy",
        "Electronic Prescribing and Medicines Administration",
        "Laboratory Information Network",
      ],
    },
    {
      name: "Primary & Community Care",
      details: ["Welsh: Gofal Sylfaenol a Chymunedol", "#b85000"],
      roadmaps: [
        "Community Pharmacy Referrals",
        "GP Clinical Systems Modernisation",
      ],
    },
    {
      name: "Single Record",
      details: ["Welsh: Cofnod Sengl", "#12a3c9"],
      roadmaps: [
        "Shared Care Record",
        "Welsh Clinical Portal",
        "Welsh Nursing Care Record",
      ],
    },
    {
      name: "Urgent & Clinical Platforms",
      details: ["Welsh: Llwyfannau Brys a Chlinigol", "#8c1d40"],
      roadmaps: ["Urgent Care Triage & Handover"],
    },
  ])
  await expect(
    main.getByRole("button", { name: /^(Add a family|Change)/ }),
  ).toHaveCount(0)

  await main.getByRole("tab", { name: "Categories (6)" }).click()
  await expect(
    main.getByText("Only admins can add, change or retire categories."),
  ).toBeVisible()
  await expect(section("Categories").getByRole("columnheader")).toHaveText([
    "Category",
  ])
  await expect(section("Categories").getByRole("rowheader")).toContainText([
    "GP & Community Services",
    "Hospital & Specialist Care",
    "National Systems & Data",
    "Public Health & Apps",
    "Tests, Scans & Results",
    "Urgent & Emergency Care",
  ])
  await expect(section("Categories").getByRole("button")).toHaveCount(0)
  await main.getByRole("tab", { name: "Organisations (14)" }).click()
  await expect(
    main.getByText("Only admins can add, change or retire organisations."),
  ).toBeVisible()
  const organisations = section("Organisations")
  await expect(organisations.getByRole("columnheader")).toHaveText([
    "Full name",
    "Short name",
    "Abbreviation",
  ])
  await expect(organisations.getByRole("rowheader")).toContainText([
    "All Wales (national) National",
    "Aneurin Bevan University Health Board",
    "Betsi Cadwaladr University Health Board",
    "Cardiff and Vale University Health Board",
    "Cwm Taf Morgannwg University Health Board",
    "Digital Health and Care Wales",
    "Health Education and Improvement Wales",
    "Hywel Dda University Health Board",
    "NHS Wales Performance and Improvement",
    "Powys Teaching Health Board",
    "Public Health Wales",
    "Swansea Bay University Health Board",
    "Velindre University NHS Trust",
    "Welsh Ambulance Services University NHS Trust",
  ])
  await expect(
    organisations
      .getByRole("row", { name: /^Public Health Wales/ })
      .getByRole("cell"),
  ).toHaveText([
    "Public Health WalesWelsh: Iechyd Cyhoeddus Cymru",
    "PHWWelsh: ICC",
  ])
  await expect(organisations.getByRole("button")).toHaveCount(0)
})
