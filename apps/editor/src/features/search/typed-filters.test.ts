import { describe, expect, it } from "vitest"

import { type ChoiceNames, nameOf } from "./choice-names"
import type { ChoiceKey, Filters } from "./filters"
import { type NamesRead, readSearch, toAddress } from "./typed-filters"

const called = (en: string, cy = "") => nameOf({ en, cy })
const names: ChoiceNames = {
  in: new Map([
    ["now", called("Now", "Nawr")],
    ["not-doing", called("Not doing", "Ddim yn gwneud")],
  ]),
  tag: new Map([
    ["cyber", called("Cyber security", "Seiber")],
    ["cyber-2", called("Cyber skills", "Seiber")],
    ["plus", called("C++")],
    ["old", nameOf({ en: "Old", cy: "Hen" }, { retired: true })],
  ]),
  for: new Map([
    [
      "cavuhb",
      nameOf(
        { en: "Cardiff and Vale", cy: "Caerdydd a’r Fro" },
        { others: [{ en: "CAVUHB", cy: "" }] },
      ),
    ],
  ]),
  family: new Map(),
  category: new Map(),
  lead: new Map([["sian", called("Siân Letters", "Siân Letters")]]),
  is: new Map([["not-public", called("Not public yet")]]),
  missing: new Map([["welsh", called("Welsh", "Cymraeg")]]),
  roadmap: new Map([["app", called("NHS Wales App", "Ap GIG Cymru")]]),
}
const read = (
  typed: string,
  chosen: Filters = {},
  howRead: (key: ChoiceKey) => NamesRead = () => "all",
) => readSearch(typed, chosen, names, howRead)

describe("readSearch", () => {
  it.each<[string, string, Filters, string]>([
    [
      "filters among words",
      'tag:"cyber security" in:now letters',
      { tag: ["cyber"], in: ["now"] },
      "letters",
    ],
    ["a name in the other language", "in:nawr", { in: ["now"] }, ""],
    [
      "a name by its word in the code",
      "in:not-doing",
      { in: ["not-doing"] },
      "",
    ],
    [
      "a name without its case, accents or curly apostrophe",
      'lead:“sian LETTERS” for:"caerdydd a\'r fro"',
      { for: ["cavuhb"], lead: ["sian"] },
      "",
    ],
    ["an abbreviation", "for:cavuhb", { for: ["cavuhb"] }, ""],
    ["a filter in capitals", "TAG:old", { tag: ["old"] }, ""],
    ["a name that is punctuation in part", "tag:c++", { tag: ["plus"] }, ""],
    [
      "a quote still open",
      'letters tag:"cyber security',
      { tag: ["cyber"] },
      "letters",
    ],
    ["one name of several", "tag:seiber", { tag: ["cyber", "cyber-2"] }, ""],
    [
      "one filter twice, and one chosen already",
      "in:now in:now tag:old",
      { in: ["now"], tag: ["old"] },
      "",
    ],
    [
      "what to leave out, beside words to",
      '-tag:old -letters -roadmap:"ap gig cymru" -title:"by post" tag:old',
      {
        tag: ["old"],
        "-tag": ["old"],
        "-roadmap": ["app"],
        "-title": ["by post"],
      },
      "-letters",
    ],
    [
      "a title's words as typed",
      'title:Llythyrau title:"by  post, or not" scan',
      { title: ["Llythyrau", "by post, or not"] },
      "scan",
    ],
  ])("reads %s (S1, S2, S3, S4, S6)", (_name, typed, filters, text) => {
    expect(read(typed, { tag: [] })).toEqual({
      words: text,
      text,
      filters: { tag: [], ...filters },
      unknown: [],
      waiting: false,
      allRead: true,
      named: expect.any(Array) as unknown,
      pending: [],
    })
  })

  it("keeps those that name something as typed, for another page to read", () => {
    expect(read('letters TAG:seiber tag:new -title:"by post').named).toEqual([
      "TAG:seiber",
      '-title:"by post"',
    ])
  })

  it.each([
    "https://example.test/tag:old",
    "12:30",
    "foo:bar -foo:bar",
    'note:"see tag:old"',
    '"about tag:old" letters',
    "(tag:old)",
    "--tag:old",
    "tag:",
    'tag:""',
    "-tag:",
    "title: letters",
    'title:"..."',
    "constructor:old",
  ])("reads %s as words, and says nothing of it (S5)", (typed) => {
    expect(read(typed)).toMatchObject({
      words: typed,
      text: typed,
      filters: {},
      unknown: [],
    })
  })

  it.each([
    ["letters tag:cyber", "letters cyber", "tag", false, "cyber"],
    ['-tag:"old news" in:now', '-"old news"', "tag", true, "old news"],
    ["tag:-old", "old", "tag", false, "-old"],
    ['tag:"scan lett', '"scan lett', "tag", false, "scan lett"],
    ["tag:\u0301", "", "tag", false, "\u0301"],
  ])(
    "searches for the value of %s as words, and keeps it as typed (S5)",
    (typed, words, name, leftOut, value) => {
      expect(read(typed)).toMatchObject({
        words,
        text: typed.replace(" in:now", ""),
        unknown: [{ name, leftOut, value }],
      })
    },
  )

  it("says nothing of a value whose names aren't read, and doesn't settle one of several", () => {
    const unread = (key: ChoiceKey) => (key === "tag" ? "never" : "all")
    expect(read("tag:new letters", {}, unread)).toMatchObject({
      text: "tag:new letters",
      unknown: [],
      waiting: true,
      allRead: false,
    })
    expect(read("tag:old in:now", {}, unread)).toMatchObject({
      text: "",
      filters: { tag: ["old"], in: ["now"] },
      waiting: false,
      allRead: false,
    })
    expect(read("in:now title:a", {}, unread).allRead).toBe(true)
    expect(read("tag:new letters", {}, () => "before")).toMatchObject({
      words: "new letters",
      unknown: [],
      waiting: false,
      allRead: false,
    })
  })
})

describe("toAddress", () => {
  // The tags aren't all read; what is fixed in the code is.
  const asked = read(
    '-in:now letters tag:seiber tag:"cyber security',
    { tag: ["cyber"] },
    (key) => (key === "tag" ? "before" : "all"),
  )
  const kept = { tag: ["cyber"], "-in": ["now"] }

  it("keeps as typed what may yet choose more, beside any change to the rest (S4)", () => {
    expect(toAddress(asked, asked.text, asked.filters)).toEqual({
      text: 'tag:seiber tag:"cyber security" letters',
      filters: kept,
    })
    const chosen = {
      ...asked.filters,
      "-in": [],
      tag: [...(asked.filters.tag ?? []), "old"],
    }
    expect(toAddress(asked, '"by po', chosen)).toEqual({
      text: 'tag:seiber tag:"cyber security" "by po',
      filters: { tag: ["cyber", "old"], "-in": [] },
    })
  })

  it("keeps only the rest of what one chose, where some of it is taken away", () => {
    expect(
      toAddress(asked, "letters", { ...asked.filters, tag: ["cyber"] }),
    ).toEqual({ text: 'tag:"cyber security" letters', filters: kept })
    expect(toAddress(asked, "", {})).toEqual({ text: "", filters: {} })
  })
})
