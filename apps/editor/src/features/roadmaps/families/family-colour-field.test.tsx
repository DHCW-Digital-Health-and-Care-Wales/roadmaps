import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { describe, expect, it } from "vitest"

import type { Family } from "@/domain/roadmap/family"
import { renderWithI18n } from "@/test/render-with-i18n"

import { typeColour } from "../testing/family-colour"
import { marked } from "../testing/marked"
import { FamilyColourField } from "./family-colour-field"

const OTHERS: readonly Family[] = [
  {
    id: "c2v5m8np",
    name: { en: "Citizen Services", cy: "Gwasanaethau Dinasyddion" },
    colour: "#7c2855",
  },
  {
    id: "w3m6vqmh",
    name: { en: "Core Platform", cy: "" },
    colour: "#325a8a",
  },
]

/** The tile of an offered colour, by its radio button's name. */
const tile = (name: string) =>
  screen.getByRole("radio", { name }).closest("label") ?? expect.fail(name)
const dotted = (name: string) =>
  tile(name).querySelector("[data-slot=used-colour-dot]") !== null
const ticked = (name: string) => tile(name).querySelector("svg") !== null

function Field({
  value: first,
  others,
  readOnly,
}: {
  value: string
  others: readonly Family[]
  readOnly: boolean
}) {
  const [value, setValue] = useState(first)
  return (
    <FamilyColourField
      value={value}
      others={others}
      problem={undefined}
      refusal={null}
      ref={null}
      readOnly={readOnly}
      onChange={setValue}
    />
  )
}

function renderField(
  value: string,
  {
    others = OTHERS,
    readOnly = false,
    language = "en",
  }: {
    others?: readonly Family[]
    readOnly?: boolean
    language?: "en" | "cy"
  } = {},
) {
  renderWithI18n(<Field value={value} others={others} readOnly={readOnly} />, {
    language,
  })
  return userEvent.setup()
}

const radio = (name: string) => screen.getByRole("radio", { name })
const section = () =>
  screen.getByRole("button", { name: "Use a custom colour" })
/** The paragraph that names the chosen colour, apart from the radio buttons' names. */
const chosen = (name: string) => screen.getByText(name, { selector: "p" })

describe("FamilyColourField (STY-277)", () => {
  it("chooses an offered colour by name, across both groups (S1)", async () => {
    const user = renderField("#007f3b")
    expect(radio("Green")).toBeChecked()
    expect(chosen("Green")).toBeInTheDocument()
    expect(section()).toHaveAttribute("aria-expanded", "false")

    await user.click(
      within(screen.getByRole("group", { name: "More colours" })).getByRole(
        "radio",
        { name: "Teal" },
      ),
    )
    expect(radio("Teal")).toBeChecked()
    expect(radio("Green")).not.toBeChecked()
    expect(chosen("Teal")).toBeInTheDocument()
    expect(screen.getByRole("status")).toBeEmptyDOMElement()
  })

  it("says which families have a colour or one like it, which can still be chosen (S2)", async () => {
    const user = renderField("")
    expect(
      screen.getByText(
        "Another family uses this colour or a similar one. Choose it to see which family.",
      ),
    ).toBeInTheDocument()
    expect(dotted("Plum, Used by Citizen Services")).toBe(true)
    expect(dotted("NHS blue, Similar to Core Platform")).toBe(true)
    expect(dotted("Violet")).toBe(false)
    await user.click(radio("Plum, Used by Citizen Services"))
    expect(ticked("Plum, Used by Citizen Services")).toBe(true)
    expect(dotted("Plum, Used by Citizen Services")).toBe(false)
    expect(chosen("Plum")).toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent(
      "Used by Citizen Services",
    )

    await user.click(radio("NHS blue, Similar to Core Platform"))
    expect(chosen("NHS blue")).toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent(
      "Similar to Core Platform",
    )
  })

  it("shows nothing more when a colour is pointed at, which would cover its neighbours (D8)", async () => {
    const user = renderField("")
    const shown = document.body.textContent
    await user.hover(tile("Plum, Used by Citizen Services"))
    expect(document.body.textContent).toBe(shown)
  })

  it("explains no dot when there is no other family", () => {
    renderField("", { others: [] })
    expect(screen.queryByText(/^Another family uses/)).toBeNull()
  })

  it("starts with no colour chosen for a new family (S3)", () => {
    renderField("")
    expect(chosen("No colour chosen")).toBeInTheDocument()
    expect(
      screen.getAllByRole("radio").filter((each) => each.matches(":checked")),
    ).toEqual([])
    expect(section()).toHaveAttribute("aria-expanded", "false")
  })

  it("takes any other colour by its hex, kept when its section is closed (S4)", async () => {
    const user = renderField("#12a3c9")
    expect(section()).toHaveAttribute("aria-expanded", "true")
    expect(chosen("Custom colour #12a3c9")).toBeInTheDocument()

    await typeColour(user, screen, "#335A8A")
    expect(chosen("Custom colour #335a8a")).toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent(
      "Similar to Core Platform",
    )
    await user.click(section())
    expect(screen.queryByLabelText("Hex colour")).toBeNull()
    expect(chosen("Custom colour #335a8a")).toBeInTheDocument()

    // An offered colour's own hex chooses it.
    await typeColour(user, screen, "#047C71")
    expect(radio("Teal")).toBeChecked()
  })

  it("keeps the colour as it is while the form is saving", async () => {
    const user = renderField("#12a3c9", { readOnly: true })
    await user.click(radio("Teal"))
    expect(radio("Teal")).not.toBeChecked()
    await user.type(screen.getByLabelText("Hex colour"), "0")
    expect(chosen("Custom colour #12a3c9")).toBeInTheDocument()
  })

  it("names its colours and families in Welsh, a family's English name marked (S7)", async () => {
    const user = renderField("", { language: "cy" })
    await user.click(radio("Eirinen, Defnyddir gan: Gwasanaethau Dinasyddion"))
    expect(chosen("Eirinen")).toBeInTheDocument()

    await user.click(radio("Glas y GIG, Tebyg i: Core Platform"))
    expect(marked(screen.getByRole("status"))).toEqual(["en: Core Platform"])
  })
})
