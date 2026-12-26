import { nodeTypeScriptConfig } from "../../eslint.base.ts"

// The package's hand-written files; the generator's are as it writes them.
export default nodeTypeScriptConfig({
  tsconfigRootDir: import.meta.dirname,
  ignores: ["src/generated", "src/public/generated"],
})
