import { onlineManager } from "@tanstack/react-query"
import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { ApiSession, TenantMembership } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Category } from "@/domain/roadmap/category"
import type { CategoryOutcome } from "@/domain/roadmap/category-changes"
import type {
  ListEntryUsage,
  TenantListsAdminRepository,
} from "@/domain/roadmap/tenant-lists-admin-repository"
import {
  GP_AND_COMMUNITY_SERVICES,
  TESTS_SCANS_AND_RESULTS,
} from "@/domain/roadmap/testing/test-lists"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { findReconnectDialog } from "@/features/auth/testing/reconnect-dialog"
import { AppError } from "@/lib/errors"
import { connected } from "@/test/connected-state"
import { renderWithProviders } from "@/test/render-with-providers"

import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { marked } from "../testing/marked"
import { expectOpeningFocus } from "../testing/opening-focus"
import { expectWriteHold, refreshHold } from "../testing/write-hold"

// The shared lists page's Categories tab (STY-245). What a write's hooks, its usage read
// and the panel share with families is tested once, beside each.

const URGENT_CARE: Category = {
  id: "urgent",
  name: { en: "Urgent Care", cy: "" },
}
// In neither language's order.
const CATEGORIES = [
  URGENT_CARE,
  TESTS_SCANS_AND_RESULTS,
  GP_AND_COMMUNITY_SERVICES,
]

function roadmap(id: string, title: string, published: boolean) {
  return createTestRoadmap(id, title, {
    // Kept under a UUID that its slug doesn't give away.
    itemsLocation: `uuid-of-${id}`,
    published,
    categoryId: TESTS_SCANS_AND_RESULTS.id,
    category: TESTS_SCANS_AND_RESULTS.name,
  })
}
const ROADMAPS = [
  roadmap("winter", "Winter Pressures", true),
  roadmap("audit", "Audit", false),
]

const membership =
  createTestApiSession().memberships[0] ?? expect.fail("No DHCW membership")

/** A member of DHCW, and of Cwm Aur, with `permissions`. */
function sessionWith(permissions: TenantMembership["permissions"]): ApiSession {
  return createTestApiSession({
    memberships: [
      { ...membership, permissions },
      {
        ...membership,
        tenantId: "a1b2c3d4-0000-4000-8000-000000000004",
        tenantSlug: "cwm-aur",
        permissions,
      },
    ],
  })
}
const ADMIN = sessionWith(["roadmaps:create", "lists:edit", "tags:edit"])
const PRODUCT_LEAD = sessionWith(["roadmaps:create", "roadmaps:edit"])
const VIEWER = sessionWith([])

function main() {
  return within(screen.getByRole("main"))
}

function dialog() {
  return within(screen.getByRole("dialog"))
}

/** The categories table's cells as read, a row each, its header first. */
function rows() {
  return main()
    .getAllByRole("row")
    .map((row) => [...row.children].map((cell) => cell.textContent))
}

function button(name: string) {
  return main().getByRole("button", { name })
}

interface PageOptions {
  session?: ApiSession
  language?: "en" | "cy"
  categories?: Category[] | null
  /** In place of the in-memory repository's, whose category list they share. */
  admin?: Partial<TenantListsAdminRepository>
}

/** The Categories tab in API mode, by default for an Admin, and its writes. */
async function renderCategories({
  session = ADMIN,
  language = "en",
  categories = CATEGORIES,
  admin = {},
}: PageOptions = {}) {
  const user = userEvent.setup()
  const repository = createInMemoryRoadmapRepository(
    ROADMAPS,
    {},
    { categories },
  )
  const listsAdmin = { ...repository.listsAdmin, ...admin }
  const calls = {
    addCategory: vi.spyOn(listsAdmin, "addCategory"),
    changeCategory: vi.spyOn(listsAdmin, "changeCategory"),
  }
  const rendered = await renderWithProviders({
    authMode: "api",
    authState: apiConnected(session),
    path: "/dhcw/families",
    repository,
    listsAdminRepositoryFor: () => listsAdmin,
    language,
  })
  await user.click(await main().findByRole("tab", { name: /^Categor/ }))

  const openPanel = async (name: string) => {
    await user.click(button(name))
    await expectOpeningFocus(() => dialog().getByLabelText("English"))
  }
  const retype = async (label: string, text: string) => {
    await user.clear(dialog().getByLabelText(label))
    if (text !== "") await user.type(dialog().getByLabelText(label), text)
  }
  const press = (name: string) =>
    user.click(dialog().getByRole("button", { name }))
  /** Fills in a new category, and submits it. */
  const add = async (en: string, cy = "") => {
    await openPanel("Add a category")
    await retype("English", en)
    await retype("Welsh (optional)", cy)
    await press("Add category")
  }
  /** Renames Tests, Scans & Results, as far as what uses it. */
  const rename = async (en = "Tests") => {
    await openPanel("Change Tests, Scans & Results")
    await retype("English", en)
    await press("Save changes")
  }
  const confirm = async () =>
    user.click(await screen.findByRole("button", { name: "Change category" }))
  /** The page's own notice, once the panel, which hides the page, has closed. */
  const findNotice = async (role: "status" | "alert") =>
    within(await screen.findByRole("main")).findByRole(role)

  return {
    ...rendered,
    repository,
    user,
    calls,
    openPanel,
    retype,
    press,
    add,
    rename,
    confirm,
    findNotice,
  }
}

describe("The Categories table (STY-245 S3, D10, D11)", () => {
  it.each([
    [
      "en",
      [
        ["Category", "Actions"],
        [
          "GP & Community ServicesWelsh: Meddygon Teulu a Gwasanaethau Cymunedol",
          "Change GP & Community Services",
        ],
        [
          "Tests, Scans & ResultsWelsh: Profion, Sganiau a Chanlyniadau",
          "Change Tests, Scans & Results",
        ],
        ["Urgent CareNo Welsh name", "Change Urgent Care"],
      ],
      [
        "cy: Meddygon Teulu a Gwasanaethau Cymunedol",
        "cy: Profion, Sganiau a Chanlyniadau",
      ],
    ],
    [
      "cy",
      [
        ["Categori", "Camau gweithredu"],
        [
          "Meddygon Teulu a Gwasanaethau CymunedolSaesneg: GP & Community Services",
          "Newid Meddygon Teulu a Gwasanaethau Cymunedol",
        ],
        [
          "Profion, Sganiau a ChanlyniadauSaesneg: Tests, Scans & Results",
          "Newid Profion, Sganiau a Chanlyniadau",
        ],
        ["Urgent CareDim enw Cymraeg", "Newid Urgent Care"],
      ],
      [
        "en: GP & Community Services",
        "en: Tests, Scans & Results",
        "en: Urgent Care",
      ],
    ],
  ] as const)(
    "gives an Admin each category by its name in %s, the other language under it, and its Change",
    async (language, expected, languages) => {
      await renderCategories({ language })

      expect(rows()).toEqual(expected)
      expect(marked(main().getByRole("table"))).toEqual(languages)
      expect(main().queryByText(/^(Only admins|Dim ond)/)).toBeNull()
    },
  )

  it.each([
    ["a Product Lead", PRODUCT_LEAD, "en"],
    ["a Viewer", VIEWER, "en"],
    ["a Viewer", VIEWER, "cy"],
  ] as const)(
    "gives %s the names alone, saying only admins can change them (%#)",
    async (_name, session, language) => {
      await renderCategories({ session, language })

      expect(rows().map((cells) => cells.length)).toEqual([1, 1, 1, 1])
      expect(main().queryByRole("button", { name: /categor/i })).toBeNull()
      expect(
        main().getByText(
          language === "en"
            ? "Only admins can add or change categories."
            : "Dim ond gweinyddwyr sy'n gallu ychwanegu neu newid categorïau.",
        ),
      ).toBeInTheDocument()
    },
  )

  it("offers Add where none are listed yet", async () => {
    const { add, findNotice } = await renderCategories({ categories: [] })
    expect(main().getByText("No categories are listed.")).toBeInTheDocument()

    await add("Dental")
    await findNotice("status")
    expect(rows()).toHaveLength(2)
  })
})

describe("The Categories tab in Google Sheets mode (STY-245 D4)", () => {
  async function renderSheets(categories: Category[] | null) {
    const user = userEvent.setup()
    await renderWithProviders({
      path: "/families",
      authState: connected,
      repository: createInMemoryRoadmapRepository(ROADMAPS, {}, { categories }),
    })
    await user.click(await main().findByRole("tab", { name: /^Categories/ }))
    expect(
      main().getByText("Categories can't be changed here yet."),
    ).toBeInTheDocument()
  }

  // Google Sheets mode has no roles, so everyone holds every permission there.
  it("offers nothing to add or change, though everyone may edit the families, and sorts by name", async () => {
    await renderSheets(CATEGORIES)

    expect(rows()).toEqual([
      ["Category"],
      ["GP & Community ServicesWelsh: Meddygon Teulu a Gwasanaethau Cymunedol"],
      ["Tests, Scans & ResultsWelsh: Profion, Sganiau a Chanlyniadau"],
      ["Urgent CareNo Welsh name"],
    ])
    expect(main().queryByRole("button", { name: /^(Add|Change)/ })).toBeNull()
  })

  it("offers nothing without a category list either", async () => {
    await renderSheets(null)

    expect(main().getByText("No categories are listed.")).toBeInTheDocument()
    expect(main().queryByRole("table")).toBeNull()
    expect(main().queryByRole("button", { name: /^(Add|Change)/ })).toBeNull()
  })
})

describe("Adding a category (STY-245 S1)", () => {
  it("adds it with its Welsh, shows it in its place and says so, with focus on the notice", async () => {
    const { calls, add, findNotice } = await renderCategories()
    await add(" Dental  care ", "Gofal deintyddol")

    const notice = await findNotice("status")
    expect(notice).toHaveTextContent("Dental care added")
    await waitFor(() => {
      expect(notice).toHaveFocus()
    })
    expect(calls.addCategory).toHaveBeenCalledWith({
      en: "Dental care",
      cy: "Gofal deintyddol",
    })
    expect(rows()[1]).toEqual([
      "Dental careWelsh: Gofal deintyddol",
      "Change Dental care",
    ])
  })

  it("says what is wrong with each name, focusing the first, and sends nothing", async () => {
    const { user, calls, openPanel, retype, press } = await renderCategories()
    await openPanel("Add a category")
    await user.click(dialog().getByLabelText("Welsh (optional)"))
    await user.paste("a".repeat(301))
    await press("Add category")

    const english = dialog().getByLabelText("English")
    const welsh = dialog().getByLabelText("Welsh (optional)")
    expect(english).toHaveAccessibleDescription("Error: Enter a name")
    expect(english).toHaveFocus()
    expect(welsh).toHaveAccessibleDescription(
      "Error: Use 300 characters or fewer",
    )

    await retype("English", "urgent care")
    await user.clear(welsh)
    await user.click(welsh)
    await user.paste("Go\u200bfal")
    await press("Add category")
    expect(english).toHaveAccessibleDescription(
      "Error: This name is already in use. Choose another.",
    )
    expect(welsh).toHaveAccessibleDescription(
      "Error: This name has a hidden character. Clear the name and type it again.",
    )
    expect(calls.addCategory).not.toHaveBeenCalled()
  })

  it("keeps the form, with the name at fault, when the API finds it in use, as by a retired category", async () => {
    const { add } = await renderCategories({
      admin: { addCategory: () => Promise.resolve({ status: "name-taken" }) },
    })
    await add("Dental")

    const english = await screen.findByLabelText("English")
    await waitFor(() => {
      expect(english).toHaveAccessibleDescription(
        "Error: This name is already in use. Choose another.",
      )
    })
    expect(english).toHaveFocus()
    expect(english).toHaveValue("Dental")
  })

  it("keeps the form at the tenant's limit, saying who to ask (CHO-082 D6)", async () => {
    const { add } = await renderCategories({
      admin: {
        addCategory: () => Promise.resolve({ status: "limit-reached" }),
      },
    })
    await add("Dental")

    const notice = await screen.findByRole("alert")
    expect(notice).toHaveTextContent(
      "Your organisation has reached its category limit",
    )
    expect(notice).toHaveTextContent(
      "contact Digital Health and Care Wales support",
    )
    expect(dialog().getByLabelText("English")).toHaveValue("Dental")
    expect(dialog().getByLabelText("English")).not.toBeInvalid()
  })

  it("holds the app at once for an answer lost offline, until a Refresh reads the list (D9)", async () => {
    const { user, repository, add } = await renderCategories({
      admin: { addCategory: () => Promise.resolve({ status: "unconfirmed" }) },
    })
    onlineManager.setOnline(false)
    try {
      await add("Dental")
      const hold = await expectWriteHold("The category may have been saved")
      onlineManager.setOnline(true)
      const reads = vi.spyOn(repository, "listCategories")
      await refreshHold(user, hold)
      expect(reads).toHaveBeenCalled()
    } finally {
      onlineManager.setOnline(true)
    }
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(main().queryByRole("status")).toBeNull()
  })

  it("asks to sign in again when the session ends under it, then may find its own first send's name (D9)", async () => {
    const answers = [
      () => Promise.reject(new AppError("unauthenticated")),
      () => Promise.resolve({ status: "name-taken" as const }),
    ]
    const { authClient, calls, add, press } = await renderCategories({
      admin: {
        addCategory: () =>
          answers.shift()?.() ?? Promise.reject(new AppError("unknown")),
      },
    })
    await add("Dental")
    await screen.findByRole("alert")
    expect(authClient.getSnapshot().status).toBe("expired")

    await press("Add category")
    await findReconnectDialog()
    expect(calls.addCategory).toHaveBeenCalledOnce()
    // Signed in again, in the tab the dialog's link opens.
    act(() => {
      authClient.setState(apiConnected(ADMIN))
    })

    await waitFor(() => {
      expect(screen.getByLabelText("English")).toHaveAccessibleDescription(
        "Error: This name is already in use. Choose another.",
      )
    })
  })
})

describe("Changing a category (STY-245 S2)", () => {
  it("names what uses it, then renames it on its roadmaps, saying when the public site shows it", async () => {
    const { repository, calls, rename, confirm, findNotice } =
      await renderCategories()
    await rename()

    const confirmation = await screen.findByRole("dialog", {
      name: "Change Tests, Scans & Results on its roadmaps?",
    })
    expect(within(confirmation).getByRole("definition")).toHaveTextContent(
      "Tests, Scans & Results changes to Tests",
    )
    for (const said of [
      "Published versions: 1",
      "Shared drafts: 2",
      "Published roadmaps show the change on the public site after its next update.",
      "This doesn't count private edits that haven't been saved to a shared draft.",
    ]) {
      expect(within(confirmation).getByText(said)).toBeInTheDocument()
    }
    const listed = (name: string) =>
      within(within(confirmation).getByRole("region", { name }))
        .getAllByRole("listitem")
        .map((item) => item.textContent)
    expect(listed("Published roadmaps")).toEqual(["Winter Pressures"])
    expect(listed("In shared drafts only")).toEqual(["Audit"])
    expect(calls.changeCategory).not.toHaveBeenCalled()

    await confirm()
    expect(await findNotice("status")).toHaveTextContent(
      "Tests changed. The public site shows it after its next update.",
    )
    expect(calls.changeCategory).toHaveBeenCalledWith({
      category: TESTS_SCANS_AND_RESULTS,
      name: { en: "Tests", cy: TESTS_SCANS_AND_RESULTS.name.cy },
    })
    expect(button("Change Tests")).toBeEnabled()
    const [winter] = await repository.listRoadmaps()
    expect(winter?.category?.en).toBe("Tests")
  })

  it("isn't said to be public when only shared drafts use it", async () => {
    const { rename, confirm, findNotice } = await renderCategories({
      admin: {
        getCategoryUsage: () =>
          Promise.resolve({
            draftRoadmapIds: ["uuid-of-winter"],
            publishedRoadmapIds: [],
          }),
      },
    })
    await rename()

    expect(
      await screen.findByText(
        "No published version uses this category, so the public site won't change.",
      ),
    ).toBeInTheDocument()
    await confirm()
    expect((await findNotice("status")).textContent).toBe("Tests changed")
  })

  it("saves a cleared Welsh name straight away when nothing uses it", async () => {
    const { calls, openPanel, retype, press, findNotice } =
      await renderCategories()
    await openPanel("Change GP & Community Services")
    await retype("Welsh (optional)", "")
    await press("Save changes")

    expect(await findNotice("status")).toHaveTextContent(
      "GP & Community Services changed",
    )
    expect(calls.changeCategory).toHaveBeenCalledWith({
      category: GP_AND_COMMUNITY_SERVICES,
      name: { en: "GP & Community Services", cy: "" },
    })
    expect(rows()[1]?.[0]).toBe("GP & Community ServicesNo Welsh name")
  })

  it("closes with nothing sent when nothing changed, and focus back on its button", async () => {
    const { calls, openPanel, press } = await renderCategories()
    await openPanel("Change Urgent Care")
    await press("Save changes")

    await waitFor(() => {
      expect(button("Change Urgent Care")).toHaveFocus()
    })
    expect(calls.changeCategory).not.toHaveBeenCalled()
  })

  it.each([
    ["Keep mine", { en: "Tests", cy: "Profion Pawb" }],
    ["Use theirs", { en: "All Tests", cy: "Profion Pawb" }],
  ])(
    "asks which name to keep once someone else has changed it, %s leaving their Welsh",
    async (choice, kept) => {
      const theirs = { en: "All Tests", cy: "Profion Pawb" }
      const { repository, user, calls, rename, confirm, press, findNotice } =
        await renderCategories()
      await rename()
      await screen.findByRole("button", { name: "Change category" })
      await repository.listsAdmin.changeCategory({
        category: TESTS_SCANS_AND_RESULTS,
        name: theirs,
      })
      await confirm()

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Someone else has changed this category",
      )
      await user.click(dialog().getByRole("button", { name: `${choice} Name` }))
      expect(dialog().getByLabelText("English")).toHaveValue(kept.en)
      expect(dialog().getByLabelText("Welsh (optional)")).toHaveValue(kept.cy)

      calls.changeCategory.mockClear()
      await press("Save changes")
      if (choice === "Use theirs") {
        // Theirs is saved already.
        await waitFor(() => {
          expect(screen.queryByRole("dialog")).toBeNull()
        })
        expect(calls.changeCategory).not.toHaveBeenCalled()
        return
      }
      await confirm()
      await findNotice("status")
      expect(calls.changeCategory).toHaveBeenCalledWith({
        category: { ...TESTS_SCANS_AND_RESULTS, name: theirs },
        name: kept,
      })
    },
  )

  it("returns to the form, saying the name is in use, when the change is refused it", async () => {
    const { rename, confirm } = await renderCategories({
      admin: {
        changeCategory: () => Promise.resolve({ status: "name-taken" }),
      },
    })
    await rename()
    await confirm()

    const english = await screen.findByLabelText("English")
    expect(english).toHaveAccessibleDescription(
      "Error: This name is already in use. Choose another.",
    )
    expect(english).toHaveFocus()
    expect(english).toHaveValue("Tests")
  })

  it.each<[string, CategoryOutcome["status"], string]>([
    [
      "says it is no longer listed",
      "category-not-found",
      "This category is no longer listed, so your change wasn't saved.",
    ],
    [
      "holds the app for a lost answer",
      "unconfirmed",
      "The category may have been saved",
    ],
  ])("closes and %s", async (_what, status, said) => {
    const { rename, confirm, findNotice } = await renderCategories({
      admin: {
        changeCategory: () => Promise.resolve({ status } as CategoryOutcome),
      },
    })
    await rename()
    await confirm()

    if (status === "unconfirmed") await expectWriteHold(said)
    else expect(await findNotice("alert")).toHaveTextContent(said)
  })
})

describe("What uses a category, read before it is changed (STY-245 D11)", () => {
  it("fails at once offline, keeping what was typed, and sends nothing once back online", async () => {
    // As `fetch` fails with no connection.
    const readUsage = vi.fn(() => Promise.reject(new AppError("network")))
    const { calls, rename } = await renderCategories({
      admin: { getCategoryUsage: readUsage },
    })
    onlineManager.setOnline(false)
    try {
      await rename()

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn't change the category",
      )
      expect(dialog().getByLabelText("English")).toHaveValue("Tests")
    } finally {
      act(() => {
        onlineManager.setOnline(true)
      })
    }
    expect(readUsage).toHaveBeenCalledOnce()
    expect(calls.changeCategory).not.toHaveBeenCalled()
  })

  it("is given up on Cancel, its late answer saving nothing", async () => {
    const { held, release, released } = holdCall<
      Parameters<TenantListsAdminRepository["getCategoryUsage"]>,
      ListEntryUsage
    >(() => Promise.resolve({ draftRoadmapIds: [], publishedRoadmapIds: [] }))
    const { calls, rename, press } = await renderCategories({
      admin: { getCategoryUsage: held },
    })
    await rename()
    await waitFor(() => {
      expect(held).toHaveBeenCalledOnce()
    })
    await press("Cancel")

    expect(held.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
    await act(async () => {
      release()
      await released
    })
    expect(calls.changeCategory).not.toHaveBeenCalled()
  })

  it("closes, saying the category is no longer listed, once the list read again has it no more", async () => {
    const { repository, rename, findNotice } = await renderCategories({
      admin: {
        getCategoryUsage: () => {
          vi.spyOn(repository, "listCategories").mockResolvedValue([])
          return Promise.reject(new AppError("not-found"))
        },
      },
    })
    await rename()

    expect(await findNotice("alert")).toHaveTextContent(
      "This category is no longer listed, so your change wasn't saved.",
    )
  })
})

describe("A category's open panel as the member or tenant changes (STY-245 S3)", () => {
  it("stays once the role may no longer edit the lists, says so when refused, and leaves focus on the heading", async () => {
    const { authClient, user, openPanel, retype, press } =
      await renderCategories({
        admin: {
          getCategoryUsage: () => Promise.reject(new AppError("forbidden")),
        },
      })
    await openPanel("Change Urgent Care")
    await retype("English", "Emergencies")
    act(() => {
      authClient.setState(apiConnected(VIEWER))
    })
    await press("Save changes")

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your role doesn't let you change categories. Ask an admin for access.",
    )
    expect(dialog().getByLabelText("English")).toHaveValue("Emergencies")

    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(
        main().getByRole("heading", { level: 2, name: "Categories" }),
      ).toHaveFocus()
    })
    expect(rows()[0]).toEqual(["Category"])
  })

  it("goes with the tab to another tenant, whose categories a write still under way never locks", async () => {
    const { held, release, released } = holdCall(() =>
      Promise.resolve({ status: "unconfirmed" as const }),
    )
    const { router, user, heldState, add } = await renderCategories({
      admin: { addCategory: held },
    })
    await add("Dental")
    await waitFor(() => {
      expect(held).toHaveBeenCalledOnce()
    })

    await act(() =>
      router.navigate({
        to: "/$tenantSlug/families",
        params: { tenantSlug: "cwm-aur" },
      }),
    )
    await user.click(await main().findByRole("tab", { name: /^Categories/ }))
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(button("Add a category")).toBeEnabled()

    await act(async () => {
      release()
      await released
    })
    await expectWriteHold("The category may have been saved")
    expect(heldState.writeHold.getSnapshot()?.request).toMatchObject({
      tenantSlug: "dhcw",
      write: "category",
    })
  })
})
