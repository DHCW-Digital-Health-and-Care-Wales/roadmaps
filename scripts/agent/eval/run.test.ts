import {
  appendFileSync,
  chmodSync,
  statSync,
  writeFileSync,
  readFileSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from "node:fs"
import { createServer } from "node:net"
import { loadavg, tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { mounts, renewal } from "./clis.ts"
import { template } from "./workspace.ts"
import { Renewal } from "./sign-in.ts"
import { graderPins } from "./grades.ts"
import { attemptsIn, type Run, trialFolder } from "./record.ts"
import {
  carryOut,
  sitInBox,
  snapshot,
  order,
  outdated,
  queue,
  type Sit,
  type Sitting,
} from "./run.ts"
import type { Case, Outcome, Scenario } from "./scenario.ts"
import { Limited } from "./session.ts"
import { verifyT3 } from "./t3-text.ts"

const TOKEN = vi.hoisted(() => "invented-".repeat(5))
vi.mock(import("node:os"), async (original) => ({
  ...(await original()),
  loadavg: vi.fn((): [number, number, number] => [0, 0, 0]),
}))
vi.mock(import("./clis.ts"), async (original) => ({
  ...(await original()),
  secrets: () => [TOKEN],
  renewal: vi.fn(),
  mounts: vi.fn(),
}))
vi.mock(import("./config.ts"), async (original) => ({
  ...(await original()),
  get state() {
    return folder
  },
}))
vi.mock(import("./workspace.ts"), async (original) => ({
  ...(await original()),
  template: vi.fn(),
}))
vi.mock(import("./trial.ts"), async (original) => ({
  ...(await original()),
  removeBoxes: vi.fn(),
  trial: vi.fn(),
  inBox: vi.fn(),
}))
/** Time passes only while the runner waits. */
const wait = vi.hoisted(() =>
  vi.fn<
    (
      ms: number,
      value?: undefined,
      options?: { signal: AbortSignal },
    ) => Promise<void>
  >((ms) => {
    vi.setSystemTime(Date.now() + ms)
    return new Promise<void>((resolve) => setImmediate(resolve))
  }),
)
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
    cases: {
      one: about,
      two: { ...about, size: "L", prompt: "Probing" },
      three: { ...about, prompt: "Third" },
      four: { ...about, size: "L" },
    },
  }
  const found = { behaviour: "sorting", folder: "sorting", scenario }
  return {
    catalogue: () =>
      Promise.resolve([
        { set: "dev", ...found },
        { set: "later", ...found },
      ]),
  }
})

/** Model an actual sleeping worker. A missing signal must fail the test, even if the caller rechecks later. */
function holdWait() {
  const cancelled = vi.fn()
  wait.mockImplementationOnce(
    (_ms, _value, options) =>
      new Promise<void>((_resolve, reject) => {
        if (!options) throw new Error("Missing cancellation")
        const fail = () => {
          cancelled()
          reject(new Error("Wait cancelled"))
        }
        if (options.signal.aborted) fail()
        else options.signal.addEventListener("abort", fail, { once: true })
      }),
  )
  return cancelled
}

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
})
afterEach(() => {
  vi.mocked(loadavg).mockReset()
  vi.useRealTimers()
  vi.restoreAllMocks()
  rmSync(folder, { recursive: true })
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
const attempts = () => attemptsIn(folder)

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
  it("takes one verified copy of the instructions and tool list for every trial", () => {
    const { digest, instructions, tools } = verifyT3()
    const held = snapshot(folder, digest)
    expect(held.file).toBe(join(folder, "instructions.md"))
    expect(readFileSync(held.file, "utf8")).toBe(instructions)
    expect(held.tools).toEqual(tools)
    expect(() => snapshot(folder, "changed")).toThrow("profile changed")
    expect(readFileSync(held.file, "utf8")).toBe(instructions)
  })

  it.each([
    { outcome: { ...outcome, said: [TOKEN] } },
    { error: new Error("failed", { cause: new Error(TOKEN) }) },
  ])(
    "stops before displaying or retrying a guide check containing a sign-in",
    async (turn) => {
      const sit = sitter()
      sit.mockResolvedValueOnce({
        used: { requests: 1, tokens: 1, price: 0, suspected: false },
        lines: [],
        late: false,
        minutes: 1,
        ...turn,
      })
      await expect(carryOut(run, folder, sit)).rejects.toThrow(
        /^A CLI exposed this machine's sign-in. Nothing from that sitting was kept.$/,
      )
      expect(sit).toHaveBeenCalledTimes(1)
      expect(attempts()).toEqual([])
    },
  )

  it("protects transcripts and closes inherited permissions when resuming", async () => {
    await carryOut(run, folder, sitter())
    const log = join(folder, "attempts.jsonl")
    chmodSync(folder, 0o755)
    chmodSync(log, 0o644)
    for (const file of [...kept("stream.jsonl"), ...kept("outcome.json")])
      chmodSync(join(folder, file), 0o644)
    await carryOut(run, folder, sitter())
    expect(statSync(folder).mode & 0o777).toBe(0o700)
    for (const file of [
      "attempts.jsonl",
      "run.json",
      ...kept("stream.jsonl"),
      ...kept("outcome.json"),
    ])
      expect(statSync(join(folder, file)).mode & 0o777).toBe(0o600)
  })

  it("keeps slashes, plus signs and literal escapes in distinct arm folders", () => {
    const paths = ["try/foo", "try+foo", "try%2Bfoo"].map((arm) =>
      trialFolder({ ...sorting, case: "one", arm, n: 1 }),
    )
    expect(new Set(paths).size).toBe(3)
  })
  it("resumes past both a missing outcome and a torn log tail", async () => {
    const broken = { error: new Error("Silent") }
    const serial = { ...run, parallel: 1 }
    await expect(
      carryOut(serial, folder, sitter(broken, broken, new Error("Killed"))),
    ).rejects.toThrow("Killed")
    const [first] = attempts()
    appendFileSync(
      join(folder, "attempts.jsonl"),
      JSON.stringify({ ...first, state: "finished" }) + '\n{"state":"fin',
    )
    await carryOut(serial, folder, sitter())
    expect(kept("outcome.json")).toHaveLength(12)
    expect(attempts()).toHaveLength(15)
  })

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

  it("lets both workers pass deferred long Neon trials without counting or losing them", async () => {
    const mixed: Run = {
      ...run,
      arms: run.arms.map((arm) => ({
        ...arm,
        model: arm.name === "a" ? "neon" : "opus",
      })),
      batches: [
        { arms: ["a"], cases: [{ ...sorting, case: "two" }], trials: 2 },
        { arms: ["b", "a"], cases: [{ ...sorting, case: "one" }], trials: 1 },
      ],
    }
    const ready = Date.now() + 2 * MINUTE
    const sit = sitter()
    const deferred: Sit = (arm, scenario, patches) => {
      if (scenario.size === "L" && Date.now() < ready)
        return Promise.resolve({ retryAt: Date.now() + MINUTE })
      return sit(arm, scenario, patches)
    }
    await carryOut(mixed, folder, deferred)
    expect(attempts().map(({ case: name }) => name)).toEqual([
      "one",
      "one",
      "two",
      "two",
    ])
    expect(
      attempts()
        .slice(0, 2)
        .every(({ ended }) => Date.parse(ended) < ready),
    ).toBe(true)
    expect(attempts().map(trialFolder).sort()).toEqual(
      order(mixed).map(trialFolder).sort(),
    )
    expect(sat(sit)).toBe(4)
  })

  it("reconsiders the earliest long case if the host renews during other work", async () => {
    const plan = {
      ...run,
      parallel: 1,
      batches: [
        { arms: ["a"], cases: [{ ...sorting, case: "two" }], trials: 1 },
        { arms: ["b"], cases: [{ ...sorting, case: "one" }], trials: 1 },
        { arms: ["b"], cases: [{ ...sorting, case: "two" }], trials: 1 },
      ],
    }
    const sit = sitter()
    let renewed = false
    await carryOut(plan, folder, (arm, scenario, patches) => {
      if (patches && !renewed && scenario.size === "L")
        return Promise.resolve({ retryAt: Date.now() + MINUTE })
      if (patches) renewed = true
      return sit(arm, scenario, patches)
    })
    expect(attempts().map(({ arm }) => arm)).toEqual(["b", "a", "b"])
  })

  it.each([
    { earlier: "one", opusDefers: false, parallel: 2 },
    { earlier: "one", opusDefers: true, parallel: 2 },
    { earlier: "four", opusDefers: true, parallel: 2 },
    { earlier: "four", opusDefers: true, parallel: 3 },
  ])(
    "keeps case $earlier first with $parallel workers and overlapping probes (Opus defers: $opusDefers)",
    async ({ earlier, opusDefers, parallel }) => {
      // Keep the worker that deferred the second long trial asleep until the run drains.
      const sleeping = parallel === 3 ? holdWait() : undefined
      const plan: Run = {
        ...run,
        parallel,
        arms: run.arms.map((arm) => ({
          ...arm,
          model: arm.name === "a" ? "neon" : "opus",
        })),
        batches: [
          { arms: ["a"], cases: [{ ...sorting, case: "two" }], trials: 1 },
          { arms: ["a"], cases: [{ ...sorting, case: earlier }], trials: 1 },
          { arms: ["b"], cases: [{ ...sorting, case: "one" }], trials: 1 },
          { arms: ["a"], cases: [{ ...sorting, case: "three" }], trials: 1 },
        ],
      }
      const sit = sitter()
      let signal: () => void = () => undefined
      const started = new Promise<void>((resolve) => {
        signal = resolve
      })
      const ready = Date.now() + MINUTE
      let probing = true
      let deferOpus = opusDefers
      const launched: string[] = []
      await carryOut(plan, folder, async (arm, scenario, patches) => {
        if (!patches) return sit(arm, scenario, patches)
        if (arm.model === "opus") {
          if (parallel === 3)
            await new Promise<void>((resolve) => setImmediate(resolve))
          signal()
          await new Promise<void>((resolve) => setImmediate(resolve))
          if (deferOpus) {
            deferOpus = false
            return { retryAt: ready }
          }
        } else if (scenario.prompt === "Probing") {
          await started
          probing = false
          if (!opusDefers && Date.now() < ready) return { retryAt: ready }
          // Hold the renewed long trial while the other worker finishes its probe.
          await new Promise<void>((resolve) => setImmediate(resolve))
        } else if (probing) return { retryAt: Date.now() + 10_000 }
        else launched.push(scenario.prompt)
        return sit(arm, scenario, patches)
      })
      expect(launched).toEqual(["Go.", "Third"])
      if (sleeping) expect(sleeping).toHaveBeenCalledOnce()
      expect(attempts()).toHaveLength(4)
    },
  )

  it("wakes an idle worker when another finishes the last deferred case", async () => {
    const plan = {
      ...run,
      batches: [
        { arms: ["a", "b"], cases: [{ ...sorting, case: "one" }], trials: 1 },
      ],
    }
    const sit = sitter()
    let first = true
    const cancelled = holdWait()
    await carryOut(plan, folder, async (arm, scenario, patches) => {
      if (patches && first) {
        first = false
        return { retryAt: Date.now() + MINUTE }
      }
      if (patches && sat(sit) === 0)
        await new Promise<void>((resolve) => setImmediate(resolve))
      return sit(arm, scenario, patches)
    })
    expect(attempts()).toHaveLength(2)
    expect(cancelled).toHaveBeenCalledOnce()
  })

  it("can retry a fourth worker's deferred trial after the host gets busy", async () => {
    const start = Date.now()
    const plan = {
      ...run,
      parallel: 4,
      batches: run.batches.map((batch) => ({ ...batch, trials: 1 })),
    }
    const sit = sitter()
    let started = 0
    await carryOut(plan, folder, async (arm, scenario, patches) => {
      if (patches && ++started === 4) {
        await new Promise<void>((resolve) => setImmediate(resolve))
        vi.mocked(loadavg).mockReturnValueOnce([999, 0, 0])
        return { retryAt: Date.now() + MINUTE }
      }
      return sit(arm, scenario, patches)
    })
    expect(attempts()).toHaveLength(4)
    expect(Date.now()).toBe(start + MINUTE)
  })

  it("defers before mounting credentials until the case cap plus five minutes fits", async () => {
    const file = join(folder, "expiry")
    const cli = new Renewal({
      file,
      ends: (end: number) => end,
      program: "/bin/true",
      args: [],
      env: {},
    })
    vi.mocked(renewal).mockReturnValue(cli)
    vi.mocked(template).mockResolvedValue(folder)
    const sit = await sitInBox({
      ...run,
      pins: { "t3-text": verifyT3().digest },
    })
    const [first] = run.arms
    if (!first) throw new Error("Missing arm")
    const arm = { ...first, model: "neon" as const }
    const small: Case = {
      kind: "applies",
      right: "",
      size: "S",
      prompt: "Go.",
      grade: () => ({}),
      plays: { right: [], wrong: {} },
    }
    const long: Case = { ...small, size: "L" }
    for (const [scenario, minutes] of [
      [small, 25],
      [long, 50],
    ] as const) {
      vi.mocked(mounts).mockClear()
      writeFileSync(file, String(Date.now() + minutes * MINUTE - 1))
      expect(await sit(arm, scenario, "folder")).toHaveProperty("retryAt")
      expect(mounts).not.toHaveBeenCalled()
      writeFileSync(file, String(Date.now() + minutes * MINUTE))
      expect(await sit(arm, scenario, "folder")).not.toHaveProperty("retryAt")
      expect(mounts).toHaveBeenCalledOnce()
    }
  })

  it.each([
    [new Error("Sign in again"), "Sign in again"],
    [{ outcome, lines: [TOKEN] }, "exposed"],
  ] as const)(
    "does not retry a quota-limited sitting after another worker fails (%s)",
    async (failure, message) => {
      const cancelled = holdWait()
      const sit = sitter(
        { error: new Limited(new Date(Date.now() + MINUTE)) },
        failure,
      )
      await expect(carryOut(run, folder, sit)).rejects.toThrow(message)
      expect(cancelled).toHaveBeenCalledOnce()
      expect(sat(sit)).toBe(2)
      expect(attempts()).toEqual([])
    },
  )

  it("waits for sign-in before all guide checks finish without using up attempts", async () => {
    const sit = sitter()
    const start = Date.now()
    for (let n = 1; n <= 4; n++)
      sit.mockResolvedValueOnce({ retryAt: start + n * MINUTE })
    await carryOut(run, folder, sit)
    expect(sit.mock.calls.slice(0, 6).every(([, , patches]) => !patches)).toBe(
      true,
    )
    expect(sat(sit)).toBe(12)
    expect(Date.now()).toBe(start + 4 * MINUTE)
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
    ["an outcome", { outcome: { ...outcome, notes: { token: TOKEN } } }],
    ["a transcript", { outcome, lines: [TOKEN] }],
    [
      "what a broken trial's CLI last printed",
      { error: new Error("It exited", { cause: new Error(TOKEN) }) },
    ],
  ])(
    "stops, and keeps nothing of the trial, when %s holds the sign-in",
    async (_, turn) => {
      const sit = sitter(turn)
      await expect(
        carryOut({ ...run, parallel: 1 }, folder, sit),
      ).rejects.toThrow("sign-in")
      expect(kept("outcome.json")).toEqual([])
      expect(kept("stream.jsonl")).toEqual([])
      expect(attempts()).toEqual([])
    },
  )

  it.each([
    [2, "goes on"],
    [3, "ends there"],
  ])("whose first question breaks %i times %s", async (times) => {
    const sit = sitter()
    const broken: Sitting = {
      used: { requests: 0, tokens: 0, price: 0, suspected: false },
      late: false,
      lines: [],
      minutes: 1,
      error: new Error("Overloaded"),
    }
    for (let n = 0; n < times; n++) sit.mockResolvedValueOnce(broken)
    const done = carryOut(run, folder, sit)
    if (times < 3) await done
    else await expect(done).rejects.toThrow("a did not start")
    expect(kept("outcome.json")).toHaveLength(times < 3 ? 12 : 0)
  })

  it("reads past a line of its log that was cut off", async () => {
    await carryOut(run, folder, sitter())
    appendFileSync(join(folder, "attempts.jsonl"), '{"state":"fin')
    expect(attemptsIn(folder)).toHaveLength(12)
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

it("waits for another run on this machine to end, and says so", async () => {
  const name = `\0a-test-${String(process.pid)}`
  const other = createServer()
  await new Promise<void>((ready) => other.listen(name, ready))
  const waiting = queue(name)
  await vi.waitFor(() => {
    expect(console.log).toHaveBeenCalledWith(
      "Waiting for another run on this machine to end",
    )
  })
  // A later one gets no turn before it, though it asks as often.
  const started: string[] = []
  const later = queue(name).then((end) => {
    started.push("later")
    return end
  })
  other.close()
  const end = await waiting
  started.push("first")
  await vi.waitFor(() => {
    expect(console.log).toHaveBeenCalledTimes(2)
  })
  end()
  ;(await later)()
  expect(started).toEqual(["first", "later"])
})

it("tells which of its cases have changed since a run was pinned", () => {
  const pins = { ...graderPins([]), engine: "older" }
  expect(outdated({ batches: [], pins })).toEqual(["engine"])
})
