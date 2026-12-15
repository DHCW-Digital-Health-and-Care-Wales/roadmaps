// @vitest-environment jsdom
import { render } from "@testing-library/svelte"
import { afterEach, describe, expect, it } from "vitest"

import { browser } from "$app/env"
import { afterNavigate, beforeNavigate, goto } from "$app/navigation"
import { resolve as appResolve } from "$app/paths"
import { page } from "$app/state"
import { gotoCalls, resetKitMocks, resolve } from "./kit-mocks.svelte.ts"
import NavHooksHarness from "./nav-hooks-harness.svelte"

afterEach(() => {
  resetKitMocks()
})

describe("public-site $app/* Vitest mocks (jsdom)", () => {
  it("reports browser=true and updates history and reactive page state on goto", async () => {
    expect(browser).toBe(true)
    expect(appResolve).toBe(resolve)

    const seen: string[] = []
    afterNavigate((nav) => {
      if (nav.to) seen.push(nav.to.url.pathname)
    })

    const target = resolve("/[lang=lang]/privacy/", { lang: "en" })
    await goto(target, { replace: true, reset: false })

    expect(page.url.pathname).toBe("/product-roadmaps/en/privacy/")
    expect(window.location.pathname).toBe("/product-roadmaps/en/privacy/")
    expect(seen).toEqual(["/product-roadmaps/en/privacy/"])
    expect(gotoCalls).toHaveLength(1)
  })

  it("honours beforeNavigate cancellation", async () => {
    beforeNavigate((nav) => {
      nav.cancel()
    })

    await goto("/product-roadmaps/cy/")

    expect(page.url.pathname).toBe("/product-roadmaps/en/")
    expect(gotoCalls).toHaveLength(0)
  })

  it("unsubscribes beforeNavigate, onNavigate and afterNavigate on component unmount", async () => {
    const events: string[] = []
    const { unmount } = render(NavHooksHarness, {
      props: {
        onBefore: (path: string) => events.push(`before:${path}`),
        onNav: (path: string) => events.push(`on:${path}`),
        onAfter: (path: string) => events.push(`after:${path}`),
        onEffectAfter: (path: string) => events.push(`effect-after:${path}`),
      },
    })

    await goto("/product-roadmaps/cy/")
    expect(events).toEqual([
      "before:/product-roadmaps/cy/",
      "on:/product-roadmaps/cy/",
      "after:/product-roadmaps/cy/",
      "effect-after:/product-roadmaps/cy/",
    ])

    unmount()
    await goto("/product-roadmaps/en/privacy/")
    expect(events).toHaveLength(4)
  })
})
