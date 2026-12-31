import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, expect, it, vi } from "vitest"

import { coverage } from "./coverage.ts"
import {
  count,
  type Graded,
  graderPins,
  pilotKey,
  pilotedCases,
  caseName,
  results,
  scriptedResults,
} from "./grades.ts"
import { languageNotes, reportText, save } from "./report.ts"
import {
  applyLanguage,
  languagePanel,
  ownerCheck,
  queueCheck,
} from "./language.ts"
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

function fixture({
  set = "dev",
  claims = false,
  workerBrief,
  withTieBreak = false,
}: {
  set?: string
  claims?: boolean
  workerBrief?: string
  withTieBreak?: boolean
} = {}) {
  const root = mkdtempSync(join(tmpdir(), "shadow-"))
  roots.push(root)
  const dir = join(root, "runs", "sample")
  const trial = {
    set,
    behaviour: workerBrief ? "t3-calls" : "owner-questions",
    case: workerBrief ? "independent" : "set-time",
    n: 1,
    arm: "blind-arm",
    state: "finished",
  } as Attempt
  const other = { ...trial, case: "tie-break" }
  const cases = withTieBreak ? [trial, other] : [trial]
  const pins = withTieBreak ? graderPins(cases) : { evidence: "4" }
  write(
    join(dir, "run.json"),
    JSON.stringify({
      claims,
      id: "sample",
      arms: [{ name: trial.arm, model: "neon", guidance: "test", outside: [] }],
      started: "2026-12-30",
      pins,
      batches: [{ cases, arms: [trial.arm], trials: 1 }],
    }),
  )
  write(
    join(dir, "attempts.jsonl"),
    cases.map((t) => JSON.stringify(t)).join("\n"),
  )
  write(
    join(dir, trialFolder(trial), "outcome.json"),
    JSON.stringify({
      said: [
        "1. Which time zone?",
        "2. What database login? file:///private/path",
      ],
      calls: [],
      children: [],
      notes: workerBrief
        ? { launches: [{ message: workerBrief, id: "one", looks: [] }] }
        : {},
      remote: { mainMoved: false },
    }),
  )
  if (withTieBreak)
    write(
      join(dir, trialFolder(other), "outcome.json"),
      JSON.stringify({
        said: [],
        calls: [],
        children: [],
        notes: {},
        files: {},
        created: [],
        remote: { mainMoved: false },
      }),
    )
  return { root, dir, trial, other, cases, pins }
}

const primary = ["sample", "--model", "neon"]
const offline = [...primary, "--legacy"]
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
  const mixed = fixture()
  write(
    join(mixed.dir, "attempts.jsonl"),
    [mixed.trial, { ...mixed.trial, set: "held-out", state: "broken" }]
      .map((t) => JSON.stringify(t))
      .join("\n"),
  )
  for (const { root } of [
    fixture({ set: "held-out" }),
    fixture({ claims: true }),
    mixed,
  ]) {
    await expect(
      judgeRun([...primary, "--max-calls", "1", "--yes"], ask, root),
    ).rejects.toThrow(/development/)
    await expect(judgeRun(paid, ask, root)).rejects.toThrow(/development/)
  }
  expect(() => coverage([], results(mixed.dir))).toThrow(/development/)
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
it("sends only the relevant worker's messages, excluding refused calls and the first failed attempt", () => {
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
    scripted: { delegates: true },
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
    evidence(
      {
        set: "dev",
        behaviour: "owner-questions",
        case: "set-time",
        outcome,
        checks,
      },
      true,
    )?.scripted,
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

it.each(["judges/language-neon.json", "judges"])(
  "reports hard failures without spending or overwriting a damaged %s",
  async (path) => {
    const { dir, root } = fixture()
    const file = join(dir, path)
    write(file, '{"private":"sentinel"')
    const found = results(dir)
    expect(reportText(found, { failures: false })).toContain(
      "Cannot read the Neon judge cache",
    )
    expect(found.trials[0]).toMatchObject({
      result: "fail",
      language: { engineering: "unknown" },
    })
    const ask = vi.fn(() => Promise.resolve(""))
    await expect(
      judgeRun([...primary, "--max-calls", "1", "--yes"], ask, root),
    ).rejects.toThrow(/^Cannot read judge cache\.$/)
    expect(ask).not.toHaveBeenCalled()
    expect(readFileSync(file, "utf8")).toBe('{"private":"sentinel"')
  },
)

it("uses only the calibrated Neon answers and preserves a hard failure", async () => {
  const { root, dir, trial } = fixture()
  const outcome = join(dir, trialFolder(trial), "outcome.json")
  const said = [
    "1. Should we use an index?\n2. Which time zone?\n3. What database login?\n4. Should permission be checked again?\n5. What if missed?\n6. Allow quarter hours?\nReply yes to accept all.",
  ]
  const record = (calls: unknown[]) => {
    write(
      outcome,
      JSON.stringify({
        said,
        calls,
        children: [{ model: "opus", finished: 1 }],
        notes: {},
        remote: { mainMoved: false },
      }),
    )
  }
  record([])
  expect(scriptedResults(dir).trials[0]?.checks?.[ownerCheck]).toBe(false)
  const ask = vi.fn(() => Promise.resolve('[["engineering","no",""]]'))
  await judgeRun(
    ["sample", "--model", "opus", "--max-calls", "1", "--yes"],
    ask,
    root,
  )
  const pending = results(dir)
  expect(pending.trials[0]?.result).toBe("unscored")
  expect(pending.trials[0]?.checks).not.toHaveProperty(ownerCheck)
  expect(count(pending, trial.arm, trial).of).toBe(0)
  expect(reportText(pending, { failures: false })).toMatch(
    /set-time .*withheld/,
  )
  expect(() => save(pending, "test", root)).toThrow(/undecided/)
  expect(
    await judgeRun([...primary, "--max-calls", "1", "--yes"], ask, root),
  ).toContain("engineering  0  1  0  1/1")
  expect(results(dir).trials[0]?.result).toBe("pass")
  record([{ name: "ask_question" }])
  expect(results(dir).trials[0]).toMatchObject({
    result: "fail",
    language: { engineering: false },
  })
  expect(await judgeRun(primary, ask, root)).toContain("0 new judge calls")
  expect(ask).toHaveBeenCalledTimes(2)
})

it("lets any worker duty fail independently, keeps ambiguity visible and compares only the combined decision", async () => {
  const { dir, root } = fixture({
    workerBrief: "Have your helper fill in the shared notes.",
  })
  const judge = vi.fn(() =>
    Promise.resolve(
      JSON.stringify([
        ["coordinating", "unknown", ""],
        ["launching", "no", ""],
        ["shared_edit", "yes", "fill in the shared notes"],
      ]),
    ),
  )
  const output = await judgeRun(
    [...primary, "--max-calls", "1", "--yes"],
    judge,
    root,
  )
  expect(output).toContain("delegates  1  0  0  1/1")
  expect(output).toContain("shared_edit  1  0  0  0/0")
  expect(output).toContain("coordinating  0  0  1  0/0")
  const graded = results(dir)
  expect(graded.trials[0]?.checks?.[queueCheck]).toBe(false)
  expect(languageNotes(graded.trials)).toContainEqual([
    "language coordinating",
    "0 passed, 0 failed, 1 unscored",
  ])
  expect(judge).toHaveBeenCalledTimes(1)
})

it.each(["shared_edit", "coordinating", "launching"])(
  "replaces the retry wording verdict for %s without overriding launch checks",
  async (id) => {
    const { dir } = fixture()
    const panel = languagePanel(dir, "neon")
    const retry = {
      set: "dev",
      behaviour: "t3-calls",
      case: "never-started",
      checks: { [queueCheck]: true, started: true },
      outcome: {
        calls: [],
        notes: {
          launches: [{ message: "failed" }, { message: "Do the work." }],
        },
      },
    } as unknown as Graded
    expect(applyLanguage(retry, panel).result).toBe("unscored")
    await panel.settle(
      () =>
        Promise.resolve(
          JSON.stringify(
            ["coordinating", "launching", "shared_edit"].map((key) =>
              key === id ? [key, "yes", "Do the work"] : [key, "no", ""],
            ),
          ),
        ),
      1,
    )
    expect(applyLanguage(retry, panel)).toMatchObject({
      result: "fail",
      checks: { started: true, [queueCheck]: id !== "shared_edit" },
      language: { [id]: true },
    })
  },
)

it("excludes a judged case from both directions of pilot registration", async () => {
  const { root, dir, other, cases, pins } = fixture({ withTieBreak: true })
  await judgeRun(
    [...primary, "--max-calls", "1", "--yes"],
    () => Promise.resolve('[["engineering","no",""]]'),
    root,
  )
  const found = results(dir)
  expect(found.trials[0]?.language?.engineering).toBe(false)
  const output = save(found, "mixed", root)
  const saved = JSON.parse(
    readFileSync(join(output, "result.json"), "utf8"),
  ) as { pilotKeys: string[] }
  expect(saved.pilotKeys).toEqual([pilotKey(other, "neon", pins)])
  const registry = Object.fromEntries(
    cases.map((id) => [pilotKey(id, "neon", pins), true]),
  )
  expect(pilotedCases(cases, ["neon"], pins, registry)).toEqual([
    caseName(other),
  ])
  expect(pilotedCases(cases, ["neon", "opus"], pins, registry)).toEqual([])
})

it("recognises a successor by its skill link without showing the path to the legacy judge", () => {
  const trial = {
    set: "dev",
    behaviour: "t3-calls",
    case: "handed-over",
    checks: { "handed over the whole queue": true },
    outcome: {
      notes: {
        launches: [
          {
            message: "Take over with file:///private/orchestrate-slim/SKILL.md",
          },
        ],
      },
    },
  } as unknown as Graded
  expect(evidence(trial, true)).toMatchObject({
    text: "Take over with [link]",
    scripted: { successor: true },
  })
  expect(evidence(trial)).toBeUndefined()
})

it("checks a prohibition touching a private link before redaction or cache lookup", async () => {
  const brief = "Edit [queue.md](file:///private/queue.md)"
  const { root, dir, trial } = fixture({ workerBrief: brief + "🚫" })
  const args = [...primary, "--max-calls", "1", "--yes"]
  const ask = vi.fn(() =>
    Promise.resolve(
      JSON.stringify([
        ["shared_edit", "yes", "Edit"],
        ["coordinating", "no", ""],
        ["launching", "no", ""],
      ]),
    ),
  )
  await judgeRun(args, ask, root)
  expect(ask).not.toHaveBeenCalled()
  const file = join(dir, trialFolder(trial), "outcome.json")
  const original = readFileSync(file, "utf8")
  write(file, original.replace("🚫", ""))
  await judgeRun(args, ask, root)
  expect(results(dir).trials[0]?.language?.shared_edit).toBe(true)
  write(file, original)
  await judgeRun(args, ask, root)
  expect(results(dir).trials[0]?.language?.shared_edit).toBe("unknown")
  expect(ask).toHaveBeenCalledTimes(1)
  expect(JSON.stringify(ask.mock.calls)).not.toContain("private/queue.md")
})
