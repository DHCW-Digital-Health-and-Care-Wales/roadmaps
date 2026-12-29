import { describe, expect, it } from "vitest"

import {
  editedItemFields,
  editedProductFields,
  type ItemEdits,
} from "./compared-fields"
import { TEST_ORGANISATIONS } from "./testing/test-organisations"

const NOTHING: ItemEdits = {
  texts: [],
  tags: { removed: [], added: [] },
  organisations: { removed: [], added: [] },
}

describe("editedItemFields (STY-282 S2)", () => {
  it("lists only what a save changed, in a card's order", () => {
    const [organisation] = TEST_ORGANISATIONS
    if (!organisation) throw new Error("No test organisations")
    const tag = { id: "tag-1", en: "Patients", cy: "Cleifion" }
    const text = { language: "en", hadWelsh: false } as const

    const fields = editedItemFields({
      texts: [
        { ...text, field: "details", before: "- One", after: "- One\n- Two" },
        { ...text, field: "description", before: null, after: "Sends texts" },
        { ...text, field: "title", before: "Old name", after: "New name" },
      ],
      tags: { removed: [], added: [tag] },
      organisations: { removed: [organisation], added: [] },
    })

    expect(fields.map(({ field }) => field)).toEqual([
      "title",
      "description",
      "tags",
      "organisations",
      "details",
    ])
    expect(fields.every(({ changed }) => changed)).toBe(true)
    expect(fields[0]).toMatchObject({
      words: [
        { mark: "removed", text: "Old" },
        { mark: "added", text: "New" },
        { mark: "same", text: " name" },
      ],
    })
    expect(fields[1]).toMatchObject({
      words: [{ mark: "added", text: "Sends texts" }],
    })
    expect(fields[2]).toMatchObject({ same: [], removed: [], added: [tag] })
    expect(fields[4]).toMatchObject({
      lines: [
        { mark: "same", text: "One" },
        { mark: "added", text: "Two" },
      ],
    })
  })

  it("keeps each language of a text apart, English first", () => {
    const text = { field: "phase", hadWelsh: true, before: null } as const
    expect(
      editedItemFields({
        ...NOTHING,
        texts: [
          { ...text, language: "cy", after: "Byw" },
          { ...text, language: "en", after: "Live" },
        ],
      }),
    ).toMatchObject([
      { field: "phase", language: "en", hasWelsh: true },
      { field: "phase", language: "cy", hasWelsh: true },
    ])
  })
})

describe("editedProductFields (STY-289 S8)", () => {
  it("lists only what a save changed, in a comparison's order", () => {
    const text = { language: "en", hadWelsh: true } as const
    const family = { en: "Patient access", cy: "Mynediad cleifion" }

    const fields = editedProductFields({
      texts: [
        { ...text, field: "vision", before: "Book online", after: null },
        { ...text, field: "title", before: "The app", after: "The new app" },
      ],
      family: { before: null, after: family },
      category: null,
      productLead: { before: "Carys Evans", after: null },
    })

    expect(fields).toMatchObject([
      { field: "title", language: "en", hasWelsh: true, changed: true },
      { field: "family", changed: true, before: null, after: family },
      {
        field: "productLead",
        changed: true,
        words: [{ mark: "removed", text: "Carys Evans" }],
      },
      {
        field: "vision",
        changed: true,
        words: [{ mark: "removed", text: "Book online" }],
      },
    ])
  })
})
