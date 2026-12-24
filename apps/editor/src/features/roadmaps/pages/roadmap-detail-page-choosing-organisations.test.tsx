import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import type { Language } from "@/i18n"
import { connected } from "@/test/connected-state"
import { renderWithProviders } from "@/test/render-with-providers"

import { expectDialogClosed } from "../testing/edit-dialog"
import { fieldTerm } from "../testing/field-term"
import {
  createInMemoryRoadmapRepository,
  type InMemoryRoadmapRepository,
} from "../testing/in-memory-roadmap-repository"
import {
  confirmItemEdit,
  editItemDialog,
  openEditItemDialog,
} from "../testing/item-dialog"
import { expectOpeningFocus } from "../testing/opening-focus"
import {
  card,
  closeConflictReview,
  main,
  openConflictReview,
  publish,
} from "../testing/roadmap-page"

const roadmaps = [createTestRoadmap("producta", "Product A roadmap")]

const items: RoadmapItem[] = [
  createTestRoadmapItem("Online booking", {
    id: "item-1",
    organisationIds: ["cavuhb"],
  }),
  createTestRoadmapItem("Typo", {
    id: "item-2",
    organisationIds: ["cavuhb"],
    unknownOrganisations: ["CAVHB"],
  }),
  createTestRoadmapItem("Video clinics", {
    id: "item-3",
    organisationIds: ["sbuhb", "cavuhb"],
  }),
  createTestRoadmapItem("New idea", { id: "item-4" }),
]

type User = ReturnType<typeof userEvent.setup>

/** The item's organisations as its card shows them, or `null` for none. */
function organisationsOf(title: string) {
  return (
    fieldTerm(card(title), "Organisations")?.nextElementSibling?.textContent ??
    null
  )
}

async function renderPage({
  repository = createInMemoryRoadmapRepository(roadmaps, { producta: items }),
  language,
}: { repository?: InMemoryRoadmapRepository; language?: Language } = {}) {
  const user = userEvent.setup()
  await renderWithProviders({
    path: "/roadmaps/producta",
    authState: connected,
    repository,
    ...(language ? { language } : {}),
  })
  await main().findByRole("heading", { level: 3, name: "Typo" })
  return { user, repository }
}

/** Opens the item dialog and its Organisations field, and returns the field's group. */
async function openOrganisations(user: User, title: string) {
  const form = await openEditItemDialog(user, title)
  await user.click(
    form.getByRole("button", { name: /^(Change|Add) organisations$/ }),
  )
  return within(form.getByRole("group", { name: "Organisations" }))
}

/** Ticks or unticks each named checkbox in the item dialog, then confirms it. */
async function choose(user: User, title: string, toggle: readonly string[]) {
  const group = await openOrganisations(user, title)
  for (const name of toggle) {
    await user.click(group.getByRole("checkbox", { name }))
  }
  await confirmItemEdit(user)
}

describe("Choosing an item's organisations (STY-034)", () => {
  it("keeps a choice made with the field open pending on Done, shown on the card and listed in the publish dialog (S2, STY-038 S4)", async () => {
    const { user, repository } = await renderPage()
    const write = vi.spyOn(repository, "publishRoadmapChanges")

    await choose(user, "Online booking", ["Swansea Bay (SBUHB)"])

    expect(organisationsOf("Online booking")).toBe(
      "Cardiff and Vale, Swansea Bay",
    )
    expect(within(card("Online booking")).getByText("Changed")).toBeVisible()
    await user.click(main().getByRole("button", { name: "Publish changes" }))
    expect(
      within(screen.getByRole("alertdialog")).getByRole("listitem"),
    ).toHaveTextContent(/^Online booking\s*Organisations$/)
    expect(write).not.toHaveBeenCalled()
  })

  it("accepts All Wales beside another, and none, no tick clearing another (S3)", async () => {
    const { user } = await renderPage()

    await choose(user, "Online booking", ["All Wales", "Hywel Dda (HDUHB)"])
    expect(organisationsOf("Online booking")).toBe(
      "All Wales, Cardiff and Vale, Hywel Dda",
    )

    await choose(user, "Online booking", [
      "All Wales",
      "Cardiff and Vale (CAVUHB)",
      "Hywel Dda (HDUHB)",
    ])
    expect(organisationsOf("Online booking")).toBeNull()
    expect(within(card("Online booking")).getByText("Changed")).toBeVisible()
  })

  it("names every unknown organisation, as a list (S4)", async () => {
    const { user } = await renderPage({
      repository: createInMemoryRoadmapRepository(roadmaps, {
        producta: [
          createTestRoadmapItem("Typo", {
            unknownOrganisations: ["CAVHB", "Mars", "SBHB"],
          }),
        ],
      }),
    })

    await openOrganisations(user, "Typo")

    expect(
      editItemDialog().getByText(
        "CAVHB, Mars, SBHB aren't recognised. Changing the organisations will remove them.",
      ),
    ).toBeVisible()
  })

  it("publishes the chosen set, dropping an unknown organisation, and leaves it on other edits (S4, S5)", async () => {
    const { user, repository } = await renderPage()

    await choose(user, "Typo", [
      "All Wales",
      "Cardiff and Vale (CAVUHB)",
      "Swansea Bay (SBUHB)",
    ])
    await publish(user)

    expect(await main().findByText(/^Changes published\./)).toBeInTheDocument()
    const [booking, typo] = await repository.listRoadmapItems("producta")
    expect(typo?.organisationIds).toEqual(["national", "sbuhb"])
    expect(typo?.unknownOrganisations).toEqual([])
    expect(booking?.organisationIds).toEqual(["cavuhb"])
    expect(organisationsOf("Typo")).toBe("All Wales, Swansea Bay")
    expect(within(card("Typo")).queryByText("Changed")).toBeNull()
  })

  it("shows a co-lead's other set by short names beside yours, to keep or use (S7)", async () => {
    const { user, repository } = await renderPage()
    await choose(user, "Online booking", ["Swansea Bay (SBUHB)"])
    repository.coLead((_list, itemsOf) => {
      const booking = itemsOf("producta")[0]
      if (booking) booking.organisationIds = ["hduhb"]
    })

    await publish(user)

    const review = await openConflictReview(user)
    const conflict = within(within(review).getByRole("listitem"))
    expect(conflict.getByText(/:$/, { selector: "p" })).toHaveTextContent(
      "Online booking: Organisations",
    )
    expect(
      conflict.getAllByRole("definition").map(({ textContent }) => textContent),
    ).toEqual(["Cardiff and Vale, Swansea Bay", "Hywel Dda"])
    await user.click(
      conflict.getByRole("button", {
        name: "Use theirs Online booking: Organisations",
      }),
    )
    await closeConflictReview(user, review)
    expect(organisationsOf("Online booking")).toBe("Hywel Dda")
  })
})

describe("The Organisations field opens on request (STY-038)", () => {
  const NOTICE =
    "CAVHB isn't recognised. Changing the organisations will remove it."

  /** Whether anything on the page, behind the dialog, is pending. */
  function pending() {
    return (
      screen.queryByText("Changed") !== null ||
      screen.queryByRole("button", {
        name: "Publish changes",
        hidden: true,
      }) !== null
    )
  }

  it("starts shut, naming the chosen by short name beside Change organisations, with no checkboxes (S1)", async () => {
    const { user } = await renderPage()

    const form = await openEditItemDialog(user, "Video clinics")

    expect(form.getByText("Organisations")).toBeVisible()
    expect(form.getByText("Cardiff and Vale, Swansea Bay")).toBeVisible()
    expect(
      form.getByRole("button", { name: "Change organisations" }),
    ).toHaveAttribute("aria-expanded", "false")
    expect(form.queryAllByRole("checkbox")).toEqual([])
    expect(form.queryByRole("group")).toBeNull()
    expect(form.queryByText(/isn't recognised/)).toBeNull()
  })

  it("opens the checkboxes in place, one per organisation by short name and abbreviation, All Wales first, the item's ticked, focus on the first (S2, STY-034 S1)", async () => {
    const { user } = await renderPage()
    const form = await openEditItemDialog(user, "Video clinics")

    await user.click(form.getByRole("button", { name: "Change organisations" }))

    const group = within(form.getByRole("group", { name: "Organisations" }))
    // One per organisation, by short name and abbreviation, All Wales first (STY-034 S1).
    const names = [
      "All Wales",
      "Betsi Cadwaladr (BCUHB)",
      "Cardiff and Vale (CAVUHB)",
      "HEIW",
      "Hywel Dda (HDUHB)",
      "Public Health Wales (PHW)",
      "Swansea Bay (SBUHB)",
    ]
    const boxes = group.getAllByRole("checkbox")
    expect(boxes).toHaveLength(names.length)
    boxes.forEach((box, index) => {
      expect(box).toHaveAccessibleName(names[index])
    })
    await expectOpeningFocus(() =>
      group.getByRole("checkbox", { name: "All Wales" }),
    )
    expect(
      group
        .getAllByRole("checkbox", { checked: true })
        .map((box) => box.closest("label")?.textContent),
    ).toEqual(["Cardiff and Vale (CAVUHB)", "Swansea Bay (SBUHB)"])
    expect(
      form.getByRole("button", { name: "Close organisations" }),
    ).toHaveAttribute("aria-expanded", "true")
    // The label shows once, and the line of what is chosen gives way to the checkboxes.
    expect(form.getAllByText("Organisations")).toHaveLength(1)
    expect(form.queryByText("Cardiff and Vale, Swansea Bay")).toBeNull()
    expect(form.queryByText(/isn't recognised/)).toBeNull()
  })

  it("shuts keeping the ticks, focus on the button, nothing pending yet, and shows them again when opened a second time (S3)", async () => {
    const { user } = await renderPage()
    const group = await openOrganisations(user, "Video clinics")
    await user.click(group.getByRole("checkbox", { name: "Hywel Dda (HDUHB)" }))
    const form = editItemDialog()

    await user.click(form.getByRole("button", { name: "Close organisations" }))

    expect(
      form.getByText("Cardiff and Vale, Hywel Dda, Swansea Bay"),
    ).toBeVisible()
    const button = form.getByRole("button", { name: "Change organisations" })
    expect(button).toHaveFocus()
    expect(button).toHaveAttribute("aria-expanded", "false")
    await vi.waitFor(() => {
      expect(form.queryAllByRole("checkbox")).toEqual([])
    })
    expect(pending()).toBe(false)

    await user.click(button)

    expect(
      form
        .getAllByRole("checkbox", { checked: true })
        .map((box) => box.closest("label")?.textContent),
    ).toEqual([
      "Cardiff and Vale (CAVUHB)",
      "Hywel Dda (HDUHB)",
      "Swansea Bay (SBUHB)",
    ])
  })

  it("keeps the choice on Done with the field shut, and opens shut again (S4, S6)", async () => {
    const { user } = await renderPage()
    const group = await openOrganisations(user, "Video clinics")
    await user.click(group.getByRole("checkbox", { name: "Hywel Dda (HDUHB)" }))
    await user.click(
      editItemDialog().getByRole("button", { name: "Close organisations" }),
    )

    await confirmItemEdit(user)

    expect(organisationsOf("Video clinics")).toBe(
      "Cardiff and Vale, Hywel Dda, Swansea Bay",
    )
    expect(within(card("Video clinics")).getByText("Changed")).toBeVisible()
    const form = await openEditItemDialog(user, "Video clinics")
    expect(
      form.getByText("Cardiff and Vale, Hywel Dda, Swansea Bay"),
    ).toBeVisible()
    expect(form.queryAllByRole("checkbox")).toEqual([])
  })

  it("reads No organisations beside Add organisations for an item with none, and adds its first (S1, S4)", async () => {
    const { user } = await renderPage()
    const form = await openEditItemDialog(user, "New idea")
    expect(form.getByText("No organisations")).toBeVisible()
    expect(
      form.getByRole("button", { name: "Add organisations" }),
    ).toHaveAttribute("aria-expanded", "false")
    expect(form.queryAllByRole("checkbox")).toEqual([])

    await user.click(form.getByRole("button", { name: "Add organisations" }))
    await user.click(form.getByRole("checkbox", { name: "All Wales" }))

    await user.click(form.getByRole("button", { name: "Close organisations" }))

    expect(form.getByText("All Wales")).toBeVisible()
    expect(
      form.getByRole("button", { name: "Change organisations" }),
    ).toHaveFocus()
    expect(form.queryByText("No organisations")).toBeNull()
  })

  it("names an unknown organisation while the field is shut, and open too (S5)", async () => {
    const { user } = await renderPage()

    const form = await openEditItemDialog(user, "Typo")

    expect(form.getByText(NOTICE)).toBeVisible()
    expect(form.queryAllByRole("checkbox")).toEqual([])
    const button = form.getByRole("button", { name: "Change organisations" })
    expect(button).toHaveAccessibleDescription(NOTICE)

    await user.click(button)

    expect(form.getByText(NOTICE)).toBeVisible()
    expect(
      form.getByRole("group", { name: "Organisations" }),
    ).toHaveAccessibleDescription(NOTICE)
  })

  it("leaves the choice on Cancel, and opens shut again (S6)", async () => {
    const { user } = await renderPage()
    const group = await openOrganisations(user, "Video clinics")
    await user.click(group.getByRole("checkbox", { name: "Hywel Dda (HDUHB)" }))
    await user.click(editItemDialog().getByRole("button", { name: "Cancel" }))
    await expectDialogClosed()
    expect(organisationsOf("Video clinics")).toBe(
      "Cardiff and Vale, Swansea Bay",
    )
    expect(pending()).toBe(false)

    const form = await openEditItemDialog(user, "Video clinics")

    expect(form.getByText("Cardiff and Vale, Swansea Bay")).toBeVisible()
    expect(form.queryAllByRole("checkbox")).toEqual([])
    await user.click(form.getByRole("button", { name: "Change organisations" }))
    expect(
      form.getByRole("checkbox", { name: "Hywel Dda (HDUHB)" }),
    ).not.toBeChecked()
  })

  it("is Welsh on the Welsh interface, short names and abbreviations included, with no brackets around an abbreviation that repeats the name (S7, STY-272)", async () => {
    const { user } = await renderPage({ language: "cy" })

    const form = await openEditItemDialog(user, "Video clinics", "cy")
    expect(form.getByText("Sefydliadau")).toBeVisible()
    expect(form.getByText("Bae Abertawe, Caerdydd a’r Fro")).toBeVisible()
    await user.click(form.getByRole("button", { name: "Newid sefydliadau" }))
    expect(form.getByRole("group", { name: "Sefydliadau" })).toBeVisible()
    const names = [
      "Cymru gyfan",
      "AaGIC",
      "Bae Abertawe (SBUHB)",
      "Betsi Cadwaladr (BCUHB)",
      "Caerdydd a’r Fro (CAVUHB)",
      "Hywel Dda (HDUHB)",
      "Iechyd Cyhoeddus Cymru (ICC)",
    ]
    const boxes = form.getAllByRole("checkbox")
    expect(boxes).toHaveLength(names.length)
    boxes.forEach((box, index) => {
      expect(box).toHaveAccessibleName(names[index])
    })
    expect(
      form.getByRole("checkbox", { name: "Caerdydd a’r Fro (CAVUHB)" }),
    ).toBeChecked()
    await user.click(form.getByRole("button", { name: "Cau sefydliadau" }))
    await user.click(form.getByRole("button", { name: "Canslo" }))
    await expectDialogClosed()

    const empty = await openEditItemDialog(user, "New idea", "cy")
    expect(empty.getByText("Dim sefydliadau")).toBeVisible()
    expect(
      empty.getByRole("button", { name: "Ychwanegu sefydliadau" }),
    ).toBeVisible()
  })
})
