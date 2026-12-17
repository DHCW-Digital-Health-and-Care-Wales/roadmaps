import { readFileSync } from "node:fs"
import { createRequire } from "node:module"

import { parse } from "postcss"
import { expect, it } from "vitest"

import { generate } from "./generate.ts"
import { selected, sources } from "./sources.ts"
import { resolvedRoles } from "./themes.ts"

const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8")

it("reproduces the committed stylesheet from the pin", () => {
  expect(generate(sources)).toBe(css)
})

it.each([
  ["colours", "nhswales-focus-colour", undefined, "missing token"],
  ["colours", "nhswales-focus-colour", {}, "expected a token with $value"],
  [
    "colours",
    "nhswales-focus-colour",
    { $value: { hex: "#ffee00" } },
    "unsupported color",
  ],
  [
    "colours",
    "nhswales-focus-colour",
    { $value: "16px", $type: "dimension" },
    "expected $type color",
  ],
  [
    "colours",
    "nhsw-colour-input-border",
    { $value: "{removed}" },
    "Unresolved reference",
  ],
  [
    "colours",
    "nhswales-focus-colour",
    { $value: "{nhsw-colour-input-focus}" },
    "Circular reference",
  ],
  [
    "colours",
    "nhsw-colour-input-border",
    { $value: "{nhsw-space-4}" },
    "Incompatible types",
  ],
  ["spacing", "nhsw-gutter", { $value: 16 }, "unsupported dimension"],
  [
    "typography",
    "nhsw-font-weight-bold",
    { $type: "fontWeight", $value: "bold" },
    "unsupported fontWeight",
  ],
  [
    "typography",
    "nhsw-font-family-base",
    { $type: "fontFamily", $value: ["Arial"] },
    "unsupported fontFamily",
  ],
] as const)("rejects %s.%s set to %j: %s", (group, name, token, reason) => {
  const input = structuredClone(sources)
  input[group][name] = token
  expect(() => generate(input)).toThrow(name)
  expect(() => generate(input)).toThrow(reason)
})

it("rejects a selected name supplied by two files", () => {
  const input = structuredClone(sources)
  input.spacing["nhswales-focus-colour"] = { $value: "4px" }
  expect(() => generate(input)).toThrow(/nhswales-focus-colour: name collision/)
})

// Read the actual declarations, not the generator's intermediate values. A
// wrong alias is drift even when both targets currently have the same value.
function checkSources(stylesheet: string) {
  const declarations = new Map<string, string>()
  parse(stylesheet).walkDecls((declaration) => {
    expect(declaration.parent).toMatchObject({
      type: "rule",
      selector: ":root",
    })
    expect(declarations.has(declaration.prop), declaration.prop).toBe(false)
    declarations.set(declaration.prop, declaration.value)
  })
  for (const [group, names] of Object.entries(selected)) {
    const upstream = createRequire(import.meta.url)(
      `dhcw-design-system/src/tokens/${group}.tokens.json`,
    ) as Record<string, { $value: string | number }>
    for (const name of names) {
      const ref = `${group}.tokens.json: ${name}`
      const token = upstream[name]
      if (!token) throw new Error(`Missing ${ref}`)
      const literal = String(token.$value)
      const role = `--dhcw-${name}`
      if (literal.startsWith("{")) {
        expect(declarations.get(role), ref).toBe(
          `var(--dhcw-${literal.slice(1, -1)})`,
        )
      } else {
        const primitive = `--dhcw-source-${name}`
        expect(declarations.get(primitive), ref).toBe(literal)
        expect(declarations.get(role), ref).toBe(`var(${primitive})`)
      }
    }
  }
}

it("matches each selected primitive and semantic mapping to the published JSON", () => {
  checkSources(css)
})

it.each([
  [/--dhcw-source-nhswales-focus-colour: [^;]+;/, "", "nhswales-focus-colour"],
  [
    /--dhcw-source-nhsw-line-height-h1-mobile: [^;]+;/,
    "--dhcw-source-nhsw-line-height-h1-mobile: 2.375px;",
    "nhsw-line-height-h1-mobile",
  ],
  [
    /var\(--dhcw-nhswales-secondary-border-colour\)/,
    "var(--dhcw-nhswales-secondary-text-colour)",
    "nhsw-colour-input-border",
  ],
])("identifies drift at %s", (before, after, name) => {
  expect(() => {
    checkSources(css.replace(before, after))
  }).toThrow(name)
})

it("keeps the approved role while a component copy follows a new pin", () => {
  const local = `:root {
    --nhsw-dashboard-nav-active: #123456;
    --app-held-sidebar-accent: #0056b3;
    --sidebar-accent: var(--app-held-sidebar-accent);
  }`
  expect(resolvedRoles("", local, "light")).toEqual({
    "--sidebar-accent": "#0056b3",
  })
})

it("does not let an unmodelled condition hide a changed base role", () => {
  const local = `
    :root { --block-gap: 9rem; }
    @media (min-width: 40rem) {
      @layer base { :root { --block-gap: 2.5rem; } }
    }
  `
  expect(() => resolvedRoles("", local, "light")).toThrow(
    /Unrecognised.*@media.*--block-gap/,
  )
})

it.each([
  ["--dhcw-source-missing", "Unresolved reference"],
  ["--link", "Circular reference"],
])("identifies the theme and broken reference through %s", (target, reason) => {
  const local = `
    :root { --link: var(--ink); --ink: #123456; }
    .dark { --ink: var(${target}); }
  `
  expect(resolvedRoles("", local, "light")["--link"]).toBe("#123456")
  expect(() => resolvedRoles("", local, "dark")).toThrow(
    `dark: ${reason}: --link -> --ink -> ${target}`,
  )
})

const approved = createRequire(import.meta.url)("./approved.json") as {
  shared: Record<string, string>
  editor: Record<string, string>
  dark: Record<string, string>
  folded: Record<string, string>
  "public-site": Record<string, string>
  tablet: Record<string, string>
}

it.each([
  ["editor", "src/styles/globals.css", "light"],
  ["editor", "src/styles/globals.css", "dark"],
  ["editor", "src/styles/globals.css", "folded"],
  ["public-site", "src/index.css", "light"],
  ["public-site", "src/index.css", "tablet"],
] as const)(
  "%s %s (%s) keeps approved shared and local roles",
  (app, file, theme) => {
    const root = new URL(`../../apps/${app}/`, import.meta.url)
    const exported = createRequire(new URL("package.json", root)).resolve(
      "@roadmaps/design-tokens/tokens.css",
    )
    expect(readFileSync(exported, "utf8")).toBe(css)
    const local = readFileSync(new URL(file, root), "utf8")
    const expected = {
      ...approved.shared,
      ...approved[app],
      ...(theme === "light" ? {} : approved[theme]),
    }
    expect(
      resolvedRoles(css, local, theme),
      `${app} ${theme}: update packages/design-tokens/approved.json with intentional theme changes, never with a pin bump (ADR-022).`,
    ).toEqual(expected)
  },
)
