import type { Page } from "@playwright/test"

import {
  addItem,
  openAddItemDialog,
  openEditItemDialog,
  openEditRoadmapDialog,
  typeTag,
} from "../fixtures/form-dialogs"
import { fieldOf, itemOf } from "../fixtures/item-locators"
import {
  main,
  saveAndPublish,
  sendChanges,
  titlesUnder,
} from "../fixtures/roadmap-journey"
import { expect, test } from "./fixtures/test"

// A roadmap's changes written through the fake API (STY-156 S1): a tag new to the
// tenant, the caller's scratch and its save; a save that publishes; a co-lead's
// conflicting change; an answer lost and replayed; a right taken away since the page
// loaded. Each asserts what the fake keeps and the writes the editor sent, which the page
// tests (whose repository is in memory) cannot see; the same journeys against the real
// API are `full-stack/editing-roadmap.spec.ts` and
// `full-stack/saving-and-publishing-roadmap.spec.ts`.

const CHOOSE_PHARMACY = "c0ffee00-0000-4000-8000-000000000021"
const NHS_WALES_APP = "c0ffee00-0000-4000-8000-000000000023"
const TEST_RESULTS = "Test results in the app"
const PUBLISHED_NOTICE =
  "Changes published. The public site shows them after its next nightly update."

/** Sets the Phase of the item titled `title` in its item dialog. */
async function editPhase(page: Page, title: string, phase: string) {
  const dialog = await openEditItemDialog(page, title)
  await dialog.getByRole("textbox", { name: "Phase" }).fill(phase)
  await dialog.getByRole("button", { name: "Done" }).click()
  await expect(dialog).toBeHidden()
}

test("a Product Lead adds an item with a tag the tenant lists and one new to it, and saves it, each written once (S1)", async ({
  page,
  api,
}) => {
  api.signIn()
  await page.goto("./#/dhcw/roadmaps/choose-pharmacy")

  const add = await openAddItemDialog(page)
  await add.getByRole("textbox", { name: "Title" }).fill("Repeat dispensing")
  await add
    .getByRole("combobox", { name: "Horizon or section" })
    .selectOption({ label: "Now" })
  await add.getByRole("button", { name: "Add tags" }).click()
  await typeTag(add, "patient safety")
  await typeTag(add, "Pharmacy apps")
  await add.getByRole("button", { name: "Add item", exact: true }).click()
  await expect(add).toBeHidden()

  await sendChanges(page, "Save changes", "Changes saved")

  const roadmap = `/tenants/dhcw/roadmaps/${CHOOSE_PHARMACY}`
  expect(api.writes).toEqual([
    "POST /tenants/dhcw/tags",
    "POST /tenants/dhcw/tags",
    `PUT ${roadmap}/scratch`,
    `POST ${roadmap}/save`,
  ])
  // The tenant's own spelling of the tag it lists, and the new one added to its list.
  expect(api.tenants.items.get(CHOOSE_PHARMACY)).toMatchObject([
    {
      title: { en: "Repeat dispensing" },
      placement: "now",
      position: 1,
      tags: [
        { name: { en: "Patient safety" } },
        { name: { en: "Pharmacy apps" } },
      ],
    },
  ])
  expect(api.tenants.tags.get("dhcw")?.map(({ name }) => name.en)).toContain(
    "Pharmacy apps",
  )
  expect(api.tenants.roadmaps.get("dhcw")).toContainEqual(
    expect.objectContaining({ slug: "choose-pharmacy", published: false }),
  )
})

test("a Product Lead saves and publishes a roadmap's changes in one write (S1)", async ({
  page,
  api,
}) => {
  api.signIn()
  await page.goto("./#/dhcw/roadmaps/choose-pharmacy")
  const about = await openEditRoadmapDialog(page)
  await about.getByRole("textbox", { name: "Status" }).fill("Beta")
  await about.getByRole("button", { name: "Done" }).click()
  await expect(about).toBeHidden()
  await addItem(page, "Repeat dispensing", "Now")

  await saveAndPublish(page)

  await expect(
    main(page)
      .getByRole("status")
      .filter({ hasText: "Changes saved and Choose Pharmacy published." }),
  ).toBeVisible()
  const roadmap = `/tenants/dhcw/roadmaps/${CHOOSE_PHARMACY}`
  expect(api.writes).toEqual([
    `PUT ${roadmap}/scratch`,
    `POST ${roadmap}/save-and-publish`,
  ])
  expect(api.tenants.roadmapAt("choose-pharmacy")).toMatchObject({
    published: true,
    statusLabel: { en: "Beta" },
  })
  expect(api.tenants.items.get(CHOOSE_PHARMACY)).toMatchObject([
    { title: { en: "Repeat dispensing" }, placement: "now" },
  ])
})

test("a co-lead's change to the same field is reviewed, mine kept, and published again (S1)", async ({
  page,
  api,
}) => {
  api.signIn()
  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  await expect(fieldOf(itemOf(page, TEST_RESULTS), "Phase")).toHaveText("Alpha")
  // A co-lead saves another Phase after the page has read the item.
  api.tenants.items.set(
    NHS_WALES_APP,
    (api.tenants.items.get(NHS_WALES_APP) ?? []).map((item) =>
      item.title.en === TEST_RESULTS
        ? { ...item, phase: { en: "Private beta", cy: null } }
        : item,
    ),
  )
  await editPhase(page, TEST_RESULTS, "Beta")

  await main(page).getByRole("button", { name: "Publish changes" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Publish changes" })
    .click()
  const refusal = main(page)
    .getByRole("alert")
    .filter({ hasText: "Someone else has changed this roadmap too" })
  await expect(refusal).toBeFocused()
  await refusal.getByRole("button", { name: "Review the changes" }).click()
  const review = page.getByRole("dialog", {
    name: "Someone else has changed this roadmap too",
  })
  await review
    .getByRole("button", { name: `Keep mine ${TEST_RESULTS}: Phase` })
    .click()
  await review
    .getByRole("button", { name: "Close", exact: true })
    .last()
    .click()
  await expect(review).toBeHidden()

  await sendChanges(page, "Publish changes", PUBLISHED_NOTICE)

  const saves = api.writes.filter((write) => write.endsWith("/save"))
  expect(saves).toHaveLength(2)
  expect(
    api.tenants.items
      .get(NHS_WALES_APP)
      ?.find(({ title }) => title.en === TEST_RESULTS)?.phase,
  ).toEqual({ en: "Beta", cy: null })
})

test("a publish whose answer is lost is sent once more under its key and published once (S1)", async ({
  page,
  api,
}) => {
  api.signIn()
  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  const revision = api.tenants.roadmapAt("nhs-wales-app").revision
  await editPhase(page, TEST_RESULTS, "Beta")
  api.loseNextAnswer("POST", "/save")

  await sendChanges(page, "Publish changes", PUBLISHED_NOTICE)

  const roadmap = `/tenants/dhcw/roadmaps/${NHS_WALES_APP}`
  expect(api.writes).toEqual([
    `PUT ${roadmap}/scratch`,
    `POST ${roadmap}/save`,
    `POST ${roadmap}/save`,
  ])
  // Its changes saved and republished once, the replay answered as the roadmap now is.
  expect(api.tenants.roadmapAt("nhs-wales-app").revision).toBe(revision + 2)
  expect(
    api.tenants.items
      .get(NHS_WALES_APP)
      ?.find(({ title }) => title.en === TEST_RESULTS)?.phase,
  ).toEqual({ en: "Beta", cy: "Alffa" })
})

test("a roadmap the Product Lead may no longer edit refuses their changes, keeping none (S1)", async ({
  page,
  api,
}) => {
  api.signIn()
  await page.goto("./#/dhcw/roadmaps/nhs-wales-app")
  await editPhase(page, TEST_RESULTS, "Beta")
  // Their assignment to it is taken away after the page has read it.
  api.tenants.readOnly("nhs-wales-app")
  const before = structuredClone(api.tenants.items.get(NHS_WALES_APP))

  await main(page).getByRole("button", { name: "Publish changes" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Publish changes" })
    .click()

  await expect(main(page).getByRole("alert")).toContainText(
    "Your role doesn't let you change this roadmap. Ask an admin for access.",
  )
  expect(api.writes).toEqual([
    `PUT /tenants/dhcw/roadmaps/${NHS_WALES_APP}/scratch`,
  ])
  expect(api.tenants.items.get(NHS_WALES_APP)).toEqual(before)
  await expect(titlesUnder(page, "Now")).toContainText([TEST_RESULTS])
})
