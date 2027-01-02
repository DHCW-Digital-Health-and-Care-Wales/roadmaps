import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { models } from "./config.ts"
import { graderPins, pilotKey } from "./grades.ts"
import { write } from "./record.ts"

// Exercise the command dispatch without starting Vitest recursively or opening a model.
const vitest = vi.hoisted(() =>
  vi.fn((): { status: number | null } => ({ status: 0 })),
)
const ask = vi.hoisted(() => vi.fn(() => Promise.resolve("answer")))
const pinsOf = vi.hoisted(() => vi.fn(() => Promise.resolve({})))
const queue = vi.hoisted(() => vi.fn(() => Promise.resolve(() => undefined)))
const outdated = vi.hoisted(() => vi.fn((): string[] => []))
const verifyT3 = vi.hoisted(() => vi.fn())
const question = vi.hoisted(() => vi.fn(() => Promise.resolve("y")))
const open = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("Reached live trials")
  }),
)
vi.mock(import("./t3-text.ts"), () => ({ verifyT3 }))
vi.mock("node:readline/promises", () => ({
  createInterface: () => ({ question, close: vi.fn() }),
}))
vi.mock("node:child_process", async (original) => ({
  ...(await original<typeof import("node:child_process")>()),
  spawnSync: vitest,
}))
vi.mock(import("./clis.ts"), () => ({ mounts: vi.fn(), ask }))
vi.mock(import("./run.ts"), async (original) => ({
  ...(await original()),
  pinsOf,
  queue,
  outdated,
  sitInBox: open,
}))
const pilots = vi.hoisted((): { default: Record<string, unknown> } => ({
  default: {},
}))
vi.mock("./pilots.json", () => pilots)
let folder: string
vi.mock(import("./config.ts"), async (original) => ({
  ...(await original()),
  get state() {
    return folder
  },
}))

let cached: boolean
vi.mock(import("./judge.ts"), async (original) => ({
  ...(await original()),
  async score(model, send) {
    if (!cached) await Promise.all([send(model, "one"), send(model, "two")])
    return { isFit: true, report: "" }
  },
}))
vi.mock(import("./semantic.ts"), () => ({
  judgeRun: async (_args, send) => (cached ? "cached" : send("neon", "one")),
}))

beforeEach(() => {
  cached = false
  vi.resetModules()
  vi.clearAllMocks()
  vi.spyOn(console, "log").mockReturnValue()
  vi.spyOn(console, "error").mockReturnValue()
  folder = mkdtempSync(join(tmpdir(), "command-"))
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(folder, { recursive: true, force: true })
})

async function command(...args: string[]) {
  const saved = process.argv
  process.argv = ["node", "eval.ts", ...args]
  try {
    await import("./eval.ts")
  } finally {
    process.argv = saved
  }
}

const narrow = ["run", "--arm", "none", "--only", "stuck-worker", "--yes"]
it("checks every play before even a single approved behaviour", async () => {
  vitest.mockReturnValueOnce({ status: 1 })
  await expect(command(...narrow)).rejects.toThrow(/plays did not pass/)
  expect(vitest).toHaveBeenCalledWith(
    expect.stringMatching(/\/vitest$/),
    ["run", "--allowOnly=false", "scripts/agent/eval/scenarios.test.ts"],
    expect.anything(),
  )
  expect(open).not.toHaveBeenCalled()
})

function earlier(pins: Record<string, string>) {
  write(
    join(folder, "runs/earlier/run.json"),
    JSON.stringify({
      id: "earlier",
      arms: [],
      batches: [],
      pins,
    }),
  )
}

it("stops a resume when the check cannot finish", async () => {
  earlier({})
  vitest.mockReturnValueOnce({ status: null })
  await expect(command("run", "--resume", "earlier", "--yes")).rejects.toThrow(
    /plays did not pass/,
  )
  expect(open).not.toHaveBeenCalled()
})

it.each([
  ["a date and its evidence", "2027-01-02 CHO-000 Delivery", "Reached live"],
  ["no evidence", "2027-01-02", "Not piloted"],
  ["no date", "CHO-000 Delivery", "Not piloted"],
  ["nothing", null, "Not piloted"],
])("lets a pilot recorded with %s support a claim: %s", async (...row) => {
  const [, record, outcome] = row
  const id = { set: "dev", behaviour: "stuck-worker", case: "stuck" }
  pilots.default = { [pilotKey(id, "opus", {})]: record }
  const arms = ["--arm", "none", "--arm", "none@opus"]
  const only = ["--only", "stuck-worker/stuck", "--claim", "--yes"]
  await expect(command("run", ...arms, ...only)).rejects.toThrow(outcome)
})

it("estimates each model and size from its own past attempts", async () => {
  const attempt = (arm: string, name: string, minutes: number) =>
    JSON.stringify({
      ...{ set: "dev", behaviour: "stuck-worker", case: name, arm, n: 1 },
      ...{ state: "finished", minutes, tokens: 1e6, price: 2 },
    })
  const arms = [
    { name: "main", model: "opus" },
    { name: "main@neon", model: "neon" },
  ]
  const past = join(folder, "runs/past")
  write(join(past, "run.json"), JSON.stringify({ arms }))
  const gone = attempt("main", "since-removed", 600)
  write(
    join(past, "attempts.jsonl"),
    [
      attempt("main", "stuck", 2),
      attempt("main", "stuck", 4),
      attempt("main@neon", "stuck", 12),
      gone,
    ].join("\n"),
  )
  const asked = ["--arm", "none", "--arm", "none@neon", "--trials", "4"]
  const only = ["--only", "stuck-worker/stuck", "--only", "whole-delivery"]
  await expect(
    command("run", ...asked, ...only, "--parallel", "2", "--yes"),
  ).rejects.toThrow("Reached live trials")
  const printed = vi.mocked(console.log).mock.calls.flat().join("\n")
  expect(printed).toContain(
    "4 opus, size M: 12 minutes, 4.0M tokens and $8 at list price",
  )
  expect(printed).toContain(
    "4 neon, size M: 48 minutes, 4.0M tokens and $8 at list price",
  )
  expect(printed).toMatch(/\d+ opus, size L: no past attempts to go by/)
  expect(printed).toContain("about 30 minutes with 2 at once")
  expect(printed).toContain("leaves out trials with no past, and waits")
})

it("refuses to launch the host plays if preparation saw the checkout change", async () => {
  pinsOf.mockImplementationOnce(async () => {
    const workspace = await import("./workspace.ts")
    vi.spyOn(workspace, "hashOf").mockReturnValue("replacement")
    return {}
  })
  await expect(command(...narrow)).rejects.toThrow(/changed during preparation/)
  expect(vitest).not.toHaveBeenCalled()
  expect(open).not.toHaveBeenCalled()
})

it("plays before waiting for approval and refuses changed pins after the queue", async () => {
  outdated.mockReturnValueOnce(["engine"])
  await expect(command("run", "--arm", "none")).rejects.toThrow(
    /Changed while this run waited/,
  )
  expect(vitest).toHaveBeenCalledOnce()
  expect(vitest).toHaveBeenCalledBefore(question)
  expect(question).toHaveBeenCalledBefore(queue)
  expect(queue).toHaveBeenCalledBefore(outdated)
  expect(open).not.toHaveBeenCalled()
})

it("opens live trials after the plays pass", async () => {
  await expect(command(...narrow)).rejects.toThrow("Reached live trials")
  expect(vitest).toHaveBeenCalledBefore(open)
})

it.each([
  ["check", "--judge"],
  ["judge", "earlier"],
])("blocks uncached %s requests on failed plays", async (...args) => {
  vitest.mockReturnValueOnce({ status: 1 })
  await expect(command(...args)).rejects.toThrow(/plays did not pass/)
  expect(vitest).toHaveBeenCalledOnce()
  expect(ask).not.toHaveBeenCalled()
})

it("checks the baseline before an uncached judge call", async () => {
  verifyT3.mockImplementationOnce(() => {
    throw new Error("Incomplete T3 baseline")
  })
  await expect(command("judge", "earlier")).rejects.toThrow(
    /Incomplete T3 baseline/,
  )
  expect(vitest).not.toHaveBeenCalled()
  expect(ask).not.toHaveBeenCalled()
})

it("shares a passing check across concurrent calls and judges", async () => {
  await command("check", "--judge")
  expect(vitest).toHaveBeenCalledOnce()
  expect(vitest).toHaveBeenCalledBefore(ask)
  expect(ask).toHaveBeenCalledTimes(2 * Object.keys(models).length)
})

it.each([
  ["judge", "earlier"],
  ["check", "--judge"],
  ["report", "earlier"],
])("keeps offline %s free of plays and model calls", async (...args) => {
  if (args[0] === "report") earlier(graderPins([]))
  cached = true
  await command(...args)
  expect(vitest).not.toHaveBeenCalled()
  expect(ask).not.toHaveBeenCalled()
})
