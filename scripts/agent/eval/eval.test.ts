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
  pilots.default = {}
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

const claim = [
  ...["run", "--arm", "none", "--arm", "none@opus", "--claim", "--yes"],
  ...["--only", "stuck-worker/stuck"],
]
const stuck = { set: "dev", behaviour: "stuck-worker", case: "stuck" }
it("lets a pilot with its date and evidence support a claim", async () => {
  pilots.default = {
    [pilotKey(stuck, "opus", {})]: "2027-01-02 CHO-000 Delivery",
  }
  await expect(command(...claim)).rejects.toThrow("Reached live trials")
})

it.each([
  ["2027-01-02"],
  ["CHO-000 Delivery"],
  ["2027-02-30 CHO-000 Delivery"],
  [["2027-01-02 CHO-000 Delivery"]],
  [null],
])("plans nothing on a pilot recorded as %j", async (record) => {
  pilots.default = { [pilotKey(stuck, "opus", {})]: record }
  await expect(command(...claim)).rejects.toThrow("pilots.json needs a date")
  await expect(command(...narrow)).rejects.toThrow("pilots.json needs a date")
})

/** What one trial of `stuck`, or of another case, took. */
const attempt = (arm: string, minutes: number, more: object = {}) =>
  JSON.stringify({
    ...{ ...stuck, arm, n: 1, state: "finished" },
    ...{ minutes, tokens: 1e6, price: 2, ...more },
  })
const unbilled = { state: "broken", tokens: 0, price: 0 }
const printed = () => vi.mocked(console.log).mock.calls.flat().join("\n")

it("estimates each model and size from its own past attempts, and adds them up", async () => {
  const past = {
    arms: [
      { name: "main", model: "opus" },
      { name: "main@neon", model: "neon" },
    ],
  }
  write(join(folder, "runs/past/run.json"), JSON.stringify(past))
  write(
    join(folder, "runs/past/attempts.jsonl"),
    [
      ...[attempt("main", 2), attempt("main", 4), attempt("main@neon", 12)],
      attempt("main", 6, unbilled),
      attempt("main", 4, { tokens: 100_000, price: 0 }),
      attempt("main", 600, { case: "since-removed" }),
    ].join("\n"),
  )
  // Neither may stop this run.
  write(join(folder, "runs/torn/run.json"), "{")
  write(join(folder, "runs/older/run.json"), "{}")
  write(join(folder, "runs/older/attempts.jsonl"), attempt("main", 600))
  vi.spyOn(console, "warn").mockReturnValue()
  const asked = ["--arm", "none", "--arm", "none@neon", "--trials", "4"]
  const only = ["--only", "stuck-worker/stuck", "--only", "whole-delivery"]
  await expect(
    command("run", ...asked, ...only, "--parallel", "2", "--yes"),
  ).rejects.toThrow("Reached live trials")
  for (const line of [
    "4 opus, size M: 16 trial minutes, 4.0M tokens and $8.00 at list price",
    "4 neon, size M: 48 trial minutes, 4.0M tokens and $8.00 at list price",
    "4 opus, size L: no past attempts to go by",
    "In all 64 trial minutes, 8.0M tokens and $16.00 at list price. About 32 minutes with up to 2 at once",
    "the time of 8 trial(s), the cost of 8 trial(s)",
  ])
    expect(printed()).toContain(line)
})

it("estimates only what a resumed run still owes, and no shorter than its longest trial", async () => {
  const run = {
    ...{ id: "earlier", seed: 1, parallel: 6, pins: {} },
    arms: [{ name: "main", model: "opus" }],
    batches: [{ arms: ["main"], cases: [stuck], trials: 3 }],
  }
  const own = join(folder, "runs/earlier")
  write(join(own, "run.json"), JSON.stringify(run))
  write(join(own, "attempts.jsonl"), attempt("main", 10))
  write(join(own, "trials/dev/stuck-worker/stuck/main/1/outcome.json"), "{}")
  await expect(command("run", "--resume", "earlier", "--yes")).rejects.toThrow(
    "Reached live trials",
  )
  expect(printed()).toContain("2 opus, size M: 20 trial minutes")
  expect(printed()).toContain("About 10 minutes with up to 6 at once")
})

it.each([
  [0.43, "$0.43"],
  [0.004, "less than $0.01"],
] as const)(
  "shows a small bill of %s in both the breakdown and total",
  async (price, expected) => {
    const arms = [{ name: "main", model: "opus" }]
    write(join(folder, "runs/past/run.json"), JSON.stringify({ arms }))
    write(
      join(folder, "runs/past/attempts.jsonl"),
      attempt("main", 1.5, { tokens: 100_000, price }),
    )
    const only = ["--only", "stuck-worker/stuck", "--trials", "1", "--yes"]
    await expect(command("run", "--arm", "none", ...only)).rejects.toThrow(
      "Reached live trials",
    )
    const bill = `0.1M tokens and ${expected} at list price`
    expect(printed()).toContain(`1 opus, size M: 2 trial minutes, ${bill}`)
    expect(printed()).toContain(`In all 2 trial minutes, ${bill}`)
  },
)

it.each([
  unbilled,
  { tokens: 100_000, price: 0 },
  { tokens: 100_000, price: undefined },
])("does not treat a missing bill as free (%j)", async (past) => {
  const arms = [{ name: "main", model: "opus" }]
  write(join(folder, "runs/past/run.json"), JSON.stringify({ arms }))
  write(join(folder, "runs/past/attempts.jsonl"), attempt("main", 20, past))
  const only = ["--only", "stuck-worker/stuck", "--yes"]
  await expect(command("run", "--arm", "none", ...only)).rejects.toThrow(
    "Reached live trials",
  )
  expect(printed()).toContain("In all 60 trial minutes, at a cost not known")
  expect(printed()).not.toContain("$")
  expect(printed()).toContain("the cost of 3 trial(s)")
})

it("gives no total when nothing owed has a past", async () => {
  await expect(command(...narrow)).rejects.toThrow("Reached live trials")
  expect(printed()).toContain("no past attempts to go by")
  expect(printed()).not.toContain("In all")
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
