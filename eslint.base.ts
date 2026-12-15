import js from "@eslint/js"
import prettier from "eslint-config-prettier/flat"
import type { Linter, Rule } from "eslint"
import { defineConfig } from "eslint/config"
import svelte from "eslint-plugin-svelte"
import globals from "globals"
import tseslint from "typescript-eslint"

import { noLiteralStringsInSvelte } from "./build/i18n-lint.ts"

export { noLiteralStringsInSvelte }

function isParser(value: unknown): value is Linter.Parser {
  return (
    typeof value === "object" &&
    value !== null &&
    ("parseForESLint" in value || "parse" in value)
  )
}

/**
 * The Svelte parser bundled with `eslint-plugin-svelte`, shared with lint tests that
 * parse `.svelte` fixtures without taking a separate parser dependency.
 */
const bundledSvelteParser: unknown =
  svelte.configs.base[1]?.languageOptions?.parser
if (!isParser(bundledSvelteParser)) {
  throw new Error(
    "eslint-plugin-svelte base config no longer provides a parser",
  )
}
export const svelteParser: Linter.Parser = bundledSvelteParser

const FIXED_PAUSE =
  "A fixed pause makes a test pass or fail by timing: await the state itself (waitFor, expect.poll), hold what the code waits for and release it, or move a faked clock (vi.useFakeTimers, page.clock)."

/**
 * What waits a fixed time: a timer, a timer promise, Playwright's `waitForTimeout` or
 * msw's `delay` short of `"infinite"`. A pause too short passes without the overlap or
 * the wait it means to show; one long enough to be safe is slow.
 */
const FIXED_PAUSES = [
  "CallExpression[callee.name=/^set(Timeout|Interval)$/]",
  "CallExpression[callee.property.name=/^set(Timeout|Interval)$/]",
  "CallExpression[callee.property.name='waitForTimeout']",
  "CallExpression[callee.name='delay']:not([arguments.0.value='infinite'])",
  "ImportDeclaration[source.value=/^(node:)?timers(\\/promises)?$/]",
]

/**
 * A rule of its own rather than `no-restricted-syntax`, whose options a later block for
 * the same files replaces (the editor's e2e and design-token rules set it).
 */
const noFixedPause: Rule.RuleModule = {
  meta: { type: "problem", schema: [], messages: { pause: FIXED_PAUSE } },
  create(context) {
    const report = (node: Rule.Node) => {
      context.report({ node, messageId: "pause" })
    }
    return Object.fromEntries(FIXED_PAUSES.map((pause) => [pause, report]))
  },
}

/** Tests and the helpers they use wait on a state, never a fixed time. */
export const noFixedPausesInTests: Linter.Config = {
  files: [
    "**/*.test.{ts,svelte}",
    "**/*.spec.ts",
    "**/e2e/**/*.ts",
    "**/testing/**/*.{ts,svelte}",
    "**/test/**/*.{ts,svelte}",
  ],
  plugins: { tests: { rules: { "no-fixed-pause": noFixedPause } } },
  rules: { "tests/no-fixed-pause": "error" },
}

const SVELTE_STORE =
  "Use Svelte 5 runes ($state/$derived in a .svelte.ts module) instead of svelte/store (apps/typescript-svelte-conventions.md)."

const SVELTE_STORE_IMPORTS = [
  "ImportDeclaration[source.value='svelte/store']",
  "ExportNamedDeclaration[source.value='svelte/store']",
  "ExportAllDeclaration[source.value='svelte/store']",
  "ImportExpression[source.value='svelte/store']",
]

/**
 * A rule of its own rather than `no-restricted-imports`, whose options the editor's
 * per-layer import blocks replace for `src/**`.
 */
const noSvelteStoreRule: Rule.RuleModule = {
  meta: { type: "problem", schema: [], messages: { store: SVELTE_STORE } },
  create(context) {
    const report = (node: Rule.Node) => {
      context.report({ node, messageId: "store" })
    }
    return Object.fromEntries(
      SVELTE_STORE_IMPORTS.map((selector) => [selector, report]),
    )
  },
}

/** Shared Svelte 5 runes-mode enforcement: forbid legacy `svelte/store` imports. */
export const noSvelteStore: Linter.Config = {
  files: ["**/*.{ts,svelte}"],
  plugins: { runes: { rules: { "no-svelte-store": noSvelteStoreRule } } },
  rules: { "runes/no-svelte-store": "error" },
}

/** Shared Svelte compiler config passed to `svelte-eslint-parser` so Runes mode is enforced in lint. */
export const svelteRunesConfig = {
  compilerOptions: { runes: true },
} as const

interface SvelteAppOptions {
  /** The app's directory, whose tsconfig files type-check its files. */
  tsconfigRootDir: string
}

/**
 * The ESLint config both Svelte apps share (ADR-016), with the app's own blocks between
 * the shared ones and Prettier's, which comes last.
 */
export function svelteAppConfig(
  { tsconfigRootDir }: SvelteAppOptions,
  ...appConfigs: Parameters<typeof defineConfig>
) {
  return defineConfig(
    {
      files: ["**/*.ts"],
      extends: [
        js.configs.recommended,
        tseslint.configs.strictTypeChecked,
        tseslint.configs.stylisticTypeChecked,
      ],
      languageOptions: {
        parserOptions: {
          projectService: true,
          extraFileExtensions: [".svelte"],
          tsconfigRootDir,
        },
      },
    },
    {
      files: ["**/*.svelte", "**/*.svelte.ts"],
      extends: [
        js.configs.recommended,
        tseslint.configs.strictTypeChecked,
        tseslint.configs.stylisticTypeChecked,
        svelte.configs.recommended,
      ],
      languageOptions: {
        globals: globals.browser,
        parserOptions: {
          parser: tseslint.parser,
          projectService: true,
          extraFileExtensions: [".svelte"],
          tsconfigRootDir,
          svelteConfig: svelteRunesConfig,
        },
      },
      rules: {
        // `tseslint.configs.eslintRecommended` restricts itself to `.ts`/`.tsx`/`.mts`/`.cts`,
        // so `.svelte` files apply its TypeScript overrides (including `no-undef: "off"`) directly.
        ...tseslint.configs.eslintRecommended.rules,
        // Svelte 5 `$props()` destructuring with `$bindable()` requires `let` alongside readonly props.
        "prefer-const": ["error", { destructuring: "all" }],
        // Enforce all Svelte 5 compiler warnings, including the built-in `a11y_*` checks.
        "svelte/valid-compile": ["error", { ignoreWarnings: false }],
        "svelte/button-has-type": "error",
        "svelte/no-at-html-tags": "error",
      },
    },
    {
      files: ["src/**/*.ts"],
      languageOptions: { globals: globals.browser },
    },
    noFixedPausesInTests,
    noSvelteStore,
    ...appConfigs,
    ...svelte.configs.prettier,
    prettier,
  )
}
