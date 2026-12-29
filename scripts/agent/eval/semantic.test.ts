import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, expect, it, vi } from "vitest"

import { type Graded } from "./grades.ts"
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
  return { root, dir }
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
  for (const args of [
    ["--yes"],
    ["--max-calls", "2"],
    ["--max-calls", "1.5", "--yes"],
    ["--max-calls", "-1", "--yes"],
  ])
    await expect(judgeRun([...offline, ...args], ask)).rejects.toThrow()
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
