import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"

import { Linter } from "eslint"
import tseslint from "typescript-eslint"
import { describe, expect, it } from "vitest"

/**
 * The rules that hold the editor's boundaries allow two exceptions, each listed with why
 * beside it. Any other inline directive that could switch one off is reported here, so it
 * fails `pnpm test` even though ESLint itself honours it.
 */
const SWATCH = "/src/features/roadmaps/components/roadmap-swatch.tsx"
const DIALOGS = "/tests/e2e/fixtures/dialogs.ts"
const ALLOWED = [
  // ADR-010's data colour: a roadmap's or family's own, set only by `RoadmapSwatch`.
  { path: SWATCH, directive: "eslint-disable-next-line no-restricted-syntax" },
  // A timer the page runs to end a held closing animation, not a pause a test waits out.
  { path: DIALOGS, directive: "eslint-disable-next-line tests/no-fixed-pause" },
]

/**
 * Rules a directive must not name, and directives that name none switch off all: the
 * design rules (`build/design-token-lint.ts`, ADR-010), primitive ownership
 * (`build/primitive-restyle-lint.ts`, CHO-108), the layering and its expressions
 * (`build/layering-lint.ts`, ADR-002), the confined globals, the copy rule (ADR-008), the
 * React Compiler and `react-hooks/*` rules (`build/react-compiler-lint.ts`), the ban on
 * fixed pauses, and the cognitive-complexity, intra-file duplication and nesting limits
 * (`eslint.base.ts`, CHO-119, CHO-135). `no-restricted-syntax` is also the E2E rules'
 * (`build/e2e-lint.ts`).
 */
const GUARDED_RULES =
  /\bno-restricted-(?:syntax|imports|globals)\b|\b(?:better-tailwindcss|layering|shadcn|react-compiler|react-hooks)\/|\bi18next\/no-literal-string\b|\btests\/no-fixed-pause\b|\bsonarjs\/(?:cognitive-complexity|no-identical-functions|no-duplicated-branches|no-all-duplicated-branches)\b|\bmax-depth\b/

const EDITOR = join(import.meta.dirname, "..")

/** Every module of these folders and the editor root is linted; `build/fixtures` is not, nor generated code. */
const LINTED = ["src", "tests", "build", "public"]
const UNLINTED = new Set(["/src/routeTree.gen.ts"])
const MODULE = /\.(?:[cm]?[jt]s|[jt]sx)$/

/**
 * Every linted module, as text. Read from disk, not with `import.meta.glob`, which
 * `pnpm knip` counts as importing every module, so that none would ever be reported
 * unused.
 */
const sources = [
  ...readdirSync(EDITOR, { withFileTypes: true }),
  ...LINTED.flatMap((folder) =>
    readdirSync(join(EDITOR, folder), { recursive: true, withFileTypes: true }),
  ),
]
  .filter((entry) => entry.isFile() && MODULE.test(entry.name))
  .map((entry) => join(entry.parentPath, entry.name))
  .map((file): [string, string] => [
    `/${relative(EDITOR, file)}`,
    readFileSync(file, "utf8"),
  ])
  .filter(
    ([path]) => !UNLINTED.has(path) && !path.startsWith("/build/fixtures/"),
  )

interface Directive {
  path: string
  directive: string
  reason: string | undefined
}

/** ESLint's inline configuration comments, as ESLint reads them. */
const DIRECTIVE =
  /^(eslint(?:-disable(?:-next-line|-line)?|-enable)?)(?:\s+([\s\S]*))?$/

/** ESLint with no rules: it parses each module as `pnpm lint` does. */
const linter = new Linter({ configType: "flat" })
const PARSE_ONLY: Linter.Config[] = [
  {
    files: ["**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
]

/**
 * ESLint's inline configuration comments (`eslint-disable…`, `eslint-enable` and
 * `eslint`), found by parsing, so a comment's every line counts and a comment-like
 * string does not.
 */
function directives(path: string, text: string): Directive[] {
  linter.verify(text, PARSE_ONLY, path.replace(/^\//, ""))
  return linter
    .getSourceCode()
    .getAllComments()
    .flatMap(({ value }) => {
      const [, kind, rest = ""] = DIRECTIVE.exec(value.trim()) ?? []
      if (kind === undefined) return []
      // ESLint ends the rule list at a ` -- reason`.
      const [rules = "", reason] = rest.split(/\s-{2,}\s/)
      return [
        {
          path,
          directive: `${kind} ${rules.replace(/\s+/g, " ").trim()}`.trim(),
          reason: reason?.trim(),
        },
      ]
    })
}

/** Whether a directive can switch off a guarded rule. */
function touchesGuardedRules({ directive }: Directive): boolean {
  const [kind = "", ...rules] = directive.split(" ")
  return rules.length === 0
    ? kind !== "eslint-enable"
    : GUARDED_RULES.test(rules.join(" "))
}

const all = sources.flatMap(([path, text]) => directives(path, text))

describe("lint rule exceptions", () => {
  it("reads every linted folder's directives", () => {
    expect(sources.map(([path]) => path)).toEqual(
      expect.arrayContaining([
        SWATCH,
        DIALOGS,
        "/build/e2e-lint.ts",
        "/public/theme-init.js",
        "/eslint.config.ts",
      ]),
    )
    expect(all.length).toBeGreaterThan(ALLOWED.length)
  })

  it("allows only the listed exceptions", () => {
    const found = all
      .filter(touchesGuardedRules)
      .map(({ path, directive }) => ({ path, directive }))
    expect(found).toEqual(ALLOWED)
  })

  it("gives each exception its reason", () => {
    const reasons = Object.fromEntries(
      all.filter(touchesGuardedRules).map((d) => [d.path, d.reason]),
    )
    expect(reasons[SWATCH]).toMatch(/^ADR-010's data-colour exception/)
    expect(reasons[DIALOGS]).toMatch(/^Not a pause a test waits out/)
  })

  it("recognises every way to switch a rule off", () => {
    const found = directives(
      "x.tsx",
      [
        "// eslint-disable-next-line no-restricted-syntax -- why",
        "/* eslint-disable better-tailwindcss/no-unknown-classes */",
        "/* eslint-disable */",
        "const a = 1 // eslint-disable-line",
        "/* eslint no-restricted-syntax: off */",
        '/* eslint react-hooks/exhaustive-deps: "off",',
        '   "better-tailwindcss/no-unknown-classes": "off" */',
        "// eslint-disable-next-line react-refresh/only-export-components -- why",
        "// eslint-disable-next-line no-restricted-imports -- why",
        "// eslint-disable-next-line @typescript-eslint/no-restricted-imports",
        "// eslint-disable-next-line layering/no-restricted-import-expressions",
        "// eslint-disable-next-line no-restricted-globals",
        "// eslint-disable-next-line i18next/no-literal-string",
        "// eslint-disable-next-line shadcn/no-restyle",
        "// eslint-disable-next-line tests/no-fixed-pause",
        "// eslint-disable-next-line react-compiler/no-manual-memo",
        "// eslint-disable-next-line react-compiler/no-hookless-use-function",
        "// eslint-disable-next-line react-hooks/refs",
        "// eslint-disable-next-line sonarjs/cognitive-complexity -- why",
        "// eslint-disable-next-line sonarjs/no-identical-functions -- why",
        "// eslint-disable-next-line sonarjs/no-duplicated-branches -- why",
        "// eslint-disable-next-line sonarjs/no-all-duplicated-branches -- why",
        "// eslint-disable-next-line max-depth -- why",
        'const b = "/* eslint-disable */"',
        "const c = <p>// eslint-disable</p>",
      ].join("\n"),
    ).filter(touchesGuardedRules)
    expect(found.map((d) => d.directive)).toEqual([
      "eslint-disable-next-line no-restricted-syntax",
      "eslint-disable better-tailwindcss/no-unknown-classes",
      "eslint-disable",
      "eslint-disable-line",
      "eslint no-restricted-syntax: off",
      'eslint react-hooks/exhaustive-deps: "off", "better-tailwindcss/no-unknown-classes": "off"',
      "eslint-disable-next-line no-restricted-imports",
      "eslint-disable-next-line @typescript-eslint/no-restricted-imports",
      "eslint-disable-next-line layering/no-restricted-import-expressions",
      "eslint-disable-next-line no-restricted-globals",
      "eslint-disable-next-line i18next/no-literal-string",
      "eslint-disable-next-line shadcn/no-restyle",
      "eslint-disable-next-line tests/no-fixed-pause",
      "eslint-disable-next-line react-compiler/no-manual-memo",
      "eslint-disable-next-line react-compiler/no-hookless-use-function",
      "eslint-disable-next-line react-hooks/refs",
      "eslint-disable-next-line sonarjs/cognitive-complexity",
      "eslint-disable-next-line sonarjs/no-identical-functions",
      "eslint-disable-next-line sonarjs/no-duplicated-branches",
      "eslint-disable-next-line sonarjs/no-all-duplicated-branches",
      "eslint-disable-next-line max-depth",
    ])
  })
})
