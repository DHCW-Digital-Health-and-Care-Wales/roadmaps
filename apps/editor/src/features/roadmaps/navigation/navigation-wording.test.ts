import { describe, expect, it } from "vitest"

import { NAVIGATION_WORDING, navigationAudience } from "./navigation-wording"

describe("navigationAudience and NAVIGATION_WORDING (STY-219 D2)", () => {
  it.each([
    {
      label: "Google Sheets mode keeps Sheets wording regardless of flags",
      input: { isApiMode: false, canEditInTenant: false, hasPrivateCue: false },
      expected: "sheets",
    },
    {
      label: "Google Sheets mode ignores API permission and private-cue flags",
      input: { isApiMode: false, canEditInTenant: true, hasPrivateCue: true },
      expected: "sheets",
    },
    {
      label:
        "API mode editor with edit permission gets editor wording even without private cues",
      input: { isApiMode: true, canEditInTenant: true, hasPrivateCue: false },
      expected: "editor",
    },
    {
      label:
        "API mode member with a live private cue gets editor wording even before permissions update",
      input: { isApiMode: true, canEditInTenant: false, hasPrivateCue: true },
      expected: "editor",
    },
    {
      label:
        "API mode Viewer without edit permission or private cues gets viewer wording",
      input: { isApiMode: true, canEditInTenant: false, hasPrivateCue: false },
      expected: "viewer",
    },
  ] as const)("$label", ({ input, expected }) => {
    const audience = navigationAudience(input)
    expect(audience).toBe(expected)
    expect(NAVIGATION_WORDING[audience]).toBeDefined()
  })
})
