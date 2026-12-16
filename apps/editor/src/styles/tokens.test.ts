import { isLocalPrimitive } from "@roadmaps/design-tokens/testing"
import shared from "@roadmaps/design-tokens/tokens.css?raw"
import { describe, expect, it } from "vitest"

import { FOCUS_UTILITIES, SHADOW_TOKENS, TEXT_TOKENS } from "@/lib/utils"

import css from "./globals.css?raw"
import {
  hasColourLiteral,
  readStylesheet,
  references,
} from "./testing/stylesheet"

const { declarations, properties } = readStylesheet(css)

describe("token tiers (ADR-010)", () => {
  const primitiveBlocks = new Set(
    declarations.filter((d) => isLocalPrimitive(d.name)).map((d) => d.block),
  )

  it("declares primitives only on :root, never per theme", () => {
    expect([...primitiveBlocks]).toEqual([":root"])
  })

  it("holds colour literals only in primitives", () => {
    const literals = [
      ...declarations.filter((d) => !isLocalPrimitive(d.name)),
      ...properties,
    ]
      .filter((d) => hasColourLiteral(d.value))
      .map((d) => `${String(d.line)}: ${d.name}: ${d.value}`)
    expect(literals).toEqual([])
  })

  it("makes every semantic token a var() reference", () => {
    const semantic = declarations.filter(
      (d) =>
        (d.block === ":root" || d.block === ".dark") &&
        !isLocalPrimitive(d.name),
    )
    expect(semantic.length).toBeGreaterThan(40)
    const literal = semantic
      .filter((d) => !/^var\(--[\w-]+\)$/.test(d.value))
      .map((d) => `${d.block} ${d.name}: ${d.value}`)
    expect(literal).toEqual([])
  })

  it("refers only to declared properties", () => {
    const declared = new Set(
      [...readStylesheet(shared).declarations, ...declarations].map(
        (d) => d.name,
      ),
    )
    const unknown = [...declarations, ...properties]
      .flatMap((d) => references(d.value))
      .filter((name) => !declared.has(name))
    expect(unknown).toEqual([])
  })

  it("defines exactly the type, shadow and focus names `cn` merges by", () => {
    const theme = declarations.filter((d) => d.block === "@theme inline")
    const text = theme
      .map((d) => /^--text-([\w-]+?)$/.exec(d.name)?.[1])
      .filter((name) => name !== undefined && !name.includes("--"))
    const shadows = theme
      .map((d) => /^--shadow-([\w-]+)$/.exec(d.name)?.[1])
      .filter((name) => name !== undefined)
    const utilities = [...css.matchAll(/^@utility ([\w-]+)/gm)].map(
      (match) => match[1],
    )
    expect(text).toEqual([...TEXT_TOKENS])
    expect(shadows).toEqual([...SHADOW_TOKENS])
    expect(utilities).toEqual([...FOCUS_UTILITIES])
  })
})
