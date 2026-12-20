import i18next from "eslint-plugin-i18next"
import type { Linter } from "eslint"
import { globalIgnores } from "eslint/config"

import { reactAppConfig } from "../../eslint.base.ts"
import { apiTypesImport } from "./build/api-types-lint.ts"
import { designTokenRules } from "./build/design-token-lint.ts"
import { e2eRules } from "./build/e2e-lint.ts"
import { primitiveRestyleRules } from "./build/primitive-restyle-lint.ts"
import {
  forbidImports,
  layeringRules,
  sources,
  type PatternRestriction,
} from "./build/layering-lint.ts"
import { reactCompilerRules } from "./build/react-compiler-lint.ts"

/** Forbid imports of the given `src/` layers, via the `@/` alias or relative paths. */
function layers(...names: string[]): PatternRestriction[] {
  return names.map((name) => ({
    regex: String.raw`^(?:@/|(?:\.\.?/)+)${name}(?:/|$)`,
    message: `Layering (ADR-002): this layer must not import from "${name}".`,
  }))
}

/**
 * Every module merges classes with `@/lib/utils`' `cn`, which knows the theme's type and
 * shadow names (ADR-010). shadcn's CLI writes `import { cn } from "cn"`; change it.
 */
const unconfiguredCn = {
  name: "cn",
  message:
    'Import cn from "@/lib/utils": the bare package drops type tokens such as text-body as colours.',
}

/** Both import rules (build/layering-lint.ts) with the given patterns, always forbidding the bare `cn`. */
function infrastructureImports(...patterns: PatternRestriction[]) {
  return forbidImports({ paths: [unconfiguredCn], patterns })
}

/**
 * The rules for every file outside `src/infrastructure/`: they also forbid the API's
 * generated package (build/api-types-lint.ts).
 */
function restrictedImports(...patterns: PatternRestriction[]) {
  return infrastructureImports(apiTypesImport, ...patterns)
}

const frameworks: PatternRestriction[] = [
  {
    regex: "^react(?:-dom)?(?:/|$)",
    message: "Layering (ADR-002): no React here.",
  },
  {
    regex: "^@tanstack/",
    message: "Layering (ADR-002): no TanStack here.",
  },
  {
    regex: "^(?:i18next|react-i18next|lucide-react)(?:/|$)|^@base-ui/",
    message:
      "Layering (ADR-002, ADR-008): no UI or copy here; emit codes, not text.",
  },
]

const gis = {
  name: "google",
  message:
    "Only src/infrastructure/google-identity may use the Google Identity Services global (ADR-003).",
}

/** HTTP lives in infrastructure (ADR-002): components and hooks call the repository. */
const http = ["fetch", "XMLHttpRequest"].map((name) => ({
  name,
  message: `Only src/infrastructure/ may use ${name} (ADR-002): call the repository.`,
}))

/** `no-restricted-globals`, also catching `window.<name>` and `globalThis.<name>`. */
function restrictedGlobals(
  ...globals: { name: string; message: string }[]
): Linter.RuleEntry {
  return ["error", { checkGlobalObject: true, globals }]
}

export default reactAppConfig(
  {
    tsconfigRootDir: import.meta.dirname,
    // TanStack Router's `createLink` makes a link component (`NavigationLink`).
    extraHOCs: ["createLink"],
    // Retiring Google Sheets-only and Sheets-publish paths (EPC-028 step 4 removes this
    // ignore block alongside Sheets retirement; CHO-119 D4). `in-memory-roadmap-repository.ts`
    // stays linted because it survives EPC-028 as the jsdom page-test double.
    retiringSheetsComplexityIgnores: [
      "src/infrastructure/google-sheets/**",
      "src/infrastructure/google-identity/**",
      "src/domain/roadmap/publish-plan.ts",
      "src/domain/roadmap/publish-plan.test.ts",
      "src/domain/roadmap/published-state.ts",
      "src/features/roadmaps/editing/use-published-state.ts",
      "tests/fixtures/sheets/**",
      "tests/e2e/*.spec.ts",
      "tests/e2e/fixtures/fake-gis.ts",
      "tests/e2e/fixtures/fake-sheets.ts",
    ],
  },
  globalIgnores([
    "dist",
    "dist-api",
    "dist-full-stack",
    "coverage",
    "playwright-report",
    "test-results",
    "playwright-report-api",
    "test-results-api",
    "playwright-report-full-stack",
    "test-results-full-stack",
    "playwright-report-container",
    "test-results-container",
    "src/routeTree.gen.ts",
    // Deliberately off-brand: linted by build/*-lint.test.ts.
    "build/fixtures",
  ]),
  {
    // All copy comes from the i18n catalogues (ADR-008): no literal JSX text or literal
    // user-facing attributes. Tests and generated shadcn components are exempt.
    files: ["src/**/*.{tsx,jsx}"],
    ignores: ["src/**/*.test.{tsx,jsx}", "src/test/**", "src/components/ui/**"],
    plugins: { i18next },
    rules: {
      "i18next/no-literal-string": [
        "error",
        {
          mode: "jsx-only",
          "jsx-attributes": {
            include: [
              "^(aria-label|aria-description|aria-roledescription|aria-valuetext|title|alt|placeholder|label)$",
            ],
          },
        },
      ],
    },
  },
  {
    // Route modules export `Route` (HMR is handled by TanStack Router's Vite plugin);
    // shadcn/ui files export variant helpers alongside components.
    files: ["src/routes/**/*.tsx", "src/components/ui/**/*.tsx"],
    rules: { "react-refresh/only-export-components": "off" },
  },
  // Every source extension, and the E2E suite's boundary: build/layering-lint.ts.
  ...layeringRules,
  {
    // Later blocks set the rules again for their layer, so each is built the same way,
    // keeping `unconfiguredCn` and, outside infrastructure, the API's generated package.
    files: [sources()],
    rules: restrictedImports(),
  },
  {
    files: [sources("domain")],
    rules: restrictedImports(
      ...frameworks,
      ...layers(
        "infrastructure",
        "features",
        "app",
        "routes",
        "components",
        "i18n",
      ),
    ),
  },
  {
    files: [sources("infrastructure")],
    rules: infrastructureImports(
      ...frameworks,
      ...layers("features", "app", "routes", "components", "i18n"),
    ),
  },
  {
    files: [sources("features")],
    rules: restrictedImports(...layers("infrastructure", "app", "routes")),
  },
  {
    // Shared building blocks sit below features, so they never reach back up.
    files: [sources("components"), sources("i18n")],
    rules: restrictedImports(
      ...layers("infrastructure", "features", "app", "routes"),
    ),
  },
  {
    // Utilities everything else builds on, the domain included.
    files: [sources("lib")],
    rules: restrictedImports(
      ...layers(
        "domain",
        "infrastructure",
        "features",
        "app",
        "routes",
        "components",
        "i18n",
      ),
    ),
  },
  {
    // Only infrastructure makes HTTP requests, and only its Google Identity Services
    // adapter touches the `google` global (ADR-003). The test support's msw server is
    // proven by a fetch of its own.
    files: [sources()],
    ignores: ["src/infrastructure/**", "src/test/**"],
    rules: { "no-restricted-globals": restrictedGlobals(gis, ...http) },
  },
  {
    files: [sources("infrastructure"), sources("test")],
    ignores: ["src/infrastructure/google-identity/**"],
    rules: { "no-restricted-globals": restrictedGlobals(gis) },
  },
  // Off-brand styling fails lint (ADR-010): build/design-token-lint.ts.
  ...designTokenRules,
  // UI primitives own their styling (CHO-108): build/primitive-restyle-lint.ts.
  ...primitiveRestyleRules,
  // A Playwright test never slows the machine: build/e2e-lint.ts.
  ...e2eRules,
  // React Compiler compiles every non-test component and hook: build/react-compiler-lint.ts.
  ...reactCompilerRules,
)
