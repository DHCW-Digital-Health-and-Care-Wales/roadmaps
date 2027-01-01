import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { RoadmapTag } from "@/domain/roadmap/roadmap-item"
import type { Language } from "@/i18n"
import { renderWithI18n } from "@/test/render-with-i18n"

import {
  indexTenantTags,
  type TagChoices,
  tagsInUse,
  tenantTagChoices,
} from "./item-tags"
import { TagsField } from "./tags-field"

// The offers of a Tags field in API mode, drawn alone (STY-253). How the page reads the
// organisation's tags is in `roadmap-detail-page-tenant-tags.test.tsx`, and Google Sheets
// mode's field in `roadmap-detail-page-tags.test.tsx`.

const choicesOf = (
  tenant: readonly (string | RoadmapTag)[] | null,
  inUse: string[] = [],
) =>
  tenantTagChoices(tagsInUse([inUse]), {
    tenant: indexTenantTags(
      tenant?.map((tag) =>
        typeof tag === "string" ? { id: tag, en: tag, cy: "" } : tag,
      ) ?? null,
    ),
    settled: tenant !== null,
  })

/**
 * The field of an item tagged `initial`, open, offering `inUse` and then `tenant`, `null`
 * until `read`.
 */
async function openField({
  initial = ["Patients"],
  inUse = [],
  tenant = null,
  choices,
  language,
  error,
}: {
  initial?: string[]
  inUse?: string[]
  tenant?: readonly (string | RoadmapTag)[] | null
  /** In place of API mode's. */
  choices?: TagChoices
  language?: Language
  error?: string
} = {}) {
  const user = userEvent.setup()
  const onChange = vi.fn<(tags: readonly string[]) => void>()
  const field = (tenant: readonly (string | RoadmapTag)[] | null) => (
    <TagsField
      label="Tags"
      initial={initial}
      choices={choices ?? choicesOf(tenant, inUse)}
      onChange={onChange}
      error={error}
    />
  )
  const { rerender } = renderWithI18n(field(tenant), { language })
  await user.click(screen.getByRole("button", { name: /tags$|tagiau$/ }))
  return {
    user,
    onChange,
    read: (read: readonly RoadmapTag[]) => {
      rerender(field(read))
    },
  }
}

const numbered = (length: number) =>
  Array.from({ length }, (_, at) => `Shared ${String(at)}`)

const addField = () => screen.getByRole("textbox", { name: "Add a tag" })

const others = () =>
  within(screen.getByRole("list", { name: "Other tags in use" }))
    .getAllByRole("button")
    .map((button) => button.getAttribute("aria-label"))

describe("the tags a Tags field offers in API mode (STY-253)", () => {
  it("shows ten others and how many more there are, until typing leaves fewer (D4)", async () => {
    const { user } = await openField({ tenant: numbered(12) })

    expect(others()).toHaveLength(10)
    expect(screen.getByText("2 more. Type to narrow the list.")).toBeVisible()

    await user.type(addField(), "shared 1")
    expect(others()).toEqual(["Add Shared 1", "Add Shared 10", "Add Shared 11"])
    expect(screen.queryByText(/more\. Type/)).toBeNull()
  })

  it("offers nothing, and says nothing, where there is no other tag", async () => {
    const { user } = await openField({ tenant: ["Patients"] })
    await user.type(addField(), "zzz")

    expect(screen.queryByText("Used elsewhere in this roadmap")).toBeNull()
    expect(screen.queryByText("Other tags in use")).toBeNull()
    expect(screen.queryByText(/No other tag matches/)).toBeNull()
  })

  it("moves focus to the next offer across both groups, but back to Add a tag from narrowed ones (D6)", async () => {
    const { user } = await openField({
      inUse: ["Clinic staff"],
      tenant: ["Waiting lists", "Carers"],
    })

    await user.click(
      screen.getByRole("button", { name: "Add Clinic staff, on 1 other item" }),
    )
    expect(
      screen.getByRole("button", { name: "Add Waiting lists" }),
    ).toHaveFocus()

    await user.type(addField(), "car")
    await user.click(screen.getByRole("button", { name: "Add Carers" }))
    expect(addField()).toHaveFocus()
    expect(addField()).toHaveValue("")
  })

  it("is Welsh on the Welsh interface, marking the tags alone as English (S2)", async () => {
    await openField({ tenant: numbered(11), language: "cy" })

    const offer = within(
      screen.getByRole("list", {
        name: "Tagiau eraill sy'n cael eu defnyddio",
      }),
    ).getByRole("button", { name: "Ychwanegu Shared 0" })
    expect(offer).not.toHaveAttribute("lang")
    expect(within(offer).getByText("Shared 0")).toHaveAttribute("lang", "en")
    expect(
      screen.getByText("1 arall. Teipiwch i gyfyngu'r rhestr."),
    ).toBeVisible()
  })
})

describe("a tag's Welsh name typed in a Tags field (STY-317)", () => {
  const SAFETY = { id: "1", en: "Patient safety", cy: "Diogelwch cleifion" }
  /** Two Welsh names, each of two tags. */
  const SHARED = [
    { id: "2", en: "Safety", cy: "Diogelwch" },
    { id: "3", en: "Security", cy: "Diogelwch" },
    { id: "4", en: "Help", cy: "Cymorth" },
    { id: "5", en: "Support", cy: "Cymorth" },
  ]
  const choose = (typed: string, tag: string) =>
    within(
      screen.getByRole("group", {
        name: `Which tag do you mean by “${typed}”?`,
      }),
    ).getByRole("button", { name: tag })
  const rows = () =>
    within(screen.getByRole("list", { name: "Tags on this item" }))
      .getAllByRole("button", { name: /^Rename / })
      .map((button) => button.textContent)
  const USED =
    "“Diogelwch cleifion” is the Welsh name of “Patient safety”, so that tag was used."
  const CHOOSE =
    "More than one tag has the Welsh name “Diogelwch”. Choose the one you mean."
  const said = () =>
    screen.getAllByRole("status").map((status) => status.textContent)

  it("offers the tag with its Welsh name, marked as Welsh (S4)", async () => {
    const { user } = await openField({ tenant: [SAFETY] })

    await user.type(addField(), "diogelwch")

    const offer = screen.getByRole("button", {
      name: "Add Patient safety (Diogelwch cleifion)",
    })
    expect(offer).toHaveTextContent("Patient safety (Diogelwch cleifion)")
    expect(within(offer).getByText("Diogelwch cleifion")).toHaveAttribute(
      "lang",
      "cy",
    )
  })

  it("adds the tag of the whole Welsh name, and says which (S5)", async () => {
    const { user, onChange } = await openField({ tenant: [SAFETY] })

    await user.type(addField(), "Diogelwch cleifion{Enter}")

    expect(rows()).toEqual(["Rename Patients", "Rename Patient safety"])
    expect(said()).toContain(`Added Patient safety. ${USED}`)
    expect(onChange).toHaveBeenLastCalledWith(["Patients", "Patient safety"])
  })

  it("asks which tag each shared Welsh name means, losing none of a paste (D3)", async () => {
    const { user, onChange } = await openField({ tenant: SHARED })

    await user.click(addField())
    await user.paste("Diogelwch, Cymorth, Doctors")

    expect(rows()).toEqual([
      "Rename Patients",
      "Rename Diogelwch",
      "Rename Cymorth",
      "Rename Doctors",
    ])
    expect(said()).toContain(
      `${CHOOSE} ${CHOOSE.replace("Diogelwch", "Cymorth")}`,
    )
    expect(
      within(screen.getByRole("group", { name: /by “Diogelwch”/ })).getByText(
        "Diogelwch",
      ),
    ).toHaveAttribute("lang", "cy")
    await user.click(choose("Diogelwch", "Security"))
    expect(
      screen.getByRole("button", { name: "Rename Security" }),
    ).toHaveFocus()
    await user.click(choose("Cymorth", "Help"))

    expect(onChange).toHaveBeenLastCalledWith([
      "Patients",
      "Security",
      "Help",
      "Doctors",
    ])
    expect(screen.queryByText(/Which tag/)).toBeNull()
    expect(said().join("")).not.toContain("More than one tag")
  })

  it("asks it of a rename, leaving that tag once where the item has the one chosen (D3)", async () => {
    const { user, onChange } = await openField({
      initial: ["Patients", "Safety", "Security"],
      tenant: SHARED,
    })

    await user.click(screen.getByRole("button", { name: "Rename Patients" }))
    await user.clear(screen.getByRole("textbox", { name: "Rename Patients" }))
    await user.keyboard("Diogelwch{Enter}")
    expect(choose("Diogelwch", "Safety")).toHaveFocus()
    await user.keyboard("{Enter}")

    expect(onChange).toHaveBeenLastCalledWith(["Safety", "Security"])
    expect(said()).toContain(
      "“Safety” is already on this item, so “Diogelwch” was removed.",
    )
  })

  it.each([
    ["the row being renamed", 0, ["Safety", "Security"]],
    ["the other row", 1, ["Security", "Safety"]],
  ])(
    "asks it of two rows of one name apart, %s answered first (D3)",
    async (_, first, tags) => {
      const { user, onChange, read } = await openField()
      await user.type(addField(), "Diogelwch{Enter}")
      await user.click(screen.getByRole("button", { name: "Rename Patients" }))
      await user.clear(screen.getByRole("textbox", { name: "Rename Patients" }))
      await user.keyboard("Diogelwch")
      read(SHARED)

      const safety = screen.getAllByRole("button", { name: "Safety" })
      await user.click(safety[first] ?? document.body)
      await user.click(choose("Diogelwch", "Security"))

      expect(onChange).toHaveBeenLastCalledWith(tags)
    },
  )

  it("leaves a tag the field opened with, when a rename to its name in other capitals is answered (D3)", async () => {
    const { user, onChange } = await openField({
      initial: ["Patients", "Diogelwch"],
      tenant: SHARED,
    })
    await user.click(screen.getByRole("button", { name: "Rename Patients" }))
    await user.clear(screen.getByRole("textbox", { name: "Rename Patients" }))
    await user.keyboard("diogelwch")

    await user.click(choose("diogelwch", "Safety"))

    expect(onChange).toHaveBeenLastCalledWith(["Safety", "Diogelwch"])
  })

  it("asks it of a name typed as the field was shut, or before the tags were read (D3, S8)", async () => {
    const { user, onChange, read } = await openField()
    await user.type(addField(), "Cymorth{Enter}")
    await user.type(addField(), "Diogelwch")
    const button = screen.getByRole("button", { name: "Close tags" })
    await user.click(button)
    expect(said().join("")).not.toContain("More than one tag")

    read(SHARED)

    const both = `${CHOOSE.replace("Diogelwch", "Cymorth")} ${CHOOSE}`
    expect(said()).toContain(both)
    expect(button).toHaveAccessibleDescription(both)
    await user.click(button)
    await user.click(choose("Cymorth", "Support"))
    await user.click(choose("Diogelwch", "Safety"))
    expect(onChange).toHaveBeenLastCalledWith(["Patients", "Support", "Safety"])
  })

  it("asks it of a name typed but not added once the form is refused (D3)", async () => {
    const { user, onChange } = await openField({
      initial: ["Safety", "Security"],
      tenant: SHARED,
      error: CHOOSE,
    })

    await user.type(addField(), "Diogelwch")
    await user.click(choose("Diogelwch", "Safety"))

    expect(addField()).toHaveValue("")
    expect(addField()).toHaveFocus()
    expect(onChange).toHaveBeenLastCalledWith(["Safety", "Security"])
  })

  it("changes a tag added before the tags were read, says so while more is typed, and keeps focus (S8)", async () => {
    const { user, onChange, read } = await openField()
    await user.type(addField(), "Diogelwch cleifion{Enter}")
    expect(rows()).toEqual(["Rename Patients", "Rename Diogelwch cleifion"])
    await user.type(addField(), "Car")

    read([SAFETY])

    expect(rows()).toEqual(["Rename Patients", "Rename Patient safety"])
    await user.type(addField(), "ers")
    expect(addField()).toHaveFocus()
    expect(addField()).toHaveValue("Carers")
    expect(said()).toContain(USED)
    expect(onChange).toHaveBeenLastCalledWith([
      "Patients",
      "Patient safety",
      "Carers",
    ])
  })

  it("moves focus to Add a tag when the change takes the control that held it (S8)", async () => {
    const { user, read } = await openField()
    await user.type(addField(), "Diogelwch cleifion{Enter}")
    screen.getByRole("button", { name: "Remove Diogelwch cleifion" }).focus()

    read([SAFETY])

    await waitFor(() => {
      expect(addField()).toHaveFocus()
    })
  })

  it("says so of a field shut before the tags were read (S8)", async () => {
    const { user, onChange, read } = await openField()
    await user.type(addField(), "Diogelwch cleifion")
    const button = screen.getByRole("button", { name: "Close tags" })
    await user.click(button)
    expect(said()).not.toContain(USED)

    read([SAFETY])

    expect(said()).toContain(USED)
    expect(button).toHaveAccessibleDescription(USED)
    expect(onChange).toHaveBeenLastCalledWith(["Patients", "Patient safety"])
  })

  it("waits for a name being changed, then changes what it is left as (S8)", async () => {
    const { user, onChange, read } = await openField()
    await user.type(addField(), "Diogelwch cleifion{Enter}")
    await user.click(
      screen.getByRole("button", { name: "Rename Diogelwch cleifion" }),
    )

    read([SAFETY])

    const name = screen.getByRole("textbox", {
      name: "Rename Diogelwch cleifion",
    })
    expect(name).toHaveFocus()
    // Done would keep the tag already.
    expect(onChange).toHaveBeenLastCalledWith(["Patients", "Patient safety"])
    await user.keyboard("{Escape}")
    expect(rows()).toEqual(["Rename Patients", "Rename Patient safety"])
  })

  it("changes the other tags while a name is being changed, which a later removal keeps to (S8)", async () => {
    const { user, onChange, read } = await openField({
      initial: ["Patient safety", "Patients"],
    })
    await user.type(addField(), "Diogelwch cleifion{Enter}")
    await user.click(screen.getByRole("button", { name: "Rename Patients" }))
    await user.clear(screen.getByRole("textbox", { name: "Rename Patients" }))
    await user.keyboard("Doctors")

    read([SAFETY])

    expect(
      screen.getByRole("textbox", { name: "Rename Patients" }),
    ).toHaveFocus()
    expect(
      screen.queryByRole("button", { name: "Remove Diogelwch cleifion" }),
    ).toBeNull()
    await user.click(
      screen.getByRole("button", { name: "Remove Patient safety" }),
    )
    expect(rows()).toEqual(["Rename Doctors"])
    expect(onChange).toHaveBeenLastCalledWith(["Doctors"])
  })

  it("keeps to the tag being renamed as one above it goes (S8)", async () => {
    const { user, onChange, read } = await openField({ initial: ["Video"] })
    await user.type(
      addField(),
      "Diogelwch cleifion, Patient safety, Patients{Enter}",
    )
    await user.click(screen.getByRole("button", { name: "Rename Patients" }))

    read([SAFETY])
    await user.clear(screen.getByRole("textbox", { name: "Rename Patients" }))
    await user.keyboard("Doctors{Enter}")

    expect(onChange).toHaveBeenLastCalledWith([
      "Video",
      "Patient safety",
      "Doctors",
    ])
  })

  it("keeps a tag typed by its Welsh name when the one in other capitals is renamed (S8)", async () => {
    const { user, onChange, read } = await openField({ initial: [] })
    await user.type(addField(), "patient safety, Diogelwch cleifion{Enter}")
    await user.click(
      screen.getByRole("button", { name: "Rename patient safety" }),
    )

    read([SAFETY])
    await user.clear(
      screen.getByRole("textbox", { name: "Rename patient safety" }),
    )
    await user.keyboard("Doctors{Enter}")

    expect(rows()).toEqual(["Rename Doctors", "Rename Patient safety"])
    expect(onChange).toHaveBeenLastCalledWith(["Doctors", "Patient safety"])
  })

  it.each([
    ["Add Carers", `Added Carers. ${USED}`],
    ["Remove Video", `${USED} Removed “Video”.`],
  ])(
    "says which tag a rename took when it is left for %s (S5)",
    async (button, words) => {
      const { user } = await openField({
        initial: ["Patients", "Video"],
        tenant: [SAFETY, "Carers"],
      })
      await user.click(screen.getByRole("button", { name: "Rename Patients" }))
      await user.clear(screen.getByRole("textbox", { name: "Rename Patients" }))
      await user.keyboard("Diogelwch cleifion")

      await user.click(screen.getByRole("button", { name: button }))

      expect(said()).toContain(words)
    },
  )

  it("puts back no second of a tag another became once the tags were read (S8)", async () => {
    const { user, onChange, read } = await openField({
      initial: ["patient safety", "Video"],
    })
    await user.type(addField(), "Diogelwch cleifion{Enter}")
    await user.click(
      screen.getByRole("button", { name: "Remove patient safety" }),
    )
    read([SAFETY])

    await user.click(screen.getByRole("button", { name: /^Undo/ }))

    expect(rows()).toEqual(["Rename Video", "Rename Patient safety"])
    expect(onChange).toHaveBeenLastCalledWith(["Video", "Patient safety"])
  })

  it("puts back a tag a Google Sheets item also has in other capitals (STY-037 D6)", async () => {
    const initial = ["Patients", "patients"]
    const { user, onChange } = await openField({
      initial,
      choices: { scope: "roadmap", inUse: [] },
    })
    await user.click(screen.getByRole("button", { name: "Remove Patients" }))

    await user.click(screen.getByRole("button", { name: /^Undo/ }))

    expect(onChange).toHaveBeenLastCalledWith(initial)
  })
})
