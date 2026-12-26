import eslintReact from "@eslint-react/eslint-plugin"
import js from "@eslint/js"
import prettier from "eslint-config-prettier/flat"
import jsxA11y from "eslint-plugin-jsx-a11y-x"
import reactHooks from "eslint-plugin-react-hooks"
import { reactRefresh } from "eslint-plugin-react-refresh"
import sonarjs from "eslint-plugin-sonarjs"
import type { Linter, Rule } from "eslint"
import { defineConfig, globalIgnores } from "eslint/config"
import globals from "globals"
import tseslint from "typescript-eslint"

/**
 * A jsx-a11y interaction rule's own handlers without `onFocus` and `onBlur` (CHO-045):
 * an element no keyboard reaches is only ever told of focus bubbling up from a control
 * inside it, so observing focus makes no control of it; a `tabIndex` that would is
 * `no-noninteractive-tabindex`'s. Throws should the rule stop listing its handlers.
 */
function withoutFocusHandlers(
  rule:
    "no-static-element-interactions" | "no-noninteractive-element-interactions",
): string[] {
  const { defaultOptions } =
    jsxA11y.configs.strict.plugins["jsx-a11y-x"].rules[rule].meta
  const handlers: unknown[] = defaultOptions[0]?.handlers ?? []
  const kept = handlers.filter(
    (handler): handler is string =>
      typeof handler === "string" &&
      handler !== "onFocus" &&
      handler !== "onBlur",
  )
  if (kept.length === 0) throw new Error(`jsx-a11y-x/${rule} lists no handlers`)
  return kept
}

/**
 * The rules react-hooks and `@eslint-react` both run, turned off in `@eslint-react`
 * (CHO-046): react-hooks, the React team's own, owns each, so a finding has one rule
 * name and React's own exemptions, such as a value measured from a ref.
 */
const eslintReactRules =
  eslintReact.configs["recommended-type-checked"].rules ?? {}
const ownedByReactHooks = Object.fromEntries(
  Object.keys(reactHooks.configs.flat["recommended-latest"].rules)
    .map((rule) => rule.replace(/^react-hooks\//, "@eslint-react/"))
    .filter((rule) => Object.hasOwn(eslintReactRules, rule))
    .map((rule) => [rule, "off" as const]),
)
if (Object.keys(ownedByReactHooks).length === 0) {
  throw new Error(
    "react-hooks and @eslint-react no longer share a rule to turn off",
  )
}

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
    "**/*.test.{ts,tsx}",
    "**/*.spec.ts",
    "**/e2e/**/*.ts",
    "**/testing/**/*.{ts,tsx}",
    "**/test/**/*.{ts,tsx}",
  ],
  plugins: { tests: { rules: { "no-fixed-pause": noFixedPause } } },
  rules: { "tests/no-fixed-pause": "error" },
}

/**
 * Cognitive complexity, nesting depth and intra-file duplication limits (CHO-119,
 * CHO-135): enables only `sonarjs/cognitive-complexity`, `sonarjs/no-identical-functions`,
 * `sonarjs/no-duplicated-branches`, `sonarjs/no-all-duplicated-branches` (keeping
 * `sonarjs/no-duplicate-string` and `sonarjs.configs.recommended` off, as the latter
 * overlaps `typescript-eslint`, `react-hooks` and `@eslint-react`) and ESLint's built-in
 * `max-depth`.
 */
export const complexityRules: Linter.Config = {
  files: ["**/*.{ts,tsx,js,mjs}"],
  plugins: { sonarjs },
  rules: {
    "sonarjs/cognitive-complexity": ["error", 15],
    "sonarjs/no-identical-functions": "error",
    "sonarjs/no-duplicated-branches": "error",
    "sonarjs/no-all-duplicated-branches": "error",
    "max-depth": ["error", 4],
  },
}

interface NodeTypeScriptOptions {
  /** The package's directory, whose tsconfig files type-check its files. */
  tsconfigRootDir: string
  /** Directories or globs excluded from this package's ESLint run. */
  ignores: string[]
}

/**
 * The ESLint config shared by Node TypeScript packages (root tooling and
 * `@roadmaps/api-types`), with Prettier last.
 */
export function nodeTypeScriptConfig({
  tsconfigRootDir,
  ignores,
}: NodeTypeScriptOptions) {
  return defineConfig(
    globalIgnores(ignores),
    {
      files: ["**/*.ts"],
      extends: [
        js.configs.recommended,
        tseslint.configs.strictTypeChecked,
        tseslint.configs.stylisticTypeChecked,
      ],
      languageOptions: {
        globals: globals.node,
        parserOptions: { projectService: true, tsconfigRootDir },
      },
    },
    complexityRules,
    noFixedPausesInTests,
    prettier,
  )
}

interface ReactAppOptions {
  /** The app's directory, whose tsconfig files type-check its files. */
  tsconfigRootDir: string
  /** Functions besides React's own that wrap a component, such as a router's `createLink`. */
  extraHOCs?: string[]
  /**
   * Temporary `EPC-028` escape hatch for retiring Google Sheets paths only, exempting
   * them from `complexityRules` (cognitive complexity, nesting depth and the three
   * `sonarjs` intra-file duplication rules). `EPC-028` step 4 deletes this option from
   * `eslint.base.ts` and both apps, removes the matching retiring-Sheets ignore entries
   * from `.jscpd.json`, and prunes obsolete fingerprints from `.jscpd-baseline.json`
   * with `pnpm repo:duplication:update`. Any non-Sheets exception must follow
   * `CHO-119` D7 (`lint-exceptions.test.ts`), not this list.
   */
  retiringSheetsComplexityIgnores?: string[]
}

/**
 * The ESLint config both React apps share (ADR-016, _STY-095 amendments_), with the
 * app's own blocks between the shared ones and Prettier's, which comes last.
 */
export function reactAppConfig(
  {
    tsconfigRootDir,
    extraHOCs = [],
    retiringSheetsComplexityIgnores = [],
  }: ReactAppOptions,
  ...appConfigs: Parameters<typeof defineConfig>
) {
  return defineConfig(
    {
      files: ["**/*.{ts,tsx}"],
      extends: [
        js.configs.recommended,
        tseslint.configs.strictTypeChecked,
        tseslint.configs.stylisticTypeChecked,
      ],
      languageOptions: {
        parserOptions: { projectService: true, tsconfigRootDir },
      },
    },
    {
      files: ["src/**/*.{ts,tsx}"],
      extends: [
        reactHooks.configs.flat["recommended-latest"],
        reactRefresh.configs.vite({ extraHOCs }),
        jsxA11y.configs.strict,
        eslintReact.configs["recommended-type-checked"],
      ],
      languageOptions: { globals: globals.browser },
      rules: {
        ...ownedByReactHooks,
        "jsx-a11y-x/no-static-element-interactions": [
          "error",
          { handlers: withoutFocusHandlers("no-static-element-interactions") },
        ],
        "jsx-a11y-x/no-noninteractive-element-interactions": [
          "error",
          {
            handlers: withoutFocusHandlers(
              "no-noninteractive-element-interactions",
            ),
            // As strict: these load, so they may say when they have or could not.
            body: ["onError", "onLoad"],
            iframe: ["onError", "onLoad"],
            img: ["onError", "onLoad"],
          },
        ],
      },
    },
    { ...complexityRules, ignores: retiringSheetsComplexityIgnores },
    noFixedPausesInTests,
    ...appConfigs,
    prettier,
  )
}
