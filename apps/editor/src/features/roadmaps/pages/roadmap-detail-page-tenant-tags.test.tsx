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
  /** In place of reading `tags`. */
  listTags?: RoadmapRepository["listTags"]
}

/** The roadmap's page in API mode, with no private edits. */
async function renderPage({
  tags = tagsOf("Patients", "Waiting lists", "Appointments", "Carers"),
  listTags,
}: PageOptions = {}) {
  const user = userEvent.setup()
  const scratch = createControlledScratchRepository()
  const repository = createInMemoryRoadmapRepository(
    [ROADMAP],
    { [ROADMAP.id]: ITEMS },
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
  })
  await main().findByRole("heading", { level: 3, name: "Book appointments" })
  await waitFor(() => {
    expect(scratch.reads).toHaveLength(1)
  })
  await act(async () => {
    scratch.reads[0]?.control.resolve({ status: "absent" })
    await Promise.resolve()
  })
  return { ...rendered, user, scratch, reads }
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
  it("offers the roadmap's tags, then the organisation's others, each in the spelling in use", async () => {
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

    // New capitals alone keep the spelling in use, which is said too (D6).
    await user.click(field.getByRole("button", { name: "Rename Patients" }))
    const name = field.getByRole("textbox", { name: "Rename Patients" })
    await user.clear(name)
    await user.type(name, "PATIENTS{Enter}")
    expect(field.getByRole("status")).toHaveTextContent(
      "Set to “Patients”, the spelling already in use.",
    )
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
})

describe("A tag's Welsh name typed before the organisation's tags are read (STY-317 S8)", () => {
  const WELSH = "Diogelwch cleifion"
  const SAFETY = { id: "safety", en: "Patient safety", cy: WELSH }

  it("becomes the tag that has it while the item is edited, which Done keeps", async () => {
    const { held, listTags } = heldReads()
    const { user } = await renderPage({ listTags })
    const { form, field } = await openTags(user)
    await user.type(addField(field), `${WELSH}{Enter}`)

    act(() => {
      held[0]?.resolve([SAFETY])
    })

    expect(
      await field.findByRole("button", { name: "Rename Patient safety" }),
    ).toBeVisible()
    await user.click(form.getByRole("button", { name: "Done" }))
    expect(await main().findByText(/Patient safety/)).toBeVisible()
    expect(main().queryByText(new RegExp(WELSH))).toBeNull()
  })

  it("is kept as typed once Done is pressed first", async () => {
    const { held, listTags } = heldReads()
    const { user } = await renderPage({ listTags })
    const { form, field } = await openTags(user)
    await user.type(addField(field), WELSH)
    await user.click(form.getByRole("button", { name: "Done" }))

    act(() => {
      held[0]?.resolve([SAFETY])
    })
    const reopened = await openTags(user)

    expect(
      reopened.field.getByRole("button", { name: `Rename ${WELSH}` }),
    ).toBeVisible()
  })

  it("keeps the form open while more than one tag has it (D3)", async () => {
    const { user } = await renderPage({
      tags: [SAFETY, { ...SAFETY, id: "other", en: "Safety of patients" }],
    })
    const { form, field } = await openTags(user)
    await user.type(addField(field), WELSH)
    await waitFor(() => {
      expect(offeredUnder(field, OTHERS)).toHaveLength(2)
    })

    await user.click(form.getByRole("button", { name: "Done" }))

    const button = form.getByRole("button", { name: "Close tags" })
    expect(button).toHaveFocus()
    expect(button).toHaveAccessibleDescription(
      `Error: More than one tag has the Welsh name “${WELSH}”. Choose the one you mean.`,
    )
    await user.click(field.getByRole("button", { name: "Patient safety" }))
    expect(button).not.toHaveAccessibleDescription(/More than one tag/)
    await user.click(form.getByRole("button", { name: "Done" }))
    expect(await main().findByText(/Patient safety/)).toBeVisible()
  })
})

describe("A removed item's tags (STY-253 D6)", () => {
  it("are not the roadmap's in API mode", async () => {
    const { user } = await renderPage({ tags: tagsOf("Clinic staff") })
    await confirmRemoval(user, "Reminders", { fromMenu: true })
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

  it("reads them again after a Save, dropping a read that began before it", async () => {
    const { held, listTags } = heldReads()
    const page = await renderPage({ listTags })

    // The dialog that starts the read closes, and the Save commits, before it answers.
    await saveAnEdit(page, saved(ROADMAP))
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
