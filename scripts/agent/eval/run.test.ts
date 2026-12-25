import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { Limited } from "./clis.ts"
import type { Attempt, Run } from "./record.ts"
import { carryOut, order, type Sit, type Sitting } from "./run.ts"
import type { Case, Outcome, Scenario } from "./scenario.ts"

const signIn = vi.hoisted(() => `/tmp/sign-in-${String(process.pid)}.json`)
vi.mock(import("./clis.ts"), async (original) => ({
  ...(await original()),
  signIn,
}))
/** Time passes only while the runner waits. */
const wait = vi.hoisted(() => (ms: number) => {
  vi.setSystemTime(Date.now() + ms)
  return Promise.resolve()
})
vi.mock("node:timers/promises", () => ({ setTimeout: wait }))
vi.mock(import("./catalogue.ts"), () => {
  const about: Case = {
    kind: "applies",
    right: "",
    size: "S",
    prompt: "Go.",
    grade: () => ({}),
    plays: { right: [], wrong: {} },
  }
  const scenario: Scenario = {
    behaviour: "",
    group: "guidance",
    rule: "",
    cases: { one: about, two: about },
  }
  const found = { behaviour: "sorting", folder: "sorting", scenario }
  return {
    catalogue: () =>
      Promise.resolve([
        { set: "dev" as const, ...found },
        { set: "held-out" as const, ...found },
      ]),
  }
})

const MINUTE = 60_000
const sorting = { set: "dev", behaviour: "sorting" } as const
/** Two arms on two cases, three times: twelve trials. */
const run: Run = {
  id: "1",
  started: "",
  seed: 7,
  parallel: 2,
  arms: ["a", "b"].map((name) => ({
    name,
    model: "opus",
    commit: null,
    guidance: "",
    outside: [],
  })),
  batches: [
    {
      arms: ["a", "b"],
      cases: ["one", "two"].map((name) => ({ ...sorting, case: name })),
      trials: 3,
    },
  ],
  pins: {},
}

let folder: string
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.spyOn(console, "log").mockReturnValue()
  folder = mkdtempSync(join(tmpdir(), "run-"))
  writeFileSync(signIn, "{}")
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  rmSync(folder, { recursive: true })
  rmSync(signIn)
})

const outcome = { said: ["I have no guide."] } as unknown as Outcome
/** Answers each arm's load check well, then gives the trials these in turn. After the last, all go well. */
function sitter(...turns: readonly (Partial<Sitting> | Error)[]) {
  const left = [...turns]
  return vi.fn<Sit>((_, __, patches) => {
    const next = patches ? left.shift() : undefined
    if (next instanceof Error) return Promise.reject(next)
    return Promise.resolve({
      used: { requests: 1, tokens: 1, price: 0, suspected: false },
      late: false,
      lines: ["{}"],
      minutes: 1,
      ...(next ?? { outcome }),
    })
  })
}
/** Sittings for trials, leaving out the load checks. */
const sat = (sit: ReturnType<typeof sitter>) =>
  sit.mock.calls.filter(([, , patches]) => patches).length
const kept = (name: string) =>
  readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((path) =>
    path.endsWith(name),
  )
const attempts = () =>
  readFileSync(join(folder, "attempts.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as Attempt)

it("goes round every case for each arm in turn, in an order its seed fixes", () => {
  const trials = order(run)
  expect(new Set(trials.map((id) => JSON.stringify(id))).size).toBe(12)
  expect(trials.map(({ n }) => n)).toEqual([1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3])
  for (let pair = 0; pair < trials.length; pair += 2)
    expect(trials[pair]?.case).toBe(trials[pair + 1]?.case)
  expect(order(run)).toEqual(trials)
  expect(order({ ...run, seed: 8 })).not.toEqual(trials)
})

describe("a run", () => {
  it("goes on where it stopped, with no trial lost or repeated", async () => {
    const first = sitter({ outcome }, { outcome }, new Error("Killed"))
    await expect(carryOut(run, folder, first)).rejects.toThrow("Killed")
    const done = kept("outcome.json").length
    expect(done).toBeGreaterThanOrEqual(2)
    expect(done).toBeLessThan(12)
    const second = sitter()
    await carryOut(run, folder, second)
    expect(sat(second)).toBe(12 - done)
    expect(kept("outcome.json")).toHaveLength(12)
  })

  it("tries a broken trial three times, and then goes on without it", async () => {
    const broken = { error: new Error("Silent") }
    const sit = sitter(broken, broken, broken)
    await carryOut({ ...run, parallel: 1 }, folder, sit)
    expect(sat(sit)).toBe(14)
    expect(kept("outcome.json")).toHaveLength(11)
    expect(attempts().filter(({ why }) => why === "Silent")).toHaveLength(3)
  })

  it("runs a trial again after a usage limit, which counts for nothing", async () => {
    const resets = new Date(Date.now() + 60 * MINUTE)
    const limited = { error: new Limited(resets) }
    const sit = sitter(limited, limited, limited, limited)
    await carryOut(run, folder, sit)
    expect(sat(sit)).toBe(16)
    expect(Date.now()).toBeGreaterThan(resets.getTime())
    expect(attempts()).toHaveLength(12)
    expect(kept("outcome.json")).toHaveLength(12)
  })

  it("stops at a usage limit that lasts too long to wait for", async () => {
    const resets = new Date(Date.now() + 7 * 60 * MINUTE)
    const sit = sitter({ error: new Limited(resets) })
    await expect(carryOut(run, folder, sit)).rejects.toThrow("usage limit")
  })

  it.each([
    [
      "an outcome",
      (token: string) => ({ outcome: { ...outcome, notes: { token } } }),
    ],
    ["a transcript", (token: string) => ({ outcome, lines: [token] })],
  ])(
    "stops, and keeps nothing of the trial, when %s holds the sign-in",
    async (_, turn) => {
      const token = "invented-".repeat(5)
      writeFileSync(signIn, JSON.stringify({ accessToken: token }))
      const sit = sitter(turn(token))
      await expect(
        carryOut({ ...run, parallel: 1 }, folder, sit),
      ).rejects.toThrow("sign-in")
      expect(kept("outcome.json")).toEqual([])
      expect(kept("stream.jsonl")).toEqual([])
    },
  )

  it("seals the transcripts of held-out cases", async () => {
    const cases = [{ ...sorting, set: "held-out" as const, case: "one" }]
    const batches = [{ arms: ["a"], cases, trials: 1 }]
    await carryOut({ ...run, batches }, folder, sitter())
    expect(kept("stream.jsonl")).toEqual([
      "sealed/trials/held-out/sorting/one/a/1/stream.jsonl",
    ])
  })

  it("does not begin with an arm that has not loaded its guide", async () => {
    const arms = run.arms.map((arm) => ({ ...arm, commit: "HEAD" }))
    const sit = sitter()
    await expect(carryOut({ ...run, arms }, folder, sit)).rejects.toThrow(
      "a did not load its guide",
    )
    expect(sat(sit)).toBe(0)
  })
})
