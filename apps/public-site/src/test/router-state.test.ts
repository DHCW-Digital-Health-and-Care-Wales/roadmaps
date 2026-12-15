// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/svelte"
import { flushSync } from "svelte"
import { afterEach, describe, expect, it } from "vitest"
import { findOrganisation } from "../lib/roadmaps"
import {
  navigateTo,
  resolveDataPath,
  resolveHref,
  resolvePath,
  resolveViewPath,
  setOrgFilter,
} from "../lib/router.svelte"
import { NO_ORG_FILTER, type Organisation } from "../lib/types"
import { page } from "$app/state"
import { gotoCalls } from "./kit-mocks.svelte"
import LanguageProbe from "./language-probe.svelte"
import { renderWithLanguage, resetTestNavigation } from "./render-with-language"

const organisation = (id: string): Organisation => {
  const found = findOrganisation(id)
  if (!found) throw new Error(`The example data has no organisation ${id}`)
  return found
}

const cardiff = organisation("cavuhb")

afterEach(() => {
  resetTestNavigation()
})

describe("router.svelte", () => {
  it("exposes hasJs, view and org filter after mount", () => {
    renderWithLanguage(LanguageProbe, {
      url: "/product-roadmaps/en/producta/?view=list&org=cavuhb&all=no",
    })
    expect(screen.getByTestId("site-state").textContent).toBe(
      "js:list:cavuhb:only",
    )
  })

  it("updates the filter synchronously for flushSync and calls shallow replace goto", async () => {
    renderWithLanguage(LanguageProbe, {
      url: "/product-roadmaps/en/producta/#roadmap",
    })
    expect(screen.getByTestId("site-state").textContent).toBe(
      "js:cards:none:all",
    )

    let pending: Promise<void> = Promise.resolve()
    flushSync(() => {
      pending = setOrgFilter({ org: cardiff, includeNational: false })
    })

    // Updated synchronously before awaiting goto so keepInPlace can measure layout.
    expect(screen.getByTestId("site-state").textContent).toBe(
      "js:cards:cavuhb:only",
    )

    await pending
    expect(gotoCalls).toEqual([
      {
        url: "/product-roadmaps/en/producta/?org=cavuhb&all=no#roadmap",
        options: { replace: true, reset: false, shallow: true },
      },
    ])
    expect(window.location.search).toBe("?org=cavuhb&all=no")
    expect(window.location.hash).toBe("#roadmap")
    expect(page.url.search).toBe("")
    expect(page.shallow?.url.search).toBe("?org=cavuhb&all=no")

    // Clearing the filter restores an unfiltered URL.
    await setOrgFilter(NO_ORG_FILTER)
    expect(screen.getByTestId("site-state").textContent).toBe(
      "js:cards:none:all",
    )
    expect(window.location.search).toBe("")
  })

  it("skips redundant navigation when already at the target URL", async () => {
    renderWithLanguage(LanguageProbe, {
      url: "/product-roadmaps/en/producta/?org=cavuhb",
    })
    await setOrgFilter({ org: cardiff, includeNational: true })
    await navigateTo("en/producta/?org=cavuhb", { reset: false })
    expect(gotoCalls).toHaveLength(0)

    await navigateTo("cy/producta/?org=cavuhb", { reset: false })
    expect(gotoCalls).toHaveLength(1)
    await waitFor(() => {
      expect(screen.getByTestId("route").textContent).toBe("cy producta")
    })
  })

  it("resolves paths with $app/paths resolve()", () => {
    expect(resolvePath("en", null)).toBe("/product-roadmaps/en/")
    expect(
      resolvePath("cy", "producta", { org: cardiff, includeNational: false }),
    ).toBe("/product-roadmaps/cy/producta/?org=cavuhb&all=no")
    expect(resolveDataPath("producta")).toBe(
      "/product-roadmaps/producta/roadmap.json",
    )
    expect(
      resolveViewPath("en", "producta", "list", {
        org: cardiff,
        includeNational: true,
      }),
    ).toBe("/product-roadmaps/en/producta/?view=list&org=cavuhb")
    expect(resolveHref("en/privacy/")).toBe("/product-roadmaps/en/privacy/")
  })
})
