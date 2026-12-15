/**
 * The editor's import boundaries (ADR-002): the layers under `src/`, and E2E tests that
 * drive the app only as a user does.
 *
 * `no-restricted-imports` reads a static import, a re-export and `import x = require()`,
 * never an `import()`, an `import("…")` type, a `require()` call or Vite's
 * `import.meta.glob`. `layering/no-restricted-import-expressions` reads those against the
 * same options, so a block sets both from one list (`forbidImports`). A block that adds a
 * named-import ban sets the static rule alone, listing its module bans again, and an
 * earlier block's expression rule still holds those. A specifier built at run time from
 * a variable alone is beyond either.
 */
import type { Linter, Rule } from "eslint"
import tseslint from "typescript-eslint"

/** Every extension a module under `src/` could take, so none crosses a layer unlinted. */
const EXTENSIONS = "{ts,js,mjs,cjs,mts,cts,svelte}"

/** Svelte component and rune-module extensions forbidden in pure layers (ADR-002). */
const SVELTE_EXTENSIONS = "{svelte,svelte.ts,svelte.js,svelte.mts,svelte.cts}"

/** The modules of `src/`, or of one folder of it, of every extension. */
export function sources(folder?: string): string {
  return folder === undefined
    ? `src/**/*.${EXTENSIONS}`
    : `src/${folder}/**/*.${EXTENSIONS}`
}

/** Svelte components and rune modules under one `src/` folder. */
export function svelteSources(folder: string): string {
  return `src/${folder}/**/*.${SVELTE_EXTENSIONS}`
}

interface Restriction {
  readonly message: string
  /** Allows `import type` and an `import("…")` type (`@typescript-eslint/no-restricted-imports` only). */
  readonly allowTypeImports?: boolean
}

/** A package forbidden by its exact name. */
interface PathRestriction extends Restriction {
  readonly name: string
}

/** Specifiers forbidden by a pattern, read case-insensitively as `no-restricted-imports` reads it. */
export interface PatternRestriction extends Restriction {
  readonly regex: string
}

/** The options both import rules take. */
interface ImportRestrictions {
  readonly paths?: readonly PathRestriction[]
  readonly patterns?: readonly PatternRestriction[]
}

/** A specifier node, as each import expression holds it. */
interface Specifier {
  type: string
  value?: unknown
  quasis?: readonly { value: { cooked?: string | null } }[]
  elements?: readonly (Specifier | null)[]
}

/** A call, as `require()` and `import.meta.glob` hold their specifier. */
interface Call {
  arguments: readonly Specifier[]
}

/**
 * A specifier's text as far as it is written: a template's own parts, with `/` for each
 * expression between them, so whatever is built onto a path still reads as a path from it.
 */
function writtenText({ value, quasis }: Specifier): string {
  if (typeof value === "string") return value
  return quasis?.map((quasi) => quasi.value.cooked ?? "").join("/") ?? ""
}

const noRestrictedImportExpressions: Rule.RuleModule = {
  meta: {
    type: "problem",
    schema: [
      {
        type: "object",
        properties: { paths: { type: "array" }, patterns: { type: "array" } },
        additionalProperties: false,
      },
    ],
    messages: { restricted: "{{message}}" },
  },
  create(context) {
    const { paths = [], patterns = [] } = (context.options[0] ??
      {}) as ImportRestrictions
    const matchers = patterns.map((pattern) => ({
      ...pattern,
      matches: new RegExp(pattern.regex, "i"),
    }))

    function check(specifier: Specifier | null | undefined, typeOnly = false) {
      if (!specifier) return
      if (specifier.type === "ArrayExpression") {
        for (const element of specifier.elements ?? []) check(element, typeOnly)
        return
      }
      const text = writtenText(specifier)
      const restriction =
        paths.find(({ name }) => name === text) ??
        matchers.find(({ matches }) => matches.test(text))
      if (!restriction || (typeOnly && restriction.allowTypeImports)) return
      context.report({
        node: specifier as unknown as Rule.Node,
        messageId: "restricted",
        data: { message: restriction.message },
      })
    }

    return {
      ImportExpression: (node: { source: Specifier }) => {
        check(node.source)
      },
      TSImportType: (node: { source: Specifier }) => {
        check(node.source, true)
      },
      "CallExpression[callee.type='Identifier'][callee.name='require']": (
        node: Call,
      ) => {
        check(node.arguments[0])
      },
      "CallExpression[callee.object.type='MetaProperty'][callee.property.name='glob']":
        (node: Call) => {
          check(node.arguments[0])
        },
    } as Rule.RuleListener
  },
}

const noRouteTest: Rule.RuleModule = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      route:
        "Keep tests out of src/routes/ (SvelteKit reserves it for route modules): test the page in its feature folder, or the journey in tests/e2e/.",
    },
  },
  create(context) {
    return {
      Program(node) {
        context.report({ node, messageId: "route" })
      },
    }
  },
}

const noSvelteInPureLayer: Rule.RuleModule = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      svelte:
        "Layering (ADR-002): domain and infrastructure stay framework-free — no .svelte or .svelte.* rune modules here.",
    },
  },
  create(context) {
    return {
      Program(node) {
        context.report({ node, messageId: "svelte" })
      },
    }
  },
}

const layering = {
  rules: {
    "no-restricted-import-expressions": noRestrictedImportExpressions,
    "no-route-test": noRouteTest,
    "no-svelte-in-pure-layer": noSvelteInPureLayer,
  },
}

/**
 * Both import rules, forbidding the same specifiers: `staticRule` reads static imports,
 * `layering/no-restricted-import-expressions` the rest. A later block for the same files
 * replaces both, so each block lists all it forbids.
 */
export function forbidImports(
  restrictions: ImportRestrictions,
  staticRule = "no-restricted-imports",
): Linter.RulesRecord {
  return {
    [staticRule]: ["error", restrictions],
    "layering/no-restricted-import-expressions": ["error", restrictions],
  }
}

const E2E = "tests/e2e/**/*.ts"

const editorSource: PatternRestriction = {
  regex: String.raw`^(?:@/|(?:\.\./)+(?:(?:apps/)?editor/)?src(?:/|$))`,
  message:
    "An E2E test drives the app as a user does, through roles and copy: import nothing from apps/editor/src/ (tests/e2e/AGENTS.md).",
}

const playwrightTest: PathRestriction = {
  name: "@playwright/test",
  allowTypeImports: true,
  message:
    "Import test and expect from the suite's fixtures/test.ts, so every test gets the fakes and the hermetic guard; only types come from @playwright/test (tests/e2e/AGENTS.md).",
}

/**
 * The API-mode and full-stack suites share some of `tests/e2e/fixtures/`, and
 * `fixtures/test.ts` installs the Sheets fakes, so every fixture there takes `expect`
 * from Playwright. Four shared fixtures took it from `./test` until CHO-090; review by
 * 2027-03-08 whether it has caught any since.
 */
const sheetsExpect = ["./test", "./test.ts"].map((name) => ({
  name,
  importNames: ["expect"],
  message:
    "Import expect from @playwright/test: ./test loads the Sheets fakes into any API-mode or full-stack suite that shares this fixture.",
}))

/** `@typescript-eslint`'s rule, which alone allows type imports. */
const E2E_STATIC_RULE = "@typescript-eslint/no-restricted-imports"

export const layeringRules: Linter.Config[] = [
  { files: [sources(), E2E], plugins: { layering } },
  {
    // Parsed as TypeScript, so a JavaScript or `.mts` module holds the layers too.
    files: ["src/**/*.{js,mjs,cjs,mts,cts}"],
    languageOptions: { parser: tseslint.parser },
  },
  {
    files: [`src/routes/**/*.{test,spec}.${EXTENSIONS}`],
    rules: { "layering/no-route-test": "error" },
  },
  {
    files: [E2E],
    rules: forbidImports({ patterns: [editorSource] }, E2E_STATIC_RULE),
  },
  {
    // Fixtures wrap Playwright's own test; the container suite fakes nothing, since the
    // image under test answers every request.
    files: [E2E],
    ignores: ["tests/e2e/**/fixtures/**", "tests/e2e/container/**"],
    rules: forbidImports(
      { paths: [playwrightTest], patterns: [editorSource] },
      E2E_STATIC_RULE,
    ),
  },
  {
    // Static imports alone: `importNames` means nothing to the expression rule, so the
    // first E2E block's still holds `editorSource` here.
    files: ["tests/e2e/fixtures/**"],
    rules: {
      [E2E_STATIC_RULE]: [
        "error",
        { paths: sheetsExpect, patterns: [editorSource] },
      ],
    },
  },
]
