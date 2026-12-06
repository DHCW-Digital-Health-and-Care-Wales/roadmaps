import type { Locator, Page } from "@playwright/test"

import { LOWRI, expect, signInAs, test } from "./fixtures/test"

// A roadmap's items, read from the real API (STY-138 S4): the seed's NHS Wales App
// (`apps/api/tools/seed/roadmaps.py`), through the proxy, the tenant's scope and the
// slug's UUID, in both views and both languages, and an empty roadmap. How each field
// shows is held by the page tests; here, that the API's items arrive whole.

const NHS_WALES_APP = "./#/dhcw/roadmaps/nhs-wales-app"

/** The page's placement links, each naming its placement and how many items it holds. */
const PLACEMENT_LINKS = [
  "Recently delivered, 1 item",
  "Now, 2 items",
  "Next, 1 item",
  "Later, 2 items",
  "Delivered this year, 1 item",
  "Not doing, 1 item",
]

/** The items each placement holds, by title, in the API's order. */
const TITLES = [
  ["Recently delivered", ["Order repeat prescriptions"]],
  ["Now", ["Book GP appointments", "Test results in the app"]],
  ["Next", ["Proxy access for carers"]],
  [
    "Later",
    ["Hospital appointment letters", "Share data from wearable devices"],
  ],
  ["Delivered this year", ["Sign in with your fingerprint or face"]],
  ["Not doing", ["Video consultations in the app"]],
] as const

function main(page: Page): Locator {
  return page.getByRole("main")
}

/** The card or row of the item titled `title`. */
function itemTitled(page: Page, title: string): Locator {
  return main(page)
    .getByRole("listitem")
    .filter({
      has: page.getByRole("heading", { level: 3, name: title, exact: true }),
    })
}

/** The value of an item's field, by its name. */
function field(item: Locator, name: string): Locator {
  return item
    .locator("dt", { hasText: new RegExp(`^${name}$`) })
    .locator("xpath=following-sibling::dd[1]")
}

/**
 * An item's details as drawn: each one's text, its level (how many lists it is nested
 * in, under the first) and the language it is marked as, if not the page's.
 */
function shownDetails(item: Locator) {
  return item.locator("[data-detail]").evaluateAll((nodes) =>
    nodes.map((node) => {
      let level = -1
      for (
        let parent = node.parentElement;
        parent && parent.tagName !== "DD";
        parent = parent.parentElement
      ) {
        if (parent.tagName === "UL") level += 1
      }
      return {
        text: node.textContent,
        level,
        lang: node.getAttribute("lang"),
      }
    }),
  )
}

/** Each placement's heading with the titles of the items under it. */
async function titlesByPlacement(page: Page) {
  const placements = []
  for (const [placement] of TITLES) {
    const titles = await main(page)
      .getByRole("list", { name: placement, exact: true })
      .getByRole("heading", { level: 3 })
      .allTextContents()
    placements.push([placement, titles])
  }
  return placements
}

test("a Product Lead reads a roadmap's items in Cards and Compact, its links jumping to each placement (S4)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto(NHS_WALES_APP)
  await signInAs(page, LOWRI)

  await expect(
    main(page).getByRole("heading", { level: 3, name: "Book GP appointments" }),
  ).toBeVisible()
  for (const name of PLACEMENT_LINKS) {
    await expect(
      main(page)
        .getByRole("navigation", { name: "Horizons and sections" })
        .getByRole("link", { name, exact: true }),
    ).toBeVisible()
  }
  expect(await titlesByPlacement(page)).toEqual(TITLES)

  const booking = itemTitled(page, "Book GP appointments")
  await expect(field(booking, "Phase")).toHaveText("Beta")
  await expect(field(booking, "Description")).toHaveText(
    "See and book the appointments your practice offers online.",
  )
  // Tags by English name, as the API lists them; organisations sorted, All Wales first.
  await expect(field(booking, "Tags")).toHaveText(
    "Accessibility, Data sharing, Welsh language",
  )
  await expect(field(booking, "Organisations")).toHaveText(
    "Betsi Cadwaladr, Cardiff and Vale, Swansea Bay",
  )
  await expect(
    field(itemTitled(page, "Test results in the app"), "Organisations"),
  ).toHaveText("All Wales, Public Health Wales")
  expect(await shownDetails(booking)).toEqual([
    { text: "Choose a time that suits you", level: 0, lang: null },
    { text: "See free appointments at your practice", level: 1, lang: null },
    { text: "Morning and evening slots", level: 2, lang: null },
    { text: "Cancel or change a booking", level: 1, lang: null },
    { text: "Reminders before your appointment", level: 0, lang: null },
  ])
  await expect(
    field(itemTitled(page, "Order repeat prescriptions"), "Expected outcome"),
  ).toHaveText("Fewer phone calls to practices for routine medicines.")

  await main(page)
    .getByRole("navigation", { name: "Horizons and sections" })
    .getByRole("link", { name: "Later, 2 items" })
    .click()
  await expect(
    main(page).getByRole("heading", { level: 2, name: "Later" }),
  ).toBeFocused()

  await main(page).getByRole("button", { name: "Compact", exact: true }).click()

  expect(await titlesByPlacement(page)).toEqual(TITLES)
  await main(page)
    .getByRole("button", { name: "Show the rest of Book GP appointments" })
    .click()
  await expect(field(booking, "Tags")).toHaveText(
    "Accessibility, Data sharing, Welsh language",
  )
  expect(await shownDetails(booking)).toHaveLength(5)
})

test("in Welsh, each item's Welsh details are its own outline, and English details stand whole in their place (S4)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto(NHS_WALES_APP)
  await signInAs(page, LOWRI)
  await expect(
    main(page).getByRole("heading", { level: 3, name: "Book GP appointments" }),
  ).toBeVisible()

  await page.getByRole("button", { name: "Language English" }).click()
  await page.getByRole("menuitemradio", { name: "Cymraeg" }).click()

  const booking = itemTitled(page, "Trefnu apwyntiadau meddyg teulu")
  await expect(field(booking, "Tagiau")).toHaveText(
    "Hygyrchedd, Rhannu data, Y Gymraeg",
  )
  expect(await shownDetails(booking)).toEqual([
    { text: "Dewiswch amser sy'n addas i chi", level: 0, lang: null },
    { text: "Gweld apwyntiadau rhydd yn eich practis", level: 1, lang: null },
    { text: "Slotiau bore a min nos", level: 2, lang: null },
    { text: "Canslo neu newid apwyntiad", level: 1, lang: null },
    { text: "Nodiadau atgoffa cyn eich apwyntiad", level: 0, lang: null },
  ])
  // Three Welsh lines for four English ones: shown as written, never paired.
  expect(
    await shownDetails(itemTitled(page, "Canlyniadau profion yn yr ap")),
  ).toEqual([
    {
      text: "Canlyniadau'n cyrraedd cyn gynted ag y byddant yn barod",
      level: 0,
      lang: null,
    },
    { text: "Profion gwaed, sganiau a phelydrau-X", level: 1, lang: null },
    {
      text: "Nodyn gan glinigydd gyda phob canlyniad",
      level: 1,
      lang: null,
    },
  ])
  // No Welsh details: the English outline whole, marked as English.
  expect(
    await shownDetails(itemTitled(page, "Mynediad dirprwy i ofalwyr")),
  ).toEqual([
    { text: "Consent recorded by the practice", level: 0, lang: "en" },
    { text: "Reviewed every year", level: 1, lang: "en" },
    { text: "Access ends when consent does", level: 0, lang: "en" },
  ])
})

test("an empty roadmap says it has no items yet (S4)", async ({ page }) => {
  await page.goto("./#/dhcw/roadmaps/national-data-resource")
  await signInAs(page, LOWRI)

  await expect(
    main(page).getByRole("heading", {
      level: 1,
      name: "National Data Resource",
    }),
  ).toBeVisible()
  await expect(main(page).getByText("No items yet")).toBeVisible()
  await expect(main(page).getByRole("alert")).toHaveCount(0)
})
