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

const IDENTICAL_FUNCTIONS = `export function first(v) {
  const doubled = v * 2
  const shifted = doubled + 1
  return shifted
}
export function second(v) {
  const doubled = v * 2
  const shifted = doubled + 1
  return shifted
}
`

const DUPLICATED_BRANCHES = `export function pick(a, b) {
  if (a) {
    const out = 1
    return out + 1
  } else if (b) {
    const out = 2
    return out + 2
  } else {
    const out = 1
    return out + 1
  }
}
`

const ALL_DUPLICATED_BRANCHES = `export function same(a) {
  if (a) {
    return 1
  } else {
    return 1
  }
}
`

const COMPLIANT_CODE = `export function first(v) {
  const doubled = v * 2
  const shifted = doubled + 1
  return shifted
}
export function second(v) {
  const tripled = v * 3
  const shifted = tripled - 1
  return shifted
}
export function pick(a, b) {
  if (a) {
    const out = 1
    return out + 1
  } else if (b) {
    const out = 2
    return out + 2
  } else {
    const out = 3
    return out + 3
  }
}
`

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

  it("rejects identical functions", async () => {
    expect(await lint(IDENTICAL_FUNCTIONS)).toEqual([
      "sonarjs/no-identical-functions",
    ])
  })

  it("rejects duplicated if/else branches", async () => {
    expect(await lint(DUPLICATED_BRANCHES)).toEqual([
      "sonarjs/no-duplicated-branches",
    ])
  })

  it("rejects all-duplicated branches", async () => {
    expect(await lint(ALL_DUPLICATED_BRANCHES)).toEqual([
      "sonarjs/no-all-duplicated-branches",
    ])
  })

  it.each([
    "src/example.ts",
    "src/example.tsx",
    "scripts/example.js",
    "scripts/example.mjs",
  ])(
    "enforces complexity and duplication rules and passes compliant code on %s",
    async (filePath) => {
      expect(await lint(sequentialBranches(16), filePath)).toEqual([
        "sonarjs/cognitive-complexity",
      ])
      expect(await lint(IDENTICAL_FUNCTIONS, filePath)).toEqual([
        "sonarjs/no-identical-functions",
      ])
      expect(await lint(DUPLICATED_BRANCHES, filePath)).toEqual([
        "sonarjs/no-duplicated-branches",
      ])
      expect(await lint(ALL_DUPLICATED_BRANCHES, filePath)).toEqual([
        "sonarjs/no-all-duplicated-branches",
      ])
      expect(await lint(COMPLIANT_CODE, filePath)).toEqual([])
    },
  )
})
