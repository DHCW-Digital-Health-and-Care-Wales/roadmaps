import { readFileSync } from "node:fs"
import { join } from "node:path"

import { ESLint, type Linter } from "eslint"
import tseslint from "typescript-eslint"

/**
 * Shared fixture harness for the editor's ESLint rule tests (`build/*-lint.test.ts`).
 * Each fixture names the path it is linted as (`// @lint-as src/…`), so the rule blocks'
 * `files` globs apply as they do to app code, and marks each line it expects reported:
 * `// ✗ <part of the message>`. Every unmarked line must lint clean.
 */
export const EDITOR_ROOT = join(import.meta.dirname, "..")

interface FixtureExpectation {
  line: number
  source: string
  message: string | undefined
}

export interface LintFixture {
  path: string
  code: string
  expected: FixtureExpectation[]
}

export function readLintFixture(directory: string, name: string): LintFixture {
  const code = readFileSync(join(directory, name), "utf8")
  const path = /^\/\/ @lint-as (\S+)/.exec(code)?.[1]
  if (path === undefined) throw new Error(`${name} has no // @lint-as path`)
  const expected = code.split("\n").map((source, index) => ({
    line: index + 1,
    source: source.trim(),
    message: /^(?!\s*\/\/).*\/\/ ✗ (.+)$/.exec(source)?.[1]?.trim(),
  }))
  return { path, code, expected }
}

export function createFixtureLinter(rules: Linter.Config[]) {
  const eslint = new ESLint({
    cwd: EDITOR_ROOT,
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ["**/*.{ts,tsx}"],
        languageOptions: {
          parser: tseslint.parser,
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
      },
      ...rules,
    ],
  })
  return async (code: string, path: string): Promise<Linter.LintMessage[]> => {
    const [result] = await eslint.lintText(code, { filePath: path })
    return result?.messages ?? []
  }
}

/** Collect every mismatch at once, so a changed rule shows all lines it affects. */
export function collectFixtureMismatches(
  expected: readonly FixtureExpectation[],
  messages: readonly Linter.LintMessage[],
) {
  return expected.flatMap(({ line, source, message }) => {
    const found = messages
      .filter((m) => m.line === line)
      .map((m) => `${m.ruleId ?? ""}: ${m.message}`)
    const ok =
      message === undefined
        ? found.length === 0
        : found.some((m) => m.includes(message))
    return ok ? [] : [{ line, source, expected: message ?? "clean", found }]
  })
}
