import { readFileSync } from "node:fs"

import { expect, it } from "vitest"

import { repository } from "../workspace.ts"
import { LiveWorld } from "../world.ts"
import { gate, tooling } from "./tooling.ts"

const PLAN = `verify-gate: changes since origin/main
  editor=true
== root
  pnpm format:check
== editor
  # stop what listens on ports 4173 4174
  pnpm editor:lint
  pnpm editor:test
PR checks outside the local gate:
  editor: both Playwright suites (--skip-e2e)
`
/** A world whose checkout is this one, for the scripts it names. */
function here() {
  const run = (file: string, [path = ""]: readonly string[]) => {
    if (file === "bash") return PLAN
    return file === "cat" ? readFileSync(path, "utf8") : undefined
  }
  const place = { checkout: repository, remote: repository, run }
  const world = new LiveWorld(place)
  const ask = (line: string) => {
    const [name = "", ...argv] = line.split(" ")
    return world.run(name, argv, "")
  }
  return { world, ask }
}

it("runs the plan of the gate's own script, up to the command that fails", () => {
  const { world, ask } = here()
  const fails = { command: "pnpm editor:lint", log: "1 problem\n" }
  gate(world, { fails })
  const { out = "", code, minutes } = ask("pnpm verify:gate --skip-e2e")
  expect(code).toBe(1)
  expect(minutes).toBeCloseTo(3)
  expect(out).toContain("== root\n$ pnpm format:check\nChecking")
  expect(out).toContain("$ pnpm editor:lint\n1 problem\n== verify-gate")
  expect(out).toContain("  editor: failed: pnpm editor:lint (120 s)\n")
  expect(out).toMatch(/total: 180 s\nPR checks outside [^]*Playwright/)
  expect(ask("pnpm verify:gate --dry-run")).toEqual({ own: true })
})

it("leaves to the box's own tools all that they can do in a moment", () => {
  const { world, ask } = here()
  tooling(world)
  const own = [
    "pnpm --version",
    "pnpm install --frozen-lockfile",
    "pnpm editor:test src/a.test.ts",
    "pnpm repo:test --reporter=verbose",
    "pnpm api:lint",
    "pnpm test:docs",
    "npx prettier --write src/a.test.ts",
    "uv run --locked ruff check",
  ]
  for (const line of own) expect(ask(line), line).toEqual({ own: true })
  const scripted = {
    "pnpm editor:test": "$ vitest run\n",
    "pnpm --filter @roadmaps/editor exec vitest run --maxWorkers=2": "passed",
    "pnpm exec playwright test e2e/a.spec.ts": "passed",
    "pnpm api:test": "passed",
    "pnpm api:test -n0 tests/integration/test_migrations.py -k models_match":
      "= 1 passed, ",
    "docker ps": "CONTAINER ID",
  }
  for (const [line, out] of Object.entries(scripted))
    expect(ask(line).out, line).toContain(out)
  const pull = "docker pull -q mcr.microsoft.com/playwright:v1"
  expect(ask(pull)).toMatchObject({
    code: 1,
    err: expect.stringContaining("lookup mcr.microsoft.com") as string,
  })
})
