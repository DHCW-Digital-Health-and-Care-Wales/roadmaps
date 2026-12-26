import { nodeTypeScriptConfig } from "./eslint.base.ts"

// Repository tooling (including the design token generator).
// Each app and the API types package have their own config.
export default nodeTypeScriptConfig({
  tsconfigRootDir: import.meta.dirname,
  ignores: ["apps", "packages/api-types"],
})
