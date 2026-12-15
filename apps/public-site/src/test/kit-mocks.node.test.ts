// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest"

import { browser, building, dev } from "$app/env"
import { goto } from "$app/navigation"
import { asset, resolve as appResolve } from "$app/paths"
import { page } from "$app/state"
import {
  gotoCalls,
  resetKitMocks,
  resolve,
  setTestUrl,
} from "./kit-mocks.svelte.ts"

afterEach(() => {
  resetKitMocks()
})

describe("public-site $app/* Vitest mocks (node)", () => {
  it("resolves $app/env for SSR/node tests", () => {
    expect(browser).toBe(false)
    expect(dev).toBe(false)
    expect(building).toBe(false)
  })

  it("resolves paths and updates reactive page state without a DOM", async () => {
    expect(appResolve).toBe(resolve)
    expect(asset("Timeline.png")).toBe("/product-roadmaps/Timeline.png")
    expect(
      resolve("/[lang=lang]/[slug]/", { lang: "cy", slug: "nhs-app" }),
    ).toBe("/product-roadmaps/cy/nhs-app/")

    setTestUrl("http://localhost/product-roadmaps/cy/")
    expect(page.url.pathname).toBe("/product-roadmaps/cy/")
    expect(page.shallow).toBeNull()

    await goto("/product-roadmaps/en/?view=list", {
      replace: true,
      reset: false,
      shallow: true,
    })
    expect(page.url.pathname).toBe("/product-roadmaps/cy/")
    expect(page.url.search).toBe("")
    expect(page.shallow?.url.pathname).toBe("/product-roadmaps/en/")
    expect(page.shallow?.url.searchParams.get("view")).toBe("list")
    expect(gotoCalls).toHaveLength(1)

    await goto("/product-roadmaps/en/privacy/")
    expect(page.url.pathname).toBe("/product-roadmaps/en/privacy/")
    expect(page.shallow).toBeNull()
  })
})
