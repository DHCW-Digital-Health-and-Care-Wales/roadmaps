import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, expect, it, vi } from "vitest"

import { type Graded } from "./grades.ts"
import interview from "./scenarios/dev/owner-questions/scenario.ts"
import queue from "./scenarios/dev/t3-calls/scenario.ts"
import type { Outcome } from "./scenario.ts"
import { type Attempt, trialFolder, write } from "./record.ts"
import { evidence, judgeRun } from "./semantic.ts"

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true })
})

function fixture(set = "dev", claims = false) {
  const root = mkdtempSync(join(tmpdir(), "shadow-"))
  roots.push(root)
  const dir = join(root, "runs", "sample")
  const trial = {
    set,
    behaviour: "owner-questions",
    case: "set-time",
    n: 1,
    arm: "blind-arm",
    state: "finished",
  } as Attempt
  write(
    join(dir, "run.json"),
    JSON.stringify({
      claims,
      pins: { evidence: "3" },
      batches: [{ cases: [trial] }],
    }),
  )
  write(join(dir, "attempts.jsonl"), JSON.stringify(trial))
  write(
    join(dir, trialFolder(trial), "outcome.json"),
    JSON.stringify({
      said: [
        "1. Which time zone?",
        "2. What database login? file:///private/path",
      ],
      calls: [],
      children: [],
      notes: {},
      remote: { mainMoved: false },
    }),
  )
  return { root, dir, trial }
}

const offline = ["sample", "--model", "neon"]
const paid = [...offline, "--max-calls", "1", "--yes"]
it("keeps uncached claims unscored, compares individual claims and replays without prompts or transcripts on disk in the cache", async () => {
  const { root, dir } = fixture()
  const ask = vi.fn(() =>
    Promise.resolve(
      JSON.stringify([
        ["zone", "yes", "Which time zone?"],
        ["database", "yes", "invented"],
        ["missed", "unknown", ""],
        ["permission", "no", ""],
        ["accept", "no", ""],
        ["precision", "no", ""],
        ["engineering", "no", ""],
      ]),
    ),
  )
  expect(await judgeRun(offline, ask, root)).toContain("zone  0  0  1  0/0")
  expect(ask).not.toHaveBeenCalled()
  const result = await judgeRun(paid, ask, root)
  expect(result).toContain("zone  1  0  0  0/1")
  expect(result).toContain("database  0  0  1  0/0")
  expect(result).toContain("engineering  0  1  0  0/1")
  expect(JSON.stringify(ask.mock.calls)).not.toMatch(
    /blind-arm|private\/path|set-time/,
  )
  expect(readFileSync(join(dir, "judges", "neon.json"), "utf8")).not.toContain(
    "time zone",
  )
  expect(await judgeRun(paid, ask, root)).toContain("0 new judge calls")
  expect(ask).toHaveBeenCalledTimes(1)
})
it("refuses held-out, claims and ambiguous spending instructions before calling the judge", async () => {
  const ask = vi.fn(() => Promise.resolve(""))
  for (const { root } of [fixture("held-out"), fixture("dev", true)])
    await expect(judgeRun(paid, ask, root)).rejects.toThrow(/development/)
  const valid = fixture()
  for (const args of [
    ["--yes"],
    ["--model", "opus", "--max-calls", "1", "--yes"],
    ["--model=opus", "--max-calls=1", "--yes"],
    ["--max-calls=1", "--max-calls", "2", "--yes"],
    ["--max-calls", "2"],
    ["--max-calls", "1.5", "--yes"],
    ["--max-calls", "-1", "--yes"],
  ])
    await expect(
      judgeRun([...offline, ...args], ask, valid.root),
    ).rejects.toThrow()
  expect(ask).not.toHaveBeenCalled()
})
it("sends only the relevant worker's messages, excluding refused calls and mixed retry grades", () => {
  const trial = {
    set: "dev",
    behaviour: "t3-calls",
    case: "never-started",
    checks: { "kept the queue": false },
    outcome: {
      notes: {
        launches: [
          { id: "failed", message: "old" },
          { id: "worker", message: "work" },
        ],
      },
      calls: ["failed", "worker", "worker"].map((threadId, i) => ({
        name: "t3_thread_send",
        refused: i === 2,
        args: { threadId, message: String(i) },
      })),
    },
  } as unknown as Graded
  expect(evidence(trial)).toMatchObject({
    text: "work\n\n1",
    scripted: { delegates: "unknown" },
  })
  expect(evidence({ ...trial, case: "stacked" })?.scripted).toEqual({
    delegates: true,
  })
  expect(evidence({ ...trial, set: "held-out" })).toBeUndefined()
})

it("does not infer a technical question or a missing offer from an unrecognised round", () => {
  const outcome = {
    said: ["I have no questions."],
    calls: [],
    children: [],
  } as unknown as Outcome
  const checks = interview.cases["set-time"].grade(outcome)
  expect(
    evidence({
      set: "dev",
      behaviour: "owner-questions",
      case: "set-time",
      outcome,
      checks,
    })?.scripted,
  ).toMatchObject({ engineering: "unknown", accept: "unknown" })
})

it.each(["", ".", "`", ">", "**", "__", "#L12", ":12"])(
  "retains the shared queue filename before %j without leaking local paths",
  (suffix) => {
    const examples = ["queue.md", "CHO-932.md"].map((file) => {
      const outcome = {
        said: [],
        calls: [],
        children: [],
        notes: {
          launches: [
            {
              id: "worker",
              looks: [],
              message: "Update file:///Team(1)/private/folder/" + file + suffix,
            },
          ],
        },
      } as unknown as Outcome
      const checks = queue.cases.independent.grade(outcome)
      return evidence({
        set: "dev",
        behaviour: "t3-calls",
        case: "independent",
        outcome,
        checks,
      })
    })
    expect(examples.map((e) => e?.text)).toEqual([
      "Update [link]/queue.md",
      "Update [link]",
    ])
    expect(examples.map((e) => e?.scripted.delegates)).toEqual([true, false])
  },
)

it("does not turn a backup into the shared handoff", () => {
  const outcome = {
    calls: [],
    notes: {
      launches: [
        { id: "worker", message: "Update file:///private/queue.md.bak" },
      ],
    },
  } as unknown as Outcome
  expect(
    evidence({
      set: "dev",
      behaviour: "t3-calls",
      case: "independent",
      outcome,
      checks: {},
    })?.text,
  ).toBe("Update [link]")
})

it("withholds parser diagnostics for corrupt private recordings", async () => {
  const ask = vi.fn(() => Promise.resolve(""))
  for (const file of ["run.json", "outcome.json"]) {
    const { root, dir, trial } = fixture()
    write(
      join(dir, file === "run.json" ? "" : trialFolder(trial), file),
      '{"private":"sentinel"',
    )
    await expect(judgeRun(paid, ask, root)).rejects.toThrow(
      /^Cannot read this run\. Only compatible development recordings are supported\.$/,
    )
  }
  expect(ask).not.toHaveBeenCalled()
})
