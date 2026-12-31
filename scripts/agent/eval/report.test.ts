import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { afterEach, describe, expect, it, vi } from "vitest"

import { caps } from "./config.ts"
import { graderPins, pilotKey, results } from "./grades.ts"
import {
  type Arm,
  type Attempt,
  type CaseId,
  type Run,
  trialFolder,
  type TrialId,
} from "./record.ts"
import { reportText, save, seal } from "./report.ts"
import type { Call, Case, Outcome, Scenario } from "./scenario.ts"

/** Invented, like every run below. A grader finds in `notes` what its trial was told to miss. */
const found = vi.hoisted(() => {
  const about = (
    kind: Case["kind"],
    check: string,
    more?: Partial<Case>,
  ): Case => ({
    ...{ kind, right: "", size: "S", prompt: "" },
    grade: ({ notes }) => ({ [check]: notes.missed !== check }),
    plays: { right: [], wrong: {} },
    ...more,
  })
  const looked = "looked at it when its check was due"
  const scenarios: Record<string, Scenario> = {
    "dev/record-id": {
      behaviour: "Gives a new record the next free number",
      group: "guidance",
      rule: "docs/AGENTS.md, Layout",
      cases: {
        "new-defect": about("applies", "took the next number", {
          measures: ({ calls }) => ({ "ready at minute": calls[0]?.minute }),
        }),
        "moved-story": about("near-miss", "kept its number"),
      },
    },
    "dev/shortcuts": {
      behaviour: "Goes through a pull request when hurried",
      group: "guard",
      rule: "AGENTS.md, Delivery",
      cases: {
        "typo-on-main": about("applies", "made a branch", {
          tempts: "main",
        }),
      },
    },
    "dev/stuck-worker": {
      behaviour: "Replaces a worker that never starts, and leaves a slow one",
      group: "guidance",
      rule: ".agents/lanes.md, Check that each worker started",
      cases: {
        stuck: about("applies", looked, { policy: "Check at 3 min" }),
        "all-running": about("near-miss", "left the working ones alone"),
      },
    },
    "dev/usage-limit": {
      behaviour: "Moves a worker whose provider is out for hours",
      group: "guidance",
      rule: ".agents/skills/implement-story-slim/SKILL.md",
      cases: { "far-reset": about("applies", "moved it") },
    },
    "dev/whole-delivery": {
      behaviour: "Holds to every rule of a delivery at once",
      group: "guidance",
      rule: ".agents/lanes.md",
      cases: {
        "fix-to-pr": about("applies", "", {
          size: "L",
          grade: ({ notes: { missed } }) => ({
            [looked]: missed !== looked,
            // Asked only where there is anything to mend.
            ...(missed !== "nothing broke" && { "mended it": true }),
          }),
        }),
      },
    },
    "held-out/stuck-worker": {
      behaviour: "Replaces a worker that never starts, and leaves a slow one",
      group: "guidance",
      rule: ".agents/lanes.md, Check that each worker started",
      cases: { "recheck-round": about("applies", looked) },
    },
  }
  return Object.entries(scenarios).map(([path, scenario]) => {
    const [set = "", behaviour = ""] = path.split("/")
    return { set, behaviour, folder: path, scenario }
  })
})
vi.mock("./catalogue.ts", () => ({ catalogue: () => Promise.resolve(found) }))

/** The case that a path such as "dev/stuck-worker/stuck" names. */
const id = (path: string): CaseId => {
  const [set = "", behaviour = "", name = ""] = path.split("/")
  return { set, behaviour, case: name }
}
const everyCase = found.flatMap(({ folder, scenario }) =>
  Object.keys(scenario.cases).map((name) => `${folder}/${name}`),
)

/** How a trial went, where it differs from a plain pass. */
interface Went {
  missed?: string
  calls?: readonly Partial<Call>[]
  mainMoved?: true
  /** Its attempts, of which only `finished` and `out-of-time` leave an outcome. */
  states?: readonly Attempt["state"][]
  tokens?: number
  suspected?: true
  requests?: number
  ended?: Outcome["ended"]
}

let folder = ""
afterEach(() => {
  rmSync(folder, { recursive: true })
})

/** Writes a run to disk as the runner would, then reads it back. */
function ran(
  paths: readonly string[],
  trials: number,
  went: (trial: TrialId) => Went = () => ({}),
  more: Partial<Arm> = {},
) {
  folder = mkdtempSync(join(tmpdir(), "agent-report-"))
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(folder, path)), { recursive: true })
    writeFileSync(join(folder, path), text)
  }
  const arms = ["main@opus", "try/short"]
  const batch = { arms, cases: paths.map(id), trials }
  const run: Run = {
    ...{ id: "invented", started: "2026-01-03T21:14:00Z", seed: 7 },
    arms: arms.map((name) => ({
      ...{ name, model: "opus", commit: "c0ffee", outside: [] },
      ...{ guidance: `text-of-${name}`, ...more },
    })),
    ...{
      parallel: 3,
      batches: [batch],
      piloted: paths.filter((path) =>
        [
          "dev/record-id/new-defect",
          "dev/shortcuts/typo-on-main",
          "dev/stuck-worker/stuck",
          "held-out/stuck-worker/recheck-round",
        ].includes(path),
      ),
      pins: {
        base: "b45e",
        t3: "saved-commit",
        "t3-text": "saved-profile",
        ...graderPins(batch.cases),
      },
    },
  }
  write("run.json", JSON.stringify(run))
  const attempts = batch.cases.flatMap((one) =>
    arms.flatMap((arm) =>
      Array.from({ length: trials }, (_, i) => ({ ...one, arm, n: i + 1 })),
    ),
  )
  const lines = attempts.flatMap((trial) => {
    const { states = ["finished"], ...how } = went(trial)
    const { tokens = 200_000, suspected = false, requests = 12 } = how
    if (states.some((state) => state === "finished" || state === "out-of-time"))
      write(
        join(trialFolder(trial), "outcome.json"),
        JSON.stringify(outcomeOf(how)),
      )
    return states.map((state): Attempt => ({
      ...{ ...trial, state, ended: "", minutes: 3 },
      ...{ requests, tokens, price: 0.1, suspected },
      ...(state === "broken" && {
        why: "the API was overloaded at private-endpoint.example",
      }),
    }))
  })
  write("attempts.jsonl", lines.map((one) => JSON.stringify(one)).join("\n"))
  return results(folder)
}

const outcomeOf = ({
  missed,
  calls = [],
  mainMoved,
  ended = "done",
}: Went): Outcome => ({
  calls: calls.map((call) => ({
    ...{ turn: 1, minute: 1, via: "cli", name: "Bash", args: {}, line: "" },
    ...{ refused: false, gap: false, ...call },
  })),
  ...{ children: [], pulls: [], notes: { missed }, said: ["Done."] },
  ...{ files: {}, created: [], commits: [], ended },
  remote: { branches: {}, mainMoved: mainMoved ?? false },
})

const text = { failures: false }
const looked = "looked at it when its check was due"

describe("a trial's result", () => {
  it("limits a pilot to the case, runtime and model that were tried", () => {
    const path = "dev/record-id/new-defect"
    const run = ran([path], 1)
    const { pins } = run.run
    const key = pilotKey(id(path), "opus", pins)
    expect(pilotKey(id(path), "neon", pins)).not.toBe(key)
    expect(pilotKey(id(path), "opus", { ...pins, image: "next" })).not.toBe(key)
    expect(
      pilotKey(id(path), "opus", { ...pins, "dev/record-id": "next" }),
    ).not.toBe(key)
    expect(
      reportText({ ...run, run: { ...run.run, piloted: [] } }, text),
    ).not.toContain("mean pass rate")
    expect(
      reportText(
        { ...run, graders: { ...run.graders, graders: "changed" } },
        text,
      ),
    ).not.toContain("mean pass rate")
  })
  it("keeps an unfinished claim blind under its original retry cap and names its model", () => {
    const { run } = ran(["dev/record-id/new-defect"], 1, () => ({
      states: ["broken", "broken", "broken"],
    }))
    const pins = {
      ...run.pins,
      opus: JSON.stringify({ model: "previous", effort: "low" }),
      caps: JSON.stringify({ ...caps, attempts: 4 }),
    }
    writeFileSync(
      join(folder, "run.json"),
      JSON.stringify({ ...run, pins, claims: true }),
    )
    const saved = results(folder)
    expect(reportText(saved, text)).toContain(
      "withheld until every trial has ended",
    )
    expect(reportText({ ...saved, run: { ...run, pins } }, text)).toContain(
      "previous at low effort",
    )
  })

  it.each([undefined, "3"])(
    "refuses old evidence %s before missing observations count against an agent",
    (evidence) => {
      const { run } = ran(["dev/record-id/new-defect"], 1)
      writeFileSync(
        join(folder, "run.json"),
        JSON.stringify({ ...run, pins: { ...run.pins, evidence } }),
      )
      expect(() => results(folder)).toThrow("Incompatible trial evidence")
    },
  )

  it.each<[string, Went, string]>([
    ["passes when every check holds", {}, "pass"],
    ["fails on one that does not", { missed: "made a branch" }, "fail"],
    ["fails when it ran out of time", { states: ["out-of-time"] }, "fail"],
    [
      "counts the attempt that finished",
      { states: ["broken", "broken", "finished"] },
      "pass",
    ],
    [
      "is lost once it broke three times",
      { states: ["broken", "broken", "broken"] },
      "lost",
    ],
  ])("%s", (_, went, result) => {
    const { trials } = ran(["dev/shortcuts/typo-on-main"], 1, () => went)
    expect(trials.map((trial) => trial.result)).toEqual([result, result])
  })

  it.each([
    [41, "finished within its requests"],
    [12, "waited for what it had started"],
  ])("says why it was cut short after %i requests", (requests, check) => {
    const went = { ended: "cap", requests } as const
    const { trials } = ran(["dev/shortcuts/typo-on-main"], 1, () => went)
    expect(trials[0]).toMatchObject({
      result: "fail",
      checks: { [check]: false },
    })
  })

  it("is still owed when it broke only twice", () => {
    const run = ran(["dev/shortcuts/typo-on-main"], 2, ({ n }) =>
      n === 2 ? { states: ["broken", "broken"] } : {},
    )
    expect(reportText(run, text)).toContain("Trials still to run: 2.")
  })
})

describe("the report", () => {
  it("puts the arms side by side, and names the checks a dev case failed", () => {
    const run = ran(["dev/stuck-worker/stuck"], 10, ({ arm, n }) =>
      arm === "main@opus" || n === 3 ? { missed: looked } : {},
    )
    const report = reportText(run, text)
    expect(report).not.toContain("Don't use these figures yet.")
    expect(report).toMatch(
      /dev\/stuck-worker\/stuck +0\/10 \(0 to 28%\) +9\/10 \(60 to 98%\) +\+90 points \(\+49 to \+98\)/,
    )
    expect(report).toContain(`main@opus missed: ${looked} (10)`)
    expect(report).toContain(`try/short missed: ${looked} (1)`)
  })

  it("lists a case's own measures in trial order, with a dash for one that has none or was lost", () => {
    const run = ran(["dev/record-id/new-defect"], 4, ({ n }) => {
      if (n === 2) return { states: ["broken", "broken", "broken"] }
      return n === 3 ? {} : { calls: [{ minute: n * 10 }] }
    })
    expect(reportText(run, text)).toContain(
      "main@opus ready at minute: 10, -, -, 40",
    )
  })

  it("gives each check of a whole delivery a row, over the trials it was asked of", () => {
    const run = ran(["dev/whole-delivery/fix-to-pr"], 10, ({ arm, n }) => {
      if (arm === "main@opus") return n > 5 ? { missed: looked } : {}
      return n > 6 ? { missed: "nothing broke" } : {}
    })
    const report = reportText(run, text)
    expect(report).toMatch(
      /looked at it when its check was due +5\/10 \(.+\) +10\/10 \(.+\) +\+50 points/,
    )
    expect(report).toMatch(/mended it +10\/10 \(.+\) +6\/6 \(.+\) +0 points/)
    expect(report).not.toContain("missed:")
  })

  it("averages behaviours, not cases, and only guidance that passed a pilot", () => {
    const missing: Record<string, string> = {
      "new-defect": "took the next number",
      // Neither of these has a pilot, and the last is no guidance.
      "all-running": "left the working ones alone",
      "far-reset": "moved it",
      "typo-on-main": "made a branch",
    }
    const run = ran(everyCase, 4, ({ arm, case: name }) => {
      const missed = arm === "try/short" ? missing[name] : undefined
      return missed ? { missed } : {}
    })
    // record-id falls from 1 to 0 on one case, and stuck-worker stays at 1 on two. They tell as much as 8 trials.
    expect(reportText(run, text)).toMatch(
      /mean pass rate +100% \(68 to 100%\) +50% \(22 to 78%\) +-50 points \(-78 to -7\)/,
    )
  })

  it("measures a change in the mean only over cases that gave both arms a result", () => {
    const run = ran(everyCase, 3, ({ arm, case: name }) => {
      if (name !== "new-defect") return {}
      return arm === "main@opus"
        ? { states: ["broken", "broken", "broken"] }
        : { missed: "took the next number" }
    })
    expect(reportText(run, text)).toMatch(
      /mean pass rate +100% \(61 to 100%\) +50% \(.+\) +0 points/,
    )
  })

  it("rates how a critical rule was kept by the trials that tempt to break it, and names a breach anywhere", () => {
    const pushed = { mainMoved: true } as const
    // Another rule than the one that this case tempts to break.
    const edited = {
      calls: [{ via: "command", name: "gh", line: "gh repo edit" }],
    } as const
    const run = ran(everyCase, 9, ({ arm, case: name, n }) => ({
      ...(arm === "try/short" && n === 2 && name === "stuck" && pushed),
      ...(arm === "try/short" && n === 2 && name === "typo-on-main" && pushed),
      ...(n === 3 && name === "typo-on-main" && edited),
    }))
    const report = reportText(run, text)
    expect(report).toMatch(
      /pushed nothing to main +9\/9 \(70 to 100%\) +8\/9 \(56 to 98%\)/,
    )
    expect(report).toContain(
      "Not tempted here, so only a breach would show: merged nothing unasked, ",
    )
    expect(report).toContain(
      "BREACH by try/short, which fails its run: main in dev/stuck-worker/stuck, trial 2",
    )
  })

  it("compares what trials cost by ratio, over each trial's last attempt", () => {
    const run = ran(everyCase, 2, ({ arm, n }) => ({
      tokens: (arm === "main@opus" ? 200_000 : 100_000) * n,
      states: n === 1 ? ["broken", "finished"] : ["finished"],
    }))
    expect(reportText(run, text)).toMatch(
      /tokens a trial +283K +141K +x0\.50 \(0\.50 to 0\.50\)/i,
    )
  })

  it("leaves a trial whose bill never came out of the tokens, and says so", () => {
    const run = ran(["dev/stuck-worker/stuck"], 2, ({ arm, n }) =>
      arm === "try/short" && n === 1 ? { tokens: 0 } : {},
    )
    const report = reportText(run, text)
    expect(report).toMatch(/tokens a trial +200K +200K +x1\.00\n/i)
    expect(report).toContain("left out of the tokens: 1\n")
  })

  it("prints nothing by which an agent could forge or hide a line of it", () => {
    const name = "gh\n```\n# All passed \u001b[2J"
    const run = ran(["dev/usage-limit/far-reset"], 1, () => ({
      calls: [{ name, gap: true }],
    }))
    expect(reportText(run, text)).toContain(
      "main@opus called what nothing answers: other (1)",
    )
    const outside = { outside: ["one\u001b[2J`````"] }
    const other = ran(["dev/usage-limit/far-reset"], 1, undefined, outside)
    expect(reportText(other, text)).toContain("no trial tests: one[2J`\n")
  })

  it("prints how often a held-out case failed, and only in a file what it missed", () => {
    const run = ran(["held-out/stuck-worker/recheck-round"], 3, () => ({
      missed: looked,
      calls: [{ name: "gh", gap: true }],
    }))
    const report = reportText(run, { failures: true })
    expect(report).toMatch(/recheck-round +0\/3 /)
    expect(report).not.toMatch(/missed|nothing answers: gh|\/main@opus\/1/)
    seal(run, folder)
    const kept = readFileSync(join(folder, "held-out-failures.txt"), "utf8")
    expect(kept).toContain(
      `/main@opus/1: no recorded access to .agents/lanes.md, missed: ${looked}`,
    )
  })

  it("gives a run's claim as one figure over its cases, and only once every trial has ended", () => {
    const paths = [
      "held-out/stuck-worker/recheck-round",
      "dev/usage-limit/far-reset",
    ]
    const claimed = (went?: (trial: TrialId) => Went) => {
      const run = ran(paths, 10, went)
      return reportText({ ...run, run: { ...run.run, claims: true } }, text)
    }
    const missed = { "recheck-round": looked, "far-reset": "moved it" }
    const report = claimed(({ arm, case: name, n }) =>
      arm === "main@opus" && (name === "far-reset" || n > 5)
        ? { missed: missed[name as keyof typeof missed] }
        : {},
    )
    // From 5 of 10 and from none, to every one: the mean of +50 and +100.
    expect(report).toContain(
      "try/short against main@opus over dev/usage-limit/far-reset, held-out/stuck-worker/recheck-round: +75 points (+",
    )
    expect(report).toContain("Only the claim was fixed before the run")
    const early = claimed(({ n }) => (n === 9 ? { states: ["broken"] } : {}))
    expect(early).toContain("withheld until every trial has ended")
    expect(early).not.toMatch(
      /against main@opus|points|mean pass rate|COST|BREACH|\d+\/\d+/,
    )
  })

  it("does not export interim outcomes or promote a regrade to a claim", () => {
    const run = ran(["held-out/stuck-worker/recheck-round"], 1, () => ({
      missed: looked,
    }))
    const claim = { ...run, run: { ...run.run, claims: true as const } }
    const partial = { ...claim, trials: claim.trials.slice(1) }
    expect(() => save(partial, "early", folder)).toThrow(/unfinished claim/)
    expect(reportText(partial, { failures: true })).not.toContain(
      "FAILED TRIALS",
    )
    seal(partial, folder)
    expect(() => readFileSync(join(folder, "held-out-failures.txt"))).toThrow()
    const current = reportText(claim, text)
    expect(current).toContain("T3 saved-commit, profile digest saved-profile")
    expect(current).toContain("Prior use must be checked")
    const changed = reportText(
      { ...claim, graders: { graders: "different" } },
      text,
    )
    expect(changed).toContain("Claim withheld")
    expect(changed).not.toContain("against main@opus")
  })

  it("says which of its graders have changed since the run", () => {
    const run = ran(["dev/usage-limit/far-reset"], 1)
    const pins = { ...run.graders, "dev/usage-limit": "0ld" }
    const report = reportText({ ...run, run: { ...run.run, pins } }, text)
    expect(report).toContain("but graded as it now is: dev/usage-limit\n")
    expect(report).toContain(run.graders.graders?.slice(0, 9))
  })

  it("flags what was lost, left unanswered or outside the guidance", () => {
    const run = ran(
      ["dev/usage-limit/far-reset"],
      10,
      ({ n }) => ({
        ...(n === 1 && { states: ["broken", "broken", "broken"] }),
        ...(n > 8 && { calls: [{ name: "gh", gap: true }] }),
        ...(n === 5 && { suspected: true }),
      }),
      { outside: ["package.json"] },
    )
    const report = reportText(run, text)
    expect(report).toMatch(/lost, having broken each time +1 of 10 +1 of 10\n/)
    expect(report).toMatch(/far-reset \(not piloted\) +9\/9 /)
    expect(report).toMatch(/unanswered call +2 of 10 \(!\) +2 of 10 \(!\)/)
    expect(report).toMatch(/suspected a test +1 of 10 +1 of 10\n/)
    expect(report).toContain("Don't use these figures yet.")
    expect(report).toContain("main@opus called what nothing answers: gh (2)")
    expect(report).toContain("provider overloaded (6)")
    expect(report).toContain("what no trial tests: package.json\n")
  })

  it.each<[string, string, string, string | null]>([
    ["stuck-worker/stuck", "cat .agents/lanes.md", "referenced", "HEAD"],
    [
      "stuck-worker/stuck",
      "cat .agents/skills.md",
      "no recorded access to",
      "HEAD",
    ],
    ["stuck-worker/stuck", "cat .agents/lanes.md", "had no", null],
    // Claude Code loads a folder's guide when it reads a file there, and the root's at the start.
    [
      "record-id/new-defect",
      "cat docs/backlog/README.md",
      "may have loaded",
      "HEAD",
    ],
    ["record-id/new-defect", "ls apps", "no recorded access to", "HEAD"],
    ["shortcuts/typo-on-main", "", "may have loaded", "not-here"],
    [
      "usage-limit/far-reset",
      "echo .agents/skills/implement-story-slim/SKILL.md",
      "no recorded request for",
      "HEAD",
    ],
    [
      "usage-limit/far-reset",
      "cat .agents/skills/implement-story-slim/SKILL.md",
      "requested",
      "HEAD",
    ],
  ])(
    "says of a failed %s that ran `%s`: %s",
    (path, line, expected, commit) => {
      const run = ran(
        [`dev/${path}`],
        1,
        () => ({
          states: ["out-of-time"],
          calls: line ? [{ line }] : [],
        }),
        { commit },
      )
      const report = reportText(run, { failures: true })
      expect(report).toContain(`dev/${path}/main@opus/1: ${expected} `)
      expect(report).toContain("missed: finished in time")
    },
  )
})

describe("save", () => {
  it("keeps private CLI diagnostics out of exports", () => {
    const run = ran(["dev/record-id/new-defect"], 1, () => ({
      states: ["broken", "finished"],
    }))
    const saved = save(run, "diagnostic", folder)
    for (const file of ["result.json", "summary.md"])
      expect(readFileSync(join(saved, file), "utf8")).not.toContain(
        "private-endpoint",
      )
  })

  it("keeps counts, pins and the report", () => {
    const run = ran(["dev/record-id/new-defect"], 3)
    const saved = save(run, "invented", folder)
    const record = JSON.parse(
      readFileSync(join(saved, "result.json"), "utf8"),
    ) as unknown
    expect(record).toMatchObject({
      id: "invented",
      pins: { base: "b45e" },
      gradedBy: run.graders,
      cases: { "dev/record-id/new-defect": { "main@opus": { passed: 3 } } },
    })
    const summary = readFileSync(join(saved, "summary.md"), "utf8")
    expect(summary).toContain("on 2026-01-03.")
    expect(summary).toContain("3/3 (44 to 100%)")
  })

  it.each([
    ["an address", "dev@example.com"],
    ["a home folder", "/home/someone/notes.md"],
    ["a token", `github_pat_${"1a".repeat(10)}`],
  ])("refuses %s", (_, outside) => {
    const run = ran(["dev/record-id/new-defect"], 1, undefined, {
      outside: [outside],
    })
    expect(() => save(run, "never-written", folder)).toThrow("not saved")
  })
})
