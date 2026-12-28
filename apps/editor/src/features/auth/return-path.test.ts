import { describe, expect, it } from "vitest"

import { returnPathOf, safeReturnPath, SIGNED_IN_PATH } from "./return-path"

describe("safeReturnPath (STY-109 D7, D14)", () => {
  it.each([
    ["/", "/"],
    ["/dhcw/", "/dhcw/"],
    ["/dhcw/roadmaps/producta", "/dhcw/roadmaps/producta"],
    // Shareable snapshot deep links survive sign-in with queries stripped (STY-188 D5, STY-229 S8).
    [
      "/dhcw/roadmaps/producta/snapshots/019b0000-0000-7000-8000-000000001001",
      "/dhcw/roadmaps/producta/snapshots/019b0000-0000-7000-8000-000000001001",
    ],
    [
      "/dhcw/roadmaps/producta/snapshots/019b0000-0000-7000-8000-000000001001?from=meeting",
      "/dhcw/roadmaps/producta/snapshots/019b0000-0000-7000-8000-000000001001",
    ],
    // Both versions of a comparison are in its path, so they survive it too (STY-278 S7).
    [
      "/dhcw/roadmaps/producta/compare/019b0000-0000-7000-8000-000000001002/019b0000-0000-7000-8000-000000001001",
      "/dhcw/roadmaps/producta/compare/019b0000-0000-7000-8000-000000001002/019b0000-0000-7000-8000-000000001001",
    ],
    // So is that it was started from a saved version, not the shared draft (STY-286 S7).
    [
      "/dhcw/roadmaps/producta/snapshots/019b0000-0000-7000-8000-000000001002/compare/019b0000-0000-7000-8000-000000001001",
      "/dhcw/roadmaps/producta/snapshots/019b0000-0000-7000-8000-000000001002/compare/019b0000-0000-7000-8000-000000001001",
    ],
    ["/account", "/account"],
    [SIGNED_IN_PATH, SIGNED_IN_PATH],
    // A query is no part of where the tab goes back to (D14).
    ["/dhcw/families?token=secret", "/dhcw/families"],
    [`/${"a".repeat(511)}`, `/${"a".repeat(511)}`],
  ])("keeps %j as %j", (raw, path) => {
    expect(safeReturnPath(raw)).toBe(path)
  })

  it.each([
    ["an absolute address", "https://evil.example/"],
    ["a protocol-relative address", "//evil.example/"],
    ["a backslash after the slash", "/\\evil.example/"],
    ["a backslash anywhere", "/dhcw\\families"],
    ["a script address", "javascript:alert(1)"],
    ["a relative path", "dhcw/families"],
    ["a fragment", "/dhcw#x"],
    ["a space", "/dhcw families"],
    ["a tab", "/dhcw\tfamilies"],
    ["a line break", "/dhcw\n"],
    ["a control character", "/dhcw\u0000"],
    ["an invisible format character", "/dhcw\u200b"],
    ["a non-breaking space", "/dhcw\u00a0"],
    ["a path longer than 512 characters", `/${"a".repeat(512)}`],
    ["the empty string", ""],
    ["sign-in itself", "/sign-in"],
    ["sign-in, with a query", "/sign-in?returnTo=%2Fsign-in"],
    ["the callback", "/auth/callback"],
    ["the callback, with a query", "/auth/callback?returnTo=%2F"],
    [
      "an invitation's page, its token gone (STY-112 D9)",
      "/invitations/accept",
    ],
    ["an invitation's page, with a token", "/invitations/accept?token=t"],
    ["an invitation's page, in another case", "/Invitations/Accept"],
    ["a number", 42],
    ["nothing", undefined],
  ])("refuses %s, falling back to /", (_name, raw) => {
    expect(safeReturnPath(raw)).toBe("/")
  })
})

describe("returnPathOf (STY-109 D14)", () => {
  it("is the pathname alone, never a query that holds a secret", () => {
    const location = { pathname: "/dhcw/families", searchStr: "?token=x" }

    expect(returnPathOf(location)).toBe("/dhcw/families")
  })

  it("refuses what safeReturnPath refuses", () => {
    expect(returnPathOf({ pathname: "/sign-in" })).toBe("/")
  })
})
