import { describe, expect, it } from "vitest"

import { resolve } from "$app/paths"

import { resolveHashPath, withSearch } from "./resolve-route"

describe("resolveHashPath", () => {
  it("prefixes a runtime pathname with the resolved root without expanding route syntax", () => {
    expect(resolveHashPath("/")).toBe("#/")
    expect(resolveHashPath("/dhcw/roadmaps/producta")).toBe(
      "#/dhcw/roadmaps/producta",
    )
    expect(resolveHashPath("families")).toBe("#/families")
    expect(resolveHashPath("/dhcw/roadmaps/[untrusted]")).toBe(
      "#/dhcw/roadmaps/[untrusted]",
    )
  })

  it("preserves or normalises an optional search string", () => {
    expect(resolveHashPath("/dhcw/roadmaps/producta", "?tab=now")).toBe(
      "#/dhcw/roadmaps/producta?tab=now",
    )
    expect(resolveHashPath("/dhcw/roadmaps/producta", "tab=now")).toBe(
      "#/dhcw/roadmaps/producta?tab=now",
    )
    expect(resolveHashPath("/dhcw/roadmaps/producta", "")).toBe(
      "#/dhcw/roadmaps/producta",
    )
  })
})

describe("withSearch", () => {
  it("appends defined query parameters to a resolved route and leaves empty searches untouched", () => {
    const signIn = resolve("/(gate)/sign-in")
    expect(withSearch(signIn, { returnTo: undefined })).toBe("#/sign-in")
    expect(withSearch(signIn, { returnTo: "/auth/signed-in" })).toBe(
      "#/sign-in?returnTo=%2Fauth%2Fsigned-in",
    )
  })
})
