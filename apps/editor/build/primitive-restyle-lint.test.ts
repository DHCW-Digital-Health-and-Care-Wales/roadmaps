import { join } from "node:path"

import { ESLint, type Linter } from "eslint"
import { describe, expect, it } from "vitest"

import {
  collectFixtureMismatches,
  createFixtureLinter,
  EDITOR_ROOT,
  readLintFixture,
} from "./fixture-lint.ts"
import { primitiveRestyleRules } from "./primitive-restyle-lint.ts"

const FIXTURES = join(import.meta.dirname, "fixtures", "primitive-restyle-lint")
const lint = createFixtureLinter(primitiveRestyleRules)

describe("primitive restyle lint rules (CHO-108)", () => {
  const { path, code, expected } = readLintFixture(FIXTURES, "feature.tsx")

  it("rejects look and height overrides while permitting layout classes and structural contracts", async () => {
    const messages = await lint(code, path)
    expect(messages.filter((m) => m.fatal)).toEqual([])
    expect(collectFixtureMismatches(expected, messages)).toEqual([])
  })

  it("leaves components/ui and test files alone", async () => {
    expect(await lint(code, "src/components/ui/fixture.tsx")).toEqual([])
    expect(await lint(code, path.replace(/\.tsx$/, ".test.tsx"))).toEqual([])
  })

  it("enables only shadcn/no-restyle in the editor lint config, leaving token rules to design-token-lint", async () => {
    const config = (await new ESLint({
      cwd: EDITOR_ROOT,
    }).calculateConfigForFile(
      "src/features/roadmaps/components/refresh-button.tsx",
    )) as Linter.Config
    const shadcnRules = Object.entries(config.rules ?? {})
      .filter(([id]) => id.startsWith("shadcn/"))
      .map(([id, entry]) => [id, Array.isArray(entry) ? entry[0] : entry])

    expect(shadcnRules).toEqual([["shadcn/no-restyle", 2]])
  })
})
