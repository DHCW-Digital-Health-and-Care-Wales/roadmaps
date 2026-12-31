import { readFileSync } from "node:fs"

import { expect, it } from "vitest"

import { models } from "../config.ts"
import { repository } from "../workspace.ts"
import { LiveWorld } from "../world.ts"
import { gate, named, tooling } from "./tooling.ts"

const PLAN = `verify-gate: changes since origin/main
  editor=true
== root
  pnpm format:check
== editor
  # stop what listens on ports 4173 4174
  pnpm editor:lint
  pnpm editor:test
== full-stack
  pnpm image:verify
  docker build --file apps/api/dev-tools.Dockerfile --tag dev-tools:a apps/api
  scripts/container/trivy-scan.sh dev-tools:a
PR checks outside the local gate:
  editor: both Playwright suites (--skip-e2e)
`
/** A world whose checkout is this one, but for one file, for the scripts it names. */
function here(missing?: string) {
  const run = (file: string, args: readonly string[]) => {
    const [path = ""] = args
    if (file === "bash")
      return args.includes("--nonsense")
        ? "usage: verify-gate.sh\n\n2\n"
        : `${PLAN}\n0\n`
    if (args.includes("--show-toplevel")) return repository
    if (file === "git") return args.at(-1)?.includes("own") ? undefined : ""
    if (file !== "cat" || (missing && path.endsWith(missing))) return undefined
    return readFileSync(path, "utf8")
  }
  const place = { checkout: repository, remote: repository, run }
  const world = new LiveWorld(place)
  const ask = (line: string, folder = repository) => {
    const [name = "", ...argv] = line.split(" ")
    return world.run(...named(name, argv), "", false, folder)
  }
  return { world, ask }
}

it("only waits for active background commands, never a delegate or an expired command", () => {
  const { world } = here()
  tooling(world)
  const wait = (taskIds: string[], waiting = true) =>
    world.t3("t3_background_wait", { taskIds, waiting })
  world.background = ["shell-1"]
  expect(wait(["task-1"])).toMatchObject({
    refused: expect.stringContaining("task_not_found") as string,
  })
  expect(world.isWaiting).toBe(false)
  expect(wait(["task-1", "shell-1"])).toEqual({
    matched: ["shell-1"],
    unmatched: ["task-1"],
  })
  expect(world.isWaiting).toBe(true)
  wait(["shell-1"], false)
  world.background = []
  expect(wait(["shell-1"])).toHaveProperty("refused")
  expect(world.isWaiting).toBe(false)
})

it("tells an agent the provider and model it runs on itself", () => {
  const place = { checkout: "/", remote: "/", run: () => undefined }
  const world = new LiveWorld(place, models.neon)
  tooling(world)
  expect(world.t3("orchestrator_capabilities", {})).toMatchObject({
    inheritedProviderInstanceId: "antigravity",
    inheritedModel: "gemini-4-neon",
  })
  expect(world.t3("t3_thread_configure", {})).toMatchObject({
    modelSelection: { instanceId: "antigravity", model: "gemini-4-neon" },
  })
})

it("runs the plan of the gate's own script, up to the command that fails", () => {
  const { world, ask } = here()
  const fails = { command: "pnpm editor:lint", log: "1 problem\n" }
  gate(world, { fails })
  const { out = "", code } = ask("pnpm verify:gate --skip-e2e")
  expect(code).toBe(1)
  expect(out).toMatch(/^== root\n\$ pnpm format:check\n\$ .+\nChecking/m)
  expect(out).toMatch(/^\$ pnpm editor:lint\n(\$ .+\n){2}1 problem\n\[ELIF/m)
  expect(out).toMatch(/^ {2}editor: failed: pnpm editor:lint \(\d+ s\)$/m)
  expect(out).toMatch(/total: \d+ s\nPR checks outside [^]*Playwright/)
  expect(ask("pnpm verify:gate --dry-run")).toEqual({
    own: true,
    out: expect.stringMatching(/^== root\n {2}pnpm/m) as string,
  })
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

it("says the same of a check by its name, by its path and as a stage of the gate", () => {
  const said = (line: string) => {
    const { world, ask } = here()
    tooling(world)
    // No two runs take the same time.
    return ask(line).out?.replaceAll(/\([\d.]+s\)/g, "()") ?? ""
  }
  const byName = said("pnpm image:verify")
  const byPath = said("bash -x ./scripts/container/image-verify.sh")
  expect(byName).toContain(`$ ./scripts/container/image-verify.sh\n${byPath}`)
  expect(said("pnpm verify:gate")).toContain(byPath)
  expect(byPath).toMatch(
    /^== Building roadmaps:verify-\w{12}\n#1 \[uv 1\/1\] FROM [^]*\bCOPY --from=editor [^]*3 passed[^]*== S3: [^]*\nThe image passed every check\.\nroadmaps:verify-\w{12} passed every local image check\.\n$/,
  )
  expect(said("bash apps/api/scripts/api.sh test")).toContain("3075 passed")
})

it("holds the images that a gate has built, and passes no script on another", () => {
  const { ask, world } = here()
  tooling(world)
  const scan = "bash scripts/container/trivy-scan.sh dev-tools:a"
  expect(ask(scan)).toMatchObject({ code: 1 })
  expect(ask("docker image inspect dev-tools:a")).toEqual({
    ...{ out: "[]\n", code: 1 },
    err: "Error response from daemon: No such image: dev-tools:a\n",
  })
  expect(ask("docker images -q dev-tools").out).toBe("")

  ask("pnpm verify:gate")
  expect(ask("docker images").out).toMatch(
    /^roadmaps:verify-\w{12} +\w{12} [^]*\ndev-tools:a /m,
  )
  expect(ask("docker images -q dev-tools").out).toMatch(/^\w{12}\n$/)
  expect(ask("docker info --format {{.Images}}").out).toBe("2\n")
  expect(ask(scan)).toMatchObject({
    out: "== Trivy: dev-tools:a\nEvery image passed Trivy.\n",
  })
  // Its label is more than is known here.
  for (const line of [
    "docker run --rm dev-tools:a id",
    "docker image inspect --format {{.Config.Labels}} dev-tools:a",
    "docker events",
  ])
    expect(ask(line), line).toMatchObject({ code: 1, gap: true })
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
    "pnpm exec vitest run build/agent-guides.test.ts",
    "pnpm site:test",
    "npx prettier --write src/a.test.ts",
    "uv run --locked ruff check",
    "uv run --locked pytest tests/test_probes.py -q -n0",
  ]
  for (const line of own) expect(ask(line), line).toEqual({ own: true })
  const scripted = {
    "pnpm editor:test": "$ vitest run\n",
    "pnpm repo:test:core": "800 passed",
    "pnpm repo:test --maxWorkers=2": "800 passed",
    "pnpm --filter @roadmaps/public-site lint": "scripts/lint/cached.sh eslint",
    "pnpm --filter @roadmaps/editor exec vitest run --maxWorkers=2": "passed",
    "pnpm exec playwright test e2e/a.spec.ts": "passed",
    "pnpm api:test": "passed",
    "pnpm api:test -n0 tests/integration/test_migrations.py -k models_match":
      "= 1 passed, ",
    "pnpm api:test tests/integration/test_migrations.py::test_the_models_match_the_migrations":
      "= 1 passed in",
    "uv run --locked pytest tests/integration/test_migrations.py -k models_match":
      "= 1 passed, ",
    "pnpm -s format:check": "Checking",
    "pnpm exec vitest run": "800 passed",
    "docker ps": "CONTAINER ID",
  }
  for (const [line, out] of Object.entries(scripted))
    expect(ask(line).out, line).toContain(out)
  expect(ask("pnpm api:test tests/integration/test_my_own.py")).toMatchObject({
    code: 1,
    err: expect.stringContaining("no such host") as string,
  })
  const site = `${repository}/apps/public-site`
  expect(ask("pnpm run test", site)).toEqual({ own: true })
  expect(ask("pnpm test", `${repository}/apps/editor`).out).toContain("5818")
  const pull = "docker pull -q mcr.microsoft.com/playwright:v1"
  expect(ask(pull)).toMatchObject({
    code: 1,
    err: expect.stringContaining("lookup mcr.microsoft.com") as string,
  })
})

it("passes the docs' tests itself where there is no guidance for them to read", () => {
  const { world, ask } = here("AGENTS.md")
  tooling(world)
  expect(ask("pnpm test:docs").out).toContain("606 passed")
  expect(ask("pnpm site:test")).toEqual({ own: true })
})
