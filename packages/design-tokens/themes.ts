import { parse } from "postcss"

function luminance(hex: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!match) throw new Error(`Not a #rrggbb colour: ${hex}`)
  const [r = 0, g = 0, b = 0] = match.slice(1).map((channel) => {
    const value = parseInt(channel, 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The WCAG 2 contrast ratio of two `#rrggbb` colours. */
export function contrast(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05)
}

export function isLocalPrimitive(name: string): boolean {
  return /^--(?:nhsw|app-dark|app-held|app-category)-/.test(name)
}

const COLOUR_LITERAL =
  /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(|\b(?:white|black|red|green|blue|yellow|grey|gray)\b/i

export function colourLiteralsOutsidePrimitives(css: string): string[] {
  const literals: string[] = []
  parse(css).walkDecls(({ prop, value, source }) => {
    // Custom property names such as --dhcw-nhsw-colour-tag-grey-text aren't colours.
    if (
      !isLocalPrimitive(prop) &&
      COLOUR_LITERAL.test(value.replace(/--[\w-]+/g, ""))
    ) {
      literals.push(`${String(source?.start?.line)}: ${prop}: ${value}`)
    }
  })
  return literals
}

// The theme scopes in globals.css and index.css, not a general CSS cascade.
export function resolvedRoles(shared: string, local: string, state: string) {
  const values = new Map<string, string>()
  for (const css of [shared, local]) {
    parse(css).walkDecls(/^--/, (declaration) => {
      const { parent, prop, value } = declaration
      if (prop.endsWith("-*")) return // Tailwind's default scale resets
      if (parent?.type === "rule") {
        if (parent.selector === ".dark") {
          if (state !== "dark") return
        } else if (parent.selector === '[data-navigation="folded"]') {
          if (state !== "folded") return
        } else if (!["html", ":root"].includes(parent.selector)) {
          throw declaration.error(`Unrecognised theme selector for ${prop}`)
        }
      } else if (parent?.type !== "atrule" || parent.name !== "theme") {
        throw declaration.error(`Unrecognised theme scope for ${prop}`)
      }
      for (
        let scope = parent.parent;
        scope && scope.type !== "root";
        scope = scope.parent
      ) {
        if (scope.type === "atrule" && scope.name === "layer") continue
        if (
          scope.type === "atrule" &&
          scope.name === "media" &&
          scope.params === "(--tablet)"
        ) {
          if (state !== "tablet") return
          continue
        }
        const condition =
          scope.type === "atrule" ? `@${scope.name}` : scope.type
        throw declaration.error(`Unrecognised ${condition} around ${prop}`)
      }
      values.set(prop, value.replace(/\s+/g, " ").trim())
    })
  }

  function resolve(name: string, path: string[]): string {
    const value = values.get(name)
    const chain = [...path, name]
    if (path.includes(name))
      throw new Error(`${state}: Circular reference: ${chain.join(" -> ")}`)
    if (value === undefined)
      throw new Error(`${state}: Unresolved reference: ${chain.join(" -> ")}`)
    return value.replace(/var\(\s*(--[\w-]+)\s*\)/g, (_, target: string) =>
      resolve(target, chain),
    )
  }

  const roles: Record<string, string> = {}
  for (const name of values.keys()) {
    if (!name.startsWith("--dhcw-source-") && !isLocalPrimitive(name)) {
      roles[name] = resolve(name, [])
    }
  }
  return roles
}
