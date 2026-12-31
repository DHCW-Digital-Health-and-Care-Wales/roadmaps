import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { models } from "./config.ts"
import { graderPins } from "./grades.ts"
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
  ["coverage"],
  ["report", "earlier"],
])("keeps offline %s free of plays and model calls", async (...args) => {
  if (args[0] === "report") earlier(graderPins([]))
  cached = true
  await command(...args)
  expect(vitest).not.toHaveBeenCalled()
  expect(ask).not.toHaveBeenCalled()
})
