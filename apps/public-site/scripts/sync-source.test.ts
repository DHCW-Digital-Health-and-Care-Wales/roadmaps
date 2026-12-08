import { describe, expect, it } from "vitest"
import { DEFAULT_SHEET_ID, readSyncSource } from "./sync-source.ts"

const api = (origin: string, slug = "dhcw") => ({
  ROADMAPS_SOURCE: "api",
  ROADMAPS_API_ORIGIN: origin,
  ROADMAPS_TENANT_SLUG: slug,
})

describe("readSyncSource", () => {
  it.each([
    ["unset", {}, []],
    ["sheets", { ROADMAPS_SOURCE: "sheets" }, []],
  ])("reads the Google Sheet when the source is %s", (_case, env, argv) => {
    expect(readSyncSource(env, argv)).toEqual({
      kind: "sheets",
      sheetId: DEFAULT_SHEET_ID,
      includeDisabled: false,
    })
  })

  it("keeps the sheet's SHEET_ID and --include-disabled", () => {
    expect(
      readSyncSource({ SHEET_ID: "other" }, ["--include-disabled"]),
    ).toEqual({ kind: "sheets", sheetId: "other", includeDisabled: true })
  })

  it.each([
    ["https://roadmaps.example", "https://roadmaps.example"],
    ["https://roadmaps.example:8443", "https://roadmaps.example:8443"],
    ["http://127.0.0.1:8000", "http://127.0.0.1:8000"],
    ["http://127.0.0.1", "http://127.0.0.1"],
    ["http://[::1]:8000", "http://[::1]:8000"],
  ])("reads the API at the bare origin %s", (origin, expected) => {
    expect(readSyncSource(api(origin), [])).toEqual({
      kind: "api",
      tenantSlug: "dhcw",
      url: new URL(`${expected}/api/v1/public/dhcw/roadmaps`),
    })
  })

  it.each([
    ["an empty source", { ROADMAPS_SOURCE: "" }],
    ["an unknown source", { ROADMAPS_SOURCE: "API" }],
    ["no origin", { ROADMAPS_SOURCE: "api", ROADMAPS_TENANT_SLUG: "dhcw" }],
    [
      "no tenant",
      { ROADMAPS_SOURCE: "api", ROADMAPS_API_ORIGIN: "https://a.example" },
    ],
    ["an origin that is no URL", api("roadmaps.example")],
    ["a path", api("https://roadmaps.example/api")],
    ["a trailing slash", api("https://roadmaps.example/")],
    ["a query", api("https://roadmaps.example?a=1")],
    ["a fragment", api("https://roadmaps.example#a")],
    ["userinfo", api("https://user:secret@roadmaps.example")],
    ["a default port written out", api("https://roadmaps.example:443")],
    ["an upper-case host", api("https://Roadmaps.example")],
    ["plain HTTP", api("http://roadmaps.example")],
    ["HTTP to localhost", api("http://localhost:8000")],
    ["HTTP to a short loopback address", api("http://127.1:8000")],
    ["HTTP to another loopback address", api("http://127.0.0.2:8000")],
    ["another scheme", api("ftp://roadmaps.example")],
    ["a one-letter tenant", api("https://a.example", "d")],
    ["a 64-letter tenant", api("https://a.example", "d".repeat(64))],
    ["an upper-case tenant", api("https://a.example", "DHCW")],
    ["a tenant with a slash", api("https://a.example", "dhcw/x")],
    ["a tenant with dots", api("https://a.example", "..")],
    ["a tenant with a doubled hyphen", api("https://a.example", "a--b")],
    ["a tenant ending in a hyphen", api("https://a.example", "ab-")],
  ])("refuses %s", (_case, env) => {
    expect(() => readSyncSource(env, [])).toThrow()
  })

  it("refuses --include-disabled from the API, which serves publications alone", () => {
    expect(() =>
      readSyncSource(api("https://a.example"), ["--include-disabled"]),
    ).toThrow(/--include-disabled/)
  })

  it("names the setting it refuses but never its value", () => {
    expect(() =>
      readSyncSource(api("https://user:secret@roadmaps.example"), []),
    ).toThrow(/^(?!.*secret).*ROADMAPS_API_ORIGIN/s)
  })

  it("admits a tenant of 2 and of 63 characters", () => {
    for (const slug of ["ab", "a".repeat(63)]) {
      expect(readSyncSource(api("https://a.example", slug), [])).toMatchObject({
        tenantSlug: slug,
      })
    }
  })
})
