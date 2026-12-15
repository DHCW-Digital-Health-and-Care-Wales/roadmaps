import { readdirSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { designTokenRules } from "./design-token-lint.ts"
import {
  collectFixtureMismatches,
  createFixtureLinter,
  readLintFixture,
} from "./fixture-lint.ts"

const FIXTURES = join(import.meta.dirname, "fixtures", "design-token-lint")
// The design rules alone, without type information: they need none.
const lint = createFixtureLinter(designTokenRules)
const fixtures = readdirSync(FIXTURES).filter((name) => name.endsWith(".tsx"))

describe("design token lint rules (ADR-010)", () => {
  it("has fixtures to prove them", () => {
    expect(fixtures).toEqual(
      expect.arrayContaining(["feature.tsx", "shared-component.tsx"]),
    )
  })

  describe.each(fixtures)("%s", (name) => {
    const { path, code, expected } = readLintFixture(FIXTURES, name)

    it("reports exactly the marked lines, each with its message", async () => {
      const messages = await lint(code, path)
      expect(messages.filter((m) => m.fatal)).toEqual([])
      expect(collectFixtureMismatches(expected, messages)).toEqual([])
    })
  })

  it("leaves tests alone, which may break the rules on purpose", async () => {
    const { code, path } = readLintFixture(FIXTURES, "feature.tsx")
    const messages = await lint(code, path.replace(/\.tsx$/, ".test.tsx"))
    expect(messages).toEqual([])
  })
})
