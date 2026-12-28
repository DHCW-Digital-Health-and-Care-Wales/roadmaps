import { screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import type { MarkedText } from "@/domain/roadmap/marked-text"
import { renderWithI18n } from "@/test/render-with-i18n"

import { ComparedFieldList } from "./compared-field-list"
import type { ComparedField } from "./marked-up"

function description(
  language: "en" | "cy",
  hasWelsh: boolean,
  words: readonly MarkedText[] = [{ mark: "added", text: "Words" }],
): ComparedField {
  return { field: "description", language, hasWelsh, changed: true, words }
}

function renderField(field: ComparedField, language: "en" | "cy" = "en") {
  renderWithI18n(<ComparedFieldList fields={[field]} of="item" />, {
    language,
  })
  return {
    name: screen.getByRole("term"),
    value: screen.getByRole("definition"),
  }
}

describe("ComparedFieldList (STY-278 S4, S9)", () => {
  it.each([
    { shown: "en", field: description("en", true), name: "Description" },
    {
      shown: "en",
      field: description("cy", true),
      name: "Description (Welsh)",
    },
    { shown: "cy", field: description("cy", true), name: "Disgrifiad" },
    {
      shown: "cy",
      field: description("en", true),
      name: "Disgrifiad (Saesneg)",
    },
    { shown: "cy", field: description("en", false), name: "Disgrifiad" },
  ] as const)(
    "with the interface in $shown, names a text $name",
    ({ shown, field, name }) => {
      expect(renderField(field, shown).name).toHaveTextContent(name)
      expect(screen.getByRole("term").textContent).toBe(name)
    },
  )

  it("strikes out removed words and underlines added ones, telling a screen reader which", () => {
    const { value } = renderField(
      description("en", false, [
        { mark: "same", text: "Book " },
        { mark: "removed", text: "online" },
        { mark: "added", text: "by phone" },
        { mark: "same", text: " today" },
      ]),
    )
    expect(value.querySelector("del")).toHaveClass("line-through")
    expect(value.querySelector("ins")).toHaveClass("underline")
    expect(value).toHaveTextContent(
      "Book removed: online end of change added: by phone end of change today",
    )
  })

  it.each([
    { text: " ", heard: "added: space end of change" },
    { text: "\n", heard: "added: ↵line break end of change" },
  ])("shows white space that is a change alone: $heard", ({ text, heard }) => {
    const { value } = renderField(
      description("en", false, [
        { mark: "same", text: "One" },
        { mark: "added", text },
        { mark: "same", text: "two" },
      ]),
    )
    expect(value).toHaveTextContent(`One${heard}`)
  })

  it("marks a tag whole, and a detail line in its place", () => {
    const tag = (id: string) => ({ id, en: id, cy: "" })
    renderWithI18n(
      <ComparedFieldList
        of="item"
        fields={[
          {
            field: "tags",
            changed: true,
            same: [tag("Kept")],
            removed: [tag("Old")],
            added: [tag("New")],
          },
          {
            field: "details",
            language: "en",
            hasWelsh: false,
            changed: true,
            lines: [
              { mark: "same", level: 0, text: "First" },
              { mark: "added", level: 1, text: "Under it" },
              { mark: "same", level: 0, text: "Last" },
            ],
          },
        ]}
      />,
    )
    const [tags] = screen.getAllByRole("definition")
    expect(tags).toHaveTextContent("Kept, removed: Old, added: New")
    expect(
      screen.getAllByRole("listitem").map(({ textContent }) => textContent),
    ).toEqual(["Firstadded: Under it", "added: Under it", "Last"])
  })

  it("marks a family that changed as the old one and the new", () => {
    const { value } = renderField({
      field: "family",
      changed: true,
      before: null,
      after: { en: "Citizen Services", cy: "" },
    })
    expect(value).toHaveTextContent("added: Citizen Services")
    expect(value.querySelector("del")).toBeNull()
  })
})
