import { act, screen, waitFor, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { ApiSession } from "@/domain/auth/api-session"
import { apiConnected } from "@/domain/auth/testing/test-api-session"
import type { Category } from "@/domain/roadmap/category"
import type { Organisation } from "@/domain/roadmap/organisation"
import type {
  ListEntryUsage,
  TenantListsAdminRepository,
} from "@/domain/roadmap/tenant-lists-admin-repository"
import {
  RETIRED_CATEGORY,
  TESTS_SCANS_AND_RESULTS,
} from "@/domain/roadmap/testing/test-lists"
import { RETIRED_ORGANISATION } from "@/domain/roadmap/testing/test-organisations"
import { findReconnectDialog } from "@/features/auth/testing/reconnect-dialog"
import { AppError } from "@/lib/errors"
import { TABLET_WIDTH } from "@/lib/use-media-query"
import { matchMediaQueries } from "@/test/media-query"

import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { expectOpeningFocus } from "../testing/opening-focus"
import {
  ADMIN,
  findNotice,
  ITEMS,
  main,
  PHW,
  PRODUCT_LEAD,
  renderSharedLists,
  ROADMAPS,
  rows,
  SWANSEA,
  VIEWER,
} from "../testing/shared-lists-page"
import { expectWriteHold } from "../testing/write-hold"

// Retiring and reinstating an entry of the shared lists page's Categories and Organisations
// tabs (STY-247), which share all but their words. What a write's hook does is tested
// beside it.

const URGENT_CARE: Category = {
  id: "urgent",
  name: { en: "Urgent Care", cy: "" },
  retiredAt: null,
}

/** Each tab, with an entry in use, one nothing uses and one retired, and its words. */
const LISTS = {
  Categories: {
    one: "category",
    used: TESTS_SCANS_AND_RESULTS.name.en,
    unused: URGENT_CARE.name.en,
    retired: RETIRED_CATEGORY.name.en,
    readUsage: "getCategoryUsage",
    retire: "retireCategory",
    reinstate: "reinstateCategory",
    unusedText: "No roadmaps use this category.",
  },
  Organisations: {
    one: "organisation",
    used: PHW.name.en,
    unused: SWANSEA.name.en,
    retired: RETIRED_ORGANISATION.name.en,
    readUsage: "getOrganisationUsage",
    retire: "retireOrganisation",
    reinstate: "reinstateOrganisation",
    unusedText: "No items use this organisation.",
  },
} as const
type Tab = keyof typeof LISTS
const TABS = ["Categories", "Organisations"] as const

/** Who sees each tab read-only: neither role may edit the lists, so one is enough for each. */
const READERS = {
  Categories: { role: "Product Lead", session: PRODUCT_LEAD },
  Organisations: { role: "Viewer", session: VIEWER },
}

const UNUSED: ListEntryUsage = { draftRoadmapIds: [], publishedRoadmapIds: [] }

function dialog(name: string) {
  return within(screen.getByRole("alertdialog", { name }))
}

function button(name: string) {
  return main().getByRole("button", { name })
}

/** The `Active (N) | Retired (N)` choices, or `null` without it. */
function filter() {
  const group = main().queryByRole("group", { name: "Show active or retired" })
  return (
    group &&
    within(group)
      .getAllByRole("button")
      .map(
        (each) =>
          `${each.textContent}${
            each.getAttribute("aria-pressed") === "true" ? "*" : ""
          }`,
      )
  )
}

function heading(tab: Tab) {
  return main().getByRole("heading", { level: 2, name: tab })
}

interface PageOptions {
  session?: ApiSession
  language?: "en" | "cy"
  /** In place of the in-memory repository's, whose lists they share. */
  admin?: Partial<TenantListsAdminRepository>
  categories?: Category[]
  organisations?: Organisation[]
}

/** A tab in API mode, as a table, by default for an Admin, with one entry retired. */
async function renderTab(
  tab: Tab,
  {
    session,
    language,
    admin = {},
    categories = [URGENT_CARE, TESTS_SCANS_AND_RESULTS, RETIRED_CATEGORY],
    organisations = [SWANSEA, PHW, RETIRED_ORGANISATION],
  }: PageOptions = {},
) {
  matchMediaQueries(TABLET_WIDTH)
  const repository = createInMemoryRoadmapRepository(ROADMAPS, ITEMS, {
    categories,
    organisations,
  })
  const listsAdmin = { ...repository.listsAdmin, ...admin }
  const list = LISTS[tab]
  const calls = {
    readUsage: vi.spyOn(listsAdmin, list.readUsage),
    retire: vi.spyOn(listsAdmin, list.retire),
    reinstate: vi.spyOn(listsAdmin, list.reinstate),
  }
  const rendered = await renderSharedLists(tab, {
    repository,
    listsAdmin,
    session,
    language,
  })
  const { user, queryClient } = rendered

  /** Opens the dialog for an entry, by its button. */
  const ask = async (action: "Retire" | "Reinstate", name: string) => {
    await user.click(button(`${action} ${name}`))
    const title = `${action} ${name}?`
    await expectOpeningFocus(() =>
      dialog(title).getByRole("button", { name: "Cancel" }),
    )
    return dialog(title)
  }
  const confirm = async (action: "Retire" | "Reinstate") => {
    const name = `${action} ${list.one}`
    await waitFor(() => {
      expect(screen.getByRole("button", { name })).toBeEnabled()
    })
    await user.click(screen.getByRole("button", { name }))
  }
  const showRetired = () => user.click(button("Retired (1)"))
  /** Another admin's change, as the page next reads the lists. */
  const reread = () => act(() => queryClient.invalidateQueries())
  return {
    ...rendered,
    repository,
    calls,
    ask,
    confirm,
    showRetired,
    reread,
  }
}

describe.each(TABS)("Retiring an entry of %s (STY-247 S1)", (tab) => {
  const { used, retired } = LISTS[tab]

  it("says what uses it, read once, then moves it to the Retired view, with focus on a notice saying so", async () => {
    const { calls, ask, confirm, user } = await renderTab(tab)
    const asked = await ask("Retire", used)

    const totals = await asked.findByText(/^Published versions: /)
    expect(totals.closest("[role=status]")).toHaveTextContent(
      tab === "Categories"
        ? "Published versions: 1Shared drafts: 2"
        : "Published versions: 2 items on 1 roadmapShared drafts: 3 items on 2 roadmaps",
    )
    const named = (name: RegExp) =>
      asked.getByRole("region", { name }).textContent
    expect(named(/^Published roadmaps/)).toMatch(/Winter Pressures/)
    expect(named(/^In shared drafts only/)).toMatch(/Audit/)
    expect(
      asked.getByText(
        "This doesn't count private edits that haven't been saved to a shared draft.",
      ),
    ).toBeInTheDocument()
    expect(calls.retire).not.toHaveBeenCalled()

    await confirm("Retire")
    const notice = await findNotice("status")
    expect(notice).toHaveTextContent(
      `${used} retired. You can find it under Retired.`,
    )
    await waitFor(() => {
      expect(notice).toHaveFocus()
    })
    expect(calls.retire).toHaveBeenCalledOnce()
    expect(calls.readUsage).toHaveBeenCalledOnce()
    expect(filter()).toEqual(["Active (1)*", "Retired (2)"])
    expect(main().queryByRole("button", { name: `Retire ${used}` })).toBeNull()

    // Its button has gone from this view, so the heading takes focus.
    await user.click(
      within(notice).getByRole("button", { name: "Dismiss message" }),
    )
    expect(heading(tab)).toHaveFocus()
  })

  it(`isn't offered to a ${READERS[tab].role}, who may still see what is retired`, async () => {
    const { showRetired } = await renderTab(tab, {
      session: READERS[tab].session,
    })
    const columns = tab === "Categories" ? 1 : 3
    expect(rows().every((cells) => cells.length === columns)).toBe(true)
    expect(
      main().getByText(
        `Only admins can add, change or retire ${tab.toLowerCase()}.`,
      ),
    ).toBeInTheDocument()

    await showRetired()
    expect(rows()[1]?.[0]).toContain(retired)
    expect(rows()[1]).toHaveLength(columns)
    expect(
      main().queryByRole("button", { name: /^(Reinstate|Retire) / }),
    ).toBeNull()
  })
})

describe.each(TABS)("Reinstating an entry of %s (STY-247 S2)", (tab) => {
  const { retired } = LISTS[tab]

  it("moves the last back to the active ones, reading no usage, and the view with it", async () => {
    const { calls, ask, confirm, showRetired } = await renderTab(tab)
    await showRetired()
    expect(filter()).toEqual(["Active (2)", "Retired (1)*"])
    expect(rows()).toHaveLength(2)
    expect(rows()[1]?.[0]).toMatch(/Retired 1 December 2026$/)
    expect(rows()[1]?.at(-1)).toBe(`Reinstate ${retired}`)
    expect(main().getByText(/^Retired .* stay on the/)).toBeInTheDocument()

    await ask("Reinstate", retired)
    await confirm("Reinstate")
    const notice = await findNotice("status")
    expect(notice).toHaveTextContent(
      `${retired} reinstated. It can be chosen again.`,
    )
    await waitFor(() => {
      expect(notice).toHaveFocus()
    })
    expect(calls.reinstate).toHaveBeenCalledOnce()
    expect(calls.readUsage).not.toHaveBeenCalled()
    expect(filter()).toBeNull()
    expect(rows()).toHaveLength(4)
  })
})

// The rest is the same whichever the list.
describe("The dialogs that retire and reinstate (STY-247 D11)", () => {
  const { used, unused, unusedText, retired } = LISTS.Categories

  it("asks even when nothing uses it, and writes nothing on Cancel, with focus back on its button", async () => {
    const { calls, ask, user } = await renderTab("Categories")
    const asked = await ask("Retire", unused)

    expect(await asked.findByText(unusedText)).toBeInTheDocument()
    await user.click(asked.getByRole("button", { name: "Cancel" }))
    await waitFor(() => {
      expect(button(`Retire ${unused}`)).toHaveFocus()
    })
    expect(calls.retire).not.toHaveBeenCalled()
  })

  it("can't be confirmed until what uses it is known, and can be asked again when that fails", async () => {
    const { held, release } = holdCall(() =>
      Promise.reject<ListEntryUsage>(new AppError("network")),
    )
    const { calls, ask, confirm, user } = await renderTab("Categories", {
      admin: { getCategoryUsage: held },
    })
    const asked = await ask("Retire", unused)
    const retire = asked.getByRole("button", { name: "Retire category" })
    expect(asked.getByText("Checking what uses it…")).toBeInTheDocument()
    expect(retire).toHaveAttribute("aria-disabled", "true")
    await user.click(retire)

    release()
    const failure = await asked.findByRole("alert")
    expect(failure).toHaveTextContent(
      `Couldn't check what uses this categoryCouldn't connect. Check your internet connection and try again.`,
    )
    expect(retire).toHaveAttribute("aria-disabled", "true")
    expect(calls.retire).not.toHaveBeenCalled()

    calls.readUsage.mockResolvedValue(UNUSED)
    await user.click(within(failure).getByRole("button", { name: "Retry" }))
    expect(asked.getByRole("button", { name: "Cancel" })).toHaveFocus()
    expect(await asked.findByText(unusedText)).toBeInTheDocument()
    await confirm("Retire")
    expect(await findNotice("status")).toHaveTextContent(`${unused} retired.`)
  })

  it("closes, saying it is no longer listed, once the list read again has it no more", async () => {
    const { calls, repository, user } = await renderTab("Categories")
    calls.readUsage.mockImplementation(() => {
      vi.spyOn(repository, "listCategories").mockResolvedValue([])
      return Promise.reject(new AppError("not-found"))
    })
    await user.click(button(`Retire ${used}`))

    expect(await findNotice("alert")).toHaveTextContent(
      `This category is no longer listed, so your change wasn't saved.`,
    )
  })

  it("stays, with Retry, when what uses it isn't found though it is still listed", async () => {
    const { ask } = await renderTab("Categories", {
      admin: {
        getCategoryUsage: () => Promise.reject(new AppError("not-found")),
      },
    })
    const asked = await ask("Retire", used)

    expect(
      within(await asked.findByRole("alert")).getByRole("button", {
        name: "Retry",
      }),
    ).toBeInTheDocument()
  })

  it("keeps the dialog, saying why, when the write fails, and can be confirmed again", async () => {
    const { calls, ask, confirm, showRetired, user } =
      await renderTab("Categories")
    calls.reinstate.mockRejectedValueOnce(new AppError("forbidden"))
    await showRetired()
    const asked = await ask("Reinstate", retired)
    await confirm("Reinstate")

    const failure = await asked.findByRole("alert")
    expect(failure).toHaveTextContent(
      `Couldn't reinstate the categoryYour role doesn't let you change categories. Ask an admin for access.`,
    )
    expect(failure).toHaveFocus()
    await user.click(
      within(failure).getByRole("button", { name: "Dismiss message" }),
    )
    expect(asked.getByRole("button", { name: "Cancel" })).toHaveFocus()

    await confirm("Reinstate")
    await findNotice("status")
    expect(calls.reinstate).toHaveBeenCalledTimes(2)
  })

  it("doesn't fall back on what an earlier opening read when the session ends under the read", async () => {
    const { authClient, calls, ask, user } = await renderTab("Categories")
    const first = await ask("Retire", unused)
    await first.findByText(unusedText)
    await user.click(first.getByRole("button", { name: "Cancel" }))
    await waitFor(() => {
      expect(button(`Retire ${unused}`)).toHaveFocus()
    })
    const { held } = holdCall(() => Promise.resolve(UNUSED))
    calls.readUsage.mockImplementation(held)
    const asked = await ask("Retire", unused)
    act(() => {
      authClient.reportUnauthenticated()
    })

    expect(await asked.findByRole("alert")).toHaveTextContent(
      "Your session has expired.",
    )
    expect(asked.queryByText(unusedText)).toBeNull()
    expect(
      asked.getByRole("button", { name: "Retire category" }),
    ).toHaveAttribute("aria-disabled", "true")
  })

  it("marks each roadmap its shared draft no longer has, when signing in again reads a different answer", async () => {
    const { authClient, calls, ask } = await renderTab("Categories")
    const published = (...publishedRoadmapIds: string[]) => ({
      draftRoadmapIds: [],
      publishedRoadmapIds,
    })
    calls.readUsage
      .mockResolvedValueOnce(published("uuid-of-audit"))
      .mockResolvedValueOnce(published("uuid-of-winter", "uuid-of-audit"))
    const asked = await ask("Retire", used)
    const marked = /\(no longer in its shared draft\)/
    expect(await asked.findAllByText(marked)).toHaveLength(1)
    act(() => {
      authClient.reportUnauthenticated()
    })
    act(() => {
      authClient.setState(apiConnected(ADMIN))
    })

    await waitFor(() => {
      expect(asked.getAllByRole("listitem")).toHaveLength(2)
    })
    expect(asked.getAllByText(marked)).toHaveLength(2)
  })
})

describe("The Active and Retired views (STY-247 D10)", () => {
  const { used, unused, retired } = LISTS.Categories

  it("stay on the active one, empty, once the last is retired", async () => {
    const { ask, confirm } = await renderTab("Categories", {
      categories: [URGENT_CARE],
    })
    expect(filter()).toBeNull()
    await ask("Retire", unused)
    await confirm("Retire")

    await findNotice("status")
    expect(filter()).toEqual(["Active (0)*", "Retired (1)"])
    expect(main().getByText(`No categories are listed.`)).toBeInTheDocument()
  })

  it("stay on the retired one while others are there", async () => {
    const { repository, ask, confirm, reread, user } =
      await renderTab("Categories")
    repository.retire(TESTS_SCANS_AND_RESULTS.id)
    await reread()
    await user.click(await main().findByRole("button", { name: "Retired (2)" }))
    await ask("Reinstate", retired)
    await confirm("Reinstate")

    await findNotice("status")
    expect(filter()).toEqual(["Active (2)", "Retired (1)*"])
    expect(button(`Reinstate ${used}`)).toBeInTheDocument()
  })

  it("stay on the active one when an entry is retired after the last was reinstated", async () => {
    const { ask, confirm, showRetired } = await renderTab("Categories")
    await showRetired()
    await ask("Reinstate", retired)
    await confirm("Reinstate")
    await findNotice("status")
    expect(filter()).toBeNull()

    await ask("Retire", unused)
    await confirm("Retire")
    await waitFor(() => {
      expect(filter()).toEqual(["Active (2)*", "Retired (1)"])
    })
  })

  it("go back to the active one, with focus on the heading, when another admin reinstates the last", async () => {
    const { repository, showRetired, reread } = await renderTab("Organisations")
    await showRetired()
    expect(button("Retired (1)")).toHaveFocus()

    await repository.listsAdmin.reinstateOrganisation(RETIRED_ORGANISATION.id)
    await reread()

    await waitFor(() => {
      expect(filter()).toBeNull()
    })
    expect(heading("Organisations")).toHaveFocus()
    expect(rows()).toHaveLength(4)
  })

  it("show the active one once an entry is added from the retired", async () => {
    const { showRetired, user } = await renderTab("Categories")
    await showRetired()
    await user.click(button("Add a category"))
    await expectOpeningFocus(() => screen.getByLabelText("English"))
    await user.keyboard("Dental{Enter}")

    await findNotice("status")
    expect(filter()).toEqual(["Active (3)*", "Retired (1)"])
  })

  it("are worded in Welsh too", async () => {
    const { user } = await renderTab("Categories", { language: "cy" })
    await user.click(button("Wedi'u hymddeol (1)"))

    expect(rows()[1]?.[0]).toMatch(/Wedi'i ymddeol ar 1 Rhagfyr 2026$/)
    expect(button("Adfer Gofal Sylfaenol Blaenorol")).toBeInTheDocument()
  })
})

describe("Retiring as the session, role or tenant changes (STY-247 S4)", () => {
  const { used, unused } = LISTS.Categories

  it("asks to sign in again before it opens, then reads what uses the entry", async () => {
    const { authClient, calls, user } = await renderTab("Categories")
    act(() => {
      authClient.reportUnauthenticated()
    })
    await user.click(button(`Retire ${unused}`))
    await findReconnectDialog()
    expect(calls.readUsage).not.toHaveBeenCalled()
    act(() => {
      authClient.setState(apiConnected(ADMIN))
    })

    expect(
      await screen.findByText(LISTS.Categories.unusedText),
    ).toBeInTheDocument()
    expect(calls.readUsage).toHaveBeenCalledOnce()
  })

  it("asks to sign in again before it is confirmed, then retires it", async () => {
    const { authClient, calls, ask, confirm } = await renderTab("Categories")
    const asked = await ask("Retire", unused)
    await asked.findByText(LISTS.Categories.unusedText)
    act(() => {
      authClient.reportUnauthenticated()
    })
    await confirm("Retire")
    await findReconnectDialog()
    expect(calls.retire).not.toHaveBeenCalled()
    act(() => {
      authClient.setState(apiConnected(ADMIN))
    })

    expect(await findNotice("status")).toHaveTextContent(`${unused} retired.`)
    expect(calls.retire).toHaveBeenCalledOnce()
  })

  it("says the session has ended under the read, and Retry signs in and reads again", async () => {
    const { authClient, calls, ask, user } = await renderTab("Categories")
    calls.readUsage.mockRejectedValueOnce(new AppError("unauthenticated"))
    const asked = await ask("Retire", unused)

    const failure = await asked.findByRole("alert")
    expect(failure).toHaveTextContent("Your session has expired.")
    await user.click(within(failure).getByRole("button", { name: "Retry" }))
    await findReconnectDialog()
    act(() => {
      authClient.setState(apiConnected(ADMIN))
    })

    expect(
      await screen.findByText(LISTS.Categories.unusedText),
    ).toBeInTheDocument()
    expect(calls.readUsage).toHaveBeenCalledTimes(2)
  })

  it("stays once the role may no longer edit the lists, says so when refused, and leaves focus on the heading", async () => {
    const { authClient, calls, ask, confirm, user } =
      await renderTab("Categories")
    calls.retire.mockRejectedValue(new AppError("forbidden"))
    const asked = await ask("Retire", used)
    act(() => {
      authClient.setState(apiConnected(VIEWER))
    })
    await confirm("Retire")
    expect(await asked.findByRole("alert")).toHaveTextContent(
      "Couldn't retire the categoryYour role doesn't let you change categories. Ask an admin for access.",
    )

    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(heading("Categories")).toHaveFocus()
    })
  })

  it("stays open while it is written, then holds the app when the answer is lost", async () => {
    const { held, release } = holdCall(() =>
      Promise.resolve({ status: "unconfirmed" as const }),
    )
    const { ask, confirm, user } = await renderTab("Categories", {
      admin: { retireCategory: held },
    })
    const asked = await ask("Retire", used)
    await confirm("Retire")
    await user.keyboard("{Escape}")
    expect(asked.getByRole("button", { name: "Cancel" })).toBeDisabled()

    release()
    await expectWriteHold("The category may have been saved")
  })
})
