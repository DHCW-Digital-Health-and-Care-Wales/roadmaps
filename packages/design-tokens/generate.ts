import { readFileSync, writeFileSync } from "node:fs"

import { pin, selected, sources } from "./sources.ts"

const FONT_STACK =
  /^(?:"[\w -]+"|[a-zA-Z][\w-]*)(?:, (?:"[\w -]+"|[a-zA-Z][\w-]*))*$/

function expectedType(group: string, name: string) {
  if (group === "colours") return "color"
  if (name.startsWith("nhsw-font-weight-")) return "fontWeight"
  if (name.startsWith("nhsw-font-family-")) return "fontFamily"
  return "dimension"
}

function validLiteral(type: string, value: unknown) {
  if (type === "fontWeight")
    return typeof value === "number" && value >= 1 && value <= 1000
  if (typeof value !== "string") return false
  if (type === "color") return /^#[\da-fA-F]{6}$/.test(value)
  if (type === "dimension") return /^\d+(?:\.\d+)?(?:px|rem)$/.test(value)
  return FONT_STACK.test(value)
}

type TokenGroup = keyof typeof selected

function readValidatedToken(
  input: typeof sources,
  group: TokenGroup,
  name: string,
  types: Map<string, string>,
): { ref: string; type: string; value: unknown } {
  const ref = `${group}.tokens.json: ${name}`
  const file = input[group]
  const token = file[name]
  if (token === undefined) throw new Error(`${ref}: missing token`)
  const ownerCount = Object.values(input).filter((source) =>
    Object.hasOwn(source, name),
  ).length
  if (ownerCount > 1 || types.has(name)) {
    throw new Error(`${ref}: name collision`)
  }
  if (!token || typeof token !== "object" || !("$value" in token)) {
    throw new Error(`${ref}: expected a token with $value`)
  }
  const type = expectedType(group, name)
  if (("$type" in token ? token.$type : file.$type) !== type) {
    throw new Error(`${ref}: expected $type ${type}`)
  }
  return { ref, type, value: token.$value }
}

function validateAliasChain(
  name: string,
  aliases: Map<string, string>,
  types: Map<string, string>,
) {
  const path = new Set([name])
  let target = aliases.get(name)
  while (target) {
    const chain = [...path, target].join(" -> ")
    if (path.has(target)) throw new Error(`Circular reference: ${chain}`)
    if (!types.has(target)) throw new Error(`Unresolved reference: ${chain}`)
    if (types.get(target) !== types.get(name)) {
      throw new Error(`Incompatible types: ${chain}`)
    }
    path.add(target)
    target = aliases.get(target)
  }
}

export function generate(input: typeof sources): string {
  const primitives: string[] = []
  const roles: string[] = []
  const aliases = new Map<string, string>()
  const types = new Map<string, string>()
  for (const group of Object.keys(selected) as TokenGroup[]) {
    for (const name of selected[group]) {
      const { ref, type, value } = readValidatedToken(input, group, name, types)
      types.set(name, type)
      const target =
        typeof value === "string" && /^\{([\w-]+)\}$/.exec(value)?.[1]
      if (target) {
        aliases.set(name, target)
        roles.push(`  --dhcw-${name}: var(--dhcw-${target});`)
        continue
      }
      if (!validLiteral(type, value)) {
        throw new Error(
          `${ref}: unsupported ${type} value ${JSON.stringify(value)}`,
        )
      }
      primitives.push(`  --dhcw-source-${name}: ${String(value)};`)
      roles.push(`  --dhcw-${name}: var(--dhcw-source-${name});`)
    }
  }
  for (const name of aliases.keys()) {
    validateAliasChain(name, aliases, types)
  }
  return [
    `/* Generated from dhcw-design-system@${pin} by pnpm design-tokens:generate. */`,
    ":root {",
    ...primitives,
    "",
    ...roles,
    "}",
    "",
  ].join("\n")
}

if (import.meta.main) {
  const css = generate(sources)
  const output = new URL("./tokens.css", import.meta.url)
  if (process.argv.includes("--check")) {
    if (readFileSync(output, "utf8") !== css) {
      throw new Error(
        "Stale tokens.css: run pnpm design-tokens:generate and review the diff.",
      )
    }
  } else {
    writeFileSync(output, css)
  }
}
