import { addItem } from "../fixtures/form-dialogs"
import {
  assignLead,
  closeAssignedLeads,
  confirmUnassign,
  openAssignedLeads,
  unassignLead,
} from "./fixtures/assigned-leads"
import { main } from "./fixtures/roadmap-journey"
import { addRoadmapAs, openRoadmapAs } from "./fixtures/roadmaps"
import {
  CARYS,
  DAFYDD,
  IWAN,
  accountTrigger,
  expect,
  test,
} from "./fixtures/test"

// STY-168 D12: each kind of assignment write round trips through the real API from the
// `Assigned leads` panel, in Cwm Aur, on a roadmap each test adds for itself.

test("a lead adds a co-lead, whose pending edit an Admin's unassignment leaves Discard-only (S2, STY-181)", async ({
  page,
  otherPage,
}) => {
  const added = await addRoadmapAs(page, CARYS, "Clinic Rota")
  // The creator leads what they add.
  await expect(
    main(page).getByText("Assigned leads: Carys Lewis (you)"),
  ).toBeVisible()
  const carysPanel = await openAssignedLeads(page)
  await assignLead(carysPanel, "Add a co-lead", "Dafydd Owen", "Add co-lead")
  await closeAssignedLeads(carysPanel)

  await openRoadmapAs(otherPage, DAFYDD, added)
  await expect(
    main(otherPage).getByText(
      "Assigned leads: Carys Lewis and Dafydd Owen (you)",
    ),
  ).toBeVisible()
  const item = `Locum cover ${added.suffix}`
  await addItem(otherPage, item, "Now")
  // Wait for live private sync to finish before the Admin revokes Dafydd's access.
  await expect(
    main(otherPage).getByText(/Saved privately · \d{2}:\d{2}/),
  ).toBeVisible()

  await accountTrigger(page).click()
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click()
  await openRoadmapAs(page, IWAN, added)
  const panel = await openAssignedLeads(page)
  await unassignLead(page, panel, "Dafydd Owen")
  await expect(panel.getByRole("status")).toHaveText(
    "Dafydd Owen is no longer an assigned lead.",
  )

  const save = otherPage.waitForResponse("**/roadmaps/*/save")
  await main(otherPage)
    .getByRole("button", { name: "Save to shared draft" })
    .click()
  await otherPage
    .getByRole("dialog", { name: "Save to shared draft?" })
    .getByRole("button", { name: "Save to shared draft" })
    .click()
  expect((await save).status()).toBe(403)
  await expect(main(otherPage).getByRole("alert")).toContainText(
    "You can no longer edit this roadmap",
  )
  await expect(main(otherPage).getByRole("alert")).toContainText(
    "Your saved private edits were deleted when your editing access ended.",
  )
  await expect(main(otherPage).getByRole("alert")).toContainText(
    "ask an assigned lead or an admin for access.",
  )
  await expect(
    main(otherPage).getByText(
      "View only — led by Carys Lewis. Ask Carys Lewis or an admin if you need edit access.",
    ),
  ).toBeVisible()
  await expect(
    main(otherPage).getByRole("button", { name: /^(Save|Publish)/ }),
  ).toHaveCount(0)
  await expect(
    main(otherPage).getByRole("button", { name: "Discard private edits" }),
  ).toBeVisible()
})

test("the last lead unassigns themselves, losing their pending edit, and the page turns view only (S2, D2, D7)", async ({
  page,
}) => {
  const added = await addRoadmapAs(page, CARYS, "Wound Care")
  const item = `Dressing log ${added.suffix}`
  await addItem(page, item, "Now")
  await expect(main(page).getByRole("heading", { name: item })).toBeVisible()

  const panel = await openAssignedLeads(page)
  await panel.getByRole("button", { name: "Unassign myself" }).click()
  await expect(page.getByRole("alertdialog")).toContainText(
    "No product leads will be assigned — only admins will be able to edit this roadmap until a lead is assigned.",
  )
  await confirmUnassign(page, "Delete edits and unassign myself")

  const notice = main(page)
    .getByRole("status")
    .filter({ hasText: "You're no longer assigned to" })
  await expect(notice).toBeFocused()
  await expect(notice).toContainText(
    "Your private edits were permanently deleted and this page is now view only.",
  )
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(main(page).getByRole("heading", { name: item })).toHaveCount(0)
  await expect(
    main(page).getByText(
      "View only — no product leads are assigned yet. Ask an admin to assign a lead.",
    ),
  ).toBeVisible()
  await expect(
    main(page).getByRole("button", { name: "Add an item" }),
  ).toHaveCount(0)
})

test("an Admin assigns a lead to a roadmap no one leads (S2)", async ({
  page,
}) => {
  // An Admin may edit every roadmap without leading it, so leads none they add.
  await addRoadmapAs(page, IWAN, "Falls Clinic")
  await expect(main(page).getByText("Assigned leads: None")).toBeVisible()

  const panel = await openAssignedLeads(page)
  await expect(
    panel.getByText("No product leads are assigned to this roadmap yet."),
  ).toBeVisible()
  await assignLead(panel, "Assign a product lead", "Carys Lewis", "Assign")
  await closeAssignedLeads(panel)

  await expect(
    main(page).getByRole("button", { name: "More", exact: true }),
  ).toBeFocused()
  await expect(
    main(page).getByText("Assigned leads: Carys Lewis"),
  ).toBeVisible()
})
