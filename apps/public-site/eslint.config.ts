import i18next from "eslint-plugin-i18next"
import { globalIgnores } from "eslint/config"
import globals from "globals"

import { reactAppConfig } from "../../eslint.base.ts"
import { designTokenRules } from "./scripts/design-token-lint.ts"

export default reactAppConfig(
  {
    tsconfigRootDir: import.meta.dirname,
    // Retiring Google Sheets-only sync/CSV/parser scripts (EPC-028 step 4 removes this
    // ignore block alongside Sheets retirement; CHO-119 D4).
    retiringSheetsComplexityIgnores: [
      "scripts/{csv,parse-roadmap,sheet-lists,sheet-roadmaps}*.ts",
    ],
  },
  designTokenRules,
  globalIgnores([
    "dist",
    "dist-ssr",
    "test-results",
    "playwright-report",
    "test-results-api",
    "playwright-report-api",
    ".lighthouseci",
  ]),
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      // `||` deliberately treats empty sheet and env strings as missing.
      "@typescript-eslint/prefer-nullish-coalescing": [
        "error",
        { ignorePrimitives: { string: true } },
      ],
    },
  },
  {
    // All interface text comes from the catalogues (ADR-008): no literal JSX text or
    // literal user-facing attributes. Tests are exempt.
    files: ["src/**/*.tsx"],
    ignores: ["src/**/*.test.tsx"],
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
    // The catalogues fill counts into their text unformatted, so the prerendered page
    // and the browser's render give the same text. Only numbers are allowed: the
    // other options are the strict config's.
    files: ["src/i18n/locales/*.ts"],
    rules: {
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        {
          allowNumber: true,
          allowAny: false,
          allowBoolean: false,
          allowNever: false,
          allowNullish: false,
          allowRegExp: false,
        },
      ],
    },
  },
  {
    // Build-time entry, never hot-reloaded.
    files: ["src/entry-server.tsx"],
    rules: { "react-refresh/only-export-components": "off" },
  },
  {
    // Keep roadmap JSON out of the client JS bundle (100 KB script budget,
    // ADR-008 / ADR-016); client code loads the snapshot via `virtual:roadmaps-url`.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/entry-server.tsx", "src/test-setup.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "virtual:roadmaps",
              message:
                "Import `virtual:roadmaps` only in src/entry-server.tsx and src/test-setup.ts; client code reads `virtual:roadmaps-url`.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["scripts/**/*.ts", "e2e/**/*.ts", "*.config.ts"],
    languageOptions: { globals: globals.node },
  },
)
