import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { ApiSession, TenantMembership } from "@/domain/auth/api-session"
import type { AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Category } from "@/domain/roadmap/category"
import type { Family } from "@/domain/roadmap/family"
import type { FamilyOutcome } from "@/domain/roadmap/family-changes"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import {
  MEDICINES_AND_DIAGNOSTICS,
  RETIRED_CATEGORY,
  SINGLE_RECORD,
  TEST_CATEGORIES,
  TEST_FAMILIES,
} from "@/domain/roadmap/testing/test-lists"
import {
  RETIRED_ORGANISATION,
  TEST_ORGANISATIONS,
} from "@/domain/roadmap/testing/test-organisations"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import {
  findReconnectDialog,
  reconnectFromDialog,
} from "@/features/auth/testing/reconnect-dialog"
import { CONFIRMATION_DWELL_MS } from "@/features/auth/use-notice-dwell"
import { AppError } from "@/lib/errors"
import { connected } from "@/test/connected-state"
import { renderWithProviders } from "@/test/render-with-providers"

import { typeColour } from "../testing/family-colour"
import { expectOpeningFocus } from "../testing/opening-focus"
import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { marked } from "../testing/marked"
import { expectWriteHold, refreshHold } from "../testing/write-hold"

function member(id: string, title: string, published: boolean): Roadmap {
  return createTestRoadmap(id, title, {
    published,
    familyId: SINGLE_RECORD.id,
    family: SINGLE_RECORD.name,
    colour: SINGLE_RECORD.colour,
  })
}

const roadmaps: Roadmap[] = [
  member("producta", "Product A roadmap", true),
  member("productb", "Product B roadmap", false),
  createTestRoadmap("productc", "Product C roadmap"),
]

function repositoryWith(
  overrides: Partial<RoadmapRepository> = {},
  lists: { families?: Family[] | null; categories?: Category[] | null } = {},
  organisations: readonly Organisation[] = TEST_ORGANISATIONS,
) {
  return {
    ...createInMemoryRoadmapRepository(
      roadmaps,
      {},
      {
        families: TEST_FAMILIES,
        categories: TEST_CATEGORIES,
        organisations,
        ...lists,
      },
    ),
    ...overrides,
  }
}

function main() {
  return within(screen.getByRole("main"))
}

async function renderPage(
  repository: RoadmapRepository = repositoryWith(),
  authState: AuthState = connected,
  language: "en" | "cy" = "en",
) {
  const user = userEvent.setup()
  const { authClient, queryClient } = await renderWithProviders({
    path: "/families",
    authState,
    repository,
    language,
  })
  return { user, authClient, queryClient }
}

type User = ReturnType<typeof userEvent.setup>

/** The page's own status or alert, once the panel, which hides the page, has closed. */
async function findNotice(role: "status" | "alert") {
  return within(await screen.findByRole("main")).findByRole(role)
}

/** The side panel's form: another step replaces it, so find it again after one. */
function panelForm(name: string) {
  return within(screen.getByRole("form", { name }))
}

/** The side panel's form, once it has opened from the button it is named as. */
async function openForm(user: User, name: string, first = "Name") {
  await user.click(await main().findByRole("button", { name }))
  const form = panelForm(name)
  await expectOpeningFocus(() => form.getByLabelText(first))
  return form
}

function openAdd(user: User) {
  return openForm(user, "Add a family")
}

function openChange(user: User, family = "Single Record") {
  return openForm(user, `Change ${family}`)
}

/** API mode's Add form, which asks for a name in both languages. */
function openApiAdd(user: User) {
  return openForm(user, "Add a family", "English")
}

/** API mode's Change form, which asks for a name in both languages. */
function openApiChange(user: User, family = "Single Record") {
  return openForm(user, `Change ${family}`, "English")
}

/** API mode's lists admin repository, by which no roadmap uses any family. */
const listsAdminRepositoryFor = () =>
  createInMemoryRoadmapRepository().listsAdmin

/** The panel's confirmation of a change to Single Record. */
function findConfirmation() {
  return screen.findByRole("dialog", {
    name: "Change Single Record on its roadmaps?",
  })
}

/** The roadmaps a confirmation names under `heading`. */
function roadmapsUnder(dialog: HTMLElement, heading: string) {
  const group = within(dialog).getByRole("region", { name: heading })
  return within(group)
    .getAllByRole("listitem")
    .map((item) => item.textContent)
}

/** Opens the tab whose name starts with `name`. */
async function openTab(user: User, name: string) {
  await user.click(
    await main().findByRole("tab", { name: new RegExp(`^${name}`) }),
  )
}

const [membership] = createTestApiSession().memberships
if (!membership) throw new Error("No DHCW membership")

const READ_ONLY = "Only admins can add or change families."

/** The families' write buttons the page offers. */
function writeButtons() {
  return main().queryAllByRole("button", { name: /^(Add a family|Change)/ })
}

describe("A family's names, the interface's language first (DEF-033 S1, STY-248 D12)", () => {
  it.each<["en" | "cy", string, string, string, string[]]>([
    [
      "en",
      "Single Record",
      "Change",
      "Welsh: Cofnod Sengl",
      ["cy: Cofnod Sengl"],
    ],
    [
      "cy",
      "Cofnod Sengl",
      "Newid",
      "Saesneg: Single Record",
      ["en: Single Record"],
    ],
    ["en", "Medicines & Diagnostics", "Change", "No Welsh name", []],
    [
      "cy",
      "Medicines & Diagnostics",
      "Newid",
      "Dim enw Cymraeg",
      ["en: Medicines & Diagnostics"],
    ],
  ])(
    "shows in %s the name %s, by which its %s button goes, then %s",
    async (language, name, change, otherLine, expected) => {
      await renderPage(repositoryWith(), connected, language)

      const heading = await main().findByRole("heading", { level: 3, name })
      // The heading and the line under it that gives the other language's name.
      const names = heading.parentElement
      if (names === null) throw new Error("No family names")
      expect(names).toHaveTextContent(otherLine)
      expect(marked(names)).toEqual(expected)
      expect(
        main().getByRole("button", { name: `${change} ${name}` }),
      ).toBeInTheDocument()
    },
  )
})

describe("FamiliesPage (STY-029)", () => {
  it("lists each family with its names and roadmaps, and the categories in their tab (S1)", async () => {
    const { user } = await renderPage()

    const family = (
      await main().findByRole("heading", { level: 3, name: "Single Record" })
    ).closest("li")
    if (family === null) throw new Error("No family entry")
    const entry = within(family)
    expect(family).toHaveTextContent("Welsh: Cofnod Sengl")
    expect(
      entry.getByRole("link", { name: "Product A roadmap" }),
    ).toBeInTheDocument()
    expect(
      entry.getByRole("link", { name: "Product B roadmap" }),
    ).toBeInTheDocument()
    expect(entry.getAllByText("Not published")).toHaveLength(1)
    expect(main().getByText("No Welsh name")).toBeInTheDocument()
    expect(main().getByText("No roadmaps")).toBeInTheDocument()

    await openTab(user, "Categories")
    const list = main()
      .getByRole("heading", { level: 2, name: "Categories" })
      .closest("section")
    if (list === null) throw new Error("No categories section")
    expect(within(list).getAllByRole("rowheader")).toHaveLength(2)
  })

  it("adds a family, and shows it without a reload (S2)", async () => {
    const { user } = await renderPage()

    const form = await openAdd(user)
    await user.type(form.getByLabelText("Name"), "Dental")
    await typeColour(user, form, "#00796B")
    await user.click(form.getByRole("button", { name: "Add family" }))

    const notice = await findNotice("status")
    expect(notice).toHaveTextContent("Dental added")
    await waitFor(() => {
      expect(notice).toHaveFocus()
    })
    expect(
      await main().findByRole("heading", { level: 3, name: "Dental" }),
    ).toBeInTheDocument()
    expect(main().getByText("#00796b")).toBeInTheDocument()
  })

  it("keeps the form open with what was typed at the tenant's limit of families, and says who to ask (CHO-082 S2)", async () => {
    const addFamily = vi
      .fn<RoadmapRepository["addFamily"]>()
      .mockResolvedValue({ status: "limit-reached" })
    const { user } = await renderPage(repositoryWith({ addFamily }))
    const form = await openAdd(user)
    await user.type(form.getByLabelText("Name"), "Dental")
    await typeColour(user, form, "#00796B")
    await user.click(form.getByRole("button", { name: "Add family" }))

    const notice = await screen.findByRole("alert")
    expect(notice).toHaveTextContent(
      "Your organisation has reached its product family limit",
    )
    expect(notice).toHaveTextContent(
      "contact Digital Health and Care Wales support",
    )
    expect(form.getByLabelText("Name")).toHaveValue("Dental")
    expect(form.getByLabelText("Name")).not.toBeInvalid()
    expect(form.getByLabelText("Hex colour")).toHaveValue("#00796B")
  })

  it("holds the app once a family added isn't read back, until a Refresh reads it (DEF-015 S1, S3)", async () => {
    const repository = repositoryWith()
    const { user } = await renderPage(repository)
    const form = await openAdd(user)
    await user.type(form.getByLabelText("Name"), "Dental")
    await typeColour(user, form, "#00796B")
    const reads = vi
      .spyOn(repository, "listFamilies")
      .mockRejectedValue(new AppError("network"))

    await user.click(form.getByRole("button", { name: "Add family" }))

    const hold = await expectWriteHold("The family was saved")
    reads.mockRestore()
    await refreshHold(user, hold)
    expect(main().getByRole("status")).toHaveTextContent("Dental added")
    expect(
      main().getByRole("heading", { level: 3, name: "Dental" }),
    ).toBeInTheDocument()
  })

  it("closes the form, holding the app, when the answer is lost (DEF-015 S2)", async () => {
    const addFamily = vi
      .fn<RoadmapRepository["addFamily"]>()
      .mockResolvedValue({ status: "unconfirmed" })
    const { user } = await renderPage(repositoryWith({ addFamily }))
    const form = await openAdd(user)
    await user.type(form.getByLabelText("Name"), "Dental")
    await typeColour(user, form, "#00796B")

    await user.click(form.getByRole("button", { name: "Add family" }))

    const hold = await expectWriteHold("The family may have been saved")
    await refreshHold(user, hold)
    expect(screen.queryByRole("form", { name: "Add a family" })).toBeNull()
    expect(main().queryByRole("status")).toBeNull()
  })

  it("says what is wrong with each field, and writes nothing (S6)", async () => {
    const addFamily = vi.fn<RoadmapRepository["addFamily"]>()
    const { user } = await renderPage(repositoryWith({ addFamily }))

    const form = await openAdd(user)
    await typeColour(user, form, "teal")
    await user.click(form.getByRole("button", { name: "Add family" }))

    const name = form.getByLabelText("Name")
    expect(name).toHaveAccessibleDescription("Error: Enter a name")
    expect(name).toHaveFocus()
    expect(form.getByLabelText("Hex colour")).toHaveAccessibleDescription(
      "For example, #00796b Error: Enter a colour like #00796b",
    )

    await user.type(name, "  single-record ")
    await typeColour(user, form, "#00796b")
    await user.click(form.getByRole("button", { name: "Add family" }))
    expect(name).toHaveAccessibleDescription(
      "Error: Another family has this name",
    )

    await user.clear(name)
    await user.click(name)
    await user.paste("Den\u200btal")
    await user.click(form.getByRole("button", { name: "Add family" }))
    expect(name).toHaveAccessibleDescription(
      "Error: This name has a hidden character. Clear the name and type it again.",
    )
    expect(name).toHaveFocus()
    expect(addFamily).not.toHaveBeenCalled()
  })

  it("asks for a colour when none is chosen, and shows the box a refused one was typed in (STY-277 S5)", async () => {
    const addFamily = vi
      .fn<RoadmapRepository["addFamily"]>()
      .mockResolvedValue({ status: "limit-reached" })
    const { user } = await renderPage(repositoryWith({ addFamily }))
    const form = await openAdd(user)
    await user.type(form.getByLabelText("Name"), "Dental")
    const save = form.getByRole("button", { name: "Add family" })

    await user.click(save)
    expect(
      form.getByRole("group", { name: "Colour" }),
    ).toHaveAccessibleDescription("Error: Choose a colour")
    expect(form.getByRole("radio", { name: "DHCW navy" })).toHaveFocus()

    await typeColour(user, form, "teal")
    await user.click(form.getByRole("button", { name: "Use a custom colour" }))
    expect(form.queryByLabelText("Hex colour")).toBeNull()
    await user.click(save)
    const box = form.getByLabelText("Hex colour")
    expect(box).toHaveValue("teal")
    expect(box).toHaveFocus()
    expect(box).toHaveAccessibleDescription(
      "For example, #00796b Error: Enter a colour like #00796b",
    )
    expect(form.queryByText("Choose a colour")).toBeNull()

    await user.click(form.getByRole("radio", { name: "Plum" }))
    await user.click(save)
    expect(addFamily).toHaveBeenCalledExactlyOnceWith({
      name: { en: "Dental", cy: "" },
      colour: "#7c2855",
    })
  })

  it("marks the colours other families have, never the family's own (STY-277 S2)", async () => {
    const { user } = await renderPage()
    const add = await openAdd(user)
    expect(
      add.getByRole("radio", { name: "Cyan, Similar to Single Record" }),
    ).toBeInTheDocument()
    await user.click(add.getByRole("button", { name: "Cancel" }))

    const change = await openChange(user)
    expect(change.getByRole("radio", { name: "Cyan" })).toBeInTheDocument()
  })

  it("doesn't mark a new family's colour as its own while the lists are read again (STY-277 S2)", async () => {
    const repository = repositoryWith()
    const { user } = await renderPage(repository)
    const form = await openAdd(user)
    await user.type(form.getByLabelText("Name"), "Dental")
    await user.click(form.getByRole("radio", { name: "Plum" }))
    const { held, release } = holdCall(repository.listRoadmaps)
    vi.spyOn(repository, "listRoadmaps").mockImplementation(held)
    await user.click(form.getByRole("button", { name: "Add family" }))

    // The page behind the panel lists it, and the roadmaps are still being read.
    expect(
      await screen.findByText("Dental", { selector: "h3" }),
    ).toBeInTheDocument()
    expect(form.getByRole("radio", { name: "Plum" })).toBeChecked()
    expect(form.getByRole("status")).toBeEmptyDOMElement()

    release()
    expect(await findNotice("status")).toHaveTextContent("Dental added")
  })

  it("names the change and each roadmap, the published ones apart, before it is made (S3, S9, STY-248 D12)", async () => {
    const changeFamily = vi.fn<RoadmapRepository["changeFamily"]>()
    const { user } = await renderPage(repositoryWith({ changeFamily }))

    const form = await openChange(user)
    await user.clear(form.getByLabelText("Name"))
    await user.type(form.getByLabelText("Name"), "Shared Care Record")
    await user.click(form.getByRole("button", { name: "Save changes" }))

    const dialog = await findConfirmation()
    expect(dialog).toHaveTextContent(
      "NameSingle Record changes to Shared Care Record",
    )
    expect(dialog).toHaveTextContent("This changes all 2 roadmaps.")
    expect(roadmapsUnder(dialog, "Published roadmaps")).toEqual([
      "Product A roadmap",
    ])
    expect(roadmapsUnder(dialog, "Not published")).toEqual([
      "Product B roadmap",
    ])
    expect(dialog).toHaveTextContent("after its next nightly update")
    expect(dialog).not.toHaveTextContent(/Welsh/)

    // Back in the form, with what was typed, on the button that asked.
    await user.click(
      within(dialog).getByRole("button", { name: "Back to edit" }),
    )
    const again = panelForm("Change Single Record")
    expect(again.getByLabelText("Name")).toHaveValue("Shared Care Record")
    expect(again.getByRole("button", { name: "Save changes" })).toHaveFocus()
    expect(changeFamily).not.toHaveBeenCalled()
  })

  it("asks to reconnect when a family is added after the session has expired, then adds it (STY-057)", async () => {
    const addFamily = vi.fn<RoadmapRepository["addFamily"]>()
    const repository = repositoryWith()
    addFamily.mockImplementation(repository.addFamily.bind(repository))
    const { user, authClient } = await renderPage({ ...repository, addFamily })
    const form = await openAdd(user)
    await user.type(form.getByLabelText("Name"), "Dental")
    await typeColour(user, form, "#00796B")
    act(() => {
      authClient.setState({ status: "expired" })
    })

    const add = form.getByRole("button", { name: "Add family" })
    expect(add).toHaveAttribute("aria-disabled", "false")
    await user.click(add)
    await findReconnectDialog()
    expect(addFamily).not.toHaveBeenCalled()
    await reconnectFromDialog(user)

    expect(await findNotice("status")).toHaveTextContent("Dental added")
    expect(addFamily).toHaveBeenCalledOnce()
  })

  it("asks to reconnect when a change is confirmed after the session has expired, then saves it (STY-057)", async () => {
    const { user, authClient } = await renderPage()
    const form = await openChange(user)
    await user.clear(form.getByLabelText("Name"))
    await user.type(form.getByLabelText("Name"), "Shared Care Record")
    await user.click(form.getByRole("button", { name: "Save changes" }))
    const confirm = await screen.findByRole("button", {
      name: "Change family",
    })
    act(() => {
      authClient.setState({ status: "expired" })
    })

    await user.click(confirm)
    await reconnectFromDialog(user)

    expect(await findNotice("status")).toHaveTextContent(
      "Shared Care Record changed.",
    )
  })

  it("renames a family and its roadmaps at once, keeping its Welsh name (S4, S9)", async () => {
    const { user } = await renderPage()

    const form = await openChange(user)
    await user.clear(form.getByLabelText("Name"))
    await user.type(form.getByLabelText("Name"), "Shared Care Record")
    await typeColour(user, form, "#00796b")
    await user.click(form.getByRole("button", { name: "Save changes" }))
    await user.click(
      await screen.findByRole("button", { name: "Change family" }),
    )

    expect(await findNotice("status")).toHaveTextContent(
      "Shared Care Record changed. The public site shows it after its next nightly update.",
    )
    const entry = (
      await main().findByRole("heading", {
        level: 3,
        name: "Shared Care Record",
      })
    ).closest("li")
    if (entry === null) throw new Error("No family entry")
    expect(entry).toHaveTextContent("Welsh: Cofnod Sengl")
    expect(within(entry).getByText("#00796b")).toBeInTheDocument()
  })

  it("closes without writing when nothing changed", async () => {
    const changeFamily = vi.fn<RoadmapRepository["changeFamily"]>()
    const { user } = await renderPage(repositoryWith({ changeFamily }))

    const form = await openChange(user)
    await user.click(form.getByRole("button", { name: "Save changes" }))

    await waitFor(() => {
      expect(
        main().getByRole("button", { name: "Change Single Record" }),
      ).toHaveFocus()
    })
    expect(changeFamily).not.toHaveBeenCalled()
  })

  it("recolours a family whose stored name a new one could not be (CHO-077, CHO-080)", async () => {
    // Inner spaces, and a character that cannot be seen.
    const en = "Single  \u200bRecord"
    const stored = { ...SINGLE_RECORD, name: { en, cy: "" } }
    const repository = repositoryWith(
      {},
      {
        families: TEST_FAMILIES.map((family) =>
          family.id === stored.id ? stored : family,
        ),
      },
    )
    const changeFamily = vi.spyOn(repository, "changeFamily")
    const { user } = await renderPage(repository)

    const form = await openChange(user, en.replace(/\s+/g, " "))
    await typeColour(user, form, "#00796b")
    await user.click(form.getByRole("button", { name: "Save changes" }))
    await user.click(
      await screen.findByRole("button", { name: "Change family" }),
    )

    await waitFor(() => {
      expect(changeFamily).toHaveBeenCalledOnce()
    })
    expect(changeFamily.mock.calls[0]?.[0].changes).toEqual({
      colour: "#00796b",
    })
  })

  it("shows a co-lead's value beside the Product Lead's, and saves again after a choice (S5)", async () => {
    const outcomes: FamilyOutcome[] = [
      {
        status: "refused",
        conflicts: [
          {
            field: "colour",
            base: SINGLE_RECORD.colour,
            pending: "#00796b",
            current: "#ff0000",
          },
        ],
      },
      { status: "saved", family: { ...SINGLE_RECORD, colour: "#ff0000" } },
    ]
    const changeFamily = vi.fn<RoadmapRepository["changeFamily"]>(() =>
      Promise.resolve(outcomes.shift() ?? { status: "family-not-found" }),
    )
    const { user } = await renderPage(repositoryWith({ changeFamily }))

    const form = await openChange(user)
    await typeColour(user, form, "#00796b")
    await user.click(form.getByRole("button", { name: "Save changes" }))
    await user.click(
      await screen.findByRole("button", { name: "Change family" }),
    )

    const review = await screen.findByRole("alert")
    expect(review).toHaveTextContent("Someone else has changed this family")
    expect(
      screen.getByRole("heading", { level: 2, name: "Change Single Record" }),
    ).toHaveFocus()
    // Only the conflict is asked about: the form comes back once it is decided.
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument()
    expect(within(review).getByText("#00796b")).toBeInTheDocument()
    expect(within(review).getByText("#ff0000")).toBeInTheDocument()
    await user.click(
      within(review).getByRole("button", { name: "Use theirs Colour" }),
    )
    const again = panelForm("Change Single Record")
    expect(again.getByLabelText("Hex colour")).toHaveValue("#ff0000")

    await user.clear(again.getByLabelText("Name"))
    await user.type(again.getByLabelText("Name"), "Records")
    await user.click(again.getByRole("button", { name: "Save changes" }))
    await user.click(
      await screen.findByRole("button", { name: "Change family" }),
    )

    await findNotice("status")
    expect(changeFamily).toHaveBeenLastCalledWith({
      family: { ...SINGLE_RECORD, colour: "#ff0000" },
      changes: { name: { en: "Records", cy: "Cofnod Sengl" } },
      members: ["producta", "productb"],
    })
  })

  it("asks again with the roadmaps a re-read found (S8)", async () => {
    const outcomes: FamilyOutcome[] = [
      { status: "members-changed", members: roadmaps.slice(0, 1) },
      { status: "saved", family: { ...SINGLE_RECORD, colour: "#00796b" } },
    ]
    const changeFamily = vi.fn<RoadmapRepository["changeFamily"]>(() =>
      Promise.resolve(outcomes.shift() ?? { status: "family-not-found" }),
    )
    const { user } = await renderPage(repositoryWith({ changeFamily }))

    const form = await openChange(user)
    await typeColour(user, form, "#00796b")
    await user.click(form.getByRole("button", { name: "Save changes" }))
    await user.click(
      await screen.findByRole("button", { name: "Change family" }),
    )

    const dialog = await findConfirmation()
    await within(dialog).findByText(
      "The roadmaps in this family have changed. Check them again.",
    )
    expect(dialog).toHaveTextContent("This changes 1 roadmap.")
    expect(within(dialog).getByRole("heading", { level: 2 })).toHaveFocus()
    await user.click(
      within(dialog).getByRole("button", { name: "Change family" }),
    )

    await findNotice("status")
    expect(changeFamily).toHaveBeenLastCalledWith(
      expect.objectContaining({ members: ["producta"] }),
    )
  })

  it("keeps what was typed when the write fails", async () => {
    const addFamily = vi.fn<RoadmapRepository["addFamily"]>(() =>
      Promise.reject(new AppError("forbidden")),
    )
    const { user } = await renderPage(repositoryWith({ addFamily }))

    const form = await openAdd(user)
    await user.type(form.getByLabelText("Name"), "Dental")
    await typeColour(user, form, "#00796b")
    await user.click(form.getByRole("button", { name: "Add family" }))

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't add the family",
    )
    expect(form.getByLabelText("Name")).toHaveValue("Dental")
  })

  it("says the family is gone when a co-lead deleted it, though the list refreshes first", async () => {
    const base = repositoryWith()
    let written = false
    let familiesReread = false
    const roadmapsReread = holdCall(base.listRoadmaps.bind(base))
    const repository = repositoryWith({
      changeFamily: () => {
        written = true
        return Promise.resolve({ status: "family-not-found" })
      },
      listFamilies: () => {
        if (!written) return Promise.resolve([...TEST_FAMILIES])
        familiesReread = true
        return Promise.resolve([SINGLE_RECORD])
      },
      listRoadmaps: (options) =>
        written ? roadmapsReread.held(options) : base.listRoadmaps(options),
    })
    const { user } = await renderPage(repository)

    const form = await openChange(user, "Medicines & Diagnostics")
    await typeColour(user, form, "#00796b")
    await user.click(form.getByRole("button", { name: "Save changes" }))
    await waitFor(() => {
      expect(familiesReread).toBe(true)
      expect(roadmapsReread.held).toHaveBeenCalled()
    })
    expect(form.getByLabelText("Hex colour")).toHaveValue("#00796b")
    roadmapsReread.release()

    const notice = await findNotice("alert")
    expect(notice).toHaveTextContent(
      "This family is no longer listed, so your change wasn't saved.",
    )
    await waitFor(() => {
      expect(notice).toHaveFocus()
    })
    expect(
      main().queryByRole("button", { name: "Change Medicines & Diagnostics" }),
    ).not.toBeInTheDocument()

    // Its Change button has gone, so focus goes to the heading.
    await user.click(
      within(notice).getByRole("button", { name: "Dismiss message" }),
    )
    expect(
      main().getByRole("heading", { level: 2, name: "Families" }),
    ).toHaveFocus()
  })

  it("stays open, as sent, while its write is under way", async () => {
    const write: { resolve?: (outcome: FamilyOutcome) => void } = {}
    const changeFamily = vi.fn<RoadmapRepository["changeFamily"]>(
      () =>
        new Promise((resolve) => {
          write.resolve = resolve
        }),
    )
    const { user } = await renderPage(repositoryWith({ changeFamily }))

    const form = await openChange(user, "Medicines & Diagnostics")
    await typeColour(user, form, "#00796b")
    await user.click(form.getByRole("button", { name: "Save changes" }))

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Close" })).toBeDisabled()
    })
    expect(form.getByRole("button", { name: "Cancel" })).toBeDisabled()
    await user.type(form.getByLabelText("Hex colour"), "ff")
    await user.keyboard("{Escape}")
    expect(form.getByLabelText("Hex colour")).toHaveValue("#00796b")
    write.resolve?.({ status: "saved", family: MEDICINES_AND_DIAGNOSTICS })
    expect(await findNotice("status")).toHaveTextContent(
      "Medicines & Diagnostics changed",
    )
    expect(changeFamily).toHaveBeenCalledOnce()
    expect(main().getByRole("button", { name: "Add a family" })).toBeEnabled()
  })

  it("keeps an open form, saying why it can't be saved, when the family list goes (S7)", async () => {
    const base = repositoryWith()
    let listGone = false
    const { user, queryClient } = await renderPage(
      repositoryWith({
        listFamilies: (options) =>
          listGone ? Promise.resolve(null) : base.listFamilies(options),
      }),
    )

    const form = await openChange(user)
    await typeColour(user, form, "#00796b")
    listGone = true
    await act(() => queryClient.refetchQueries())

    expect(await form.findByRole("alert")).toHaveTextContent(
      "Families can't be changed right now",
    )
    expect(form.getByLabelText("Hex colour")).toHaveValue("#00796b")
    expect(form.getByRole("button", { name: "Save changes" })).toHaveAttribute(
      "aria-disabled",
      "true",
    )
    await user.click(form.getByRole("button", { name: "Cancel" }))
    await waitFor(() => {
      expect(
        main().getByRole("heading", { level: 2, name: "Families" }),
      ).toHaveFocus()
    })
    expect(writeButtons()).toEqual([])
  })

  it("offers nothing to change without a family list (S7)", async () => {
    await renderPage(repositoryWith({}, { families: null }))

    expect(
      await main().findByText("Families can't be changed right now"),
    ).toBeInTheDocument()
    expect(
      main().queryByRole("button", { name: /Add a family|Change/ }),
    ).not.toBeInTheDocument()
  })

  it("asks to connect when nothing has loaded, with nothing to refresh", async () => {
    await renderPage(repositoryWith(), { status: "ready" })

    expect(
      await main().findByText(
        "Connect Google to view the families, categories and organisations.",
      ),
    ).toBeInTheDocument()
    expect(
      main().queryByRole("button", { name: "Refresh" }),
    ).not.toBeInTheDocument()
  })

  it("offers Add and Change with no read-only note, as Sheets mode has no roles (STY-133 S2)", async () => {
    await renderPage()

    expect(
      await main().findByRole("button", { name: "Add a family" }),
    ).toBeInTheDocument()
    expect(
      main().queryByText("Only admins can add or change families."),
    ).not.toBeInTheDocument()
  })

  it("starts with its title, with no back link (STY-058 S4)", async () => {
    await renderPage()

    expect(
      await main().findByRole("heading", {
        level: 1,
        name: "Families, categories and organisations",
      }),
    ).toBeInTheDocument()
    expect(
      main().queryByRole("link", { name: "Back to roadmaps" }),
    ).not.toBeInTheDocument()
  })
})

describe("FamiliesPage's tabs (STY-248)", () => {
  const tabs = () =>
    main()
      .getAllByRole("tab")
      .map((tab) => tab.textContent)

  it("names each list with how many it holds, the families open first, and shows one at a time", async () => {
    const { user } = await renderPage()

    expect(
      await main().findByRole("tablist", {
        name: "Families, categories and organisations",
      }),
    ).toBeInTheDocument()
    expect(tabs()).toEqual([
      "Families (2)",
      "Categories (2)",
      "Organisations (7)",
    ])
    const headings = () =>
      main()
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent)
    expect(headings()).toEqual(["Families"])
    await openTab(user, "Categories")
    expect(headings()).toEqual(["Categories"])
    await openTab(user, "Organisations")
    expect(headings()).toEqual(["Organisations"])
  })

  it("counts and lists no retired category or organisation, saying none are listed where all are retired (STY-271 S1)", async () => {
    const { user } = await renderPage(
      repositoryWith({}, { categories: [RETIRED_CATEGORY] }, [
        ...TEST_ORGANISATIONS,
        RETIRED_ORGANISATION,
      ]),
    )

    await main().findByRole("tablist")
    expect(tabs()).toEqual([
      "Families (2)",
      "Categories (0)",
      "Organisations (7)",
    ])
    await openTab(user, "Categories")
    expect(main().getByText("No categories are listed.")).toBeInTheDocument()
    await openTab(user, "Organisations")
    expect(main().getAllByRole("listitem")).toHaveLength(7)
    expect(main().queryByText(/Velindre/)).toBeNull()
  })

  it("gives no count for a list the spreadsheet doesn't have", async () => {
    await renderPage(repositoryWith({}, { families: null, categories: null }))

    await main().findByRole("tablist")
    expect(tabs()).toEqual(["Families", "Categories", "Organisations (7)"])
  })
})

describe("FamiliesPage's side panel (STY-248)", () => {
  const CONFLICT: FamilyOutcome = {
    status: "refused",
    conflicts: [
      {
        field: "name",
        base: SINGLE_RECORD.name,
        pending: { en: "Shared Care Record", cy: "Un Cofnod" },
        current: { en: "One Record", cy: "Un Cofnod" },
      },
      {
        field: "colour",
        base: SINGLE_RECORD.colour,
        pending: "#00796b",
        current: "#ff0000",
      },
    ],
  }

  /** A change to Single Record, on its confirmation; `answer` settles its write. */
  async function reachConfirmation(
    answer: () => Promise<FamilyOutcome> = () => Promise.resolve(CONFLICT),
  ) {
    const changeFamily = vi.fn<RoadmapRepository["changeFamily"]>(answer)
    const { user } = await renderPage(repositoryWith({ changeFamily }))
    const form = await openChange(user)
    await user.clear(form.getByLabelText("Name"))
    await user.type(form.getByLabelText("Name"), "Shared Care Record")
    await typeColour(user, form, "#00796b")
    await user.click(form.getByRole("button", { name: "Save changes" }))
    const confirmation = await findConfirmation()
    const confirm = () =>
      user.click(
        within(confirmation).getByRole("button", { name: "Change family" }),
      )
    return { user, confirmation, confirm, changeFamily }
  }

  async function expectClosedTo(opener: string) {
    await waitFor(() => {
      expect(main().getByRole("button", { name: opener })).toHaveFocus()
    })
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  }

  it("closes from the confirmation on Escape, writing nothing", async () => {
    const { user, confirmation, changeFamily } = await reachConfirmation()
    expect(
      within(confirmation).getByRole("heading", { level: 2 }),
    ).toHaveFocus()

    await user.keyboard("{Escape}")

    await expectClosedTo("Change Single Record")
    expect(changeFamily).not.toHaveBeenCalled()
  })

  it("asks about each conflict in turn, then shows the form with what was decided", async () => {
    const { user, confirm } = await reachConfirmation()
    await confirm()

    await user.click(
      await screen.findByRole("button", { name: "Use theirs Name" }),
    )
    expect(
      screen.queryByRole("button", { name: "Use theirs Name" }),
    ).not.toBeInTheDocument()
    // Named as it is now, not as the page read it.
    expect(
      screen.getByRole("heading", { level: 2, name: "Change One Record" }),
    ).toHaveFocus()
    await user.click(screen.getByRole("button", { name: "Keep mine Colour" }))

    const form = panelForm("Change One Record")
    expect(form.getByLabelText("Name")).toHaveValue("One Record")
    expect(form.getByLabelText("Hex colour")).toHaveValue("#00796b")
  })

  it("closes from the conflicts by its close button", async () => {
    const { user, confirm } = await reachConfirmation()
    await confirm()
    await screen.findByText("Someone else has changed this family")

    await user.click(screen.getByRole("button", { name: "Close" }))

    await expectClosedTo("Change Single Record")
  })

  it("returns to the form when a confirmed change is refused its name or fails, saying why", async () => {
    const answers: (() => Promise<FamilyOutcome>)[] = [
      () => Promise.resolve({ status: "name-taken" }),
      () => Promise.reject(new AppError("forbidden")),
    ]
    const { user, confirm } = await reachConfirmation(
      () => answers.shift()?.() ?? Promise.resolve(CONFLICT),
    )
    await confirm()

    const name = await screen.findByLabelText("Name")
    expect(name).toHaveAccessibleDescription(
      "Error: Another family has this name",
    )
    expect(name).toHaveFocus()

    await user.type(name, "s")
    await user.click(screen.getByRole("button", { name: "Save changes" }))
    await user.click(
      await screen.findByRole("button", { name: "Change family" }),
    )
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't change the family",
    )
    expect(
      screen.getByRole("heading", { level: 2, name: "Change Single Record" }),
    ).toHaveFocus()
    expect(screen.getByLabelText("Name")).toHaveValue("Shared Care Records")
  })

  it("closes, holding the app, when a change's answer is lost (DEF-015 S2)", async () => {
    const { user, confirm } = await reachConfirmation(() =>
      Promise.resolve({ status: "unconfirmed" }),
    )
    await confirm()

    const hold = await expectWriteHold("The family may have been saved")
    await refreshHold(user, hold)
    expect(screen.queryByRole("form")).not.toBeInTheDocument()
    expect(main().queryByRole("status")).not.toBeInTheDocument()
  })
})

describe("FamiliesPage's outcome notice (STY-248)", () => {
  async function addDental() {
    const { user } = await renderPage()
    const form = await openAdd(user)
    await user.type(form.getByLabelText("Name"), "Dental")
    await typeColour(user, form, "#00796b")
    await user.click(form.getByRole("button", { name: "Add family" }))
    const notice = await findNotice("status")
    await waitFor(() => {
      expect(notice).toHaveFocus()
    })
    return { user, notice }
  }

  it("returns focus to the button that opened the panel when dismissed, without scrolling to it", async () => {
    const { user, notice } = await addDental()
    const add = main().getByRole("button", { name: "Add a family" })
    const focus = vi.spyOn(add, "focus")

    await user.click(
      within(notice).getByRole("button", { name: "Dismiss message" }),
    )

    expect(add).toHaveFocus()
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
    expect(notice).not.toBeInTheDocument()
  })

  it("clears itself after its dwell, leaving focus where it has moved to", async () => {
    const { notice } = await addDental()
    const refresh = main().getByRole("button", { name: "Refresh" })
    // Real timers are restored by `setup.ts` after draining jsdom's RenderingScheduler.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    // The dwell starts once focus leaves the notice.
    act(() => {
      refresh.focus()
    })

    act(() => {
      vi.advanceTimersByTime(CONFIRMATION_DWELL_MS)
    })

    expect(notice).not.toBeInTheDocument()
    expect(refresh).toHaveFocus()
  })

  it("stays, with focus, while the browser's window is away", async () => {
    const { notice } = await addDental()
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })

    // Leaving the window blurs the notice and leaves it the active element.
    fireEvent.focusOut(notice, { relatedTarget: null })
    act(() => {
      vi.advanceTimersByTime(CONFIRMATION_DWELL_MS)
    })

    expect(notice).toBeInTheDocument()
    expect(notice).toHaveFocus()
  })

  it("goes as another tab opens", async () => {
    const { user } = await addDental()

    await openTab(user, "Categories")
    await openTab(user, "Families")

    expect(main().queryByRole("status")).not.toBeInTheDocument()
  })
})

describe("FamiliesPage organisations (STY-033)", () => {
  // The list itself, and what it offers, are `families-page-organisations.test.tsx`'s.
  it("draws the building icon before its heading, hidden from assistive technology (STY-079 S8)", async () => {
    const { user } = await renderPage()
    await openTab(user, "Organisations")

    const icon = main()
      .getByRole("heading", { level: 2, name: "Organisations" })
      .querySelector("svg")
    expect(icon).toHaveClass("lucide-building-complex")
    expect(icon).toHaveAttribute("aria-hidden", "true")
  })

  it("shows the page's loading state until the organisations are read (S5)", async () => {
    const base = repositoryWith()
    const read = holdCall(base.listOrganisations.bind(base))
    await renderPage(repositoryWith({ listOrganisations: read.held }))

    expect(await findNotice("status")).toHaveTextContent(
      "Loading families, categories and organisations…",
    )
    expect(
      main().queryByRole("heading", { level: 2, name: "Families" }),
    ).not.toBeInTheDocument()
    await waitFor(() => {
      expect(read.held).toHaveBeenCalled()
    })
    read.release()
    expect(
      await main().findByRole("tab", { name: "Organisations (7)" }),
    ).toBeInTheDocument()
  })

  it("shows the page's failure state, and Refresh reads again (S5)", async () => {
    const base = repositoryWith()
    let failing = true
    const { user } = await renderPage(
      repositoryWith({
        listOrganisations: (options) =>
          failing
            ? Promise.reject(new AppError("network"))
            : base.listOrganisations(options),
      }),
    )

    expect(await main().findByRole("alert")).toHaveTextContent(
      "Couldn't load the families, categories and organisations",
    )
    failing = false
    await user.click(main().getByRole("button", { name: "Refresh" }))
    expect(
      await main().findByRole("tab", { name: "Organisations (7)" }),
    ).toBeInTheDocument()
  })
})

describe("FamiliesPage in API mode, by the member's role (STY-133 S2)", () => {
  /** A session whose DHCW role holds `permissions`. */
  const sessionWith = (permissions: TenantMembership["permissions"]) =>
    createTestApiSession({ memberships: [{ ...membership, permissions }] })
  // The shipped roles' (ADR-019 _The catalogue and the shipped roles_), as far as
  // `lists:edit` goes.
  const admin = sessionWith(["roadmaps:create", "lists:edit", "tags:edit"])
  const productLead = sessionWith([
    "roadmaps:create",
    "roadmaps:edit",
    "roadmaps:publish",
    "tags:edit",
  ])
  const viewer = sessionWith([])

  async function renderTenantPage(
    session: ApiSession,
    language: "en" | "cy" = "en",
  ) {
    const user = userEvent.setup()
    const rendered = await renderWithProviders({
      authMode: "api",
      listsAdminRepositoryFor,
      authState: apiConnected(session),
      path: "/dhcw/families",
      repository: repositoryWith(),
      language,
    })
    await main().findByRole("heading", {
      level: 3,
      name: SINGLE_RECORD.name[language],
    })
    return { user, ...rendered }
  }

  it("offers an Admin Add and each family's Change, with no read-only note", async () => {
    await renderTenantPage(admin)

    expect(writeButtons().map((button) => button.textContent)).toEqual([
      "Add a family",
      "Change Single Record",
      "Change Medicines & Diagnostics",
    ])
    expect(main().queryByText(READ_ONLY)).not.toBeInTheDocument()
  })

  it("keeps offering them to an Admin once the session has expired", async () => {
    const { authClient } = await renderTenantPage(admin)

    act(() => {
      authClient.setState({ status: "expired", session: admin })
    })

    expect(writeButtons()).toHaveLength(3)
    expect(main().queryByText(READ_ONLY)).not.toBeInTheDocument()
  })

  it.each([
    ["a Product Lead", productLead],
    ["a Viewer", viewer],
  ])(
    "shows %s the families read-only, saying only Admins can change them",
    async (_name, session) => {
      const { user } = await renderTenantPage(session)

      expect(writeButtons()).toEqual([])
      const families = main()
        .getByRole("heading", { level: 2, name: "Families" })
        .closest("section")
      if (families === null) throw new Error("No families section")
      expect(within(families).getByText(READ_ONLY)).toBeInTheDocument()
      expect(
        within(families).getByRole("link", { name: "Product A roadmap" }),
      ).toBeInTheDocument()

      await openTab(user, "Categories")
      expect(main().getAllByRole("rowheader")).toHaveLength(2)
      await openTab(user, "Organisations")
      expect(main().getAllByRole("listitem")).toHaveLength(7)
    },
  )

  it("says so in Welsh too", async () => {
    await renderTenantPage(viewer, "cy")

    expect(
      main().getByText(
        "Dim ond gweinyddwyr sy'n gallu ychwanegu neu newid teuluoedd.",
      ),
    ).toBeInTheDocument()
  })

  it("closes an open form when the tab moves to another tenant's families, where the role may not edit them", async () => {
    // Admin in DHCW, Viewer in Cwm Aur, whose lists are read first so its page shows
    // at once on the way back.
    const session = createTestApiSession({
      memberships: [
        { ...membership, permissions: ["lists:edit"] },
        {
          ...membership,
          tenantId: "a1b2c3d4-0000-4000-8000-000000000004",
          tenantSlug: "cwm-aur",
          name: { en: "Cwm Aur", cy: "Cwm Aur" },
          permissions: [],
        },
      ],
    })
    const user = userEvent.setup()
    const { router } = await renderWithProviders({
      authMode: "api",
      listsAdminRepositoryFor,
      authState: apiConnected(session),
      path: "/cwm-aur/families",
      repository: repositoryWith(),
    })
    await main().findByText(READ_ONLY)
    await act(() =>
      router.navigate({
        to: "/$tenantSlug/families",
        params: { tenantSlug: "dhcw" },
      }),
    )
    const form = await openApiChange(user)
    await user.type(form.getByLabelText("Hex colour"), "0")

    await act(() =>
      router.navigate({
        to: "/$tenantSlug/families",
        params: { tenantSlug: "cwm-aur" },
      }),
    )

    await waitFor(() => {
      expect(main().getByText(READ_ONLY)).toBeInTheDocument()
    })
    expect(screen.queryByRole("form")).not.toBeInTheDocument()
    expect(writeButtons()).toEqual([])
  })

  it("returns focus to the Families heading when a form closes once its button has gone with the role", async () => {
    const { user, authClient } = await renderTenantPage(admin)
    const form = await openApiAdd(user)

    act(() => {
      authClient.setState(apiConnected(viewer))
    })
    await user.click(form.getByRole("button", { name: "Cancel" }))

    await waitFor(() => {
      expect(
        main().getByRole("heading", { level: 2, name: "Families" }),
      ).toHaveFocus()
    })
  })
})

describe("FamiliesPage in API mode, a family write's tenant (STY-134 S3)", () => {
  const dhcwAdmin = { ...membership, permissions: ["lists:edit" as const] }
  const cwmAurAdmin = {
    ...dhcwAdmin,
    tenantId: "a1b2c3d4-0000-4000-8000-000000000004",
    tenantSlug: "cwm-aur",
    name: { en: "Cwm Aur", cy: "Cwm Aur" },
  }
  const admin = createTestApiSession({ memberships: [dhcwAdmin] })
  const both = createTestApiSession({ memberships: [dhcwAdmin, cwmAurAdmin] })

  /** An Admin's addition, started from the page. */
  async function startAddition(user: User) {
    const form = await openApiAdd(user)
    await user.type(form.getByLabelText("English"), "Dental")
    await typeColour(user, form, "#00796b")
    return {
      form,
      submit: () =>
        user.click(form.getByRole("button", { name: "Add family" })),
    }
  }

  /** An Admin's change, started from the page. */
  async function startChange(user: User) {
    const form = await openApiChange(user, "Medicines & Diagnostics")
    await typeColour(user, form, "#00796b")
    return {
      form,
      submit: () =>
        user.click(form.getByRole("button", { name: "Save changes" })),
    }
  }

  // Both writes share their hold's options, whose cases, a change's included, are
  // `use-list-write.test.tsx`'s; this wires an addition through the page and its
  // tenants' repositories.
  it("holds an addition's lost answer for the tenant it was made in, once the tab has moved to another, whose page it never locks", async () => {
    const { held, release, released } = holdCall(() =>
      Promise.resolve({ status: "unconfirmed" as const }),
    )
    const dhcw = { ...repositoryWith(), addFamily: held }
    const cwmAur = repositoryWith()
    const user = userEvent.setup()
    const { router } = await renderWithProviders({
      authMode: "api",
      listsAdminRepositoryFor,
      authState: apiConnected(both),
      path: "/cwm-aur/families",
      repositoryFor: (tenantSlug) => (tenantSlug === "cwm-aur" ? cwmAur : dhcw),
    })
    await main().findByRole("heading", { level: 3, name: "Single Record" })
    await act(() =>
      router.navigate({
        to: "/$tenantSlug/families",
        params: { tenantSlug: "dhcw" },
      }),
    )
    const { submit } = await startAddition(user)
    await submit()
    await waitFor(() => {
      expect(held).toHaveBeenCalledOnce()
    })

    await act(() =>
      router.navigate({
        to: "/$tenantSlug/families",
        params: { tenantSlug: "cwm-aur" },
      }),
    )
    // Cwm Aur's families are not locked by DHCW's write.
    expect(
      await main().findByRole("button", { name: "Add a family" }),
    ).toBeEnabled()
    const reads = {
      dhcw: vi.spyOn(dhcw, "listFamilies"),
      cwmAur: vi.spyOn(cwmAur, "listFamilies"),
    }
    await act(async () => {
      release()
      await released
    })

    const hold = await expectWriteHold("The family may have been saved")
    reads.dhcw.mockClear()
    reads.cwmAur.mockClear()
    await refreshHold(user, hold)
    expect(reads.dhcw).toHaveBeenCalled()
    expect(reads.cwmAur).not.toHaveBeenCalled()
  })

  it.each([
    ["an addition", "addFamily", startAddition],
    ["a change", "changeFamily", startChange],
  ] as const)(
    "keeps %s's open form, with what was typed, once a session check finds the role lost lists:edit, and says so there once the write is refused (STY-133 S2, S3)",
    async (_name, call, start) => {
      const write = vi.fn().mockRejectedValue(new AppError("forbidden"))
      const user = userEvent.setup()
      const { authClient } = await renderWithProviders({
        authMode: "api",
        listsAdminRepositoryFor,
        authState: apiConnected(admin),
        path: "/dhcw/families",
        repository: { ...repositoryWith(), [call]: write },
      })
      const { form, submit } = await start(user)

      act(() => {
        authClient.setState(
          apiConnected(
            createTestApiSession({
              memberships: [{ ...membership, permissions: [] }],
            }),
          ),
        )
      })
      expect(form.getByLabelText("Hex colour")).toHaveValue("#00796b")
      expect(screen.getByText(READ_ONLY)).toBeInTheDocument()
      await submit()

      expect(
        within(await screen.findByRole("alert")).getByText(
          "Your role doesn't let you change families. Ask an admin for access.",
        ),
      ).toBeInTheDocument()
      expect(form.getByLabelText("Hex colour")).toHaveValue("#00796b")
      expect(write).toHaveBeenCalledOnce()
    },
  )
})

describe("FamilyForm's name in Google Sheets mode (STY-274 S2)", () => {
  it("is its English alone, held to what the API can keep, and never its Welsh (ADR-013)", async () => {
    const repository = repositoryWith()
    const changeFamily = vi.spyOn(repository, "changeFamily")
    const { user } = await renderPage(repository)
    const form = await openChange(user)
    expect(form.getAllByRole("textbox")).toHaveLength(2)
    expect(form.queryByText(/Welsh/)).not.toBeInTheDocument()

    await user.clear(form.getByLabelText("Name"))
    await user.click(form.getByLabelText("Name"))
    await user.paste("a".repeat(301))
    await user.click(form.getByRole("button", { name: "Save changes" }))

    expect(form.getByLabelText("Name")).toHaveAccessibleDescription(
      "Error: Use 300 characters or fewer",
    )
    expect(changeFamily).not.toHaveBeenCalled()
  })
})
