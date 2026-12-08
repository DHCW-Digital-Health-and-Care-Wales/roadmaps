import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { FieldName } from "./field-name"

/** The name `field` is drawn with: what it reads as, and its icons by lucide's class. */
function drawn(field: string | undefined) {
  const { container } = render(
    <p>
      <FieldName field={field}>Name</FieldName>
    </p>,
  )
  const name = container.firstElementChild
  if (!name) throw new Error("Nothing drawn")
  return {
    text: name.textContent,
    icons: Array.from(name.querySelectorAll("svg")).map((icon) => ({
      icon: icon
        .getAttribute("class")
        ?.match(/lucide-(tag|building-complex)\b/)?.[1],
      hidden: icon.getAttribute("aria-hidden"),
      first: name.firstElementChild?.firstElementChild === icon,
    })),
  }
}

// STY-079: the icon goes before the name of an item's tags and organisations, hidden
// from assistive technology, so the name reads as it did (S9); every other name stays
// plain (D3). Which screens draw each name is the page's to show
// (`roadmap-detail-page-field-icons.test.tsx`).
describe("FieldName", () => {
  it.each([
    ["tags", "tag"],
    ["organisations", "building-complex"],
    ["organisationIds", "building-complex"],
  ])(
    "puts the %s field's icon, %s, before its name, hidden, the name reading as it did",
    (field, icon) => {
      expect(drawn(field)).toEqual({
        text: "Name",
        icons: [{ icon, hidden: "true", first: true }],
      })
    },
  )

  it.each([["title"], ["description"], ["toString"], [undefined]])(
    "leaves the name of %s plain",
    (field) => {
      expect(drawn(field)).toEqual({ text: "Name", icons: [] })
    },
  )
})
