import { MediaQuery } from "svelte/reactivity"
import { describe, expect, it } from "vitest"

import { matchMediaQueries } from "@/test/media-query"

import {
  DESKTOP_WIDTH,
  REDUCED_MOTION,
  TABLET_WIDTH,
  WIDER_THAN_A_PHONE,
} from "./media-queries"

describe("media-queries", () => {
  it("exports the editor's standard media query strings", () => {
    expect(WIDER_THAN_A_PHONE).toBe("(min-width: 40rem)")
    expect(TABLET_WIDTH).toBe("(min-width: 48rem)")
    expect(DESKTOP_WIDTH).toBe("(min-width: 64rem)")
    expect(REDUCED_MOTION).toBe("(prefers-reduced-motion: reduce)")
  })

  it("matches queries configured by matchMediaQueries through Svelte's MediaQuery", () => {
    matchMediaQueries(DESKTOP_WIDTH)

    expect(new MediaQuery(DESKTOP_WIDTH).current).toBe(true)
    expect(new MediaQuery(TABLET_WIDTH).current).toBe(false)
  })
})
