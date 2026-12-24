import { onlineManager } from "@tanstack/react-query"
import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { FamilyOutcome } from "@/domain/roadmap/family-changes"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import type {
  ListEntryUsage,
  TenantListsAdminRepository,
} from "@/domain/roadmap/tenant-lists-admin-repository"
import {
  MEDICINES_AND_DIAGNOSTICS,
  SINGLE_RECORD,
  TEST_FAMILIES,
} from "@/domain/roadmap/testing/test-lists"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { findReconnectDialog } from "@/features/auth/testing/reconnect-dialog"
import { AppError } from "@/lib/errors"
import { renderWithProviders } from "@/test/render-with-providers"

import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { expectOpeningFocus } from "../testing/opening-focus"

// API mode's family forms: a name in both languages, and what uses the family, read before
// a change is confirmed (STY-274). What both modes share is `families-page.test.tsx`'s.

/** A roadmap kept under a UUID that its slug doesn't give away. */
function roadmap(id: string, title: string, overrides: Partial<Roadmap> = {}) {
  return createTestRoadmap(id, title, {
    itemsLocation: `uuid-of-${id}`,
    ...overrides,
  })
}

// Each `published` is the opposite of what the usage says, which alone counts.
const ROADMAPS = [
  roadmap("winter", "Winter Pressures", { published: false }),
  roadmap("bed", "Bed Management", { published: false }),
  roadmap("patient", "Patient Flow", { published: true }),
  roadmap("audit", "Audit", { published: true }),
]
const USAGE: ListEntryUsage = {
  draftRoadmapIds: ["uuid-of-winter", "uuid-of-patient", "uuid-of-audit"],
  publishedRoadmapIds: ["uuid-of-winter", "uuid-of-bed"],
}
const UNUSED: ListEntryUsage = { draftRoadmapIds: [], publishedRoadmapIds: [] }

const [dhcw] = createTestApiSession().memberships
if (!dhcw) throw new Error("No DHCW membership")
const admin = { ...dhcw, permissions: ["lists:edit" as const] }
const SESSION = createTestApiSession({
  memberships: [
    admin,
    {
      ...admin,
      tenantId: "a1b2c3d4-0000-4000-8000-000000000004",
      tenantSlug: "cwm-aur",
    },
  ],
})

type ReadUsage = TenantListsAdminRepository["getFamilyUsage"]

function main() {
  return within(screen.getByRole("main"))
}

function dialog() {
  return within(screen.getByRole("dialog"))
}

const WORDS = {
  en: {
    change: "Change",
    save: "Save changes",
    confirm: "Change family",
    english: "English",
    welsh: "Welsh (optional)",
  },
  cy: {
    change: "Newid",
    save: "Cadw'r newidiadau",
    confirm: "Newid y teulu",
    english: "Saesneg",
    welsh: "Cymraeg (dewisol)",
  },
} as const

/** The families page for an Admin, whose repository's calls can be watched. */
async function renderPage({
  readUsage = () => Promise.resolve(USAGE),
  language = "en",
  overrides = {},
}: {
  readUsage?: ReadUsage
  language?: "en" | "cy"
  overrides?: Partial<RoadmapRepository>
} = {}) {
  const user = userEvent.setup()
  const repository = {
    ...createInMemoryRoadmapRepository(
      ROADMAPS,
      {},
      { families: TEST_FAMILIES, api: true },
    ),
    ...overrides,
  }
  const calls = {
    addFamily: vi.spyOn(repository, "addFamily"),
    changeFamily: vi.spyOn(repository, "changeFamily"),
    listFamilies: vi.spyOn(repository, "listFamilies"),
    listRoadmaps: vi.spyOn(repository, "listRoadmaps"),
    getFamilyUsage: vi.fn(readUsage),
  }
  const rendered = await renderWithProviders({
    authMode: "api",
    authState: apiConnected(SESSION),
    path: "/dhcw/families",
    repository,
    listsAdminRepositoryFor: () => ({ getFamilyUsage: calls.getFamilyUsage }),
    language,
  })
  const words = WORDS[language]

  /** Opens the change to Single Record. */
  const openChange = async () => {
    const name = `${words.change} ${SINGLE_RECORD.name[language]}`
    await user.click(await main().findByRole("button", { name }))
    await expectOpeningFocus(() => dialog().getByLabelText(words.english))
  }
  const retype = async (label: string, text: string) => {
    await user.clear(dialog().getByLabelText(label))
    if (text !== "") await user.type(dialog().getByLabelText(label), text)
  }
  const save = () =>
    user.click(dialog().getByRole("button", { name: words.save }))
  /** Saves a new English name, as far as the usage read. */
  const saveNewName = async (name = "Shared Care") => {
    await openChange()
    await retype(words.english, name)
    await save()
  }
  const confirm = async () =>
    user.click(await screen.findByRole("button", { name: words.confirm }))
  const findNotice = async (role: "status" | "alert") =>
    within(await screen.findByRole("main")).findByRole(role)

  return {
    ...rendered,
    user,
    calls,
    openChange,
    retype,
    save,
    saveNewName,
    confirm,
    findNotice,
  }
}

function listed(heading: string) {
  return within(dialog().getByRole("region", { name: heading }))
    .getAllByRole("listitem")
    .map((item) => item.textContent)
}

afterEach(() => {
  onlineManager.setOnline(true)
})

describe("A family's Welsh name in API mode (STY-274 S2)", () => {
  it("is added beside its English, or left out", async () => {
    const { user, calls, retype, findNotice } = await renderPage()
    await user.click(
      await main().findByRole("button", { name: "Add a family" }),
    )
    await expectOpeningFocus(() => dialog().getByLabelText("English"))
    // The control's own language is the reader's to choose (ADR-008).
    expect(dialog().getByLabelText("Welsh (optional)")).not.toHaveAttribute(
      "lang",
    )
    await retype("English", "Dental")
    await retype("Welsh (optional)", "Deintyddol")
    await retype("Colour", "#00796b")
    await user.click(dialog().getByRole("button", { name: "Add family" }))

    expect(await findNotice("status")).toHaveTextContent("Dental added")
    expect(calls.addFamily).toHaveBeenCalledWith({
      name: { en: "Dental", cy: "Deintyddol" },
      colour: "#00796b",
    })
    expect(main().getByText("Deintyddol")).toBeInTheDocument()
  })

  it("is changed or cleared apart from the English, and says so before it is saved", async () => {
    const { calls, openChange, retype, save, confirm, findNotice } =
      await renderPage()
    await openChange()
    await retype("Welsh (optional)", "")
    await save()

    expect(await screen.findByText("changes to")).toBeInTheDocument()
    const [change] = dialog().getAllByRole("definition")
    expect(change).toHaveTextContent("Cofnod Sengl changes to None")
    await confirm()

    await findNotice("status")
    expect(calls.changeFamily).toHaveBeenCalledWith({
      family: SINGLE_RECORD,
      changes: { name: { en: "Single Record", cy: "" } },
      members: [],
    })
    expect(main().getAllByText("No Welsh name")).toHaveLength(2)
  })

  it("is held to its own rules, with focus on whichever name is wrong first", async () => {
    const { user, calls, openChange, retype, save } = await renderPage()
    await openChange()
    const english = dialog().getByLabelText("English")
    const welsh = dialog().getByLabelText("Welsh (optional)")
    await retype("Welsh (optional)", "")
    await user.click(welsh)
    await user.paste("Cof\u200bnod")
    await save()

    expect(welsh).toHaveAccessibleDescription(
      "Error: This name has a hidden character. Clear the name and type it again.",
    )
    expect(welsh).toHaveFocus()
    expect(english).not.toBeInvalid()

    await retype("English", "")
    await save()
    expect(english).toHaveAccessibleDescription("Error: Enter a name")
    expect(english).toHaveFocus()
    expect(welsh).toBeInvalid()

    await user.clear(welsh)
    await user.click(welsh)
    await user.paste("a".repeat(301))
    await save()
    expect(welsh).toHaveAccessibleDescription(
      "Error: Use 300 characters or fewer",
    )
    expect(calls.getFamilyUsage).not.toHaveBeenCalled()
  })

  it("keeps someone else's new Welsh when only the English is kept as mine (STY-248 D9)", async () => {
    const current = { en: "Single Record", cy: "Cofnod Unigol" }
    const outcomes: FamilyOutcome[] = [
      {
        status: "refused",
        conflicts: [
          {
            field: "name",
            base: SINGLE_RECORD.name,
            pending: { en: "Shared Care", cy: current.cy },
            current,
          },
        ],
      },
      { status: "saved", family: SINGLE_RECORD },
    ]
    const { user, calls, saveNewName, save, confirm, findNotice } =
      await renderPage({
        overrides: {
          changeFamily: () =>
            Promise.resolve(outcomes.shift() ?? { status: "family-not-found" }),
        },
      })
    await saveNewName()
    await confirm()
    await user.click(
      await screen.findByRole("button", { name: "Keep mine Name" }),
    )

    expect(dialog().getByLabelText("English")).toHaveValue("Shared Care")
    expect(dialog().getByLabelText("Welsh (optional)")).toHaveValue(current.cy)
    await save()
    await confirm()
    await findNotice("status")
    expect(calls.changeFamily).toHaveBeenLastCalledWith({
      family: { ...SINGLE_RECORD, name: current },
      changes: { name: { en: "Shared Care", cy: current.cy } },
      members: [],
    })
    // What uses the family is read afresh for each confirmation.
    expect(calls.getFamilyUsage).toHaveBeenCalledTimes(2)
  })
})

describe("What a family change affects in API mode (STY-274, STY-248 D7, D12)", () => {
  it.each([
    [
      "en",
      ["Published versions: 2", "Shared drafts: 3"],
      "Published roadmaps show the change on the public site after its next update.",
      "Published roadmaps",
      "In shared drafts only",
      "(no longer in its shared draft)",
      "The public site shows it after its next update.",
    ],
    [
      "cy",
      ["Fersiynau a gyhoeddwyd: 2", "Drafftiau a rennir: 3"],
      "Bydd y mapiau trywydd sydd wedi'u cyhoeddi yn dangos y newid ar y wefan gyhoeddus ar ôl ei diweddariad nesaf.",
      "Mapiau trywydd wedi'u cyhoeddi",
      "Mewn drafftiau a rennir yn unig",
      "(ddim yn ei ddrafft a rennir mwyach)",
      "Bydd y wefan gyhoeddus yn ei ddangos ar ôl ei diweddariad nesaf.",
    ],
  ] as const)(
    "names each roadmap once, sorted, by whether a published version uses it, whatever the list says, in %s",
    async (language, totals, timing, published, drafts, gone, notice) => {
      const { calls, saveNewName, confirm, findNotice } = await renderPage({
        language,
      })
      const readsBefore = calls.listRoadmaps.mock.calls.length
      await saveNewName()

      await screen.findByRole("region", { name: published })
      for (const total of totals) {
        expect(dialog().getByText(total)).toBeInTheDocument()
      }
      expect(dialog().getByText(timing)).toBeInTheDocument()
      expect(listed(published)).toEqual([
        `Bed Management ${gone}`,
        "Winter Pressures",
      ])
      expect(listed(drafts)).toEqual(["Audit", "Patient Flow"])
      expect(dialog().queryByRole("link")).not.toBeInTheDocument()
      // The page's own list named them all.
      expect(calls.listRoadmaps).toHaveBeenCalledTimes(readsBefore)

      await confirm()
      expect(await findNotice("status")).toHaveTextContent(notice)
    },
  )

  it.each([
    [
      "en",
      "No published version uses this family, so the public site won't change.",
      "Published versions",
      "Shared Care changed",
    ],
    [
      "cy",
      "Does dim fersiwn a gyhoeddwyd yn defnyddio'r teulu hwn, felly fydd y wefan gyhoeddus ddim yn newid.",
      "Fersiynau a gyhoeddwyd",
      "Cofnod Sengl wedi'i newid",
    ],
  ] as const)(
    "says the public site won't change when only shared drafts use it, in %s",
    async (language, message, publishedTotal, notice) => {
      const { saveNewName, confirm, findNotice } = await renderPage({
        language,
        readUsage: () =>
          Promise.resolve({
            draftRoadmapIds: ["uuid-of-audit"],
            publishedRoadmapIds: [],
          }),
      })
      await saveNewName()

      expect(await screen.findByText(message)).toBeInTheDocument()
      expect(
        dialog().queryByText(new RegExp(publishedTotal)),
      ).not.toBeInTheDocument()
      await confirm()
      expect((await findNotice("status")).textContent).toBe(notice)
    },
  )

  it("reads the roadmaps again, once, for those the page doesn't list, and counts any still not named, which alone make a change public", async () => {
    let added = false
    const repository = createInMemoryRoadmapRepository(ROADMAPS)
    const { calls, saveNewName, confirm, findNotice } = await renderPage({
      readUsage: () => {
        added = true
        return Promise.resolve({
          draftRoadmapIds: ["uuid-of-new", "uuid-unknown-1"],
          publishedRoadmapIds: ["uuid-unknown-2", "uuid-unknown-3"],
        })
      },
      overrides: {
        listRoadmaps: async (options) => [
          ...(await repository.listRoadmaps(options)),
          ...(added ? [roadmap("new", "New Roadmap")] : []),
        ],
      },
    })
    await main().findByRole("tablist")
    const readsBefore = calls.listRoadmaps.mock.calls.length
    await saveNewName()

    await screen.findByRole("region", { name: "Published roadmaps" })
    expect(listed("Published roadmaps")).toEqual(["+ 2 other roadmaps"])
    expect(listed("In shared drafts only")).toEqual([
      "New Roadmap",
      "+ 1 other roadmap",
    ])
    expect(calls.listRoadmaps).toHaveBeenCalledTimes(readsBefore + 1)
    await confirm()
    expect(await findNotice("status")).toHaveTextContent(
      "The public site shows it",
    )
  })

  it("saves straight away when nothing uses the family", async () => {
    const { calls, saveNewName, findNotice } = await renderPage({
      readUsage: () => Promise.resolve(UNUSED),
    })
    await saveNewName()

    expect((await findNotice("status")).textContent).toBe("Shared Care changed")
    expect(calls.changeFamily).toHaveBeenCalledOnce()
  })
})

describe("The usage read before a family change (STY-274 S3)", () => {
  /** A read held open, by which nothing uses the family, so its answer would save. */
  async function holdRead() {
    const { held, release } = holdCall<Parameters<ReadUsage>, ListEntryUsage>(
      () => Promise.resolve(UNUSED),
    )
    const page = await renderPage({ readUsage: held })
    await page.saveNewName()
    await waitFor(() => {
      expect(held).toHaveBeenCalledOnce()
    })
    const signal = held.mock.calls[0]?.[1]?.signal
    /** Lets the late answer arrive, and all it might do. */
    const answerLate = () =>
      act(async () => {
        release()
        await held.mock.results[0]?.value
      })
    return { ...page, signal, answerLate }
  }

  it.each([
    [
      "Cancel",
      (user: ReturnType<typeof userEvent.setup>) =>
        user.click(dialog().getByRole("button", { name: "Cancel" })),
    ],
    [
      "×",
      (user: ReturnType<typeof userEvent.setup>) =>
        user.click(dialog().getByRole("button", { name: "Close" })),
    ],
    [
      "Escape",
      (user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Escape}"),
    ],
  ])(
    "is given up on %s, and its late answer saves nothing",
    async (_name, close) => {
      const { user, calls, signal, answerLate } = await holdRead()
      expect(dialog().getByLabelText("English")).toHaveAttribute("readonly")
      expect(
        dialog().getByRole("button", { name: "Save changes" }),
      ).toHaveAttribute("aria-disabled", "true")

      await close(user)

      expect(signal?.aborted).toBe(true)
      await waitFor(() => {
        expect(
          main().getByRole("button", { name: "Change Single Record" }),
        ).toHaveFocus()
      })
      await answerLate()
      expect(calls.changeFamily).not.toHaveBeenCalled()
      expect(main().queryByRole("status")).not.toBeInTheDocument()
    },
  )

  it("is given up as the tab moves to another tenant", async () => {
    const { router, calls, signal, answerLate } = await holdRead()

    await act(() =>
      router.navigate({
        to: "/$tenantSlug/families",
        params: { tenantSlug: "cwm-aur" },
      }),
    )

    expect(signal?.aborted).toBe(true)
    await answerLate()
    expect(calls.changeFamily).not.toHaveBeenCalled()
  })

  it("fails at once offline, keeping what was typed, and saves nothing on reconnecting", async () => {
    const { calls, saveNewName } = await renderPage({
      readUsage: () => Promise.reject(new AppError("network")),
    })
    await main().findByRole("tablist")
    onlineManager.setOnline(false)
    await saveNewName()

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't change the family",
    )
    expect(dialog().getByLabelText("English")).toHaveValue("Shared Care")
    act(() => {
      onlineManager.setOnline(true)
    })
    expect(calls.getFamilyUsage).toHaveBeenCalledOnce()
    expect(calls.changeFamily).not.toHaveBeenCalled()
  })

  it("says in the panel when the role may no longer edit the lists", async () => {
    const { calls, saveNewName } = await renderPage({
      readUsage: () => Promise.reject(new AppError("forbidden")),
    })
    await saveNewName()

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your role doesn't let you change families. Ask an admin for access.",
    )
    expect(dialog().getByLabelText("English")).toHaveValue("Shared Care")
    expect(calls.changeFamily).not.toHaveBeenCalled()
  })

  it("reads the families again before saying the family is no longer listed", async () => {
    let gone = false
    const reread = holdCall(() => Promise.resolve([MEDICINES_AND_DIAGNOSTICS]))
    const { saveNewName, findNotice } = await renderPage({
      readUsage: () => {
        gone = true
        return Promise.reject(new AppError("not-found"))
      },
      overrides: {
        listFamilies: () =>
          gone ? reread.held() : Promise.resolve([...TEST_FAMILIES]),
      },
    })
    await saveNewName()
    await waitFor(() => {
      expect(reread.held).toHaveBeenCalled()
    })
    expect(dialog().getByLabelText("English")).toHaveValue("Shared Care")
    reread.release()

    expect(await findNotice("alert")).toHaveTextContent(
      "This family is no longer listed, so your change wasn't saved.",
    )
    expect(
      main().queryByRole("heading", { level: 3, name: "Single Record" }),
    ).not.toBeInTheDocument()
  })

  it("asks to sign in again once the session it was refused in has expired, then saves", async () => {
    const answers = [
      () => Promise.reject(new AppError("unauthenticated")),
      () => Promise.resolve(UNUSED),
    ]
    const { authClient, calls, saveNewName, save, findNotice } =
      await renderPage({
        readUsage: () => answers.shift()?.() ?? Promise.resolve(UNUSED),
      })
    await saveNewName()

    await screen.findByRole("alert")
    expect(authClient.getSnapshot().status).toBe("expired")
    expect(calls.changeFamily).not.toHaveBeenCalled()
    await save()
    await findReconnectDialog()
    // Signed in again, in the tab the dialog's link opens.
    act(() => {
      authClient.setState(apiConnected(SESSION))
    })

    expect(await findNotice("status")).toHaveTextContent("Shared Care changed")
  })

  it("lets the change be saved again when the session ends under it", async () => {
    const { authClient, calls, answerLate } = await holdRead()

    act(() => {
      authClient.setState({ status: "expired", session: SESSION })
    })

    await screen.findByRole("alert")
    expect(
      dialog().getByRole("button", { name: "Save changes" }),
    ).toHaveAttribute("aria-disabled", "false")
    await answerLate()
    expect(calls.changeFamily).not.toHaveBeenCalled()
  })
})
