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
// role and assignment, the Viewer's on the roadmap list too.

const READ_ONLY_NOTE =
  "Only admins and assigned product leads can change this roadmap."

/** Any control that would change or publish a roadmap, by its name's first word. */
const CHANGES = /^(Add|Edit|Move|Remove|Undo|Publish|Unpublish|Make)\b/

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

/** The page as one who may only read it: Refresh alone, the note and no change. */
async function expectReadOnly(page: Page) {
  await expect(main(page).getByText(READ_ONLY_NOTE)).toBeVisible()
  await expect(
    main(page).getByRole("button", { name: "Refresh", exact: true }),
  ).toBeVisible()
  await expect(
    main(page).getByRole("button", { name: "More", exact: true }),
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
  await expectReadOnly(page)
  await expect(noItems(page)).toHaveCount(0)

  await open(page, "welsh-nursing-care-record", "Welsh Nursing Care Record")
  await expect(
    main(page).getByRole("heading", {
      level: 3,
      name: "Electronic observations on every ward",
    }),
  ).toBeVisible()
  await expectReadOnly(page)
  await expect(noItems(page)).toHaveCount(4)

  await open(page, "national-data-resource", "National Data Resource")
  await expect(
    main(page).getByText(
      "What the product is doing now, next and later will show here.",
    ),
  ).toBeVisible()
  await expect(main(page).getByText("Not published")).toBeVisible()
  await expectReadOnly(page)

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

/** The page as one who may change and publish it, with `item` among its items. */
async function expectChangeable(page: Page, item: string) {
  await expect(
    main(page).getByRole("heading", { level: 3, name: item }),
  ).toBeVisible()
  await expect(main(page).getByText(READ_ONLY_NOTE)).toHaveCount(0)
  await expect(
    main(page).getByRole("button", { name: "Add an item", exact: true }),
  ).toBeVisible()
  for (const control of ["Edit", "Move", "Remove"]) {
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
  await main(page).getByRole("button", { name: "More", exact: true }).click()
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

  await escapeFrom(await expectChangeable(page, "Common ailments service"))
  // Not published: Publish roadmap is in its notice.
  await expect(
    main(page).getByRole("button", { name: "Publish roadmap" }),
  ).toBeVisible()
})

test("a Product Lead may change and publish the roadmaps they lead, and only read one they don't (S4)", async ({
  page,
}) => {
  await signInOn(page, LOWRI, "nhs-wales-app", "NHS Wales App")

  const menu = await expectChangeable(page, "Book GP appointments")
  await expect(
    menu.getByRole("menuitem", { name: "Unpublish roadmap" }),
  ).toBeVisible()
  await escapeFrom(menu)

  await open(page, "choose-pharmacy", "Choose Pharmacy")
  await escapeFrom(await expectChangeable(page, "Common ailments service"))
  await expect(
    main(page).getByRole("button", { name: "Publish roadmap" }),
  ).toBeVisible()

  await open(page, "welsh-nursing-care-record", "Welsh Nursing Care Record")
  await expect(
    main(page).getByRole("heading", {
      level: 3,
      name: "Wound care assessments",
    }),
  ).toBeVisible()
  await expectReadOnly(page)
  await expect(noItems(page)).toHaveCount(4)
})
