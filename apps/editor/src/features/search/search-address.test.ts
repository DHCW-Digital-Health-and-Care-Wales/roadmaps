import { describe, expect, it } from "vitest"

import { validateSearchAddress } from "./search-address"
import { isSearch, MAX_SEARCH_LENGTH } from "./search-query"

describe("validateSearchAddress", () => {
  it.each([
    ["words", { q: "appointment letters" }, "appointment letters"],
    ["a number, as the router reads one", { q: 2025 }, "2025"],
    ["a true, as the router reads one", { q: true }, "true"],
    ["a list", { q: ["a", "b"] }, '["a","b"]'],
    ["nothing", {}, undefined],
  ])("reads %s as text", (_name, search, q) => {
    expect(validateSearchAddress(search).q).toBe(q)
  })

  it("keeps the filters, whatever their IDs", () => {
    expect(validateSearchAddress({ q: "a", tag: 2025, for: "gone" })).toEqual({
      q: "a",
      tag: "2025",
      for: "gone",
    })
  })

  it("cuts what is longer than a box holds, and drops what isn't the search", () => {
    expect(
      validateSearchAddress({ q: "x".repeat(5_000), token: "secret" }),
    ).toEqual({ q: "x".repeat(MAX_SEARCH_LENGTH) })
  })
})

describe("isSearch (D7)", () => {
  it.each([
    ["letters", true],
    ["-letters", true],
    ["", false],
    ["   ", false],
    ['""', false],
  ])("reads %j as a search: %s", (typed, expected) => {
    expect(isSearch(typed)).toBe(expected)
  })
})
