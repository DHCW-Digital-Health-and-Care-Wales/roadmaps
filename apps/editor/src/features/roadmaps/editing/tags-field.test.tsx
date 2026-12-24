import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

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
