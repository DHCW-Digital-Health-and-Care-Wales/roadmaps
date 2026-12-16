import { isLocalPrimitive } from "@roadmaps/design-tokens/testing"
import { describe, expect, it } from "vitest"

import { readStylesheet } from "./testing/stylesheet"

/**
 * Every stylesheet under `src/`, as text. Vitest reads a stylesheet as empty unless
 * `vite.config.ts` lists its extension under `test.css.include`, so a glob extension
 * missing there reads as empty and fails "reads every stylesheet as text".
 */
const stylesheets = import.meta.glob<string>(
  "/src/**/*.{css,scss,sass,less,styl,stylus,pcss,postcss}",
  { query: "?raw", import: "default", eager: true },
)

const GLOBALS = "/src/styles/globals.css"
const css = stylesheets[GLOBALS] ?? ""

describe("stylesheet discipline (ADR-010)", () => {
  it("keeps globals.css the only editor stylesheet", () => {
    expect(Object.keys(stylesheets)).toEqual([GLOBALS])
  })

  it("reads every stylesheet as text", () => {
    const empty = Object.entries(stylesheets)
      .filter(([, text]) => text.trim() === "")
      .map(([path]) => path)
    expect(empty).toEqual([])
  })

  it("makes every @theme colour a var() of a semantic token", () => {
    const { declarations } = readStylesheet(css)
    const semantic = new Set(
      declarations
        .filter((d) => d.block === ":root" || d.block === ".dark")
        .filter((d) => !isLocalPrimitive(d.name))
        .map((d) => d.name),
    )
    const colours = declarations.filter(
      (d) => d.block.startsWith("@theme") && d.name.startsWith("--color-"),
    )
    expect(colours.length).toBeGreaterThan(40)
    const offTheme = colours
      .filter((d) => {
        const token = /^var\((--[\w-]+)\)$/.exec(d.value)?.[1]
        return token === undefined || !semantic.has(token)
      })
      .map((d) => `${d.name}: ${d.value}`)
    expect(offTheme).toEqual([])
  })
})
