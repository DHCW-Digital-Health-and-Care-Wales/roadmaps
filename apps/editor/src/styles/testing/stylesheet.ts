/**
 * A reader for `globals.css`, enough for its tests: one declaration per line, as
 * Prettier formats it. Test-only.
 */

/** A custom property or plain declaration. */
interface Declaration {
  /** The enclosing top-level block: `:root`, `.dark`, `@theme inline`, … */
  block: string
  name: string
  value: string
  line: number
}

const CUSTOM_PROPERTY = /^(--[\w-]+):\s*(.+?);\s*(?:\/\*.*?\*\/)?$/
const PROPERTY = /^([a-z-]+):\s*(.+?);$/

export function readStylesheet(css: string): {
  declarations: Declaration[]
  properties: Declaration[]
} {
  const declarations: Declaration[] = []
  const properties: Declaration[] = []
  const blocks: string[] = []
  let inComment = false
  // A declaration Prettier wrapped over several lines, joined until its `;`.
  let pending: { text: string; line: number } | undefined

  css.split("\n").forEach((raw, index) => {
    let line = index + 1
    let text = raw.trim()
    if (pending) {
      pending.text += ` ${text}`
      if (!text.includes(";")) return
      ;({ text, line } = pending)
      text = text
        .replace(/\(\s+/g, "(")
        .replace(/\s+\)/g, ")")
        .replace(/\s+/g, " ")
      pending = undefined
    } else if (/^(?:--[\w-]+|[a-z-]+):/.test(text) && !text.includes(";")) {
      pending = { text, line }
      return
    }
    if (inComment) {
      if (text.includes("*/")) inComment = false
      return
    }
    if (text.startsWith("/*")) {
      if (!text.includes("*/")) inComment = true
      return
    }
    if (text.endsWith("{")) {
      blocks.push(text.slice(0, -1).trim())
      return
    }
    if (text === "}") {
      blocks.pop()
      return
    }
    const block = blocks[0] ?? ""
    const custom = CUSTOM_PROPERTY.exec(text)
    if (custom) {
      const [, name = "", value = ""] = custom
      declarations.push({ block, name, value, line })
      return
    }
    const property = PROPERTY.exec(text)
    if (property) {
      const [, name = "", value = ""] = property
      properties.push({ block, name, value, line })
    }
  })

  return { declarations, properties }
}

const COLOUR_LITERAL =
  /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(|\b(?:white|black|red|green|blue|yellow|grey|gray)\b/i

/**
 * Whether a value holds a colour literal: hex, a colour function or a common named
 * colour. Custom property names (`--dhcw-nhsw-colour-tag-grey-text`) don't count.
 */
export function hasColourLiteral(value: string): boolean {
  return COLOUR_LITERAL.test(value.replace(/--[\w-]+/g, ""))
}

/** The names a value refers to through `var(--name)`, fallbacks included. */
export function references(value: string): string[] {
  return [...value.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1] ?? "")
}
