import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"

import { Linter } from "eslint"
import tseslint from "typescript-eslint"
import { describe, expect, it } from "vitest"

import { svelteParser } from "../../../eslint.base.ts"

/**
 * The rules that hold the editor's boundaries allow two exceptions, each listed with why
 * beside it. Any other inline directive that could switch one off is reported here, so it
 * fails `pnpm test` even though ESLint itself honours it.
 */
const SWATCH = "/src/features/roadmaps/components/roadmap-swatch.svelte"
const DIALOGS = "/tests/e2e/fixtures/dialogs.ts"
const ALLOWED = [
  // ADR-010's data colour: a roadmap's own colour, set only by `RoadmapSwatch`.
  { path: SWATCH, directive: "eslint-disable-next-line no-restricted-syntax" },
  // A timer the page runs to end a held closing animation, not a pause a test waits out.
  { path: DIALOGS, directive: "eslint-disable-next-line tests/no-fixed-pause" },
]

/**
 * Rules a directive must not name, and directives that name none switch off all: the
 * design rules (`build/design-token-lint.ts`, ADR-010), the layering and its expressions
 * (`build/layering-lint.ts`, ADR-002), the confined globals, the copy rule (ADR-008) and
 * the ban on fixed pauses. `no-restricted-syntax` is also the E2E rules' (`build/e2e-lint.ts`).
 */
const GUARDED_RULES =
  /\bno-restricted-(?:syntax|imports|globals)\b|\b(?:better-tailwindcss|layering)\/|\bi18n\/no-literal-string\b|\btests\/no-fixed-pause\b/

const EDITOR = join(import.meta.dirname, "..")

/** Every module of these folders is linted; `build/fixtures` is not. */
const LINTED = ["src", "tests", "build"]
const MODULE = /\.(?:[cm]?[jt]s|svelte)$/

/**
 * Every linted module, as text. Read from disk, not with `import.meta.glob`, which
 * `pnpm knip` counts as importing every module, so that none would ever be reported
 * unused.
 */
const sources = LINTED.flatMap((folder) =>
  readdirSync(join(EDITOR, folder), { recursive: true, withFileTypes: true }),
)
  .filter((entry) => entry.isFile() && MODULE.test(entry.name))
  .map((entry) => join(entry.parentPath, entry.name))
  .map((file): [string, string] => [
    `/${relative(EDITOR, file)}`,
    readFileSync(file, "utf8"),
  ])
  .filter(([path]) => !path.startsWith("/build/fixtures/"))

interface Directive {
  path: string
  directive: string
  reason: string | undefined
}

/** ESLint's inline configuration comments, as ESLint and `svelte/comment-directive` read them. */
const DIRECTIVE =
  /^(eslint(?:-disable(?:-next-line|-line)?|-enable)?)(?:\s+([\s\S]*))?$/

/** ESLint with no rules: it parses each module as `pnpm lint` does. */
const linter = new Linter({ configType: "flat" })
const PARSE_ONLY: Linter.Config[] = [
  {
    files: ["**/*.{ts,js,mjs,cjs,mts,cts}"],
    languageOptions: { parser: tseslint.parser },
  },
  {
    files: ["**/*.svelte"],
    languageOptions: {
      parser: svelteParser,
      parserOptions: { parser: tseslint.parser },
    },
  },
]

function htmlCommentValues(node: unknown, out: string[]): void {
  if (!node || typeof node !== "object") return
  const record = node as Record<string, unknown>
  if (record.type === "SvelteHTMLComment" && typeof record.value === "string") {
    out.push(record.value)
  }
  for (const [key, value] of Object.entries(record)) {
    if (
      key === "parent" ||
      key === "loc" ||
      key === "range" ||
      key === "tokens" ||
      key === "comments"
    ) {
      continue
    }
    if (Array.isArray(value)) {
      for (const item of value) htmlCommentValues(item, out)
    } else if (value && typeof value === "object" && "type" in value) {
      htmlCommentValues(value, out)
    }
  }
}

/**
 * ESLint's inline configuration comments (`eslint-disable…`, `eslint-enable` and
 * `eslint`), found by parsing — including `SvelteHTMLComment` nodes in `.svelte`
 * templates, which `svelte/comment-directive` honours alongside `<script>` JS comments —
 * so a comment's every line counts and a comment-like string or template text does not.
 */
function directives(path: string, text: string): Directive[] {
  linter.verify(text, PARSE_ONLY, path.replace(/^\//, ""))
  const sourceCode = linter.getSourceCode()
  const commentValues = sourceCode.getAllComments().map(({ value }) => value)
  htmlCommentValues(sourceCode.ast, commentValues)
  return commentValues.flatMap((value) => {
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
      expect.arrayContaining([SWATCH, DIALOGS, "/build/e2e-lint.ts"]),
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

  it("recognises every way to switch a rule off in TypeScript and Svelte", () => {
    const found = directives(
      "x.svelte",
      [
        '<script lang="ts">',
        "// eslint-disable-next-line no-restricted-syntax -- why",
        "/* eslint-disable better-tailwindcss/no-unknown-classes */",
        "/* eslint-disable */",
        "const a = 1 // eslint-disable-line",
        "/* eslint no-restricted-syntax: off */",
        '/* eslint svelte/require-each-key: "off",',
        '   "better-tailwindcss/no-unknown-classes": "off" */',
        "// eslint-disable-next-line svelte/no-at-html-tags -- why",
        "// eslint-disable-next-line no-restricted-imports -- why",
        "// eslint-disable-next-line @typescript-eslint/no-restricted-imports",
        "// eslint-disable-next-line layering/no-restricted-import-expressions",
        "// eslint-disable-next-line no-restricted-globals",
        "// eslint-disable-next-line i18n/no-literal-string",
        "// eslint-disable-next-line tests/no-fixed-pause",
        'const b = "/* eslint-disable */"',
        "</script>",
        "<!-- eslint-disable-next-line no-restricted-syntax -- html comment -->",
        "<!-- eslint-disable i18n/no-literal-string -->",
        "<!-- eslint-disable -->",
        "<!-- eslint-disable-next-line svelte/button-has-type -- unguarded -->",
        "<p>// eslint-disable</p>",
        "<p><!-- not a directive --></p>",
      ].join("\n"),
    ).filter(touchesGuardedRules)
    expect(found.map((d) => d.directive)).toEqual([
      "eslint-disable-next-line no-restricted-syntax",
      "eslint-disable better-tailwindcss/no-unknown-classes",
      "eslint-disable",
      "eslint-disable-line",
      "eslint no-restricted-syntax: off",
      'eslint svelte/require-each-key: "off", "better-tailwindcss/no-unknown-classes": "off"',
      "eslint-disable-next-line no-restricted-imports",
      "eslint-disable-next-line @typescript-eslint/no-restricted-imports",
      "eslint-disable-next-line layering/no-restricted-import-expressions",
      "eslint-disable-next-line no-restricted-globals",
      "eslint-disable-next-line i18n/no-literal-string",
      "eslint-disable-next-line tests/no-fixed-pause",
      "eslint-disable-next-line no-restricted-syntax",
      "eslint-disable i18n/no-literal-string",
      "eslint-disable",
    ])
  })
})
