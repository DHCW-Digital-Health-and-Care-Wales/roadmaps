import { cleanup, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { createRef } from "react"
import { describe, expect, it, vi } from "vitest"

import { renderWithI18n } from "@/test/render-with-i18n"

import { BilingualFieldset } from "./bilingual-fieldset"

function renderFieldset(onChange = vi.fn(), hint?: string | null) {
  renderWithI18n(
    <BilingualFieldset
      id="full-name"
      legend="Full name"
      value={{ en: "Cardiff", cy: "Caerdydd" }}
      errors={{ cy: "Too long" }}
      refs={{ en: createRef(), cy: createRef() }}
      readOnly={false}
      hint={hint}
      onChange={onChange}
    />,
  )
  return within(screen.getByRole("group", { name: "Full name" }))
}

describe("BilingualFieldset (STY-274)", () => {
  it("names each input by its language, once, with no `lang` of its own (ADR-008)", () => {
    const fields = renderFieldset()

    expect(fields.getAllByRole("textbox").map((input) => input.id)).toEqual([
      "full-name-en",
      "full-name-cy",
    ])
    for (const name of ["English", "Welsh (optional)"]) {
      expect(fields.getByRole("textbox", { name })).not.toHaveAttribute("lang")
    }
    // The tags say again what the labels do.
    for (const tag of ["en", "cy"]) {
      expect(fields.getByText(tag)).toHaveAttribute("aria-hidden", "true")
    }
  })

  it("ties each error to its own input", () => {
    const fields = renderFieldset()

    expect(fields.getByLabelText("English")).not.toBeInvalid()
    expect(
      fields.getByLabelText("Welsh (optional)"),
    ).toHaveAccessibleDescription("Error: Too long")
  })

  it("says a hint politely, in a status that is there before it says anything (STY-246 D13)", () => {
    expect(
      renderFieldset(vi.fn(), null).getByRole("status"),
    ).toBeEmptyDOMElement()
    cleanup()

    expect(
      renderFieldset(vi.fn(), "Shared").getByRole("status"),
    ).toHaveTextContent("Shared")
    cleanup()

    expect(renderFieldset().queryByRole("status")).toBeNull()
  })

  it("changes one language, keeping the other", async () => {
    const onChange = vi.fn()
    const fields = renderFieldset(onChange)

    await userEvent.setup().type(fields.getByLabelText("Welsh (optional)"), "!")

    expect(onChange).toHaveBeenCalledWith({ en: "Cardiff", cy: "Caerdydd!" })
  })
})
