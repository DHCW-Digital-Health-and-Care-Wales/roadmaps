import { describe, expect, it } from "vitest"

import {
  itemValueTooLong,
  NOTE_MAX_LENGTH,
  ROADMAP_MAX_LENGTH,
  tagsTooLong,
  tooLong,
  trimmedLength,
} from "./field-length"

/** `count` code points of `character`. */
const times = (character: string, count: number) => character.repeat(count)

// An item's and a tag's bounds are held by `itemValueTooLong`'s cases below.
describe("the field length bounds (STY-155 S2)", () => {
  it("are the API's for a roadmap, as PostgreSQL's char_length bounds its columns", () => {
    expect(ROADMAP_MAX_LENGTH).toEqual({
      title: 300,
      statusLabel: 100,
      productLead: 200,
      vision: 2000,
      serviceDescription: 4000,
    })
  })

  it("bounds an API save note to 1,000 trimmed code points (STY-187 D10)", () => {
    expect(NOTE_MAX_LENGTH).toBe(1000)
    expect(trimmedLength(`  ${times("😀", 1000)}\n`)).toBe(1000)
    expect(tooLong(`  ${times("😀", 1000)}\n`, NOTE_MAX_LENGTH)).toBe(false)
    expect(tooLong(times("😀", 1001), NOTE_MAX_LENGTH)).toBe(true)
    expect(trimmedLength("   \t\n  ")).toBe(0)
  })
})

describe("tooLong (STY-155 S2)", () => {
  it.each([
    ["at the bound", times("a", 5), false],
    ["one over", times("a", 6), true],
    ["over only before trimming", ` \n${times("a", 5)}\t `, false],
    // Each emoji is one code point of two UTF-16 code units: `.length` would say 10.
    ["emoji at the bound", times("😀", 5), false],
    ["emoji one over", times("😀", 6), true],
    // A letter and a combining accent are two code points, as char_length counts them.
    ["combining marks counted apart", times("é", 3), true],
    ["empty", "", false],
  ])("%s", (_case, value, expected) => {
    expect(tooLong(value, 5)).toBe(expected)
  })
})

describe("tagsTooLong (STY-155 S2)", () => {
  it.each([
    ["each tag at the bound", `${times("a", 100)}, ${times("😀", 100)}`, false],
    ["one tag one over", `Patients, ${times("😀", 101)}`, true],
    ["none", "", false],
  ])("%s", (_case, value, expected) => {
    expect(tagsTooLong(value)).toBe(expected)
  })
})

describe("itemValueTooLong (STY-155 S2)", () => {
  it.each([
    ["title", times("a", 300), times("a", 301)],
    ["description", times("a", 4000), times("a", 4001)],
    ["expectedOutcome", times("a", 2000), times("a", 2001)],
    ["phase", times("a", 100), times("a", 101)],
    ["tags", `${times("a", 100)}, b`, `a, ${times("b", 101)}`],
    // Details as the form holds them: canonical text, a hyphen per level.
    ["details", `${times("a", 7994)}\n- bbb`, `${times("a", 7995)}\n- bbb`],
  ] as const)("bounds %s", (field, within, over) => {
    expect(itemValueTooLong(field, within)).toBe(false)
    expect(itemValueTooLong(field, over)).toBe(true)
  })

  it.each(["placement", "organisationIds"] as const)(
    "never bounds %s, chosen from a list",
    (field) => {
      expect(itemValueTooLong(field, times("a", 9000))).toBe(false)
    },
  )
})
