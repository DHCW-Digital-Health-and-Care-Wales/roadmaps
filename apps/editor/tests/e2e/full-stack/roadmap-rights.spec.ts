import type { Locator, Page } from "@playwright/test"

import { escapeFrom } from "../fixtures/keyboard"
import {
  HUW,
  LOWRI,
  RHIANNON,
  type SeededPerson,
  expect,
  signInAs,
  test,
} from "./fixtures/test"

// What each member may do on a roadmap's page, as the real API answers it (STY-139 S4,
// ADR-019): the seed's Viewer and a Product Lead on a roadmap they don't lead read it
// only; an Admin and its assigned Product Lead may change and publish it. Each control's
// rule is held by the page tests; here, that the API's answer reaches the page, for each
// role and assignment, the Viewer's on the roadmap list too, and the seed's assigned
// leads with it, each reader told whom to ask as they may (STY-180 S1).

/** Why the page is read-only, as the seed's leads and the reader's role give it. */
const VIEW_ONLY = {
  /** To the Viewer, of a roadmap Lowri and Nia lead: only an admin can help. */
  viewer:
    "View only — led by Lowri Williams and Nia Jones. Ask an admin if you need edit access.",
  /** To anyone, of a roadmap no one leads. */
  noLeads:
    "View only — no product leads are assigned yet. Ask an admin to assign a lead.",
} as const

/**
 * Any control that would change or publish a roadmap, or manage its leads, by its name's
 * first word.
 */
const CHANGES = /^(Add|Edit|Move|Remove|Undo|Publish|Unpublish|Make|Manage)\b/

function main(page: Page): Locator {
  return page.getByRole("main")
}

async function open(page: Page, slug: string, title: string) {
  await page.goto(`./#/dhcw/roadmaps/${slug}`)
  await expect(
    main(page).getByRole("heading", { level: 1, name: title }),
  ).toBeVisible()
}

/** Signs `person` in on the roadmap at `slug`, and waits for it. */
async function signInOn(
  page: Page,
  person: SeededPerson,
  slug: string,
  title: string,
) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto(`./#/dhcw/roadmaps/${slug}`)
  await signInAs(page, person)
  await expect(
    main(page).getByRole("heading", { level: 1, name: title }),
  ).toBeVisible()
}

/** The page as one who may only read it: Refresh, History, `cue` and no change. */
async function expectReadOnly(page: Page, cue: string) {
  await expect(main(page).getByText(cue)).toBeVisible()
  await expect(
    main(page).getByRole("button", { name: "Refresh", exact: true }),
  ).toBeVisible()
  await expect(
    main(page).getByRole("button", { name: "Manage", exact: true }),
  ).toHaveCount(0)
  await expect(
    main(page).getByRole("button", { name: "History", exact: true }),
  ).toBeVisible()
  await expect(
    main(page).getByRole("link", { name: /^Review (draft|changes)$/ }),
  ).toHaveCount(0)
  await expect(main(page).getByRole("button", { name: CHANGES })).toHaveCount(0)
}

/** The text under each placement that has no items. */
function noItems(page: Page) {
  return main(page).getByText("No items", { exact: true })
}

test("a Viewer reads roadmaps, full, partly filled and empty, with nothing to change or publish, and is offered no Add a roadmap (S4)", async ({
  page,
}) => {
  await signInOn(page, HUW, "nhs-wales-app", "NHS Wales App")
  await expect(
    main(page).getByRole("heading", { level: 3, name: "Book GP appointments" }),
  ).toBeVisible()
  await expect(
    main(page).getByText(/Published · .+ · No unpublished draft changes\./),
  ).toBeVisible()
  await expectReadOnly(page, VIEW_ONLY.viewer)
  await expect(noItems(page)).toHaveCount(0)

  await open(page, "welsh-nursing-care-record", "Welsh Nursing Care Record")
  await expect(
    main(page).getByRole("heading", {
      level: 3,
      name: "Electronic observations on every ward",
    }),
  ).toBeVisible()
  await expectReadOnly(page, VIEW_ONLY.noLeads)
  await expect(noItems(page)).toHaveCount(4)

  await open(page, "national-data-resource", "National Data Resource")
  await expect(
    main(page).getByText(
      "What the product is doing now, next and later will show here.",
    ),
  ).toBeVisible()
  await expect(main(page).getByText("Not published")).toBeVisible()
  await expectReadOnly(page, VIEW_ONLY.noLeads)

  // The roadmap list offers a Viewer no Add a roadmap (STY-129).
  await page.goto("./#/dhcw/")
  await expect(
    main(page).getByRole("link", { name: "NHS Wales App" }),
  ).toBeVisible()
  await expect(
    main(page).getByRole("button", { name: "Refresh" }),
  ).toBeVisible()
  await expect(
    main(page).getByRole("button", { name: "Add a roadmap" }),
  ).toHaveCount(0)
})

/**
 * The page as one who may change and publish it, with `item` among its items and
 * `leads` naming its assigned leads.
 */
async function expectChangeable(page: Page, item: string, leads: string) {
  await expect(
    main(page).getByRole("heading", { level: 3, name: item }),
  ).toBeVisible()
  await expect(main(page).getByText(leads)).toBeVisible()
  await expect(main(page).getByText(/View only/)).toHaveCount(0)
  await expect(
    main(page).getByRole("button", { name: "Add an item", exact: true }),
  ).toBeVisible()
  for (const control of ["Edit", "Move", "More for"]) {
    await expect(
      main(page).getByRole("button", {
        name: `${control} ${item}`,
        exact: true,
      }),
    ).toBeVisible()
  }
  await expect(
    main(page).getByRole("button", { name: "Add an item to Now" }),
  ).toBeVisible()
  await main(page).getByRole("button", { name: "Manage", exact: true }).click()
  const menu = page.getByRole("menu")
  await expect(
    menu.getByRole("menuitem", { name: "Edit product details" }),
  ).toBeVisible()
  return menu
}

test("an Admin may change and publish a roadmap they don't lead (S4)", async ({
  page,
}) => {
  await signInOn(page, RHIANNON, "choose-pharmacy", "Choose Pharmacy")

  await escapeFrom(
    await expectChangeable(
      page,
      "Common ailments service",
      "Assigned leads: Lowri Williams",
    ),
  )
  // Not published: Review draft is in its notice.
  await expect(
    main(page).getByRole("link", { name: "Review draft" }),
  ).toBeVisible()
})

test("a Product Lead may change and publish the roadmaps they lead, and only read one they don't (S4)", async ({
  page,
}) => {
  await signInOn(page, LOWRI, "nhs-wales-app", "NHS Wales App")

  const menu = await expectChangeable(
    page,
    "Book GP appointments",
    "Assigned leads: Lowri Williams (you) and Nia Jones",
  )
  await expect(
    menu.getByRole("menuitem", { name: "Unpublish roadmap" }),
  ).toBeVisible()
  await escapeFrom(menu)

  await open(page, "choose-pharmacy", "Choose Pharmacy")
  await escapeFrom(
    await expectChangeable(
      page,
      "Common ailments service",
      "Assigned leads: Lowri Williams (you)",
    ),
  )
  await expect(
    main(page).getByRole("link", { name: "Review draft" }),
  ).toBeVisible()

  await open(page, "welsh-nursing-care-record", "Welsh Nursing Care Record")
  await expect(
    main(page).getByRole("heading", {
      level: 3,
      name: "Wound care assessments",
    }),
  ).toBeVisible()
  await expect(
    main(page).getByText(/Published · .+ · No unpublished draft changes\./),
  ).toBeVisible()
  await expectReadOnly(page, VIEW_ONLY.noLeads)
  await expect(noItems(page)).toHaveCount(4)
})
