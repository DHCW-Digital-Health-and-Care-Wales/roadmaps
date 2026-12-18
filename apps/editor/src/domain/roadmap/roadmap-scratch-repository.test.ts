import { describe, expect, it } from "vitest"

import { collapseTagName, pendingTagKey } from "./roadmap-scratch-repository"

describe("pending tag name normalisation (STY-225 S1, STY-186 D9–D10)", () => {
  it("collapses runs of white space and trims ends", () => {
    expect(collapseTagName("  Wheelchair\t  users \r\n")).toBe(
      "Wheelchair users",
    )
    expect(collapseTagName("Gofalwyr   Cymru")).toBe("Gofalwyr Cymru")
  })

  it("keys pending tags by lower-cased, whitespace-collapsed English name", () => {
    expect(pendingTagKey("  Home   Visits  ")).toBe("home visits")
    expect(pendingTagKey("HOME visits")).toBe(pendingTagKey("home  visits"))
    expect(pendingTagKey("  Cymraeg Ŵ  ")).toBe("cymraeg ŵ")
  })
})
