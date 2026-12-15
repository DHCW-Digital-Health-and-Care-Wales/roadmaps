import { describe, expect, it } from "vitest"
import { handle } from "../hooks.server"
import { params } from "../params"
import { findOrganisation } from "./roadmaps"
import { NO_ORG_FILTER, type Organisation } from "./types"
import {
  dataPathFor,
  orgFilterFromSearch,
  pathFor,
  relativeDataPathFor,
  relativePathFor,
  routeFromPath,
  sameOrgFilter,
  sameRoute,
  stripBase,
  viewFromSearch,
  withOrgFilter,
} from "./router"

describe("routeFromPath", () => {
  it.each([
    ["/product-roadmaps/", null, null],
    ["/product-roadmaps/index.html", null, null],
    ["/product-roadmaps", null, null],
    ["/elsewhere/en/producta/", null, null],
    ["/product-roadmaps/en/", "en", null],
    ["/product-roadmaps/cy", "cy", null],
    ["/product-roadmaps/cy/index.html", "cy", null],
    ["/product-roadmaps/en/producta/", "en", "producta"],
    ["/product-roadmaps/cy/producta", "cy", "producta"],
    ["/product-roadmaps/en/producta/index.html", "en", "producta"],
    ["/product-roadmaps/en/cy/", "en", "cy"],
    ["/product-roadmaps/en/%E0/", "en", "%E0"],
    ["/product-roadmaps/producta/", null, "producta"],
  ])("%s gives %s and %s", (path, lang, slug) => {
    expect(routeFromPath(path)).toEqual({ lang, slug })
  })
})

describe("viewFromSearch", () => {
  it.each([
    ["", "cards"],
    ["?view=cards", "cards"],
    ["?view=LIST", "cards"],
    ["?view=list", "list"],
    ["?x=1&view=list", "list"],
  ])("%s gives %s", (search, view) => {
    expect(viewFromSearch(search)).toBe(view)
  })
})

describe("pathFor", () => {
  it("puts every page under its language", () => {
    expect(pathFor("en", null)).toBe("/product-roadmaps/en/")
    expect(pathFor("cy", "producta")).toBe("/product-roadmaps/cy/producta/")
  })

  it("publishes data once for both languages", () => {
    expect(dataPathFor("producta")).toBe(
      "/product-roadmaps/producta/roadmap.json",
    )
  })
})

// An organisation the example data names.
const organisation = (id: string): Organisation => {
  const found = findOrganisation(id)
  if (!found) throw new Error(`The example data has no organisation ${id}`)
  return found
}
const cardiff = organisation("cavuhb")
const national = organisation("national")

describe("orgFilterFromSearch", () => {
  it.each([
    ["", NO_ORG_FILTER],
    ["?org=cavuhb", { org: cardiff, includeNational: true }],
    ["?view=list&org=cavuhb&all=no", { org: cardiff, includeNational: false }],
    ["?org=cavuhb&all=yes", { org: cardiff, includeNational: true }],
    ["?org=national&all=no", { org: national, includeNational: true }],
    ["?org=CAVUHB", NO_ORG_FILTER],
    ["?org=nowhere&all=no", NO_ORG_FILTER],
    ["?org=wast", NO_ORG_FILTER],
    ["?all=no", NO_ORG_FILTER],
  ])("%s gives %o", (search, filter) => {
    expect(orgFilterFromSearch(search)).toEqual(filter)
  })
})

describe("withOrgFilter", () => {
  const page = "/product-roadmaps/en/producta/"

  it("adds the filter, keeping other params and the hash", () => {
    expect(
      withOrgFilter(`${page}?view=list#roadmap`, {
        org: cardiff,
        includeNational: false,
      }),
    ).toBe(`${page}?view=list&org=cavuhb&all=no#roadmap`)
    expect(withOrgFilter(page, { org: national, includeNational: false })).toBe(
      `${page}?org=national`,
    )
  })

  it("replaces or removes a filter already there", () => {
    expect(
      withOrgFilter(`${page}?org=cavuhb&all=no`, {
        org: organisation("sbuhb"),
        includeNational: true,
      }),
    ).toBe(`${page}?org=sbuhb`)
    expect(withOrgFilter(`${page}?org=cavuhb&all=no`, NO_ORG_FILTER)).toBe(page)
  })

  it("round-trips through orgFilterFromSearch", () => {
    const filter = { org: organisation("sbuhb"), includeNational: false }
    const href = withOrgFilter(page, filter)
    expect(orgFilterFromSearch(href.slice(href.indexOf("?")))).toEqual(filter)
  })
})

describe("stripBase and relative paths", () => {
  it.each([
    ["/product-roadmaps/en/producta/", "en/producta/"],
    ["/product-roadmaps/", ""],
    ["/product-roadmaps", ""],
    ["/elsewhere/en/", null],
  ])("stripBase(%s) -> %s", (pathname, expected) => {
    expect(stripBase(pathname)).toBe(expected)
  })

  it("builds app-relative paths for pages and JSON data", () => {
    expect(relativePathFor("en", null)).toBe("en/")
    expect(relativePathFor("cy", "producta")).toBe("cy/producta/")
    expect(relativeDataPathFor("producta")).toBe("producta/roadmap.json")
  })

  it("compares filters and routes by value", () => {
    expect(
      sameOrgFilter(
        { org: cardiff, includeNational: true },
        { org: cardiff, includeNational: true },
      ),
    ).toBe(true)
    expect(
      sameOrgFilter(
        { org: cardiff, includeNational: true },
        { org: cardiff, includeNational: false },
      ),
    ).toBe(false)
    expect(
      sameRoute({ lang: "cy", slug: "a" }, { lang: "cy", slug: "a" }),
    ).toBe(true)
    expect(
      sameRoute({ lang: "en", slug: "a" }, { lang: "cy", slug: "a" }),
    ).toBe(false)
  })
})

describe("SvelteKit 3 lang param matcher", () => {
  it.each([
    ["en", { value: "en" }],
    ["cy", { value: "cy" }],
  ] as const)("accepts %s", (value, expected) => {
    expect(params.lang["~standard"].validate(value)).toEqual(expected)
  })

  it.each(["fr", "EN", "", "en-GB"])("rejects %s", (value) => {
    const result = params.lang["~standard"].validate(value)
    expect("issues" in result && Boolean(result.issues?.length)).toBe(true)
  })
})

describe("hooks.server handle", () => {
  it.each([
    ["/product-roadmaps/cy/", '<html lang="cy">'],
    ["/product-roadmaps/cy/producta/", '<html lang="cy">'],
    ["/product-roadmaps/en/producta/", '<html lang="en">'],
    ["/product-roadmaps/", '<html lang="en">'],
    ["/product-roadmaps/404", '<html lang="en">'],
  ])("sets html lang for %s", async (pathname, expected) => {
    const event = {
      url: new URL(`http://localhost${pathname}`),
    } as Parameters<typeof handle>[0]["event"]

    const response = await handle({
      event,
      resolve: async (_event, opts) => {
        const html = await opts?.transformPageChunk?.({
          html: '<html lang="%lang%">',
          done: true,
        })
        return new Response(html ?? "")
      },
    })

    expect(await response.text()).toBe(expected)
  })
})
