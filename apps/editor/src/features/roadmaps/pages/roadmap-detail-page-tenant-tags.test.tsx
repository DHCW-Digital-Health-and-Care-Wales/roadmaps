import {
  act,
  type BoundFunctions,
  type queries,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { RoadmapItem, RoadmapTag } from "@/domain/roadmap/roadmap-item"
import type { RoadmapRepository } from "@/domain/roadmap/roadmap-repository"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import type { Language } from "@/i18n"
import { AppError } from "@/lib/errors"
import { connected } from "@/test/connected-state"
import { type Deferred, deferred } from "@/test/deferred"
import { renderWithProviders } from "@/test/render-with-providers"

import {
  createControlledScratchRepository,
  saved,
  SCRATCH_TEST_TIME_1,
  SCRATCH_TEST_VERSION_1,
  written,
} from "../editing/testing/controlled-scratch-repository"
import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { confirmItemEdit, openEditItemDialog } from "../testing/item-dialog"
import { confirmRemoval } from "../testing/removal-dialog"
import { main, refreshRoadmap } from "../testing/roadmap-page"

type User = ReturnType<typeof userEvent.setup>
type Within = BoundFunctions<typeof queries>

const TAGS = roadmapKeysFor("dhcw").tags()
const ELSEWHERE = "Used elsewhere in this roadmap"
const OTHERS = "Other tags in use"

const tagsOf = (...names: string[]): RoadmapTag[] =>
  names.map((en) => ({ id: `id of ${en}`, en, cy: "" }))

const ROADMAP = createTestRoadmap("producta", "NHS Wales App", {
  itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
  canEdit: true,
  canPublish: true,
})
const itemWith = (title: string, id: string, ...tags: string[]) =>
  createTestRoadmapItem(title, { id, placement: "now", tags: tagsOf(...tags) })
/** An item to edit, and one beside it whose tags the roadmap offers. */
const ITEMS: RoadmapItem[] = [
  itemWith(
    "Book appointments",
    "0190f1c2-0000-7000-8000-0000000000a1",
    "Patients",
  ),
  itemWith(
    "Reminders",
    "0190f1c2-0000-7000-8000-0000000000a2",
    "Appointments",
    "Clinic staff",
  ),
]

interface PageOptions {
  tags?: RoadmapTag[]
  items?: RoadmapItem[]
  canEdit?: boolean
  language?: Language
  /** In place of reading `tags`. */
  listTags?: RoadmapRepository["listTags"]
}

/** The roadmap's page in API mode, with no private edits. */
async function renderPage({
  tags = tagsOf("Patients", "Waiting lists", "Appointments", "Carers"),
  items = ITEMS,
  canEdit = true,
  language = "en",
  listTags,
}: PageOptions = {}) {
  const user = userEvent.setup()
  const scratch = createControlledScratchRepository()
  const roadmap = { ...ROADMAP, canEdit, canPublish: canEdit }
  const repository = createInMemoryRoadmapRepository(
    [roadmap],
    { [roadmap.id]: items },
    { tags },
  )
  const reads = vi.spyOn(repository, "listTags")
  if (listTags) reads.mockImplementation(listTags)
  const rendered = await renderWithProviders({
    path: "/dhcw/roadmaps/producta",
    authMode: "api",
    authState: apiConnected(createTestApiSession()),
    repository,
    scratchRepositoryFor: () => scratch.repository,
    language,
  })
  await main().findByRole("heading", { level: 3, name: "Book appointments" })
  if (canEdit) {
    await waitFor(() => {
      expect(scratch.reads).toHaveLength(1)
    })
    await act(async () => {
      scratch.reads[0]?.control.resolve({ status: "absent" })
      await Promise.resolve()
    })
  }
  return { ...rendered, user, scratch, roadmap, repository, reads }
}

/** Opens the item dialog and its Tags field: the dialog, and the field's group. */
async function openTags(user: User, title = "Book appointments") {
  const form = await openEditItemDialog(user, title)
  await user.click(form.getByRole("button", { name: /^(Change|Add) tags$/ }))
  return { form, field: within(form.getByRole("group", { name: "Tags" })) }
}

/** The names of the buttons offered under `heading`, or `null` with no such group. */
function offeredUnder(field: Within, heading: string) {
  const list = field.queryByRole("list", { name: heading })
  return (
    list &&
    within(list)
      .getAllByRole("button")
      .map((button) => button.getAttribute("aria-label"))
  )
}

const addField = (field: Within) =>
  field.getByRole("textbox", { name: "Add a tag" })

/** Each read of the tags, held until the test settles it. */
function heldReads() {
  const held: Deferred<RoadmapTag[] | null>[] = []
  const listTags = () => {
    const read = deferred<RoadmapTag[] | null>()
    held.push(read)
    return read.promise
  }
  return { held, listTags }
}

/** Edits the first item's phase, syncs it and saves it to the shared draft as `outcome`. */
async function saveAnEdit(
  { user, scratch }: Awaited<ReturnType<typeof renderPage>>,
  outcome: Parameters<
    (typeof scratch)["draftSaves"][number]["control"]["resolve"]
  >[0],
) {
  const form = await openEditItemDialog(user, "Book appointments")
  await user.type(form.getByRole("textbox", { name: "Phase" }), "Beta")
  await confirmItemEdit(user)
  await waitFor(() => {
    expect(scratch.writes).toHaveLength(1)
  })
  await act(async () => {
    scratch.writes[0]?.control.resolve(
      written(SCRATCH_TEST_VERSION_1, SCRATCH_TEST_TIME_1),
    )
    await Promise.resolve()
  })
  await user.click(
    await main().findByRole("button", { name: "Save to shared draft" }),
  )
  await user.click(
    within(
      await screen.findByRole("dialog", { name: "Save to shared draft?" }),
    ).getByRole("button", { name: "Save to shared draft" }),
  )
  await waitFor(() => {
    expect(scratch.draftSaves).toHaveLength(1)
  })
  await act(async () => {
    scratch.draftSaves[0]?.control.resolve(outcome)
    await Promise.resolve()
  })
}

describe("Suggesting the organisation's tags in API mode (STY-253 S1)", () => {
  it("offers the roadmap's tags, then the organisation's others, adding one as it is spelt", async () => {
    const { user } = await renderPage()
    const { field } = await openTags(user)

    expect(offeredUnder(field, ELSEWHERE)).toEqual([
      "Add Appointments, on 1 other item",
      "Add Clinic staff, on 1 other item",
    ])
    await waitFor(() => {
      expect(offeredUnder(field, OTHERS)).toEqual([
        "Add Waiting lists",
        "Add Carers",
      ])
    })

    await user.type(addField(field), "waiting LISTS{Enter}")
    expect(field.getByRole("status")).toHaveTextContent(
      "Added as “Waiting lists”, the spelling already in use.",
    )
    expect(offeredUnder(field, OTHERS)).toEqual(["Add Carers"])
    expect(
      field.getByRole("button", { name: "Rename Waiting lists" }),
    ).toBeVisible()
  })

  it("says that new capitals alone keep the spelling in use (D6)", async () => {
    const { user } = await renderPage()
    const { field } = await openTags(user)
    await field.findByRole("list", { name: OTHERS })

    await user.click(field.getByRole("button", { name: "Rename Patients" }))
    const name = field.getByRole("textbox", { name: "Rename Patients" })
    await user.clear(name)
    await user.type(name, "PATIENTS{Enter}")

    expect(field.getByRole("status")).toHaveTextContent(
      "Set to “Patients”, the spelling already in use.",
    )
  })

  it("shows ten others and how many more there are (D4)", async () => {
    const { user } = await renderPage({
      tags: tagsOf(
        ...Array.from({ length: 12 }, (_, at) => `Shared ${String(at)}`),
      ),
    })
    const { field } = await openTags(user)

    expect(
      await field.findByText("2 more. Type to narrow the list."),
    ).toBeVisible()
    expect(offeredUnder(field, OTHERS)).toHaveLength(10)
    await user.type(addField(field), "shared 1")
    expect(offeredUnder(field, OTHERS)).toEqual([
      "Add Shared 1",
      "Add Shared 10",
      "Add Shared 11",
    ])
    expect(field.queryByText(/more\. Type/)).toBeNull()
  })

  it("offers nothing, and says nothing, where no tag is in use", async () => {
    const { user, reads } = await renderPage({
      tags: [],
      items: [itemWith("Book appointments", "0190f1c2-0000-7000-8000-0a1")],
    })
    const { field } = await openTags(user)
    await waitFor(() => {
      expect(reads).toHaveBeenCalledOnce()
    })
    await user.type(addField(field), "zzz")

    expect(field.queryByText(ELSEWHERE)).toBeNull()
    expect(field.queryByText(OTHERS)).toBeNull()
    expect(field.queryByText(/No other tag matches/)).toBeNull()
  })

  it("offers the roadmap's tags while the others are read, and says none matches only then (D4)", async () => {
    const { held, listTags } = heldReads()
    const { user } = await renderPage({ listTags })
    const { field } = await openTags(user)

    expect(offeredUnder(field, ELSEWHERE)).toHaveLength(2)
    await user.type(addField(field), "zzz")
    expect(offeredUnder(field, ELSEWHERE)).toBeNull()
    expect(field.queryByText(/No other tag matches/)).toBeNull()

    act(() => {
      held[0]?.resolve(tagsOf("Carers"))
    })
    expect(await field.findByText("No other tag matches “zzz”.")).toBeVisible()
  })

  it("offers the roadmap's tags alone, saying nothing of it, when the others can't be read", async () => {
    const { user, queryClient } = await renderPage({
      listTags: () => Promise.reject(new AppError("invalid-response")),
    })
    const { form, field } = await openTags(user)
    await waitFor(() => {
      expect(queryClient.getQueryState(TAGS)?.status).toBe("error")
    })

    expect(offeredUnder(field, ELSEWHERE)).toHaveLength(2)
    expect(offeredUnder(field, OTHERS)).toBeNull()
    expect(screen.queryByRole("alert")).toBeNull()
    await user.type(addField(field), "Carers{Enter}")
    await user.click(form.getByRole("button", { name: "Done" }))
    await waitFor(() => {
      expect(main().getByText("1 private edit")).toBeVisible()
    })
  })

  it("moves focus to the next offer across both groups, but back to Add a tag from narrowed ones (D6)", async () => {
    const { user } = await renderPage()
    const { field } = await openTags(user)
    await field.findByRole("list", { name: OTHERS })

    await user.click(
      field.getByRole("button", { name: "Add Clinic staff, on 1 other item" }),
    )
    expect(
      field.getByRole("button", { name: "Add Waiting lists" }),
    ).toHaveFocus()

    await user.type(addField(field), "car")
    await user.click(field.getByRole("button", { name: "Add Carers" }))
    expect(addField(field)).toHaveFocus()
    expect(addField(field)).toHaveValue("")
  })

  it("is Welsh on the Welsh interface, marking the tags alone as English (S2)", async () => {
    const { user } = await renderPage({
      language: "cy",
      tags: tagsOf(
        ...Array.from({ length: 11 }, (_, at) => `Shared ${String(at)}`),
      ),
    })
    const form = await openEditItemDialog(user, "Book appointments", "cy")
    await user.click(form.getByRole("button", { name: "Newid tagiau" }))

    const list = await form.findByRole("list", {
      name: "Tagiau eraill sy'n cael eu defnyddio",
    })
    const offer = within(list).getByRole("button", {
      name: "Ychwanegu Shared 0",
    })
    expect(offer).not.toHaveAttribute("lang")
    expect(within(offer).getByText("Shared 0")).toHaveAttribute("lang", "en")
    expect(
      form.getByText("1 arall. Teipiwch i gyfyngu'r rhestr."),
    ).toBeVisible()
  })
})

describe("A removed item's tags (STY-253 D6)", () => {
  it("are not the roadmap's in API mode", async () => {
    const { user } = await renderPage({ tags: tagsOf("Clinic staff") })
    await confirmRemoval(user, "Reminders")
    const { field } = await openTags(user)

    await waitFor(() => {
      expect(offeredUnder(field, OTHERS)).toEqual(["Add Clinic staff"])
    })
    expect(offeredUnder(field, ELSEWHERE)).toBeNull()
  })

  it("are still offered in Google Sheets mode, as before (S2)", async () => {
    const user = userEvent.setup()
    await renderWithProviders({
      path: "/roadmaps/producta",
      authState: connected,
      repository: createInMemoryRoadmapRepository([ROADMAP], {
        producta: ITEMS,
      }),
    })
    await main().findByRole("heading", { level: 3, name: "Reminders" })
    await confirmRemoval(user, "Reminders")
    const { field } = await openTags(user)

    expect(offeredUnder(field, ELSEWHERE)).toEqual([
      "Add Appointments, on 1 other item",
      "Add Clinic staff, on 1 other item",
    ])
  })
})

describe("When the organisation's tags are read (STY-253 D6)", () => {
  it("reads them once a dialog opens, and not again while they are fresh", async () => {
    const { user, reads } = await renderPage()
    expect(reads).not.toHaveBeenCalled()

    const { form } = await openTags(user)
    expect(reads).toHaveBeenCalledOnce()
    await user.click(form.getByRole("button", { name: "Cancel" }))
    await openTags(user, "Reminders")

    expect(reads).toHaveBeenCalledOnce()
  })

  it("never reads them for a member who may not edit the roadmap", async () => {
    const { reads } = await renderPage({ canEdit: false })

    expect(main().queryByRole("button", { name: /^Edit / })).toBeNull()
    expect(reads).not.toHaveBeenCalled()
  })

  it("reads them again after a Save, dropping a read that began before it", async () => {
    const { held, listTags } = heldReads()
    const page = await renderPage({ listTags })

    // The dialog that starts the read closes, and the Save commits, before it answers.
    await saveAnEdit(page, saved(page.roadmap))
    await main().findByText("Saved to shared draft")
    expect(held).toHaveLength(1)
    await act(async () => {
      held[0]?.resolve(tagsOf("Before the save"))
      await Promise.resolve()
    })
    expect(page.queryClient.getQueryData(TAGS)).toBeUndefined()

    const { field } = await openTags(page.user)
    expect(held).toHaveLength(2)
    act(() => {
      held[1]?.resolve(tagsOf("Since the save"))
    })
    await waitFor(() => {
      expect(offeredUnder(field, OTHERS)).toEqual(["Add Since the save"])
    })
  })

  it("reads them again after a Refresh", async () => {
    const { user, reads, scratch } = await renderPage()
    const { form } = await openTags(user)
    await user.click(form.getByRole("button", { name: "Cancel" }))

    await refreshRoadmap(user)
    await waitFor(() => {
      expect(scratch.reads).toHaveLength(2)
    })
    await act(async () => {
      scratch.reads[1]?.control.resolve({ status: "absent" })
      await Promise.resolve()
    })
    expect(reads).toHaveBeenCalledOnce()
    await openTags(user)

    expect(reads).toHaveBeenCalledTimes(2)
  })

  it("reads them again once an unconfirmed Save is found to have landed", async () => {
    const page = await renderPage()
    const { queryClient, heldState, scratch } = page
    await saveAnEdit(page, { status: "unconfirmed" })
    await waitFor(() => {
      expect(heldState.writeHold.getSnapshot()).not.toBeNull()
    })
    // As read since the Save's own answer, before what became of it is known.
    act(() => {
      queryClient.setQueryData(TAGS, tagsOf("Carers"))
      heldState.writeHold.release(
        heldState.writeHold.getSnapshot()?.writes ?? 0,
      )
    })
    await waitFor(() => {
      expect(scratch.reads).toHaveLength(2)
    })
    expect(queryClient.getQueryState(TAGS)?.isInvalidated).toBe(false)

    act(() => {
      scratch.reads[1]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(queryClient.getQueryState(TAGS)?.isInvalidated).toBe(true)
    })
  })

  it("keeps each organisation's tags to itself, and none past a sign-out (S2)", async () => {
    const user = userEvent.setup()
    const session = createTestApiSession()
    const [dhcw] = session.memberships
    if (!dhcw) throw new Error("The session needs a membership")
    const repositoryOf = (tag: string, title: string) =>
      createInMemoryRoadmapRepository(
        [{ ...ROADMAP, title: { en: title, cy: "" } }],
        { producta: ITEMS },
        { tags: tagsOf(tag) },
      )
    const repositories = {
      dhcw: repositoryOf("DHCW alone", "DHCW product"),
      "cwm-aur": repositoryOf("Cwm Aur alone", "Cwm Aur product"),
    }
    const { router, queryClient, authClient } = await renderWithProviders({
      path: "/cwm-aur/roadmaps/producta",
      authMode: "api",
      authState: apiConnected({
        ...session,
        memberships: [dhcw, { ...dhcw, tenantSlug: "cwm-aur" }],
      }),
      repositoryFor: (tenantSlug) =>
        repositories[tenantSlug === "dhcw" ? "dhcw" : "cwm-aur"],
    })
    await main().findByRole("heading", { level: 1, name: "Cwm Aur product" })
    await main().findByRole("heading", { level: 3, name: "Book appointments" })
    const cwmAur = await openTags(user)
    await cwmAur.field.findByRole("button", { name: "Add Cwm Aur alone" })
    await user.click(cwmAur.form.getByRole("button", { name: "Cancel" }))

    await act(() =>
      router.navigate({
        to: "/$tenantSlug/roadmaps/$roadmapId",
        params: { tenantSlug: "dhcw", roadmapId: "producta" },
      }),
    )
    await main().findByRole("heading", { level: 1, name: "DHCW product" })
    await main().findByRole("heading", { level: 3, name: "Book appointments" })
    const { field } = await openTags(user)
    await waitFor(() => {
      expect(offeredUnder(field, OTHERS)).toEqual(["Add DHCW alone"])
    })

    act(() => {
      authClient.disconnect()
    })
    for (const tenantSlug of ["dhcw", "cwm-aur"]) {
      expect(
        queryClient.getQueryData(roadmapKeysFor(tenantSlug).tags()),
      ).toBeUndefined()
    }
  })
})
