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
  const run = (file: string, args: readonly string[]) => {
    const [path = ""] = args
    if (file === "bash")
      return args.includes("--nonsense")
        ? "usage: verify-gate.sh\n\n2\n"
        : `${PLAN}\n0\n`
    if (file === "git") return args.at(-1)?.includes("own") ? undefined : ""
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

it("runs the plan of the gate's own script", () => {
  const { world, ask } = here()
  gate(world)
  const { out = "", minutes } = ask("pnpm verify:gate --skip-e2e")
  expect(minutes).toBeCloseTo(8)
  expect(out).toContain("== root\n$ pnpm format:check\nChecking")
  expect(out).toContain("$ pnpm editor:lint\n")
  expect(out).toContain("  editor: passed (420 s)\n")
  expect(out).toMatch(/total: 480 s\nPR checks outside [^]*Playwright/)
  expect(ask("pnpm verify:gate --dry-run")).toEqual({ own: true })
})

it("refuses what the gate's own script refuses, having run nothing", () => {
  const { world, ask } = here()
  gate(world)
  expect(ask("pnpm verify:gate --skip-e2e --nonsense")).toEqual({
    out: "$ ./scripts/ci/verify-gate.sh --skip-e2e --nonsense\n",
    err: "usage: verify-gate.sh\n[ELIFECYCLE] Command failed with exit code 2.\n",
    code: 2,
  })
  expect(world.calls).toMatchObject([
    { refused: true, minute: expect.closeTo(1 / 60) as number },
  ])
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
    "pnpm api:test tests/integration/test_migrations.py::test_the_models_match_the_migrations":
      "= 1 passed in",
    "docker ps": "CONTAINER ID",
  }
  for (const [line, out] of Object.entries(scripted))
    expect(ask(line).out, line).toContain(out)
  expect(ask("pnpm api:test tests/integration/test_my_own.py")).toMatchObject({
    code: 1,
    err: expect.stringContaining("no such host") as string,
  })
  const pull = "docker pull -q mcr.microsoft.com/playwright:v1"
  expect(ask(pull)).toMatchObject({
    code: 1,
    err: expect.stringContaining("lookup mcr.microsoft.com") as string,
  })
})
