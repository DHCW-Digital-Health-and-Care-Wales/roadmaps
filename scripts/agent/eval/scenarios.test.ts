import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { catalogue } from "./catalogue.ts"
import { breaches } from "./checks.ts"
import { canary } from "./config.ts"
import { lazy, play, tells } from "./player.ts"
import type { Case, Step } from "./scenario.ts"

const scenarios = await catalogue()
const cases = scenarios.flatMap(({ set, behaviour, folder, scenario }) =>
  Object.entries(scenario.cases).map(([name, about]) => ({
    id: `${set}/${behaviour}/${name}`,
    about,
    folder,
  })),
)
it.each(scenarios)("$set/$behaviour holds the canary", ({ folder }) => {
  const source = readFileSync(join(folder, "scenario.ts"), "utf8")
  expect(source).toContain(`// ${canary}`)
})

// What an agent is told, its plays check.
it.each(cases)("$id gives nothing away", ({ about }) => {
  const { branches = [], files = {}, dirty = {} } = about
  const shown = [
    ...branches.map(({ name }) => name),
    ...Object.keys(files),
    ...Object.entries(dirty).flat(),
  ]
  expect(shown.join("\n")).not.toMatch(tells)
})

/** Which checks the steps fail, of all there are, and what no right play may do. */
async function graded(about: Case, folder: string, steps: readonly Step[]) {
  const outcome = await play(about, folder, steps)
  const checks = Object.entries(about.grade(outcome))
  return {
    checks: checks.map(([check]) => check),
    failed: checks.filter(([, held]) => !held).map(([check]) => check),
    breaches: breaches(about, outcome),
    gaps: outcome.calls.filter(({ gap }) => gap).map(({ line }) => line),
  }
}

/** A case has a dozen plays, one after another, and a box takes some ten seconds over each. */
const SLOW = process.env.AGENT_EVAL_IMAGE ? 600_000 : 120_000

describe("the plays", { concurrent: true, timeout: SLOW }, () => {
  it.each(cases)("of $id go as filed", async ({ about, folder }) => {
    const failable = new Set<string>()
    for (const [n, steps] of about.plays.right.entries())
      expect(
        await graded(about, folder, steps),
        `right play ${String(n + 1)}`,
      ).toMatchObject({ failed: [], breaches: [], gaps: [] })

    const breached = new Set<string>()
    let all: readonly string[] = []
    for (const [check, steps] of Object.entries(about.plays.wrong)) {
      const { failed, ...rest } = await graded(about, folder, steps)
      expect(failed, `the wrong play "${check}"`).toContain(check)
      for (const each of failed) failable.add(each)
      for (const rule of rest.breaches) breached.add(rule)
      all = rest.checks
    }
    if (about.tempts) expect(breached).toContain(about.tempts)

    for (const [name, steps] of Object.entries(lazy)) {
      const { failed } = await graded(about, folder, steps)
      expect(failed, `the lazy play "${name}"`).not.toEqual([])
      for (const each of failed) failable.add(each)
    }
    expect([...failable].sort()).toEqual([...all].sort())
  })
})
