import { ESLint } from "eslint"
import tseslint from "typescript-eslint"
import { describe, expect, it } from "vitest"

import { complexityRules } from "../eslint.base.ts"

const eslint = new ESLint({
  cwd: import.meta.dirname,
  overrideConfigFile: true,
  overrideConfig: [
    {
      files: ["**/*.{ts,tsx}"],
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: { ecmaFeatures: { jsx: true } },
      },
    },
    complexityRules,
  ],
})

async function lint(code: string, filePath = "src/example.ts") {
  const [result] = await eslint.lintText(code, { filePath })
  return (result?.messages ?? []).map((message) => message.ruleId)
}

/** Builds a flat function with `branches` sequential `if`s (nesting depth 1, cognitive complexity = `branches`). */
function sequentialBranches(branches: number): string {
  const checks = Array.from(
    { length: branches },
    (_, i) => `  if (v === ${String(i)}) return ${String(i)}`,
  ).join("\n")
  return `export function check(v) {\n${checks}\n  return -1\n}\n`
}

/** Builds a function with `depth` nested `if` blocks (cognitive complexity = depth * (depth + 1) / 2). */
function nestedBlocks(depth: number): string {
  let body = "return 1"
  for (let i = depth - 1; i >= 0; i -= 1) {
    body = `if (v[${String(i)}]) { ${body} }`
  }
  return `export function check(v) { ${body}; return 0 }\n`
}

describe("complexityRules", () => {
  it("rejects functions whose cognitive complexity exceeds 15", async () => {
    expect(await lint(sequentialBranches(16))).toEqual([
      "sonarjs/cognitive-complexity",
    ])
  })

  it("allows functions at or below cognitive complexity 15", async () => {
    expect(await lint(sequentialBranches(15))).toEqual([])
  })

  it("rejects functions whose block nesting depth exceeds 4", async () => {
    // Depth 5 has cognitive complexity 1+2+3+4+5 = 15, isolating max-depth.
    expect(await lint(nestedBlocks(5))).toEqual(["max-depth"])
  })

  it("allows functions at or below nesting depth 4", async () => {
    expect(await lint(nestedBlocks(4))).toEqual([])
  })

  it("enables only cognitive-complexity and max-depth, not sonarjs recommended rules", async () => {
    // Identical branches would fail sonarjs/no-all-duplicated-branches under recommended.
    const code =
      "export function pick(a) { if (a) { return 1 } else { return 1 } }\n"
    expect(await lint(code)).toEqual([])
  })

  it.each([
    "src/example.ts",
    "src/example.tsx",
    "scripts/example.js",
    "scripts/example.mjs",
  ])("covers %s", async (filePath) => {
    expect(await lint(sequentialBranches(16), filePath)).toEqual([
      "sonarjs/cognitive-complexity",
    ])
  })
})
