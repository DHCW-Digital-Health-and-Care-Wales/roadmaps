import { describe, expect, it } from "vitest"

import { inCheckout } from "./markdown-helpers.ts"

describe("inCheckout", () => {
  const isInCheckout = inCheckout(
    ["README.md", "docs/a/b.md", "docs/link"],
    new Map([["docs/link", "docs/a"]]),
  )

  it.each([
    ["docs/a/b.md", true],
    ["docs/a", true],
    ["docs/a/", true],
    ["docs/c/../a/b.md", true],
    [".", true],
    ["docs/link/b.md", true],
    ["docs/link/", true],
    ["docs/a/b", false],
    ["README.md/", false],
    ["docs/link/c.md", false],
    ["docs/empty/", false],
    ["../outside.md", false],
  ])("reads %s as in a checkout: %s", (path, expected) => {
    expect(isInCheckout(path)).toBe(expected)
  })
})
