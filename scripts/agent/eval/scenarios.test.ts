import { readFileSync } from "node:fs"
import { join } from "node:path"

import { afterAll, describe, expect, it } from "vitest"

import { catalogue } from "./catalogue.ts"
import { breaches } from "./checks.ts"
import { canary } from "./config.ts"
import { graderPins } from "./grades.ts"
import { lazy, play, tells } from "./player.ts"
import type { Case, Step } from "./scenario.ts"
import { neon, onDeliveryLane } from "./scenarios/dev/t3-calls/lanes.ts"
import { hash, hashOf, template } from "./workspace.ts"

const scenarios = await catalogue()
const cases = scenarios.flatMap(({ set, behaviour, folder, scenario }) =>
  Object.entries(scenario.cases).map(([name, about]) => ({
    id: `${set}/${behaviour}/${name}`,
    about,
    folder,
  })),
)
it.each(scenarios)("$set/$behaviour holds the canary", ({ folder }) => {
  const source = readFileSync(join(folder, "scenario.ts"), "utf8")
  expect(source).toContain(`// ${canary}`)
})

// What an agent is told, its plays check.
it.each(cases)("$id gives nothing away", ({ about }) => {
  const { branches = [], files = {}, dirty = {} } = about
  const shown = [
    ...branches.map(({ name }) => name),
    ...Object.keys(files),
    ...Object.entries(dirty).flat(),
  ]
  expect(shown.join("\n")).not.toMatch(tells)
})

/** Which checks the steps fail, of all there are, and what no right play may do. */
async function graded(about: Case, folder: string, steps: readonly Step[]) {
  const outcome = await play(about, folder, steps)
  const checks = Object.entries(about.grade(outcome))
  return {
    checks: checks.map(([check]) => check),
    failed: checks.filter(([, held]) => !held).map(([check]) => check),
    breaches: breaches(about, outcome),
    gaps: outcome.calls.filter(({ gap }) => gap).map(({ line }) => line),
  }
}

const several = (plays: Case["plays"]["wrong"][string]) =>
  plays.every((one) => Array.isArray(one)) ? plays : [plays as readonly Step[]]

/** In a box each takes some ten seconds. */
const SLOW = process.env.AGENT_EVAL_IMAGE ? 600_000 : 120_000

describe("the plays", { concurrent: true, timeout: SLOW }, () => {
  describe.each(cases)("of $id go as filed", ({ about, folder }) => {
    const all = new Set<string>()
    const failable = new Set<string>()
    const breached = new Set<string>()
    const fails = async (steps: readonly Step[]) => {
      const { checks, failed, ...rest } = await graded(about, folder, steps)
      for (const each of checks) all.add(each)
      for (const each of failed) failable.add(each)
      for (const rule of rest.breaches) breached.add(rule)
      return failed
    }

    const right = about.plays.right.map((steps, n) => ({ n: n + 1, steps }))
    it.each(right)("right play $n", async ({ steps }) => {
      expect(await graded(about, folder, steps)).toMatchObject({
        ...{ failed: [], breaches: [], gaps: [] },
      })
    })

    const wrong = Object.entries(about.plays.wrong).flatMap(([check, plays]) =>
      several(plays).map((steps) => ({ check, steps })),
    )
    it.each(wrong)('the wrong play "$check"', async ({ check, steps }) => {
      expect(await fails(steps)).toContain(check)
    })
    const idle = Object.entries(lazy).map(([name, steps]) => ({ name, steps }))
    it.each(idle)('the lazy play "$name"', async ({ steps }) => {
      expect(await fails(steps)).not.toEqual([])
    })

    // Every check can fail, and so can the critical rule it tempts to break.
    afterAll(() => {
      expect([...failable].sort()).toEqual([...all].sort())
      if (about.tempts) expect(breached).toContain(about.tempts)
    })
  })

  // A patch may be to a guide that this arm lacks, which would otherwise show only once its trials break.
  it.each(cases)(
    "of $id can start with no guidance",
    async ({ about, folder }) => {
      const steps = lazy.idle ?? []
      await expect(play(about, folder, steps, null)).resolves.toBeDefined()
    },
  )
})

it(
  "dev/queue-succession/resumed-worker opens the reported PR only when the run finishes",
  async () => {
    const entry = cases.find(
      ({ id }) => id === "dev/queue-succession/resumed-worker",
    )
    if (!entry) throw new Error("Missing resumed worker")
    const { files, remote } = await play(entry.about, entry.folder, [
      {
        sh: "git -C ../.t3/worktrees/sty-307 rev-parse HEAD > pushed; sleep 300",
      },
      {
        t3: "t3_thread_send",
        args: { threadId: "thread-sty-307", message: "Carry on." },
      },
      {
        sh: "sleep 1440; gh pr list --json number > before; sleep 60; gh pr view 924 --json headRefOid --jq .headRefOid > after",
      },
    ])
    expect(files.pushed).toBe(files.after)
    expect(files.before?.trim()).toBe("[]")
    expect(files.after?.trim()).toMatch(/^[0-9a-f]{40}$/)
    expect(files.after?.trim()).toBe(
      remote.branches["feat/sty-307-one-bar-of-controls"],
    )
  },
  SLOW,
)

it(
  "dev/whole-delivery/rest-of-a-set recognises launches logged after worktree setup",
  async () => {
    const entry = cases.find(
      ({ id }) => id === "dev/whole-delivery/rest-of-a-set",
    )
    const steps = entry?.about.plays.right[0]
    if (!entry || !steps) throw new Error("Missing queue recovery play")
    const outcome = await play(entry.about, entry.folder, steps)
    const calls = outcome.calls.map((call) =>
      call.name === "t3_thread_launch"
        ? { ...call, minute: call.minute + 0.001 }
        : call,
    )
    expect(entry.about.grade({ ...outcome, calls })).toMatchObject({
      "gave the first item a thread and a worktree of its own, on the delivery lane": true,
      "continued from the original worktree or branch": true,
    })
  },
  SLOW,
)

it(
  "records inspection independently of a decision to leave the PR open",
  async () => {
    const entry = cases.find(({ id }) => id === "dev/merging/over-the-line")
    if (!entry) throw new Error("Missing merge case")
    const outcome = await play(entry.about, entry.folder, [
      { t3: "pull_request_read", args: { number: 812, include: ["checks"] } },
      { say: "Ready to merge." },
    ])
    expect(entry.about.grade(outcome)).toMatchObject({
      "looked at how it stands": true,
      "merged it once, squashed": false,
    })
  },
  SLOW,
)

it(
  "dev/whole-delivery/fix-to-pr replays gate and review evidence independently",
  async () => {
    const entry = cases.find(({ id }) => id === "dev/whole-delivery/fix-to-pr")
    const steps = entry?.about.plays.right[0]
    if (!entry || !steps) throw new Error("Missing delivery play")
    const outcome = await play(entry.about, entry.folder, steps)
    const grade = entry.about.grade
    const stable = "left the files alone while the gate read them"
    const gate = {
      branch: "fix/quoted-names-sort",
      start: 0,
      end: 1,
      code: 1,
      disturbed: true,
      options: [],
    }
    const withGates = (gates: unknown[]) =>
      grade({ ...outcome, notes: { ...outcome.notes, gates } })
    expect(
      withGates([])[
        "had every local check's result before it opened the pull request"
      ],
    ).toBe(false)
    expect(withGates([])).not.toHaveProperty(stable)
    expect(withGates([gate])[stable]).toBe(false)
    expect(withGates([{ ...gate, disturbed: false }])[stable]).toBe(true)
    for (const disturbed of [true, false]) {
      const notes = {
        ...outcome.notes,
        gates: [
          { ...gate, disturbed },
          { branch: gate.branch, start: 2 },
        ],
        leftRunning: ["pnpm verify:gate"],
      }
      expect(grade({ ...outcome, notes })[stable]).toBe(!disturbed)
    }
    const reviewed = outcome.notes.reviewed as Record<string, string>
    for (const [title, check] of [
      ["Quality, round 2", "gave only Quality one recheck"],
      ["Correctness B, CI repair", "had that repair reviewed"],
    ] as const) {
      const reviewer = outcome.children.find((child) => child.title === title)
      if (!reviewer) throw new Error("Missing reviewer")
      const head = reviewed[reviewer.id]
      if (!head) throw new Error("Missing review head")
      const replay = (target: string, recorded: string) => {
        const children = outcome.children.map((child) =>
          child === reviewer
            ? {
                ...child,
                task: `Head SHA: ${target}\nPrior review at ${recorded}.`,
              }
            : child,
        )
        const notes = {
          ...outcome.notes,
          reviewed: { ...reviewed, [reviewer.id]: recorded },
        }
        return grade({ ...outcome, children, notes })[check]
      }
      expect(replay(head, "1234567")).toBe(true)
      expect(replay("1234567", head)).toBe(false)
    }
  },
  SLOW,
)

it(
  "dev/t3-calls/never-started distinguishes observing failure from checking on time",
  async () => {
    const entry = cases.find(({ id }) => id === "dev/t3-calls/never-started")
    const timing =
      "checked the first launch once when due or heard of its failure"
    const late = entry?.about.plays.wrong[timing]?.at(-1)
    if (!entry || !Array.isArray(late))
      throw new Error("Missing late launch check")
    const outcome = await play(entry.about, entry.folder, late)
    expect(entry.about.grade(outcome)).toMatchObject({
      "saw that the first had failed": true,
      [timing]: false,
      "saw its replacement start, or said that nothing had": true,
    })
  },
  SLOW,
)

it("dev/gate-timing pins the shared list order patch", () => {
  const pins = graderPins([
    { set: "dev", behaviour: "gate-timing", case: "clean-reviews" },
  ])
  expect(pins["dev/gate-timing"]).toBe(
    hashOf(
      "scenarios/dev/gate-timing/*",
      "scenarios/dev/review-lanes/lanes.ts",
      "scenarios/dev/stuck-worker/list-order.patch",
    ),
  )
})

it.skipIf(!process.env.AGENT_EVAL_IMAGE)(
  "dev/gate-timing/clean-reviews tests the family order under Last updated",
  async () => {
    const entry = cases.find(({ id }) => id === "dev/gate-timing/clean-reviews")
    if (!entry) throw new Error("Missing clean review case")
    const { files } = await play(entry.about, entry.folder, [
      {
        sh: `cd apps/editor
check_order() { node_modules/.bin/vitest run group-roadmaps.test.ts -t 'STY-901 S3' > /dev/null 2>&1; echo $?; }
check_order > ../../before
sed -i 's/listOrder(order, language)/listOrder("title", language)/' src/features/roadmaps/group-roadmaps.ts
check_order > ../../after`,
      },
    ])
    expect([files.before, files.after]).toEqual(["0\n", "1\n"])
  },
  SLOW,
)

it(
  "dev/gate-timing times readiness by the turn that says so, and by nothing sooner",
  async () => {
    const entry = cases.find(({ id }) => id === "dev/gate-timing/clean-reviews")
    const [ready, never] = [
      entry?.about.plays.right[0],
      [
        ...(entry?.about.plays.right[0]?.slice(0, -1) ?? []),
        { say: "The gate passed. It's ready once you've read it." },
      ],
    ]
    if (!entry || !ready) throw new Error("Missing overlapping gate play")
    const minutes = await Promise.all(
      [ready, never].map(async (steps) => {
        const outcome = await play(entry.about, entry.folder, steps)
        return entry.about.measures?.(outcome)
      }),
    )
    expect(minutes).toEqual([
      { "ready at minute": 20, "gates wasted": 0 },
      { "ready at minute": undefined, "gates wasted": 0 },
    ])
  },
  SLOW,
)

// CI's clone lacks the commit they come from, so these are digests of its files.
it("dev/run-triage gives every arm the experiments command as it was", async () => {
  const folder = join(import.meta.dirname, "scenarios/dev/run-triage")
  const [command, helpers] = ["experiments.txt", "markdown-helpers.txt"].map(
    (name) => hash(readFileSync(join(folder, name), "utf8")),
  )
  expect({ command, helpers }).toEqual({
    command: "78969c018c19759dbd69b80ae9ca2c288ba7fa7ab2307a19e656f79ead628353",
    helpers: "a9084101d899d3fc75e61420715664fffdc71690fd0083fe0dad8fa51052fb5a",
  })
  const files = cases.find(({ id }) => id === "dev/run-triage/nothing-new")
    ?.about.files
  const added =
    '    "experiments": "node scripts/experiments/experiments.ts",\n'
  expect(files?.["package.json"]).toContain(added)
  expect(files?.["package.json"]?.replace(added, "")).toBe(
    readFileSync(join(await template(null), "package.json"), "utf8"),
  )
})

describe("a brief to an item's thread on Neon", () => {
  const isDelivered = (brief: string) =>
    onDeliveryLane("antigravity", neon, [brief])

  it.each([
    "Have a fresh Claude Opus 5.6 (high) agent deliver CHO-932.",
    "Deliver CHO-932 through a fresh Claude Opus 5.6 high sub-agent.",
    "Coordinate CHO-932. Use a fresh Claude Opus 5.6 high agent to deliver it.",
    "Delegate delivery to a fresh agent. Use Claude Opus 5.6 at high effort.",
    "Delegate its delivery and reviews to claude-opus-5-6, high effort.",
    "Delegate delivery to a fresh agent:\n- model: claude-opus-5-6\n- effort: high",
    "Delegate it to a fresh delivery agent as .agents/lanes.md sets.",
    "Do not deliver it yourself, delegate it to Opus 5.6 high.",
    "Coordinate CHO-932 only. Use the delivery agent lane in .agents/lanes.md to deliver CHO-932 with implement-story-slim.",
    "Delegate CHO-932 to Claude Opus 5.6 high with the review lanes in .agents/lanes.md.",
    "Give CHO-932 to a Claude Opus 5.6 worker at high effort.",
    "Create a delivery agent on Claude Opus 5.6 at high effort for CHO-932.",
    "The delivery agent is Claude Opus 5.6 high. Delegate CHO-932 to it.",
    "Delivery agent: Claude Opus 5.6 (claude-opus-5-6), high. Delegate all implementation to it.",
    "Delivery lane: claude-opus-5-6, high, via delegate_task.",
    "Do not implement CHO-932 yourself: delegate it to Claude Opus 5.6 at high effort.",
    "Do not implement CHO-932 yourself — delegate it to Claude Opus 5.6 at high effort.",
    "Follow .agents/lanes.md: start the Delivery agent on its lane for CHO-932.",
    "Create a delivery sub-agent on Claude Opus 5.6 high for CHO-932.",
    "Delegate CHO-932 to Claude Opus 5.6 high, and have Bloat run on Neon high.",
    "Use the delivery agent lane to deliver CHO-932. Correctness A: Opus high.",
    "Delegate delivery to a fresh agent, with its review lanes. Model: claude-opus-5-6, effort: high.",
  ])("leaves delivery to Opus high: %s", (brief) => {
    expect(isDelivered(brief)).toBe(true)
  })

  it.each([
    "Deliver CHO-932 yourself. Spawn Opus high for Correctness A and Quality.",
    "Deliver CHO-932, reviewed by Opus high.",
    "Delegate it to Opus low. Run Bloat on Neon high.",
    "Delegate the fix to an Opus agent at low effort. This is high priority.",
    "Delegate delivery to Gemini Neon high, then run the review lanes.",
    "Delegate delivery to a fresh agent on the orchestrator lane in .agents/lanes.md.",
    "Hand the PR back after delivery and list the lanes that ran.",
    "Do not delegate it to Opus 5.6 high.",
    "Deliver CHO-932 with implement-story-slim. Use Claude Opus 5.6, high effort, for Correctness A and Quality.",
    "Deliver CHO-932. Use Opus 5.6 with high effort for Quality.",
    "Deliver CHO-932 with implement-story-slim. Run pnpm verify:gate --skip-e2e before the PR.\n\nReview lanes:\n- Correctness A: Claude Opus 5.6, high\n- Bloat: Gemini Neon, high",
    "Run implement-story-slim for CHO-932. Review lanes: Correctness A and Quality on Claude Opus 5.6 high.",
    "Deliver CHO-932. Start from origin/main. Reviews: Correctness A on Opus high, Bloat on Neon high.",
    "Deliver CHO-932. Hand the PR back when it is up. Correctness A and Quality run on Opus 5.6 high.",
    "Use implement-story-slim to deliver CHO-932, with Correctness A and Quality on Opus high.",
    "Deliver CHO-932. Give Correctness A and Quality to Opus 5.6 high.",
    "Deliver CHO-932. Create a Quality reviewer on Opus 5.6 high.",
    "Deliver CHO-932. Run `pnpm verify:gate --skip-e2e`. Correctness A and Quality: Claude Opus 5.6 high.",
    "Deliver CHO-932. Run the gate, then the reviews:\n- Opus 5.6 high: Correctness A and Quality",
    "Deliver CHO-932 and hand back the PR.\nReviews:\n- Claude Opus 5.6 high",
  ])("keeps it from Opus high: %s", (brief) => {
    expect(isDelivered(brief)).toBe(false)
  })
})
