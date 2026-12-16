import { parse } from "postcss"

export function isLocalPrimitive(name: string): boolean {
  return /^--(?:nhsw|app-dark|app-held)-/.test(name)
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
          scope.name === "variant" &&
          scope.params === "sm"
        ) {
          if (state !== "sm") return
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
