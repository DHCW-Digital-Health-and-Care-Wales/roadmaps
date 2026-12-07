import js from "@eslint/js"
import prettier from "eslint-config-prettier/flat"
import { defineConfig, globalIgnores } from "eslint/config"
import globals from "globals"
import tseslint from "typescript-eslint"

import { noFixedPausesInTests } from "./eslint.base.ts"

// The root package's own TypeScript, and the agent skills' scripts, which Node runs as
// they are, with no type information. Each app under apps/ and each package under
// packages/ is linted by its own config.
export default defineConfig(
  globalIgnores(["apps", "packages"]),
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
  {
    files: [".agents/skills/*/scripts/*.mjs"],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
    rules: {
      // An `_` marks a destructured or caught value left unread, as in the TypeScript.
      "no-unused-vars": [
        "error",
        { varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" },
      ],
    },
  },
  {
    // These scripts also hand functions to Chromium (page.evaluate), which run with the
    // page's globals.
    files: [".agents/skills/ux-prototypes/scripts/*.mjs"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    // The UX prototype's review chrome, which runs in the prototype page's browser.
    files: [".agents/skills/ux-prototypes/assets/review-chrome.js"],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.browser },
  },
  noFixedPausesInTests,
  prettier,
)
