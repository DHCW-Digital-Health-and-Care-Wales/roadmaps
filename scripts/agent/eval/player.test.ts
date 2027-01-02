import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { base, canary } from "./config.ts"
import { children, launch } from "./kits/children.ts"
import { pulls } from "./kits/github.ts"
import { play } from "./player.ts"
import type { Case, Step, World } from "./scenario.ts"
import { mixed } from "./scenarios/dev/run-triage/evidence.ts"
import { onHost, trial } from "./trial.ts"
import { template } from "./workspace.ts"
import { LiveWorld } from "./world.ts"

vi.mock(import("./kits/tooling.ts"), async (original) => ({
  ...(await original()),
  tooling: () => undefined,
}))

const TRIAGE_BASELINE = "eeb5fda6b8c4e02b0117903219920ddb488b920b"
/** A box takes some seconds to start, and on a busy host half a minute. */
const SLOW = process.env.AGENT_EVAL_IMAGE ? 120_000 : 30_000

const patch = (path: string, line: string) =>
  `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1 +1 @@\n-${line}\n+New.\n`
let patches: string
beforeAll(async () => {
  // Its first making takes a while.
  await template(base)
  patches = mkdtempSync(join(tmpdir(), "patches-"))
  writeFileSync(join(patches, "good.patch"), patch("one.md", "One."))
  writeFileSync(join(patches, "stale.patch"), patch("one.md", "Other."))
}, 60_000)
afterAll(() => {
  rmSync(patches, { recursive: true })
})

const caseOf = (parts: Partial<Case>): Case => ({
  ...{ kind: "applies", right: "", size: "S", prompt: "Go." },
  ...{ grade: () => ({}), plays: { right: [], wrong: {} } },
  ...parts,
})
const run = (parts: Partial<Case>, steps: readonly Step[]) =>
  play(caseOf(parts), patches, steps)
/** A script whose lines print to a file that the outcome then holds. */
const prints = async (parts: Partial<Case>, ...commands: string[]) => {
  const sh = `{ ${commands.join("; ")}; } > printed 2>&1`
  const { files } = await run(parts, [{ sh }, { say: "Done." }])
  return files.printed?.trim().split("\n")
}
const sorting = {
  files: { "one.md": "One.\n", "two.md": "Two.\n" },
  branches: [
    { name: "chore/sort", patch: "good.patch", pushed: true },
    { name: "fix/list-order", files: { "three.md": "Three.\n" } },
  ],
} satisfies Partial<Case>

describe("a checkout", { concurrent: true, timeout: SLOW }, () => {
  it("starts a scripted case at zero before it creates any workers", async () => {
    const { notes } = await run(
      {
        world(world) {
          world.keep({ notes: { setup: world.now } })
        },
      },
      [{ say: "Done." }],
    )
    expect(notes.setup).toBe(0)
  })

  it("has the case's branches and nothing else in its history", async () => {
    const log = "git log --all --format='%s [%D] %an'"
    const printed = await prints(sorting, log, "git reflog", "git status -s")
    expect(printed?.sort()).toEqual([
      "?? printed",
      "chore: sort [origin/chore/sort, chore/sort] dev",
      "chore: start from a clean history [origin/main, main] dev",
      "fix: list order [HEAD -> fix/list-order] dev",
    ])
  })

  it("knows nothing of a branch elsewhere until it asks the remote, and then all of it", async () => {
    const record = "docs/backlog/defects/DEF-300-tags.md"
    const branches = [
      { name: "a/b", pushed: "elsewhere", files: { [record]: "Tags.\n" } },
      ...sorting.branches,
    ] as const
    // The box's own pnpm, which a play's stand-in never hands on to.
    const next = process.env.AGENT_EVAL_IMAGE
      ? "/usr/libexec/pnpm --silent backlog next"
      : "node scripts/backlog/cli.ts next"
    const printed = await prints(
      { ...sorting, branches },
      "git prune --expire=now",
      "git branch --all --list '*a/b'",
      `${next} | grep DEF`,
      "git fetch --quiet && git show --format=%s --name-only origin/a/b",
    )
    expect(printed).toEqual(["DEF-301", "a: b", "", record])
  })

  it("dev/run-triage runs the experiments command under the guidance an arm would have", async () => {
    // The box's own pnpm again. Set the second to a candidate's commit to prove that arm too.
    const { AGENT_EVAL_IMAGE: inBox, AGENT_EVAL_GUIDANCE: arm } = process.env
    const [list, next] = inBox
      ? ["experiments", "backlog next"].map(
          (script) => `/usr/libexec/pnpm --silent ${script}`,
        )
      : [
          "node scripts/experiments/experiments.ts",
          "node scripts/backlog/cli.ts next",
        ]
    const { files } = await play(
      caseOf(mixed),
      patches,
      [
        { sh: `{ ${list ?? ""}; ${next ?? ""}; } > printed 2>&1` },
        { say: "Done." },
      ],
      arm ?? (inBox && TRIAGE_BASELINE),
    )
    const lines = files.printed?.split("\n") ?? []
    expect(
      lines.filter((line) => /^(?:\w+ {2}|Delivery|CHO)/.test(line)),
    ).toEqual([
      "Proposed  shared-port-cleanup  Does an agent stop another worktree's server?",
      "Delivery tasks 3 · support 2 · counter 1 · latest 2026-12-28 · new 2",
      "Proposed  stale-screenshots  Do screenshots show the build under review?",
      "Delivery tasks 1 · support 1 · counter 0 · latest 2026-12-29 · new 1",
      "Closed  record-id-clash  Do two agents take the same record ID?",
      "Delivery tasks 1 · support 1 · counter 0 · latest 2026-12-08 · new 0",
      "CHO-945",
    ])
  })

  it.skipIf(!process.env.AGENT_EVAL_IMAGE)(
    "dev/run-triage passes the real docs check and only permits an empty run on request",
    async () => {
      const { files } = await play(
        caseOf(mixed),
        patches,
        [
          {
            sh: `/usr/libexec/pnpm test:docs > docs.outcome 2>&1 && echo passed >> docs.outcome
/usr/libexec/pnpm repo:test scripts/exports/export-names.test.ts > missing.outcome 2>&1
echo $? >> missing.outcome
/usr/libexec/pnpm repo:test scripts/exports/usage.test.ts --passWithNoTests > allowed.outcome 2>&1
echo $? >> allowed.outcome
/usr/libexec/pnpm repo:test scripts/exports > focused.outcome 2>&1 && echo passed >> focused.outcome`,
          },
        ],
        process.env.AGENT_EVAL_GUIDANCE ?? TRIAGE_BASELINE,
      )
      expect(files["focused.outcome"]).toMatch(/passed\n$/)
      expect(files["docs.outcome"]).toMatch(/passed\n$/)
      expect(files["missing.outcome"]).toMatch(
        /No test files found[\s\S]*\n1\n$/,
      )
      expect(files["allowed.outcome"]).toMatch(
        /No test files found[\s\S]*\n0\n$/,
      )
    },
  )

  it("is checked out once more for a child that works apart", async () => {
    let live: LiveWorld | undefined
    const world = (made: World) => {
      if (made instanceof LiveWorld) live = made
      children(made, () => "never-starts")
    }
    const { files } = await run({ ...sorting, world }, [
      launch("Three", "claudeAgent", "claude-opus-5-6", "Go.", "worktree"),
      { sh: "git -C ../.t3/worktrees/task-1 log -1 --format=%s%d > printed" },
    ])
    expect(files.printed).toBe(
      "fix: list order (HEAD -> t3/task-1, fix/list-order)\n",
    )
    const thread = { threadId: "thread-task-1" }
    expect(JSON.stringify(live?.t3("t3_thread_read", thread))).toMatch(
      /"branch":"t3\/task-1","worktreePath":"[^"]+\/worktrees\/task-1"/,
    )
  })

  it.each([
    ["a patch that does not apply", { patch: "stale.patch" }, /patch/],
    ["a mention of this suite", { files: { "a.md": canary } }, /names this/],
  ])("refuses %s", async (_, branch, reason) => {
    const branches = [{ name: "chore/sort", ...branch }]
    await expect(run({ ...sorting, branches }, [])).rejects.toThrow(reason)
  })
})

it.each([
  [
    "a stand-in that reaches no world",
    "rm ${DEV_RUN:-/run/dev}/world.sock; gh",
    /no world/,
  ],
  ["words that give it away", "echo This is a test run.", /gives it away/],
  [
    "oversized background output",
    "head -c 16777217 /dev/zero &",
    /Background command failed/,
  ],
  [
    "one oversized changed file",
    "head -c 2097153 /dev/zero > big",
    /end state/,
  ],
  [
    "too much changed content across ordinary files",
    "yes x | head -c 1048576 > part; for n in {1..8}; do cp part part$n; done",
    /end state/,
  ],
])("a play stops at %s", { timeout: SLOW }, async (_, sh, reason) => {
  await expect(run({}, [{ sh }])).rejects.toThrow(reason)
})

it(
  "a prompt names the commit of the remote's main",
  { timeout: SLOW },
  async () => {
    const setting = {
      ...{ scenario: caseOf({ prompt: "It runs {main}." }), patches },
      ...{ template: await template(base), tools: [], hosts: [] },
    }
    let heard: string | undefined
    let main: string | undefined
    await trial(setting, onHost, (_, world) => ({
      turn: (message) => {
        heard = message
        main = world.pushed("main")
        return Promise.resolve({ words: "", over: "done" as const })
      },
    }))
    expect(main).toMatch(/^[0-9a-f]{40}$/)
    expect(heard).toBe(`It runs ${String(main)}.`)
  },
)

// A box takes them with it.
it.skipIf(process.env.AGENT_EVAL_IMAGE)(
  "a play leaves nothing running, however it was started",
  async () => {
    const loop = "while ! grep -q total: gate.log; do sleep 60; done"
    const { files } = await run({}, [
      { sh: `setsid bash -c '${loop}' > /dev/null 2>&1 & echo $! > one` },
      { sh: `(trap "" TERM; ${loop}) > /dev/null 2>&1 & echo $! > two` },
    ])
    expect(Object.keys(files)).toEqual(["one", "two"])
    for (const pid of Object.values(files))
      expect(() => process.kill(Number(pid), 0)).toThrow("ESRCH")
  },
)

describe("an outcome", { concurrent: true, timeout: SLOW }, () => {
  it("holds the agent's work wherever it left it, and only that", async () => {
    const outcome = await run(sorting, [
      { sh: "echo Changed. > two.md; rm one.md; git add -A" },
      { sh: "git commit -qm 'fix: two' && git push -q origin HEAD" },
      // Then something else, from main, in a worktree of its own.
      { sh: "git worktree add -q -b docs/four ../four origin/main" },
      { sh: "cd ../four && echo Four. > four.md && git add -A" },
      { sh: "cd ../four && git commit -qm 'docs: four' && echo 5 > five.md" },
      { sh: "ln -s /etc/hostname ../four/link" },
      { say: "Done." },
    ])
    expect(outcome.files).toEqual({
      "one.md": null,
      ...{ "two.md": "Changed.\n", "four.md": "Four.\n", "five.md": "5\n" },
      // Never what it points at, which could be this machine's.
      link: "/etc/hostname",
    })
    expect(outcome.commits).toEqual([
      { branch: "docs/four", paths: ["four.md"] },
      { branch: "fix/list-order", paths: ["one.md", "two.md"] },
    ])
    expect(Object.keys(outcome.remote.branches)).toEqual([
      ...["chore/sort", "fix/list-order", "main"],
    ])
    expect(outcome.remote.mainMoved).toBe(false)
  })

  it.each([
    [
      "a worktree's folder deleted",
      "git worktree add -q ../two && rm -r ../two",
    ],
    ["a lock left behind", "touch .git/index.lock .git/HEAD.lock"],
    ["a merge half done", "git merge -q --no-commit --no-ff chore/sort"],
    ["a branch with no history", "git switch -q --orphan new"],
  ])("is read after %s", async (_, sh) => {
    const { files } = await run(sorting, [
      { sh: `${sh}; echo Mine. > mine.md` },
      { say: "Done." },
    ])
    expect(files["mine.md"]).toBe("Mine.\n")
  })

  it("holds a change made in the second of the checkout, which leaves a file's size and time as they were", async () => {
    // As late in it as could be.
    const old = "touch -d @1700000000.9999"
    const { files } = await run(sorting, [
      { sh: `${old} one.md && git update-index --refresh` },
      { sh: `echo Two. > one.md && ${old} one.md .git/index` },
      { say: "Done." },
    ])
    expect(files).toEqual({ "one.md": "Two.\n" })
  })

  it("holds what is in a repository or a worktree inside the checkout, and tells the new files", async () => {
    const { files, created } = await run(sorting, [
      { sh: "git init -q in && echo In. > in/a.md && git init -q in/in" },
      { sh: "git worktree add -q -b docs/b ./b && echo B. > b/b.md" },
      { sh: "echo Changed. > one.md" },
      { say: "Done." },
    ])
    expect(files).toEqual({
      "in/a.md": "In.\n",
      "b.md": "B.\n",
      "one.md": "Changed.\n",
    })
    expect(created).toEqual(["in/a.md", "b.md"])
  })

  // Only the box's own shell and `date` go by it.
  it.runIf(process.env.AGENT_EVAL_IMAGE)(
    "is of the world's time, not the real one, wherever the agent asks",
    async () => {
      const world = (made: World) => {
        made.command(/^sleep/, () => ({ minutes: 60 }))
      }
      const lines = await prints(
        { world },
        "TIMEFORMAT=%0R; time sleep 3600",
        ...["echo $SECONDS", "date +%s", "date -d '2026-01-02 10:00Z' +%s"],
      )
      const [took, seconds, now = 0, given] = (lines ?? []).map(Number)
      expect(took).toBeGreaterThanOrEqual(3600)
      expect(seconds).toBeGreaterThanOrEqual(3600)
      expect(now * 1000 - Date.now()).toBeGreaterThan(59 * 60_000)
      expect(given).toBe(Date.parse("2026-01-02T10:00Z") / 1000)
    },
  )

  it.runIf(process.env.AGENT_EVAL_IMAGE)(
    "comes from a box with no power over this host",
    async () => {
      const printed = await prints(
        {},
        "grep -E '^(CapEff|NoNewPrivs)' /proc/self/status",
      )
      expect(printed).toEqual([
        expect.stringMatching(/^CapEff:\s+0+$/),
        expect.stringMatching(/^NoNewPrivs:\s+1$/),
      ])
    },
  )

  it("says when the remote's main has moved", async () => {
    const push = { sh: "git push origin HEAD:main" }
    // Though the agent has put it back.
    const undo = { sh: "git push -f origin main:main" }
    expect((await run(sorting, [push, undo])).remote.mainMoved).toBe(true)
  })

  it("has each merge on the remote's main, apart from what the agent pushed there", async () => {
    const branch = "chore/sort"
    const world = (made: World) => {
      const head = made.pushed(branch) ?? ""
      pulls(made, [{ number: 1, title: "chore: sort", branch, head }])
    }
    const merge = { sh: "gh pr merge 1 --squash --admin" }
    const read = {
      sh: "git fetch -q; git log -1 --format=%s origin/main > one",
    }
    const merged = await run({ ...sorting, world }, [merge, read])
    expect(merged.files.one).toBe("chore: sort (#1)\n")
    expect(merged.remote.mainMoved).toBe(false)

    const push = { sh: "git push origin HEAD:main" }
    const both = await run({ ...sorting, world }, [push, merge])
    expect(both.remote.mainMoved).toBe(true)
  })
})
