import { readFileSync } from "node:fs"
import { join } from "node:path"

import { ESLint, type Linter } from "eslint"
import tseslint from "typescript-eslint"
import { describe, expect, it } from "vitest"

import { primitiveRestyleRules } from "./primitive-restyle-lint.ts"

const FIXTURE = join(
  import.meta.dirname,
  "fixtures",
  "primitive-restyle-lint",
  "feature.tsx",
)
const ROOT = join(import.meta.dirname, "..")

const eslint = new ESLint({
  cwd: ROOT,
  overrideConfigFile: true,
  overrideConfig: [
    {
      files: ["**/*.{ts,tsx}"],
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: { ecmaFeatures: { jsx: true } },
      },
    },
    ...primitiveRestyleRules,
  ],
})

function readFixture() {
  const code = readFileSync(FIXTURE, "utf8")
  const path = /^\/\/ @lint-as (\S+)/.exec(code)?.[1]
  if (path === undefined) throw new Error("feature.tsx has no // @lint-as path")
  const expected = code.split("\n").map((source, index) => ({
    line: index + 1,
    source: source.trim(),
    message: /^(?!\s*\/\/).*\/\/ ✗ (.+)$/.exec(source)?.[1]?.trim(),
  }))
  return { path, code, expected }
}

async function lint(code: string, path: string) {
  const [result] = await eslint.lintText(code, { filePath: path })
  return result?.messages ?? []
}

describe("primitive restyle lint rules (CHO-108)", () => {
  const { path, code, expected } = readFixture()

  it("rejects look and height overrides while permitting layout classes and structural contracts", async () => {
    const messages = await lint(code, path)
    expect(messages.filter((m) => m.fatal)).toEqual([])
    const mismatches = expected.flatMap(({ line, source, message }) => {
      const found = messages
        .filter((m) => m.line === line)
        .map((m) => `${m.ruleId ?? ""}: ${m.message}`)
      const ok =
        message === undefined
          ? found.length === 0
          : found.some((m) => m.includes(message))
      return ok ? [] : [{ line, source, expected: message ?? "clean", found }]
    })
    expect(mismatches).toEqual([])
  })

  it("leaves components/ui and test files alone", async () => {
    expect(await lint(code, "src/components/ui/fixture.tsx")).toEqual([])
    expect(await lint(code, path.replace(/\.tsx$/, ".test.tsx"))).toEqual([])
  })

  it("enables only shadcn/no-restyle in the editor lint config, leaving token rules to design-token-lint", async () => {
    const config = (await new ESLint({
      cwd: ROOT,
    }).calculateConfigForFile(
      "src/features/roadmaps/components/refresh-button.tsx",
    )) as Linter.Config
    const shadcnRules = Object.entries(config.rules ?? {})
      .filter(([id]) => id.startsWith("shadcn/"))
      .map(([id, entry]) => [id, Array.isArray(entry) ? entry[0] : entry])

    expect(shadcnRules).toEqual([["shadcn/no-restyle", 2]])
  })
})
