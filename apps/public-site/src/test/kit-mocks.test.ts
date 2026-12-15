// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"

import { browser } from "$app/env"
import { goto } from "$app/navigation"
import { resolve as appResolve } from "$app/paths"
import { page } from "$app/state"
import { gotoCalls, resetKitMocks, resolve } from "./kit-mocks.svelte.ts"

afterEach(() => {
  resetKitMocks()
})

describe("public-site $app/* Vitest mocks (jsdom)", () => {
  it("reports browser=true and updates history and reactive page state on full goto", async () => {
    expect(browser).toBe(true)
    expect(appResolve).toBe(resolve)

    const target = resolve("/[lang=lang]/privacy/", { lang: "en" })
    await goto(target, { replace: true, reset: false })

    expect(page.url.pathname).toBe("/product-roadmaps/en/privacy/")
    expect(page.shallow).toBeNull()
    expect(window.location.pathname).toBe("/product-roadmaps/en/privacy/")
    expect(gotoCalls).toHaveLength(1)
  })

  it("updates only page.shallow on shallow goto, keeping page.url unchanged until a full navigation", async () => {
    await goto("/product-roadmaps/en/?org=cavuhb", {
      replace: true,
      reset: false,
      shallow: true,
    })

    expect(page.url.pathname).toBe("/product-roadmaps/en/")
    expect(page.url.search).toBe("")
    expect(page.shallow?.url.pathname).toBe("/product-roadmaps/en/")
    expect(page.shallow?.url.search).toBe("?org=cavuhb")
    expect(window.location.search).toBe("?org=cavuhb")

    await goto("/product-roadmaps/cy/")
    expect(page.url.pathname).toBe("/product-roadmaps/cy/")
    expect(page.shallow).toBeNull()
  })
})
