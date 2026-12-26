import js from "@eslint/js"
import prettier from "eslint-config-prettier/flat"
import { defineConfig, globalIgnores } from "eslint/config"
import globals from "globals"
import tseslint from "typescript-eslint"

import { complexityRules, noFixedPausesInTests } from "./eslint.base.ts"

// Repository tooling (including the design token generator).
// Each app and the API types package have their own config.
export default defineConfig(
  globalIgnores(["apps", "packages/api-types"]),
  {
    files: ["**/*.ts"],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  complexityRules,
  noFixedPausesInTests,
  prettier,
)
