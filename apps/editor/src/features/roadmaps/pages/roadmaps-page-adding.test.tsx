import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent, { type UserEvent } from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { readAgain } from "../testing/held-refresh"
import type { ApiSession, TenantMembership } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import {
  GP_AND_COMMUNITY_SERVICES,
  RETIRED_CATEGORY,
  SINGLE_RECORD,
  TESTS_SCANS_AND_RESULTS,
  TEST_CATEGORIES,
  TEST_FAMILIES,
} from "@/domain/roadmap/testing/test-lists"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import {
  findReconnectDialog,
  reconnectFromDialog,
} from "@/features/auth/testing/reconnect-dialog"
import { AppError } from "@/lib/errors"
import { connected } from "@/test/connected-state"
import { renderWithProviders } from "@/test/render-with-providers"

import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { cornerClose, expectDialogClosed } from "../testing/edit-dialog"
import { holdCall } from "../testing/held-call"
import {
  createInMemoryRoadmapRepository,
  type InMemoryRoadmapRepository,
  type InMemoryRoadmapRepositoryOptions,
} from "../testing/in-memory-roadmap-repository"
import {
  confirmRoadmapEdit,
  openEditRoadmapDialog,
} from "../testing/roadmap-dialog"
import { expectOpeningFocus } from "../testing/opening-focus"
import {
  productDetailsField,
  chooseFromManage,
  goToList,
  openProductDetails,
  refreshRoadmap,
  roadmapFacts,
} from "../testing/roadmap-page"
import { expectWriteHold, refreshHold } from "../testing/write-hold"

const roadmapKeys = roadmapKeysFor(null)

const roadmaps: Roadmap[] = [
  createTestRoadmap("outpatient-booking", "Outpatient Booking roadmap", {
    itemsLocation: "Outpatient Booking",
  }),
  createTestRoadmap("patient-summary", "Patient Summary roadmap", {
    itemsLocation: "Patient Summary",
    published: false,
    familyId: SINGLE_RECORD.id,
    family: SINGLE_RECORD.name,
    colour: SINGLE_RECORD.colour,
  }),
]

function repositoryWith(
  options: InMemoryRoadmapRepositoryOptions = {},
  listed: readonly Roadmap[] = roadmaps,
) {
  return createInMemoryRoadmapRepository(
    listed,
    {},
    { families: TEST_FAMILIES, categories: TEST_CATEGORIES, ...options },
  )
}

function main() {
  return within(screen.getByRole("main"))
}

function dialog(name = "Add a roadmap") {
  return within(screen.getByRole("dialog", { name }))
}

async function renderList(
  repository: RoadmapRepository = repositoryWith(),
  language: "en" | "cy" = "en",
) {
  const user = userEvent.setup()
  const rendered = await renderWithProviders({
    authState: connected,
    repository,
    language,
  })
  return { user, ...rendered }
}

/** Opens the dialog from the list's button, once the list has loaded. */
async function openDialog(user: UserEvent) {
  await main().findAllByRole("list")
  await user.click(main().getByRole("button", { name: "Add a roadmap" }))
  return dialog()
}

/**
 * The new roadmap's page, once the dialog has gone and the page behind it can be
 * reached again.
 */
async function findRoadmapPage(name = "Community Nursing roadmap") {
  await screen.findByRole("heading", { level: 1, name })
  return main()
}

/**
 * Chooses `option` in the dialog's `field`, once its list is read. By the option
 * itself: user-event matches text as HTML, where an `&` is written `&amp;`.
 */
async function choose(user: UserEvent, field: string, option: string) {
  const select = dialog().getByRole("combobox", { name: field })
  await user.selectOptions(
    select,
    await within(select).findByRole("option", { name: option }),
  )
}

/** Fills the dialog in as the story's Sam does. */
async function fillIn(user: UserEvent) {
  const form = dialog()
  await user.type(
    form.getByRole("textbox", { name: "Product name" }),
    "Community Nursing roadmap",
  )
  await choose(user, "Category", "GP & Community Services")
  await user.type(
    form.getByRole("textbox", { name: "Public product lead" }),
    "Sam Evans",
  )
}

function submit(user: UserEvent) {
  return user.click(dialog().getByRole("button", { name: "Add roadmap" }))
}

/** A co-lead removes Patient Summary from the list; the caller reads the list again. */
function removePatientSummary(repository: InMemoryRoadmapRepository) {
  repository.coLead((rows) => {
    rows.splice(
      rows.findIndex(({ id }) => id === "patient-summary"),
      1,
    )
  })
}

describe("adding a roadmap from the list (STY-041)", () => {
  describe("the action (S1)", () => {
    it("sits with Refresh once the list has loaded", async () => {
      await renderList()
      await main().findAllByRole("list")

      expect(
        main().getByRole("button", { name: "Add a roadmap" }),
      ).toBeEnabled()
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })

    it("is offered by the empty list too, and either button opens the dialog", async () => {
      const { user } = await renderList(repositoryWith({}, []))
      await main().findByRole("heading", { name: "No roadmaps yet" })

      // The one beside Refresh, then the panel's own.
      const [, inPanel, ...others] = main().getAllByRole("button", {
        name: "Add a roadmap",
      })
      if (!inPanel) throw new Error("The empty list offers no button")
      expect(others).toEqual([])
      await user.click(inPanel)

      await expectOpeningFocus(() =>
        dialog().getByRole("textbox", { name: "Product name" }),
      )
    })

    it.each([
      { index: 0, closeBy: "Cancel" },
      { index: 1, closeBy: "Escape" },
    ])(
      "gets focus back on button $index of the empty list, opened by a click that did not focus it and closed by $closeBy (DEF-008 S1)",
      async ({ index, closeBy }) => {
        const { user } = await renderList(repositoryWith({}, []))
        await main().findByRole("heading", { name: "No roadmaps yet" })
        const button = main().getAllByRole("button", {
          name: "Add a roadmap",
        })[index]
        if (!button) throw new Error("The empty list offers no such button")

        // Safari does not focus a button it is clicked on.
        fireEvent.click(button)
        if (closeBy === "Cancel") {
          await user.click(dialog().getByRole("button", { name: "Cancel" }))
        } else {
          await user.keyboard("{Escape}")
        }
        await expectDialogClosed()

        expect(button).toHaveFocus()
      },
    )

    it("gets focus back on the button beside Refresh when a read removes the panel's button the dialog opened from (DEF-008)", async () => {
      const repository = repositoryWith({}, [])
      const { user } = await renderList(repository)
      await main().findByRole("heading", { name: "No roadmaps yet" })
      const [toolbar, inPanel] = main().getAllByRole("button", {
        name: "Add a roadmap",
      })
      if (!toolbar || !inPanel)
        throw new Error("The empty list offers no button")
      const { held, release, released } = holdCall(() =>
        Promise.resolve([...roadmaps]),
      )
      vi.spyOn(repository, "listRoadmaps").mockImplementation(held)

      // The dialog is modal, so the Refresh is asked for before it opens, and read after.
      await user.click(main().getByRole("button", { name: "Refresh" }))
      fireEvent.click(inPanel)
      await act(async () => {
        release()
        await released
      })
      await waitFor(() => {
        expect(inPanel).not.toBeInTheDocument()
      })
      await user.click(dialog().getByRole("button", { name: "Cancel" }))
      await expectDialogClosed()

      expect(toolbar).toBeInTheDocument()
      expect(toolbar).toHaveFocus()
    })

    it("asks to reconnect while the session has expired, then opens the dialog (STY-057)", async () => {
      const { user, authClient } = await renderList()
      await main().findAllByRole("list")
      act(() => {
        authClient.setState({ status: "expired" })
      })

      const button = main().getByRole("button", { name: "Add a roadmap" })
      expect(button).not.toHaveAttribute("aria-disabled")
      await user.click(button)
      await findReconnectDialog()
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
      await reconnectFromDialog(user)

      expect(
        await screen.findByRole("dialog", { name: "Add a roadmap" }),
      ).toBeVisible()
    })
  })

  it("asks a title and a short name, and offers a family, a category and a product lead (S2)", async () => {
    const { user } = await renderList()

    const form = await openDialog(user)

    const title = form.getByRole("textbox", { name: "Product name" })
    await expectOpeningFocus(() => title)
    expect(title).toBeRequired()
    expect(title).toHaveAccessibleDescription("The name the public site shows.")
    expect(form.getByRole("textbox", { name: "Short name" })).toBeRequired()
    const family = form.getByRole("combobox", { name: "Family" })
    expect(family).toHaveDisplayValue("No family")
    expect(
      within(family)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["No family", "Single Record", "Medicines & Diagnostics"])
    const category = form.getByRole("combobox", { name: "Category" })
    expect(category).toHaveDisplayValue("No category")
    expect(category).not.toBeRequired()
    expect(
      form.getByRole("textbox", { name: "Public product lead" }),
    ).not.toBeRequired()
    expect(
      form.getByText(
        "It starts not published, with no items. The public site doesn't show it until you publish it.",
      ),
    ).toBeInTheDocument()
  })

  describe("the short name (S3)", () => {
    it("is suggested from the title, with the address it gives", async () => {
      const { user } = await renderList()
      const form = await openDialog(user)
      const shortName = form.getByRole("textbox", { name: "Short name" })
      expect(shortName).toHaveAccessibleDescription(
        "It ends the roadmap's public address. It can't be changed here later.",
      )

      await user.type(
        form.getByRole("textbox", { name: "Product name" }),
        "Community Nursing roadmap",
      )

      expect(shortName).toHaveValue("Community Nursing")
      expect(shortName).toHaveAccessibleDescription(
        "Its public address will end “community-nursing”. It can't be changed here later.",
      )
    })

    it("no longer follows the title once it is changed", async () => {
      const { user } = await renderList()
      const form = await openDialog(user)
      const title = form.getByRole("textbox", { name: "Product name" })
      const shortName = form.getByRole("textbox", { name: "Short name" })
      await user.type(title, "Community Nursing roadmap")

      await user.type(shortName, " Pilot")
      await user.clear(title)
      await user.type(title, "District Nursing roadmap")

      expect(shortName).toHaveValue("Community Nursing Pilot")
      expect(shortName).toHaveAccessibleDescription(
        "Its public address will end “community-nursing-pilot”. It can't be changed here later.",
      )
    })
  })

  describe("a field that can't be sent (S4)", () => {
    it("says what is wrong with each, linked to it, and focuses the first", async () => {
      const repository = repositoryWith()
      const addRoadmap = vi.spyOn(repository, "addRoadmap")
      const { user } = await renderList(repository)
      const form = await openDialog(user)
      await user.type(
        form.getByRole("textbox", { name: "Short name" }),
        "Community Nursing (Pilot) / 2027",
      )

      await submit(user)

      const title = form.getByRole("textbox", { name: "Product name" })
      expect(title).toHaveFocus()
      expect(title).toBeInvalid()
      expect(title).toHaveAccessibleDescription(
        "The name the public site shows. Error: Enter a product name",
      )
      const shortName = form.getByRole("textbox", { name: "Short name" })
      expect(shortName).toBeInvalid()
      expect(shortName).toHaveAccessibleDescription(
        /Error: Use only letters, numbers, spaces and hyphens$/,
      )
      expect(addRoadmap).not.toHaveBeenCalled()
    })

    // Every short name's problem is `short-name.test.ts`'s; this wires the one whose
    // message takes `{{max}}`.
    it("refuses a short name too long to hold, saying how long it may be", async () => {
      const { user } = await renderList()
      const form = await openDialog(user)
      await user.type(
        form.getByRole("textbox", { name: "Product name" }),
        "Nursing",
      )
      const shortName = form.getByRole("textbox", { name: "Short name" })
      await user.clear(shortName)
      await user.type(shortName, "Nursing ".repeat(13))

      await submit(user)

      expect(shortName).toHaveFocus()
      expect(shortName).toHaveAccessibleDescription(
        /Error: Use 100 characters or fewer$/,
      )
    })

    it("refuses a short name whose address a listed roadmap has, sending nothing", async () => {
      const repository = repositoryWith()
      const addRoadmap = vi.spyOn(repository, "addRoadmap")
      const { user } = await renderList(repository)
      const form = await openDialog(user)
      await user.type(
        form.getByRole("textbox", { name: "Product name" }),
        "Outpatient booking",
      )

      await submit(user)

      const shortName = form.getByRole("textbox", { name: "Short name" })
      expect(shortName).toHaveFocus()
      expect(shortName).toHaveAccessibleDescription(
        /Error: This short name is already in use\. Choose another\.$/,
      )
      expect(addRoadmap).not.toHaveBeenCalled()
    })

    it("drops a field's message once it can be sent", async () => {
      const { user } = await renderList()
      const form = await openDialog(user)
      await submit(user)
      const title = form.getByRole("textbox", { name: "Product name" })
      expect(title).toBeInvalid()

      await user.type(title, "Community Nursing roadmap")
      await submit(user)

      await findRoadmapPage()
    })
  })

  describe("adding (S5)", () => {
    it("shows it is working, holding the fields, until the write answers", async () => {
      const repository = repositoryWith()
      const { held: addRoadmap, release } = holdCall(
        repository.addRoadmap.bind(repository),
      )
      const { user } = await renderList({ ...repository, addRoadmap })
      const form = await openDialog(user)
      await fillIn(user)

      await submit(user)

      const button = form.getByRole("button", { name: "Add roadmap" })
      expect(button).toHaveAttribute("aria-busy", "true")
      expect(button).toHaveAttribute("aria-disabled", "true")
      expect(
        form.getByRole("textbox", { name: "Product name" }),
      ).toHaveAttribute("readonly")
      expect(form.getByRole("textbox", { name: "Short name" })).toHaveAttribute(
        "readonly",
      )
      expect(form.getByRole("combobox", { name: "Family" })).toBeDisabled()
      expect(form.getByRole("combobox", { name: "Category" })).toBeDisabled()
      expect(form.getByRole("button", { name: "Cancel" })).toBeDisabled()
      expect(cornerClose(screen.getByRole("dialog"))).toBeDisabled()
      // Neither a second click nor Escape gets past the write.
      await user.click(button)
      await user.keyboard("{Escape}")
      expect(screen.getByRole("dialog")).toBeInTheDocument()
      expect(addRoadmap).toHaveBeenCalledExactlyOnceWith({
        title: "Community Nursing roadmap",
        shortName: "Community Nursing",
        familyId: null,
        categoryId: GP_AND_COMMUNITY_SERVICES.id,
        productLead: "Sam Evans",
      })

      release()
      await expectDialogClosed()
    })

    it("opens the new roadmap, with a notice that it was added and isn't published", async () => {
      const { user, router } = await renderList()
      await openDialog(user)
      await fillIn(user)
      await choose(user, "Family", "Medicines & Diagnostics")

      await submit(user)

      await findRoadmapPage()
      expect(router.state.location.pathname).toBe("/roadmaps/community-nursing")
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
      expect(main().getByRole("status")).toHaveTextContent(
        "Community Nursing roadmap was added. It isn't published yet.",
      )
      expect(main().getByText("Not published")).toBeInTheDocument()
      expect(
        main().getByRole("button", { name: "Publish roadmap" }),
      ).toBeInTheDocument()
      expect(roadmapFacts()).toHaveTextContent("Public product lead: Sam Evans")
      const details = await openProductDetails(user)
      expect(productDetailsField(details, "Family")).toHaveTextContent(
        "Medicines & Diagnostics",
      )
      expect(productDetailsField(details, "Category")).toHaveTextContent(
        "GP & Community Services",
      )
      expect(
        await main().findByRole("heading", { name: "No items yet" }),
      ).toBeInTheDocument()
    })

    it("lists it under its family, with both counts one higher", async () => {
      const { user } = await renderList()
      await main().findByText("2 roadmaps, 1 not published")
      await openDialog(user)
      await fillIn(user)
      await submit(user)
      await findRoadmapPage()

      await goToList(user)

      expect(
        await main().findByText("3 roadmaps, 2 not published"),
      ).toBeInTheDocument()
      const ungrouped = within(
        main().getByRole("list", { name: "No product family" }),
      )
      expect(
        ungrouped.getByRole("link", { name: "Community Nursing roadmap" }),
      ).toBeInTheDocument()
    })

    it("says the notice once: not after it is dismissed, nor on a later visit", async () => {
      const { user, router } = await renderList()
      await openDialog(user)
      await fillIn(user)
      await submit(user)
      const notice = (await findRoadmapPage()).getByRole("status")
      expect(notice).toHaveTextContent(/was added/)

      await user.click(
        within(notice).getByRole("button", { name: "Dismiss message" }),
      )

      expect(main().queryByText(/was added/)).not.toBeInTheDocument()
      expect(router.state.location.pathname).toBe("/roadmaps/community-nursing")
      await goToList(user)
      await user.click(
        await main().findByRole("link", { name: "Community Nursing roadmap" }),
      )
      await findRoadmapPage()
      expect(main().queryByText(/was added/)).not.toBeInTheDocument()
    })

    it("says nothing on going back to the page, though the notice was never dismissed", async () => {
      const { user, router } = await renderList()
      await openDialog(user)
      await fillIn(user)
      await submit(user)
      expect((await findRoadmapPage()).getByRole("status")).toHaveTextContent(
        /was added/,
      )

      await goToList(user)
      await main().findAllByRole("list")
      act(() => {
        router.history.back()
      })

      await findRoadmapPage()
      expect(router.state.location.pathname).toBe("/roadmaps/community-nursing")
      expect(main().queryByText(/was added/)).not.toBeInTheDocument()
    })

    it("ends the notice when the roadmap is published, for good", async () => {
      const { user } = await renderList()
      await openDialog(user)
      await fillIn(user)
      await submit(user)
      await findRoadmapPage()

      await user.click(main().getByRole("button", { name: "Publish roadmap" }))
      await user.click(
        within(screen.getByRole("alertdialog")).getByRole("button", {
          name: "Publish roadmap",
        }),
      )
      await chooseFromManage(user, "Unpublish roadmap")
      await user.click(
        within(screen.getByRole("alertdialog")).getByRole("button", {
          name: "Unpublish roadmap",
        }),
      )

      await main().findByRole("button", { name: "Publish roadmap" })
      expect(main().getByText("Not published")).toBeInTheDocument()
      expect(main().queryByText(/was added/)).not.toBeInTheDocument()
    })

    it("opens a roadmap this tab had found removed, added again, though the list can't be read again", async () => {
      const repository = repositoryWith()
      const listRoadmaps = vi.spyOn(repository, "listRoadmaps")
      const { user } = await renderList(repository)
      // A change pending on a roadmap a co-lead then removes: this tab remembers it gone.
      await user.click(
        await main().findByRole("link", { name: "Patient Summary roadmap" }),
      )
      const form = await openEditRoadmapDialog(user)
      await user.type(
        form.getByRole("textbox", { name: "Product name" }),
        " draft",
      )
      await confirmRoadmapEdit(user)
      removePatientSummary(repository)
      await refreshRoadmap(user)
      await main().findByText(
        "This roadmap was removed from the list, so your changes to it couldn't be kept.",
      )
      const [back] = main().getAllByRole("link", { name: "Back to roadmaps" })
      if (!back) throw new Error("No way back to the list")
      await user.click(back)
      listRoadmaps.mockRejectedValue(new AppError("forbidden"))

      await openDialog(user)
      await user.type(
        dialog().getByRole("textbox", { name: "Product name" }),
        "Patient Summary roadmap",
      )
      await submit(user)

      // The list isn't read back, so the app is held over the roadmap's page (DEF-015).
      await expectWriteHold("The roadmap was added")
      const page = within(screen.getByRole("main", { hidden: true }))
      expect(
        page.getByRole("heading", {
          level: 1,
          name: "Patient Summary roadmap",
          hidden: true,
        }),
      ).toBeInTheDocument()
      expect(page.getByText(/was added/)).toBeInTheDocument()
      expect(page.queryByText("Roadmap not found")).not.toBeInTheDocument()
    })

    it("shows no items of a removed roadmap whose address the new one takes, though they were just read", async () => {
      const repository = repositoryWith()
      const listRoadmapItems = vi
        .fn<RoadmapRepository["listRoadmapItems"]>()
        .mockResolvedValueOnce([createTestRoadmapItem("Shared summary view")])
        .mockResolvedValue([])
      const { user } = await renderList({ ...repository, listRoadmapItems })
      await user.click(
        await main().findByRole("link", { name: "Patient Summary roadmap" }),
      )
      await main().findByRole("heading", { name: "Shared summary view" })
      await goToList(user)
      removePatientSummary(repository)
      await user.click(await main().findByRole("button", { name: "Refresh" }))
      await main().findByText("1 roadmap")

      await openDialog(user)
      await user.type(
        dialog().getByRole("textbox", { name: "Product name" }),
        "Patient Summary roadmap",
      )
      await submit(user)

      const page = await findRoadmapPage("Patient Summary roadmap")
      expect(
        await page.findByRole("heading", { name: "No items yet" }),
      ).toBeInTheDocument()
      expect(
        page.queryByRole("heading", { name: "Shared summary view" }),
      ).not.toBeInTheDocument()
    })
  })

  describe("a refusal from the write (S6)", () => {
    it("says a short name a co-lead took meanwhile is in use, keeping what was typed", async () => {
      const repository = repositoryWith()
      const { user } = await renderList(repository)
      const form = await openDialog(user)
      await fillIn(user)
      repository.coLead((rows) => {
        rows.push(
          createTestRoadmap("community-nursing", "Nursing in the community"),
        )
      })

      await submit(user)

      const shortName = form.getByRole("textbox", { name: "Short name" })
      await waitFor(() => {
        expect(shortName).toHaveFocus()
      })
      expect(shortName).toHaveAccessibleDescription(
        /Error: This short name is already in use\. Choose another\.$/,
      )
      expect(shortName).toHaveValue("Community Nursing")
      expect(form.getByRole("textbox", { name: "Product name" })).toHaveValue(
        "Community Nursing roadmap",
      )
      expect(
        form.getByRole("combobox", { name: "Category" }),
      ).toHaveDisplayValue("GP & Community Services")
      expect(
        form.getByRole("textbox", { name: "Public product lead" }),
      ).toHaveValue("Sam Evans")
      expect(form.getByRole("button", { name: "Add roadmap" })).toBeEnabled()
    })

    it("says a family and a category that have gone are no longer listed, offering the lists as they now are", async () => {
      const inMemory = repositoryWith()
      const listFamilies = vi
        .fn<RoadmapRepository["listFamilies"]>()
        .mockResolvedValueOnce([...TEST_FAMILIES])
        .mockResolvedValue([SINGLE_RECORD])
      const listCategories = vi
        .fn<RoadmapRepository["listCategories"]>()
        .mockResolvedValueOnce([...TEST_CATEGORIES])
        .mockResolvedValue([TESTS_SCANS_AND_RESULTS])
      const addRoadmap = vi
        .fn<RoadmapRepository["addRoadmap"]>()
        .mockResolvedValue({
          status: "choice-not-listed",
          fields: ["familyId", "categoryId"],
        })
      const { user } = await renderList({
        ...inMemory,
        listFamilies,
        listCategories,
        addRoadmap,
      })
      const form = await openDialog(user)
      await fillIn(user)
      await choose(user, "Family", "Medicines & Diagnostics")

      await submit(user)

      const family = form.getByRole("combobox", { name: "Family" })
      await waitFor(() => {
        expect(family).toHaveFocus()
      })
      expect(family).toHaveAccessibleDescription(
        "Error: This family is no longer listed. Choose another.",
      )
      expect(family).toHaveDisplayValue("No family")
      const category = form.getByRole("combobox", { name: "Category" })
      expect(category).toHaveAccessibleDescription(
        "Error: This category is no longer listed. Choose another.",
      )
      expect(category).toHaveDisplayValue("No category")
      await waitFor(() => {
        expect(
          within(family)
            .getAllByRole("option")
            .map((option) => option.textContent),
        ).toEqual(["No family", "Single Record"])
      })
      expect(
        within(category)
          .getAllByRole("option")
          .map((option) => option.textContent),
      ).toEqual(["No category", "Tests, Scans & Results"])
      expect(form.getByRole("textbox", { name: "Product name" })).toHaveValue(
        "Community Nursing roadmap",
      )
    })
  })

  describe("a choice the lists no longer offer (S6)", () => {
    it("says so at a field whose whole list has gone, which takes focus in place of its select", async () => {
      const listFamilies = vi
        .fn<RoadmapRepository["listFamilies"]>()
        .mockResolvedValueOnce([...TEST_FAMILIES])
        .mockResolvedValue(null)
      const addRoadmap = vi
        .fn<RoadmapRepository["addRoadmap"]>()
        .mockResolvedValue({
          status: "choice-not-listed",
          fields: ["familyId"],
        })
      const { user } = await renderList({
        ...repositoryWith(),
        listFamilies,
        addRoadmap,
      })
      const form = await openDialog(user)
      await fillIn(user)
      await choose(user, "Family", "Medicines & Diagnostics")

      await submit(user)

      const family = await form.findByRole("group", { name: "Family" })
      await waitFor(() => {
        expect(family).toHaveFocus()
      })
      expect(family).toHaveAccessibleDescription(
        "Error: This family is no longer listed. Choose another.",
      )
      expect(within(family).getByText("No family")).toBeInTheDocument()
      expect(
        within(family).getByText("The family can't be changed right now."),
      ).toBeInTheDocument()
      expect(
        form.queryByRole("combobox", { name: "Family" }),
      ).not.toBeInTheDocument()
      expect(
        form.getByRole("combobox", { name: "Category" }),
      ).toHaveDisplayValue("GP & Community Services")
    })

    it("puts a family a list read again no longer has back to none, saying so, and sends none", async () => {
      const inMemory = repositoryWith()
      const listFamilies = vi
        .fn<RoadmapRepository["listFamilies"]>()
        .mockResolvedValueOnce([...TEST_FAMILIES])
        .mockResolvedValue([SINGLE_RECORD])
      const addRoadmap = vi.spyOn(inMemory, "addRoadmap")
      const { user, authClient, queryClient } = await renderList({
        ...inMemory,
        listFamilies,
        addRoadmap,
      })
      const form = await openDialog(user)
      await fillIn(user)
      await choose(user, "Family", "Medicines & Diagnostics")

      // The lists are read again once reconnected, here from outside the dialog, as the
      // session's end marked them stale.
      act(() => {
        authClient.setState({ status: "expired" })
      })
      await waitFor(() => {
        expect(
          queryClient.getQueryState(roadmapKeys.families())?.isInvalidated,
        ).toBe(true)
      })
      act(() => {
        authClient.connect()
      })

      const family = form.getByRole("combobox", { name: "Family" })
      await waitFor(() => {
        expect(family).toHaveAccessibleDescription(
          "Error: This family is no longer listed. Choose another.",
        )
      })
      expect(family).toHaveDisplayValue("No family")
      expect(
        within(family)
          .getAllByRole("option")
          .map((option) => option.textContent),
      ).toEqual(["No family", "Single Record"])
      expect(form.getByRole("textbox", { name: "Product name" })).toHaveValue(
        "Community Nursing roadmap",
      )
      await submit(user)
      await findRoadmapPage()
      expect(addRoadmap).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          familyId: null,
          categoryId: GP_AND_COMMUNITY_SERVICES.id,
        }),
        // The hook passes no options.
      )
    })
  })

  it("offers no retired category, and drops one retired while the form is open (STY-271 S1)", async () => {
    const repository = repositoryWith({
      categories: [...TEST_CATEGORIES, RETIRED_CATEGORY],
    })
    const { user, queryClient } = await renderList(repository)
    const form = await openDialog(user)
    await fillIn(user)
    const category = form.getByRole("combobox", { name: "Category" })
    const options = () =>
      within(category)
        .getAllByRole("option")
        .map((option) => option.textContent)
    expect(options()).toEqual([
      "No category",
      "GP & Community Services",
      "Tests, Scans & Results",
    ])
    await user.selectOptions(category, TESTS_SCANS_AND_RESULTS.id)

    repository.retire(TESTS_SCANS_AND_RESULTS.id)
    await readAgain(queryClient)

    await waitFor(() => {
      expect(category).toHaveAccessibleDescription(
        "Error: This category is no longer listed. Choose another.",
      )
    })
    expect(category).toHaveDisplayValue("No category")
    expect(options()).toEqual(["No category", "GP & Community Services"])
  })

  describe("a write that failed (S7)", () => {
    // Which message each kind of failed addition says is `failure-messages.test.ts`'s,
    // and an unsent write's `network` and a missing template's `invalid-data` the
    // repository contract's; this wires one failure through the form.
    it("says why, keeping what was typed, and never tries the write again by itself", async () => {
      const addRoadmap = vi
        .fn<RoadmapRepository["addRoadmap"]>()
        .mockRejectedValue(new AppError("rate-limited"))
      const { user } = await renderList({ ...repositoryWith(), addRoadmap })
      const form = await openDialog(user)
      await fillIn(user)

      await submit(user)

      const alert = within(await form.findByRole("alert"))
      expect(alert.getByText("Couldn't add the roadmap")).toBeInTheDocument()
      expect(
        alert.getByText(
          "Too many requests right now. Wait a moment and try again.",
        ),
      ).toBeInTheDocument()
      expect(form.getByRole("textbox", { name: "Product name" })).toHaveValue(
        "Community Nursing roadmap",
      )
      expect(form.getByRole("textbox", { name: "Short name" })).toHaveValue(
        "Community Nursing",
      )
      expect(form.getByRole("button", { name: "Add roadmap" })).toBeEnabled()
      expect(addRoadmap).toHaveBeenCalledOnce()
    })

    it("says it in the footer, above Add roadmap and Cancel, where it stays in view (STY-076 S5)", async () => {
      const { user } = await renderList(
        repositoryWith({ write: { fails: "forbidden" } }),
      )
      const form = await openDialog(user)
      await fillIn(user)

      await submit(user)

      const alert = await form.findByRole("alert")
      const footer = alert.closest('[data-slot="dialog-footer"]')
      expect(footer).not.toBeNull()
      expect(footer).toContainElement(
        form.getByRole("button", { name: "Add roadmap" }),
      )
      expect(footer).toContainElement(
        form.getByRole("button", { name: "Cancel" }),
      )
      expect(footer?.firstElementChild).toBe(alert)
    })

    it("closes, holding the app, when the answer is lost and a check can't settle it (DEF-015 S2)", async () => {
      const { user } = await renderList(
        repositoryWith({ write: { lost: "reread-fails" } }),
      )
      await openDialog(user)
      await fillIn(user)

      await submit(user)

      const hold = await expectWriteHold("The roadmap may have been added")
      expect(hold).toHaveAccessibleDescription(
        "The answer was lost. Refresh to check before you carry on.",
      )
      expect(
        screen.queryByRole("dialog", { name: "Add a roadmap", hidden: true }),
      ).toBeNull()
    })

    it("holds the app once a roadmap added isn't read back, until a Refresh reads the list (DEF-015 S1, S3)", async () => {
      const repository = repositoryWith()
      const listRoadmaps = vi.spyOn(repository, "listRoadmaps")
      const { user } = await renderList(repository)
      await openDialog(user)
      await fillIn(user)
      listRoadmaps.mockRejectedValue(new AppError("network"))

      await submit(user)

      const hold = await expectWriteHold("The roadmap was added")
      listRoadmaps.mockRestore()
      await refreshHold(user, hold)
      const page = await findRoadmapPage()
      expect(page.getByText(/was added/)).toBeInTheDocument()
    })

    it("drops the failure when the next attempt starts", async () => {
      const inMemory = repositoryWith()
      const addRoadmap = vi
        .fn<RoadmapRepository["addRoadmap"]>()
        .mockRejectedValueOnce(new AppError("network"))
        .mockImplementation((input, options) =>
          inMemory.addRoadmap(input, options),
        )
      const { user } = await renderList({ ...inMemory, addRoadmap })
      const form = await openDialog(user)
      await fillIn(user)
      await submit(user)
      await form.findByRole("alert")

      await submit(user)

      await findRoadmapPage()
    })
  })

  describe("closing (S8)", () => {
    it("Cancel closes it, drops what was typed and returns focus to Add a roadmap", async () => {
      const { user } = await renderList()
      await openDialog(user)
      await fillIn(user)

      await user.click(dialog().getByRole("button", { name: "Cancel" }))

      await expectDialogClosed()
      const button = main().getByRole("button", { name: "Add a roadmap" })
      await waitFor(() => {
        expect(button).toHaveFocus()
      })
      await user.click(button)
      expect(
        dialog().getByRole("textbox", { name: "Product name" }),
      ).toHaveValue("")
      expect(
        dialog().getByRole("textbox", { name: "Public product lead" }),
      ).toHaveValue("")
      expect(
        dialog().getByRole("combobox", { name: "Category" }),
      ).toHaveDisplayValue("No category")
    })
  })

  describe("no list to choose from (S9)", () => {
    it("says a family can't be chosen without a usable family list, and adds without it", async () => {
      const repository = repositoryWith({ families: null })
      const addRoadmap = vi.spyOn(repository, "addRoadmap")
      const { user } = await renderList(repository)
      const form = await openDialog(user)

      expect(
        await form.findByText("The family can't be changed right now."),
      ).toBeInTheDocument()
      expect(
        form.queryByRole("combobox", { name: "Family" }),
      ).not.toBeInTheDocument()
      expect(form.getByText("No family")).toBeInTheDocument()
      await fillIn(user)
      await submit(user)

      await findRoadmapPage()
      expect(addRoadmap).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          familyId: null,
          categoryId: GP_AND_COMMUNITY_SERVICES.id,
        }),
      )
    })

    it("says a category can't be chosen when its list can't be read", async () => {
      const listCategories = vi
        .fn<RoadmapRepository["listCategories"]>()
        .mockRejectedValue(new AppError("invalid-data"))
      const { user } = await renderList({ ...repositoryWith(), listCategories })
      const form = await openDialog(user)

      expect(
        await form.findByText("The category can't be changed right now."),
      ).toBeInTheDocument()
      expect(form.getByText("No category")).toBeInTheDocument()
      expect(form.getByRole("combobox", { name: "Family" })).toBeEnabled()
    })
  })

  it("is in Welsh, and still drops only a final “roadmap” from the title (S10)", async () => {
    const { user } = await renderList(repositoryWith(), "cy")
    await main().findAllByRole("list")
    await user.click(
      main().getByRole("button", { name: "Ychwanegu map trywydd" }),
    )
    const form = dialog("Ychwanegu map trywydd")

    await user.type(
      form.getByRole("textbox", { name: "Enw'r cynnyrch (Saesneg)" }),
      "Map trywydd Nyrsio Cymunedol roadmap",
    )

    const shortName = form.getByRole("textbox", { name: "Enw byr" })
    expect(shortName).toHaveValue("Map trywydd Nyrsio Cymunedol")
    expect(shortName).toHaveAccessibleDescription(
      "Bydd ei gyfeiriad cyhoeddus yn gorffen â “map-trywydd-nyrsio-cymunedol”. Does dim modd ei newid yma wedyn.",
    )
    expect(form.getByRole("combobox", { name: "Teulu" })).toHaveDisplayValue(
      "Dim teulu",
    )
    expect(
      form.getByRole("button", { name: "Ychwanegu'r map trywydd" }),
    ).toBeEnabled()
    await user.click(
      form.getByRole("button", { name: "Ychwanegu'r map trywydd" }),
    )
    const page = await findRoadmapPage("Map trywydd Nyrsio Cymunedol roadmap")
    // The new title is English alone, marked inside the Welsh sentence (STY-098).
    expect(page.getByText(/^Cafodd +ei ychwanegu\./)).toHaveTextContent(
      "Cafodd Map trywydd Nyrsio Cymunedol roadmap ei ychwanegu. Dydy e ddim wedi'i gyhoeddi eto.",
    )
  })

  describe("an expired session (S11)", () => {
    it("asks to reconnect when “Add roadmap” is pressed, then adds what was typed (STY-057)", async () => {
      const inMemory = repositoryWith()
      const addRoadmap = vi.spyOn(inMemory, "addRoadmap")
      const { user, authClient } = await renderList(inMemory)
      await openDialog(user)
      await fillIn(user)
      act(() => {
        authClient.setState({ status: "expired" })
      })
      const add = dialog().getByRole("button", { name: "Add roadmap" })
      expect(add).toHaveAttribute("aria-disabled", "false")

      await user.click(add)
      await findReconnectDialog()
      expect(addRoadmap).not.toHaveBeenCalled()
      await reconnectFromDialog(user)

      await findRoadmapPage()
      expect(addRoadmap).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          title: "Community Nursing roadmap",
          productLead: "Sam Evans",
        }),
      )
    })

    it("keeps what was typed when reconnecting is cancelled, focus back on “Add roadmap” (STY-057 S4)", async () => {
      const { user, authClient } = await renderList()
      const form = await openDialog(user)
      await fillIn(user)
      act(() => {
        authClient.setState({ status: "expired" })
      })
      const add = form.getByRole("button", { name: "Add roadmap" })
      await user.click(add)

      await user.click(
        within(await findReconnectDialog()).getByRole("button", {
          name: "Cancel",
        }),
      )

      expect(add).toHaveFocus()
      expect(form.getByRole("textbox", { name: "Product name" })).toHaveValue(
        "Community Nursing roadmap",
      )
      expect(
        form.getByRole("textbox", { name: "Public product lead" }),
      ).toHaveValue("Sam Evans")
    })

    it("ends the session when the write is refused for it, then adds once reconnected", async () => {
      const inMemory = repositoryWith()
      const addRoadmap = vi
        .fn<RoadmapRepository["addRoadmap"]>()
        .mockRejectedValueOnce(new AppError("unauthenticated"))
        .mockImplementation((input, options) =>
          inMemory.addRoadmap(input, options),
        )
      const { user, authClient } = await renderList({ ...inMemory, addRoadmap })
      const form = await openDialog(user)
      await fillIn(user)

      await submit(user)

      expect(
        within(await form.findByRole("alert")).getByText(
          "Your session expired before it could be added. Try again.",
        ),
      ).toBeInTheDocument()
      expect(authClient.reportUnauthenticated).toHaveBeenCalledOnce()

      await submit(user)
      await reconnectFromDialog(user)

      await findRoadmapPage()
      expect(addRoadmap).toHaveBeenCalledTimes(2)
    })
  })
})

describe("adding a roadmap in API mode (STY-129)", () => {
  const [membership] = createTestApiSession().memberships
  if (!membership) throw new Error("No DHCW membership")

  /** A session whose DHCW role holds `permissions`. */
  const sessionWith = (permissions: TenantMembership["permissions"]) =>
    createTestApiSession({ memberships: [{ ...membership, permissions }] })
  const productLead = sessionWith([
    "roadmaps:create",
    "roadmaps:edit",
    "roadmaps:publish",
    "tags:edit",
  ])
  const viewer = sessionWith([])

  async function renderTenantList(
    session: ApiSession,
    repository: RoadmapRepository = repositoryWith(),
  ) {
    const user = userEvent.setup()
    const rendered = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(session),
      path: "/dhcw/",
      repository,
    })
    return { user, ...rendered }
  }

  /** Every "Add a roadmap" button the page shows, once its list has loaded. */
  async function addButtons(listed: readonly Roadmap[]) {
    await (listed.length > 0
      ? main().findAllByRole("list")
      : main().findByRole("heading", { name: "No roadmaps yet" }))
    return main().queryAllByRole("button", { name: "Add a roadmap" })
  }

  // Connected or expired alike: `use-tenant-permission.test.tsx` holds the rule.
  it.each([
    ["may create roadmaps, with a listed roadmap", productLead, roadmaps, 1],
    ["may create roadmaps, with none", productLead, [], 2],
    ["may not, with a listed roadmap", viewer, roadmaps, 0],
    ["may not, with none", viewer, [], 0],
  ])(
    "offers the action as the role says, to a member who %s (S4)",
    async (_name, session, listed, count) => {
      await renderTenantList(session, repositoryWith({}, listed))

      expect(await addButtons(listed)).toHaveLength(count)
      expect(
        main().getByRole("button", { name: "Refresh" }),
      ).toBeInTheDocument()
    },
  )

  it("bounds the product name and the product lead as the API does, leaving the short name to its own check (S2)", async () => {
    const { user } = await renderTenantList(productLead)

    const form = await openDialog(user)

    expect(form.getByRole("textbox", { name: "Product name" })).toHaveAttribute(
      "maxlength",
      "300",
    )
    expect(
      form.getByRole("textbox", { name: "Public product lead" }),
    ).toHaveAttribute("maxlength", "200")
    expect(
      form.getByRole("textbox", { name: /^Short name/ }),
    ).not.toHaveAttribute("maxlength")
  })

  it("opens the new roadmap in the tenant's workspace (S2)", async () => {
    const { user, router } = await renderTenantList(productLead)
    await openDialog(user)
    await fillIn(user)

    await submit(user)

    const page = await findRoadmapPage()
    expect(page.getByText(/was added/)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(
      "/dhcw/roadmaps/community-nursing",
    )
  })

  it("keeps an open form when a session check finds the role lost roadmaps:create, and says so once the write is refused (S4)", async () => {
    const addRoadmap = vi
      .fn<RoadmapRepository["addRoadmap"]>()
      .mockRejectedValue(new AppError("forbidden"))
    const { user, authClient } = await renderTenantList(productLead, {
      ...repositoryWith(),
      addRoadmap,
    })
    const form = await openDialog(user)
    await fillIn(user)

    act(() => {
      authClient.setState(apiConnected(viewer))
    })

    expect(form.getByRole("textbox", { name: "Product name" })).toHaveValue(
      "Community Nursing roadmap",
    )
    await submit(user)
    // An admin, not a spreadsheet's owner, can grant it (DEF-046 S1).
    expect(
      within(await form.findByRole("alert")).getByText(
        "Your role doesn't let you add roadmaps. Ask an admin for access.",
      ),
    ).toBeInTheDocument()
    expect(form.getByRole("textbox", { name: "Product name" })).toHaveValue(
      "Community Nursing roadmap",
    )
  })

  it("holds a lost answer, and Refresh reads the tenant's roadmaps through its repository (S3)", async () => {
    const inMemory = repositoryWith()
    // Written, but its answer lost and the check after it unable to read.
    const addRoadmap = vi.fn<RoadmapRepository["addRoadmap"]>(
      async (input, options) => {
        await inMemory.addRoadmap(input, options)
        return { status: "unconfirmed" }
      },
    )
    const repository = { ...inMemory, addRoadmap }
    const listRoadmaps = vi.spyOn(repository, "listRoadmaps")
    const { user } = await renderTenantList(productLead, repository)
    await openDialog(user)
    await fillIn(user)
    listRoadmaps.mockClear()

    await submit(user)

    const hold = await expectWriteHold("The roadmap may have been added")
    await refreshHold(user, hold)
    expect(listRoadmaps).toHaveBeenCalled()
    expect(
      await main().findByRole("link", { name: /Community Nursing roadmap/ }),
    ).toBeInTheDocument()
  })

  it.each([
    [
      "the session ended",
      (
        authClient: Awaited<ReturnType<typeof renderTenantList>>["authClient"],
      ) => {
        authClient.disconnect()
      },
    ],
    [
      "its tenant was removed",
      (
        authClient: Awaited<ReturnType<typeof renderTenantList>>["authClient"],
      ) => {
        authClient.setState(
          apiConnected(createTestApiSession({ memberships: [] })),
        )
      },
    ],
  ])(
    "holds nothing for a lost answer that comes once %s (S3)",
    async (_name, letGo) => {
      const { held, release, released } = holdCall(() =>
        Promise.resolve({ status: "unconfirmed" as const }),
      )
      const { user, authClient, heldState, queryClient } =
        await renderTenantList(productLead, {
          ...repositoryWith(),
          addRoadmap: held,
        })
      await openDialog(user)
      await fillIn(user)
      await submit(user)
      await waitFor(() => {
        expect(held).toHaveBeenCalledOnce()
      })

      act(() => {
        letGo(authClient)
      })
      await act(async () => {
        release()
        await released
      })

      await waitFor(() => {
        expect(queryClient.isMutating()).toBe(0)
      })
      expect(heldState.writeHold.getSnapshot()).toBeNull()
    },
  )

  describe("an add answered once the tab has moved to another tenant (S3)", () => {
    const both = createTestApiSession({
      memberships: [
        ...productLead.memberships,
        ...productLead.memberships.map((held) => ({
          ...held,
          tenantSlug: "cwm-aur",
        })),
      ],
    })
    // Cwm Aur's roadmap at the address DHCW's new one takes.
    const cwmAurs = createTestRoadmap("community-nursing", "Cwm Aur original")

    /**
     * Adds a roadmap in DHCW, its answer held until the tab is back on Cwm Aur's list,
     * read before; then lets the answer, `outcome`, come.
     */
    async function addThenMove(outcome: "added" | "unconfirmed") {
      const dhcw = repositoryWith()
      const { held, release, released } = holdCall(
        async (...args: Parameters<RoadmapRepository["addRoadmap"]>) => {
          const written = await dhcw.addRoadmap(...args)
          return outcome === "unconfirmed" ? { status: outcome } : written
        },
      )
      const dhcwRepository = { ...dhcw, addRoadmap: held }
      const cwmAur = repositoryWith({}, [cwmAurs])
      const user = userEvent.setup()
      const rendered = await renderWithProviders({
        authMode: "api",
        authState: apiConnected(both),
        path: "/cwm-aur/",
        repositoryFor: (tenantSlug) =>
          tenantSlug === "cwm-aur" ? cwmAur : dhcwRepository,
      })
      await main().findByRole("link", { name: /Cwm Aur original/ })
      await act(() =>
        rendered.router.navigate({
          to: "/$tenantSlug",
          params: { tenantSlug: "dhcw" },
        }),
      )
      await openDialog(user)
      await fillIn(user)
      await submit(user)
      // The dialog stays open over Cwm Aur's list, which is cached.
      await act(() =>
        rendered.router.navigate({
          to: "/$tenantSlug",
          params: { tenantSlug: "cwm-aur" },
        }),
      )
      const listRoadmaps = {
        dhcw: vi.spyOn(dhcwRepository, "listRoadmaps"),
        cwmAur: vi.spyOn(cwmAur, "listRoadmaps"),
      }

      await act(async () => {
        release()
        await released
      })

      return { ...rendered, user, listRoadmaps }
    }

    it("lists the roadmap added in the tenant it was added in, leaving the other's", async () => {
      const { queryClient, router } = await addThenMove("added")

      await waitFor(() => {
        expect(router.state.location.pathname).toBe(
          "/dhcw/roadmaps/community-nursing",
        )
      })
      const titles = (tenantSlug: string) =>
        queryClient
          .getQueryData<readonly Roadmap[]>(roadmapKeysFor(tenantSlug).list())
          ?.map(({ title }) => title.en)
      expect(titles("cwm-aur")).toEqual(["Cwm Aur original"])
      expect(titles("dhcw")).toContain("Community Nursing roadmap")
    })

    it("holds a lost answer for the tenant it was added in, its Refresh reading that tenant's roadmaps", async () => {
      const { user, listRoadmaps } = await addThenMove("unconfirmed")

      const hold = await expectWriteHold("The roadmap may have been added")
      listRoadmaps.dhcw.mockClear()
      listRoadmaps.cwmAur.mockClear()
      await refreshHold(user, hold)

      expect(listRoadmaps.dhcw).toHaveBeenCalled()
      expect(listRoadmaps.cwmAur).not.toHaveBeenCalled()
    })
  })
})
