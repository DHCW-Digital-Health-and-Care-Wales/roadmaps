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
  // Not the retired Welsh Patient Administration System, though it is Single Record's.
  expect(entries).toEqual([
    {
      name: "Digital Services for the Public",
      details: ["Welsh: Gwasanaethau Digidol Cyhoeddus", "#7b2d8e"],
      roadmaps: ["NHS Wales App"],
    },
    {
      name: "Medicines & Diagnostics",
      details: ["Welsh: Meddyginiaethau a Diagnosteg", "#006747"],
      roadmaps: ["Choose Pharmacy", "Laboratory Information Network"],
    },
    {
      name: "Single Record",
      details: ["Welsh: Cofnod Sengl", "#12a3c9"],
      roadmaps: ["Welsh Clinical Portal", "Welsh Nursing Care Record"],
    },
  ])
  await expect(
    main.getByRole("button", { name: /^(Add a family|Change)/ }),
  ).toHaveCount(0)

  await expect(section("Categories").getByRole("listitem")).toHaveText([
    "GP & Community Services",
    "Hospital & Specialist Care",
    "National Systems & Data",
    "Public Health & Apps",
    "Tests, Scans & Results",
    "Urgent & Emergency Care",
  ])
  await expect(section("Organisations").getByRole("listitem")).toHaveText([
    "All Wales (National)",
    "Aneurin Bevan University Health Board (ABUHB)",
    "Betsi Cadwaladr University Health Board (BCUHB)",
    "Cardiff and Vale University Health Board (CAVUHB)",
    "Cwm Taf Morgannwg University Health Board (CTMUHB)",
    "Digital Health and Care Wales (DHCW)",
    "Health Education and Improvement Wales (HEIW)",
    "Hywel Dda University Health Board (HDUHB)",
    "NHS Wales Performance and Improvement (P&I)",
    "Powys Teaching Health Board (PTHB)",
    "Public Health Wales (PHW)",
    "Swansea Bay University Health Board (SBUHB)",
    "Velindre University NHS Trust (VUNHST)",
    "Welsh Ambulance Services University NHS Trust (WAST)",
  ])
})
