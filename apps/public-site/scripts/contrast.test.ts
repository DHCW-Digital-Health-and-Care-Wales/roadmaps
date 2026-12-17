import { readFileSync } from "node:fs"
import {
  colourLiteralsOutsidePrimitives,
  contrast,
  resolvedRoles,
} from "@roadmaps/design-tokens/testing"
import { describe, expect, it } from "vitest"

const shared = readFileSync(
  new URL(import.meta.resolve("@roadmaps/design-tokens/tokens.css")),
  "utf8",
)
const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8")
const pages = ["surface", "surface-subtle"]
const darkFills = ["header", "primary", "primary-hover"]

it("keeps public colour literals in primitives", () => {
  expect(colourLiteralsOutsidePrimitives(css)).toEqual([])
})

describe.each(["light", "tablet"])("public contrast (%s)", (state) => {
  const roles = resolvedRoles(shared, css, state)
  function colour(name: string) {
    const value = roles[`--color-${name}`]
    if (!value) throw new Error(`Missing colour: ${name}`)
    return value
  }
  function check(fg: string, bg: string, minimum: number) {
    expect(
      contrast(colour(fg), colour(bg)),
      `${fg} on ${bg}`,
    ).toBeGreaterThanOrEqual(minimum)
  }

  it("keeps text legible on pages, tags, controls and shell", () => {
    for (const page of pages) {
      for (const text of ["foreground", "secondary", "heading", "action"]) {
        check(text, page, 4.5)
      }
    }
    for (const fill of darkFills) check("inverse", fill, 4.5)
    check("header", "surface", 4.5)
    check("tag-text", "tag", 4.5)
    check("tag-blue-text", "tag-blue", 4.5)
    check("focus-foreground", "focus", 4.5)
  })

  it("distinguishes field edges, organisation choices and icons", () => {
    for (const surface of pages) {
      for (const boundary of [
        "input",
        "border-strong",
        "action",
        "primary",
        "primary-hover",
      ]) {
        check(boundary, surface, 3)
      }
    }
    check("primary", "tag-blue", 3)
    check("action", "tag-blue", 3)
    for (const name of Object.keys(roles)) {
      if (name.startsWith("--color-category-")) {
        check("inverse", name.slice("--color-".length), 3)
      }
    }
  })

  it("shows the dark bar or ring on light fills and yellow on dark fills", () => {
    for (const fill of [...pages, "tag-blue"]) {
      check("focus-foreground", fill, 3)
    }
    for (const fill of darkFills) check("focus", fill, 3)
  })
})
