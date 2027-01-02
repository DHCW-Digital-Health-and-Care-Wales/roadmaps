import { describe, expect, it } from "vitest"

import {
  filterAddress,
  type Filters,
  filtersIn,
  MAX_CHOICES,
  toggled,
} from "./filters"

describe("filtersIn (S6)", () => {
  it.each<[string, Record<string, unknown>, Filters]>([
    ["several IDs under a key", { tag: "a,b" }, { tag: ["a", "b"] }],
    ["an ID that nothing may have", { for: "gone" }, { for: ["gone"] }],
    ["a number, as the router reads one", { tag: 2025 }, { tag: ["2025"] }],
    ["a true, as the router reads one", { is: true }, { is: ["true"] }],
    [
      "a key written twice, as the router reads it",
      { tag: ["a", 2] },
      { tag: ["a", "2"] },
    ],
    ["blanks and repeats once", { tag: " a ,,a", lead: " , " }, { tag: ["a"] }],
    [
      "no key but the filters'",
      { q: "words", constructor: "a", "--tag": "b" },
      {},
    ],
  ])("reads %s", (_name, address, filters) => {
    expect(filtersIn(address)).toEqual(filters)
  })

  it("reads only so many under a key", () => {
    const tag = Array.from({ length: 10_000 }, (_, at) => String(at)).join(",")
    expect(filtersIn({ tag }).tag).toHaveLength(MAX_CHOICES)
  })

  it("reads as many titles as a box holds, over both keys (STY-326)", () => {
    const title = Array.from({ length: 300 }, (_, at) =>
      String(at % 9).repeat(at),
    )
    const read = filtersIn({ title, "-title": title.join(",") })
    const typed = [...(read.title ?? []), ...(read["-title"] ?? [])]
    expect(typed.map((each) => `title:${each}`).join("")).toHaveLength(300)
    const own = "a".repeat(200)
    expect(filtersIn({ title: own, "-title": [own, "b"] })).toEqual({
      title: [own],
      "-title": ["a".repeat(300 - 200 - 2 * "title:".length)],
    })
  })

  it.each<[string, Filters]>([
    ["what is left out", { tag: ["a"], "-tag": ["b", "c"] }],
    ["a comma", { title: ["letters, texts", "1,000"] }],
    ["a backslash, beside a comma or not", { title: ["a\\,b", "c\\", "\\d"] }],
    ["what the address itself uses", { "-title": ['&tag=x#?"%2C'] }],
  ])("reads back a title or a filter with %s (STY-326)", (_name, filters) => {
    expect(filtersIn({ ...filterAddress(filters) })).toEqual(filters)
  })

  it("reads back what it writes, which leaves out a filter with nothing chosen", () => {
    const filters = { tag: ["a", "b"], in: ["now"], family: [] }
    const address = filterAddress(filters)
    expect(address).toEqual({ in: "now", tag: "a,b" })
    expect(filtersIn({ ...address })).toEqual({ in: ["now"], tag: ["a", "b"] })
  })
})

describe("toggled", () => {
  it("makes a choice beside the others, and takes back one made", () => {
    const one = toggled({ in: ["now"] }, "tag", "a")
    expect(one).toEqual({ in: ["now"], tag: ["a"] })
    expect(toggled(one, "tag", "a")).toEqual({ in: ["now"], tag: [] })
  })
})
