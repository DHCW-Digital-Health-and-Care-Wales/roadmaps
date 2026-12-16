// Scope the editor's shared and local tokens to each prototype, not the page.
import { readFile } from "node:fs/promises"

const root = new URL("../../../../", import.meta.url)
const BLOCK = /^(:root|@theme inline|\.dark) \{\n([\s\S]*?)^\}/gm

async function tokenBlocks(file, required) {
  const css = await readFile(new URL(file, root), "utf8")
  const blocks = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(BLOCK)]
  for (const selector of required)
    if (!blocks.some(([, blockSelector]) => blockSelector === selector))
      throw new Error(`no ${selector} block of tokens found in ${file}`)
  return blocks
}

export async function appTokens({ lightSelector, darkSelector }, indent = "") {
  const scopes = {
    ":root": lightSelector,
    "@theme inline": lightSelector,
    ".dark": darkSelector,
  }
  const shared = await tokenBlocks("packages/design-tokens/tokens.css", [
    ":root",
  ])
  const editor = await tokenBlocks(
    "apps/editor/src/styles/globals.css",
    Object.keys(scopes),
  )
  return [...shared, ...editor]
    .map(([, selector, body]) => {
      const declarations = body
        .replace(/\s*\n\s*/g, " ")
        .split(";")
        .map((declaration) => declaration.trim())
        .filter(Boolean)
        .map((declaration) => `${indent}  ${declaration};`)
      return [`${scopes[selector]} {`, ...declarations, `${indent}}`].join("\n")
    })
    .join(`\n${indent}`)
}
