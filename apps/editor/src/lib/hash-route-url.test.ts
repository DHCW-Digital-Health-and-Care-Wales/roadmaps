import { describe, expect, it } from "vitest"

import {
  buildSearch,
  isActiveRoutePath,
  parseHashRouteUrl,
} from "./hash-route-url"

describe("parseHashRouteUrl", () => {
  it("parses pathname, search, searchParams and href from a hash route URL", () => {
    const parsed = parseHashRouteUrl(
      new URL("http://localhost/#/dhcw/roadmaps/a?x=1&returnTo=%2Faccount"),
    )

    expect(parsed.pathname).toBe("/dhcw/roadmaps/a")
    expect(parsed.search).toBe("?x=1&returnTo=%2Faccount")
    expect(parsed.searchParams.get("x")).toBe("1")
    expect(parsed.searchParams.get("returnTo")).toBe("/account")
    expect(parsed.href).toBe("/dhcw/roadmaps/a?x=1&returnTo=%2Faccount")
  })

  it.each([
    ["no hash", "http://localhost/"],
    ["bare #", "http://localhost/#"],
    ["root hash #/", "http://localhost/#/"],
    ["root hash under a base path", "http://localhost/roadmaps/#/"],
    ["in-page anchor fragment", "http://localhost/#main-content"],
  ])("resolves %s to the root route", (_label, raw) => {
    const parsed = parseHashRouteUrl(new URL(raw))

    expect(parsed.pathname).toBe("/")
    expect(parsed.search).toBe("")
    expect([...parsed.searchParams.entries()]).toEqual([])
    expect(parsed.href).toBe("/")
  })

  it.each([
    [
      "a path with nested fragment",
      "http://localhost/#/a#main-content",
      { pathname: "/a", search: "", href: "/a" },
    ],
    [
      "a path with search and nested fragment",
      "http://localhost/#/a?x=1#main-content",
      { pathname: "/a", search: "?x=1", href: "/a?x=1" },
    ],
    [
      "a trailing empty question mark",
      "http://localhost/#/a?",
      { pathname: "/a", search: "", href: "/a" },
    ],
    [
      "an empty parameter value (kept for invitation tokens)",
      "http://localhost/#/invitations/accept?token=",
      {
        pathname: "/invitations/accept",
        search: "?token=",
        href: "/invitations/accept?token=",
      },
    ],
    [
      "a non-hash URL passed in tests",
      "http://localhost/dhcw/families?view=compact",
      {
        pathname: "/dhcw/families",
        search: "?view=compact",
        href: "/dhcw/families?view=compact",
      },
    ],
  ])("handles %s", (_label, raw, expected) => {
    const parsed = parseHashRouteUrl(new URL(raw))

    expect(parsed.pathname).toBe(expected.pathname)
    expect(parsed.search).toBe(expected.search)
    expect(parsed.href).toBe(expected.href)
  })

  it.each([
    ["base path with trailing slash", "http://localhost/roadmaps/", "/"],
    ["base path without trailing slash", "http://localhost/roadmaps", "/"],
    ["base path with bare #", "http://localhost/roadmaps/#", "/"],
    [
      "base path with in-page fragment",
      "http://localhost/roadmaps/#main-content",
      "/",
    ],
    [
      "base path with hash route",
      "http://localhost/roadmaps/#/families",
      "/families",
    ],
    [
      "base path with non-hash sub-route",
      "http://localhost/roadmaps/dhcw/families",
      "/dhcw/families",
    ],
    [
      "sibling path sharing prefix is not stripped",
      "http://localhost/roadmaps-other/",
      "/roadmaps-other/",
    ],
  ])("strips a non-root base path for %s", (_label, raw, expectedPathname) => {
    expect(parseHashRouteUrl(new URL(raw), "/roadmaps/").pathname).toBe(
      expectedPathname,
    )
    expect(parseHashRouteUrl(new URL(raw), "/roadmaps").pathname).toBe(
      expectedPathname,
    )
  })
})

describe("buildSearch", () => {
  it("omits undefined values and returns an empty string when none remain", () => {
    expect(buildSearch({})).toBe("")
    expect(buildSearch({ error: undefined, returnTo: undefined })).toBe("")
  })

  it("builds an encoded query string from defined entries", () => {
    expect(
      buildSearch({
        error: "not_invited",
        returnTo: "/dhcw/families",
        ignored: undefined,
      }),
    ).toBe("?error=not_invited&returnTo=%2Fdhcw%2Ffamilies")
  })

  it("keeps empty-string values that were explicitly passed", () => {
    expect(buildSearch({ token: "" })).toBe("?token=")
  })
})

describe("isActiveRoutePath", () => {
  it.each([
    ["/", "/", true],
    ["/", "#/", true],
    ["/dhcw", "/dhcw", true],
    ["/dhcw/", "/dhcw", true],
    ["/dhcw", "/dhcw/", true],
    ["/dhcw/families", "/dhcw/families/", true],
    ["/dhcw/families", "#/dhcw/families", true],
    ["/dhcw/families/", "#/dhcw/families?tab=1#top", true],
    ["/dhcw/families", "/dhcw", false],
    ["/dhcw", "/dhcw/families", false],
    ["/dhcw/roadmaps/a", "/dhcw/roadmaps/b", false],
  ])("isActiveRoutePath(%j, %j) === %s", (current, target, expected) => {
    expect(isActiveRoutePath(current, target)).toBe(expected)
  })
})
