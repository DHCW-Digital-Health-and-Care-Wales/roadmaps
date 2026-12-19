import { type Declaration, parse } from "postcss"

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

const BASE_THEME_SELECTORS = new Set(["html", ":root"])
const STATE_THEME_SELECTORS = new Map<string, string>([
  [".dark", "dark"],
  ['[data-navigation="folded"]', "folded"],
])

function appliesToDirectParent(declaration: Declaration, state: string) {
  const { parent, prop } = declaration
  if (parent?.type === "rule") {
    const requiredState = STATE_THEME_SELECTORS.get(parent.selector)
    if (requiredState !== undefined) return state === requiredState
    if (BASE_THEME_SELECTORS.has(parent.selector)) return true
    throw declaration.error(`Unrecognised theme selector for ${prop}`)
  }
  if (parent?.type === "atrule" && parent.name === "theme") return true
  throw declaration.error(`Unrecognised theme scope for ${prop}`)
}

function appliesToEnclosingScopes(declaration: Declaration, state: string) {
  const { parent, prop } = declaration
  for (
    let scope = parent?.parent;
    scope && scope.type !== "root";
    scope = scope.parent
  ) {
    if (scope.type === "atrule" && scope.name === "layer") continue
    if (
      scope.type === "atrule" &&
      scope.name === "media" &&
      scope.params === "(--tablet)"
    ) {
      if (state !== "tablet") return false
      continue
    }
    const condition = scope.type === "atrule" ? `@${scope.name}` : scope.type
    throw declaration.error(`Unrecognised ${condition} around ${prop}`)
  }
  return true
}

// The theme scopes in globals.css and index.css, not a general CSS cascade.
export function resolvedRoles(shared: string, local: string, state: string) {
  const values = new Map<string, string>()
  for (const css of [shared, local]) {
    parse(css).walkDecls(/^--/, (declaration) => {
      if (declaration.prop.endsWith("-*")) return // Tailwind's default scale resets
      if (
        !appliesToDirectParent(declaration, state) ||
        !appliesToEnclosingScopes(declaration, state)
      ) {
        return
      }
      values.set(
        declaration.prop,
        declaration.value.replace(/\s+/g, " ").trim(),
      )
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
