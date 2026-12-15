import { globalIgnores } from "eslint/config"
import globals from "globals"

import { noLiteralStringsInSvelte, svelteAppConfig } from "../../eslint.base.ts"

export default svelteAppConfig(
  { tsconfigRootDir: import.meta.dirname },
  globalIgnores([
    ".svelte-kit*",
    "dist",
    "dist-ssr",
    "test-results",
    "playwright-report",
    "test-results-api",
    "playwright-report-api",
    ".lighthouseci",
  ]),
  {
    files: ["**/*.{ts,svelte}"],
    rules: {
      // `||` deliberately treats empty sheet and env strings as missing.
      "@typescript-eslint/prefer-nullish-coalescing": [
        "error",
        { ignorePrimitives: { string: true } },
      ],
    },
  },
  // All interface text comes from the catalogues (ADR-008): no literal template text or
  // literal user-facing attributes. Tests are exempt.
  noLiteralStringsInSvelte({ ignores: ["src/**/*.test.*", "src/test/**"] }),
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
    files: ["scripts/**/*.ts", "e2e/**/*.ts", "*.config.ts"],
    languageOptions: { globals: globals.node },
  },
)
