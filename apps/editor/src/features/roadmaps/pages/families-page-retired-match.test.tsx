import { screen, waitFor, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { LocalisedText } from "@/domain/roadmap/localised-text"
import {
  RETIRED_CATEGORY,
  TESTS_SCANS_AND_RESULTS,
} from "@/domain/roadmap/testing/test-lists"
import { RETIRED_ORGANISATION } from "@/domain/roadmap/testing/test-organisations"
import { AppError } from "@/lib/errors"

import {
  createInMemoryRoadmapRepository,
  type InMemoryRoadmapRepository,
} from "../testing/in-memory-roadmap-repository"
import { expectOpeningFocus } from "../testing/opening-focus"
import {
  findNotice,
  ITEMS,
  main,
  PHW,
  renderSharedLists,
  ROADMAPS,
  SWANSEA,
} from "../testing/shared-lists-page"

// What an Admin adding or changing a category or an organisation is told about a retired
// one: that it holds the name, or is the one being changed (STY-276). The rules behind it
// are held beside each: `list-entry-name.test.ts`, `organisation-changes.test.ts`.

/** Nothing uses it, so a change to it is written without being confirmed. */
const URGENT_CARE = {
  id: "urgent",
  name: { en: "Urgent Care", cy: "" },
  retiredAt: null,
}
const DENTAL = { en: "Dental", cy: "" }

const LISTS = {
  Categories: {
    one: "category",
    addButton: "Add a category",
    unused: URGENT_CARE,
    retired: RETIRED_CATEGORY.name.en,
    add: "addCategory",
    change: "changeCategory",
    read: "listCategories",
  },
  Organisations: {
    one: "organisation",
    addButton: "Add an organisation",
    unused: SWANSEA,
    retired: RETIRED_ORGANISATION.name.en,
    add: "addOrganisation",
    change: "changeOrganisation",
    read: "listOrganisations",
  },
} as const
type Tab = keyof typeof LISTS
const TABS = ["Categories", "Organisations"] as const

/** The open form's English input for a pair of texts, by default the name. */
function english(pair = /^(Name|Full name)$/) {
  return within(screen.getByRole("group", { name: pair })).getByRole(
    "textbox",
    { name: "English" },
  )
}

/** A tab, for an Admin, with one entry retired. */
async function renderTab(tab: Tab) {
  const repository = createInMemoryRoadmapRepository(ROADMAPS, ITEMS, {
    categories: [URGENT_CARE, TESTS_SCANS_AND_RESULTS, RETIRED_CATEGORY],
    organisations: [SWANSEA, PHW, RETIRED_ORGANISATION],
  })
  const { listsAdmin } = repository
  const { one, addButton, unused, ...list } = LISTS[tab]
  const read = vi.spyOn(repository, list.read)
  const { user } = await renderSharedLists(tab, { repository, listsAdmin })
  const calls = {
    add: vi.spyOn(listsAdmin, list.add),
    change: vi.spyOn(listsAdmin, list.change),
    read,
  }

  const open = async (name: string) => {
    await user.click(main().getByRole("button", { name }))
    await expectOpeningFocus(() => english())
    read.mockClear()
  }
  const fill = async (box: HTMLElement, text: string) => {
    await user.clear(box)
    await user.type(box, text)
  }
  return {
    repository,
    calls,
    fill,
    /** Opens the form that adds an entry, or changes the one nothing uses. */
    openAdd: () => open(addButton),
    openChange: () => open(`Change ${unused.name.en}`),
    /** Names the entry `name`, and submits it. */
    submit: async (name: string) => {
      await fill(english(), name)
      if (screen.queryByRole("group", { name: "Short name" })) {
        await fill(english(/^Short name$/), "Short")
      }
      await user.click(
        screen.getByRole("button", {
          name: new RegExp(`^(Add ${one}|Save changes)$`),
        }),
      )
    },
  }
}

/** Another Admin's: adds an entry named `name` to the list, then retires it. */
async function addRetired(
  { listsAdmin, retire }: InMemoryRoadmapRepository,
  tab: Tab,
  name: LocalisedText,
  abbreviation: LocalisedText = { en: "", cy: "" },
) {
  const outcome =
    tab === "Categories"
      ? await listsAdmin.addCategory(name)
      : await listsAdmin.addOrganisation({
          name,
          shortName: name,
          abbreviation,
          national: false,
        })
  if (outcome.status !== "saved") expect.fail(outcome.status)
  retire("category" in outcome ? outcome.category.id : outcome.organisation.id)
}

describe.each(TABS)("A name a retired entry of %s holds (STY-276)", (tab) => {
  const { one, retired, unused } = LISTS[tab]
  const reinstate = `Error: A retired ${one} already uses this name. You can reinstate it under Retired, or choose another name.`
  const chooseAnother = `Error: A retired ${one} already uses this name. Choose another name.`

  it("is refused on Add with nothing sent, pointing to the retired one (S2)", async () => {
    const { calls, openAdd, submit } = await renderTab(tab)
    await openAdd()
    await submit(retired)

    expect(english()).toHaveAccessibleDescription(reinstate)
    expect(english()).toHaveFocus()
    expect(calls.add).not.toHaveBeenCalled()
  })

  it("points to it on Add when only the API knows, from the list read again once (S2)", async () => {
    const { repository, calls, openAdd, submit } = await renderTab(tab)
    await openAdd()
    await addRetired(repository, tab, DENTAL)
    calls.add.mockClear()
    await submit("Dental")

    await waitFor(() => {
      expect(english()).toHaveAccessibleDescription(reinstate)
    })
    expect(english()).toHaveFocus()
    expect(english()).toHaveValue("Dental")
    expect(calls.add).toHaveBeenCalledOnce()
    expect(calls.read).toHaveBeenCalledOnce()
  })

  it("is refused on Change with nothing sent, offering no reinstatement (S5)", async () => {
    const { calls, openChange, submit } = await renderTab(tab)
    await openChange()
    await submit(retired)

    expect(english()).toHaveAccessibleDescription(chooseAnother)
    expect(english()).toHaveFocus()
    expect(calls.change).not.toHaveBeenCalled()
  })

  it("is said to be a retired one's on Change when only the API knows (S5)", async () => {
    const { repository, calls, openChange, submit } = await renderTab(tab)
    await openChange()
    await addRetired(repository, tab, DENTAL)
    await submit("Dental")

    await waitFor(() => {
      expect(english()).toHaveAccessibleDescription(chooseAnother)
    })
    expect(calls.change).toHaveBeenCalledOnce()
  })

  it("closes the form of an entry retired meanwhile, saying so with focus on the notice (S5)", async () => {
    const { repository, openChange, submit } = await renderTab(tab)
    await openChange()
    repository.retire(unused.id)
    await submit("Dental")

    const notice = await findNotice("alert")
    expect(notice).toHaveTextContent(
      `${unused.name.en} has been retired, so your change wasn't saved. You can reinstate it under Retired.`,
    )
    await waitFor(() => {
      expect(notice).toHaveFocus()
    })
    expect(
      main().queryByRole("button", { name: `Change ${unused.name.en}` }),
    ).toBeNull()
  })
})

describe("A refusal the page can't put down to a retired entry (STY-276 S5)", () => {
  it("says only that the name is in use when the list couldn't be read again", async () => {
    const { repository, calls, openAdd, submit } = await renderTab("Categories")
    await openAdd()
    await addRetired(repository, "Categories", DENTAL)
    calls.read.mockRejectedValue(new AppError("forbidden"))
    await submit("Dental")

    await waitFor(() => {
      expect(english()).toHaveAccessibleDescription(
        "Error: This name is already in use. Choose another.",
      )
    })
  })
})

describe("A retired organisation's Welsh abbreviation (STY-276 S2, STY-246 D8)", () => {
  it("found by the API is put right in the English, for want of a Welsh one", async () => {
    const { repository, openAdd, fill, submit } =
      await renderTab("Organisations")
    const abbreviation = /^Abbreviation/
    await openAdd()
    await addRetired(repository, "Organisations", DENTAL, {
      en: "DC",
      cy: "PD",
    })
    await fill(english(abbreviation), "PD")
    await submit("Eye Care Wales")

    await waitFor(() => {
      expect(english(abbreviation)).toHaveAccessibleDescription(
        "Error: A retired organisation already uses this abbreviation. You can reinstate it under Retired, or choose another abbreviation.",
      )
    })
    expect(english(abbreviation)).toHaveFocus()
  })
})
