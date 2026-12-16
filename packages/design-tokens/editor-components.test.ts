import { readFileSync } from "node:fs"
import { createRequire } from "node:module"

import { parse } from "postcss"
import { expect, it } from "vitest"

// Component values not yet published in the token JSON (ADR-022).
const editor = parse(
  readFileSync(
    new URL("../../apps/editor/src/styles/globals.css", import.meta.url),
    "utf8",
  ),
)
const copies: {
  name: string
  file: string
  reference: string
  value: string
}[] = []
editor.walkDecls(/^--nhsw-/, (decl) => {
  let source = decl.prev()
  while (
    source &&
    !(source.type === "comment" && source.text.startsWith("@source "))
  ) {
    source = source.prev()
  }
  const ref = decl.next()
  if (
    source?.type !== "comment" ||
    ref?.type !== "comment" ||
    ref.text.startsWith("@source ")
  ) {
    throw decl.error(`${decl.prop}: expected @source and a trailing reference`)
  }
  copies.push({
    name: decl.prop,
    file: source.text.slice("@source ".length),
    reference: ref.text,
    value: decl.value
      .replace(/\s+/g, " ")
      .replace(/\( /g, "(")
      .replace(/ \)/g, ")"),
  })
})

it.each(copies)(
  "$name matches $file: $reference",
  ({ file, reference, value }) => {
    const path = createRequire(import.meta.url).resolve(
      `dhcw-design-system/${file}`,
    )
    // These declarations are plain CSS after removing Sass line comments. Fail
    // on a move to an alias or a more complex expression rather than compiling Sass.
    const source = parse(
      readFileSync(path, "utf8").replace(/^\s*\/\/.*$/gm, ""),
    )
    const split = reference.lastIndexOf(" ")
    const block = split < 0 ? "" : reference.slice(0, split)
    const property = reference.slice(split + 1)
    const matches: string[] = []
    source.walkDecls(property, (decl) => {
      const parent = decl.parent
      if (parent?.type === "root" && block === "") matches.push(decl.value)
      if (parent?.type === "rule" && parent.selector === block)
        matches.push(decl.value)
      if (
        parent?.type === "atrule" &&
        `@${parent.name} ${parent.params}` === block
      )
        matches.push(decl.value)
    })
    expect(matches).toEqual([value])
  },
)
