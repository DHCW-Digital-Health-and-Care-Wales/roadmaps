import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { RoadmapTag } from "@/domain/roadmap/roadmap-item"
import type { Language } from "@/i18n"
import { renderWithI18n } from "@/test/render-with-i18n"

import { indexTenantTags, tagsInUse, tenantTagChoices } from "./item-tags"
import { TagsField } from "./tags-field"

// The offers of a Tags field in API mode, drawn alone (STY-253). How the page reads the
// organisation's tags is in `roadmap-detail-page-tenant-tags.test.tsx`, and Google Sheets
// mode's field in `roadmap-detail-page-tags.test.tsx`.

/** The field of an item tagged Patients, open, offering `inUse` and then `tenant`. */
async function openField({
  inUse = [],
  tenant,
  language,
}: {
  inUse?: string[]
  tenant: string[]
  language?: Language
}) {
  const user = userEvent.setup()
  renderWithI18n(
    <TagsField
      label="Tags"
      initial={["Patients"]}
      choices={tenantTagChoices(tagsInUse([inUse]), {
        tenant: indexTenantTags(tenant.map((en) => ({ id: en, en, cy: "" }))),
        settled: true,
      })}
      onChange={vi.fn()}
    />,
    { language },
  )
  await user.click(screen.getByRole("button", { name: /tags$|tagiau$/ }))
  return user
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
    const user = await openField({ tenant: numbered(12) })

    expect(others()).toHaveLength(10)
    expect(screen.getByText("2 more. Type to narrow the list.")).toBeVisible()

    await user.type(addField(), "shared 1")
    expect(others()).toEqual(["Add Shared 1", "Add Shared 10", "Add Shared 11"])
    expect(screen.queryByText(/more\. Type/)).toBeNull()
  })

  it("offers nothing, and says nothing, where there is no other tag", async () => {
    const user = await openField({ tenant: ["Patients"] })
    await user.type(addField(), "zzz")

    expect(screen.queryByText("Used elsewhere in this roadmap")).toBeNull()
    expect(screen.queryByText("Other tags in use")).toBeNull()
    expect(screen.queryByText(/No other tag matches/)).toBeNull()
  })

  it("moves focus to the next offer across both groups, but back to Add a tag from narrowed ones (D6)", async () => {
    const user = await openField({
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
  const SHARED = [
    { id: "2", en: "Safety", cy: "Diogelwch" },
    { id: "3", en: "Security", cy: "Diogelwch" },
  ]
  const choicesOf = (tags: RoadmapTag[] | null) =>
    tenantTagChoices([], {
      tenant: indexTenantTags(tags),
      settled: tags !== null,
    })

  /** The field of an item tagged Patients, open, before the tenant's tags are read. */
  async function renderField(tags: RoadmapTag[] | null = null) {
    const user = userEvent.setup()
    const onChange = vi.fn<(tags: readonly string[]) => void>()
    const field = (tags: RoadmapTag[] | null) => (
      <TagsField
        label="Tags"
        initial={["Patients"]}
        choices={choicesOf(tags)}
        onChange={onChange}
      />
    )
    const { rerender } = renderWithI18n(field(tags))
    await user.click(screen.getByRole("button", { name: "Change tags" }))
    return {
      user,
      onChange,
      read: (read: RoadmapTag[]) => {
        rerender(field(read))
      },
    }
  }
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
    const { user } = await renderField([SAFETY])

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
    const { user, onChange } = await renderField([SAFETY])

    await user.type(addField(), "Diogelwch cleifion{Enter}")

    expect(rows()).toEqual(["Rename Patients", "Rename Patient safety"])
    expect(said()).toContain(`Added Patient safety. ${USED}`)
    expect(onChange).toHaveBeenLastCalledWith(["Patients", "Patient safety"])
  })

  it("keeps a shared Welsh name typed, offering both tags, until one is chosen (D3)", async () => {
    const { user, onChange } = await renderField(SHARED)

    await user.type(addField(), "Diogelwch{Enter}")

    expect(addField()).toHaveValue("Diogelwch")
    expect(said()).toContain(CHOOSE)
    expect(others()).toEqual([
      "Add Safety (Diogelwch)",
      "Add Security (Diogelwch)",
    ])
    await user.click(
      screen.getByRole("button", { name: "Add Security (Diogelwch)" }),
    )
    expect(onChange).toHaveBeenLastCalledWith(["Patients", "Security"])
    expect(addField()).toHaveValue("")
  })

  it("offers both tags for a rename to a shared Welsh name, which takes the one chosen (D3)", async () => {
    const { user, onChange } = await renderField(SHARED)

    await user.click(screen.getByRole("button", { name: "Rename Patients" }))
    const name = screen.getByRole("textbox", { name: "Rename Patients" })
    await user.clear(name)
    await user.type(name, "Diogelwch{Enter}")
    expect(name).toHaveValue("Diogelwch")
    expect(said()).toContain(CHOOSE)
    await user.click(
      screen.getByRole("button", { name: "Add Safety (Diogelwch)" }),
    )

    expect(rows()).toEqual(["Rename Safety"])
    expect(onChange).toHaveBeenLastCalledWith(["Safety"])
  })

  it("changes a tag added before the tags were read, says so while more is typed, and keeps focus (S8)", async () => {
    const { user, onChange, read } = await renderField()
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
    const { user, read } = await renderField()
    await user.type(addField(), "Diogelwch cleifion{Enter}")
    screen.getByRole("button", { name: "Remove Diogelwch cleifion" }).focus()

    read([SAFETY])

    await waitFor(() => {
      expect(addField()).toHaveFocus()
    })
  })

  it("says so of a field shut before the tags were read (S8)", async () => {
    const { user, onChange, read } = await renderField()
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
    const { user, onChange, read } = await renderField()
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

  it("changes a removed tag put back since the tags were read (S8)", async () => {
    const { user, read } = await renderField()
    await user.type(addField(), "Diogelwch cleifion{Enter}")
    await user.click(
      screen.getByRole("button", { name: "Remove Diogelwch cleifion" }),
    )
    read([SAFETY])

    await user.click(screen.getByRole("button", { name: /^Undo/ }))

    expect(rows()).toEqual(["Rename Patients", "Rename Patient safety"])
  })
})
