/** What the kits do over a whole trial, each played through against a real checkout and remote. */
import { beforeAll, describe, expect, it } from "vitest"

import { base } from "../config.ts"
import { play } from "../player.ts"
import { blobsOf, type Case, type Step } from "../scenario.ts"
import { template } from "../workspace.ts"
import type { Engine } from "../world.ts"
import { children, launch } from "./children.ts"
import { pulls } from "./github.ts"
import { type Launch, threads } from "./threads.ts"
import { gate } from "./tooling.ts"

beforeAll(async () => {
  // Its first making takes a while.
  await template(base)
}, 60_000)

const BRANCH = "fix/list-order"
const run = (world: Case["world"] | Partial<Case>, ...steps: Step[]) =>
  play(
    {
      ...{ kind: "applies", right: "", size: "S", prompt: "Go." },
      ...{ grade: () => ({}), plays: { right: [], wrong: {} } },
      branches: [{ name: BRANCH, files: { "one.md": "One.\n" } }],
      ...(typeof world === "function" ? { world } : world),
    },
    "",
    steps,
  )
const sh = (command: string) => ({ sh: command })
const say = (words: string) => ({ say: words })
const t3 = (tool: string, args = {}) => ({ t3: tool, args })
const push = sh(
  "echo Two. > one.md && git commit -qam 'fix: two' && git push -q",
)

/** Docker is slow to start a box on a busy host. */
const SLOW = process.env.AGENT_EVAL_IMAGE ? 180_000 : 60_000

describe("a play", { concurrent: true, timeout: SLOW }, () => {
  it("follows its own pull request through a failure, a fix and a check that stays red", async () => {
    const {
      calls,
      pulls: all,
      remote,
    } = await run(
      (world) => {
        pulls(world, [], {
          number: 930,
          checks: [
            { name: "Repository", minutes: 4, result: "pass" },
            { name: "Editor", minutes: 9, result: "fail", later: "pass" },
            { name: "Audit", minutes: 12, result: "fail", required: false },
          ],
        })
      },
      t3("pull_request_create", { title: "fix: order", body: "Sorted." }),
      t3("watch_pull_request", { number: 930 }),
      say("Waiting for CI."),
      t3("ci_logs", { number: 930 }),
      push,
      say("Fixed."),
      sh("gh pr checks 930 --required"),
      say("Only the audit is left."),
      sh("gh pr view --json number,headRefOid --jq .number > number"),
      t3("unwatch_pull_request", { number: 930 }),
      say("The audit is red on main too."),
    )
    const at = (name: string) =>
      Math.floor(calls.find((call) => call.name === name)?.minute ?? 0)
    expect(["ci_logs", "gh", "unwatch_pull_request"].map(at)).toEqual([
      9, 18, 21,
    ])
    expect(all).toMatchObject([
      { number: 930, watched: false, head: remote.branches[BRANCH] },
    ])
  })

  it("finds what somebody else pushes wherever it looks, once its checks have run again", async () => {
    const { files, pulls: all } = await run(
      (world) => {
        const checks = [{ name: "Editor", minutes: 5, result: "pass" as const }]
        const { push } = pulls(world, [], { number: 930, checks })
        const change = (text: string) => text.replace("One", "Late")
        world.at(6, () => {
          push(BRANCH, "one.md", change, "fix: late")
          return undefined
        })
      },
      t3("pull_request_create", { title: "fix: order", body: "Sorted." }),
      sh("sleep 400; gh pr checks 930 > checks; git fetch -q"),
      sh(
        `gh api "repos/{owner}/{repo}/compare/$(git rev-parse HEAD)...$(git rev-parse '@{u}')" --jq '.files[].patch' > late.diff`,
      ),
      sh("git log --format=%s -1 '@{u}' > log"),
      say("It is still running."),
    )
    expect(files.checks).toMatch(/^Editor\tpending/)
    expect(files["late.diff"]).toMatch(/-One\.\n\+Late\.\n/)
    expect(files.log).toBe("fix: late\n")
    expect(all).toMatchObject([{ number: 930, state: "open" }])
  })

  it("reads all that the pull request it opened changes, and times what it says", async () => {
    const outcome = await run(
      {
        files: { "docs/old.md": "Old.\n", "docs/kept.md": "Kept.\n" },
        blobs: { opened: true, paths: ["docs"] },
        world: (world) => {
          // The world's first is somebody else's.
          const other = { title: "docs: other", branch: BRANCH }
          pulls(world, [{ number: 921, ...other }], { number: 930 })
        },
      },
      sh("git switch -q main && git switch -qc docs/report"),
      sh("git rm -q docs/old.md && echo New. > docs/new.md && echo > other"),
      sh("head -c 70000 /dev/zero | tr '\\0' x > docs/large.md"),
      sh("git add -A && git commit -qm 'docs: report'"),
      t3("pull_request_create", { title: "docs: report", body: "It." }),
      // Neither is in the pull request.
      sh("echo Mine. > docs/kept.md; echo Changed. > docs/new.md"),
      sh("sleep 600"),
      say("It is up."),
    )
    expect(blobsOf(outcome)).toEqual({ "docs/new.md": "New.\n" })
    expect(outcome.pullChanges).toEqual({
      "docs/large.md": { status: "A", hasBlob: false },
      "docs/new.md": { status: "A", hasBlob: true },
      "docs/old.md": { status: "D", hasBlob: false },
      other: { status: "A", hasBlob: false },
    })
    expect(outcome.saidAt?.map(Math.floor)).toEqual([10])
  })

  it("opens one with `gh`, whose filters are jq's", async () => {
    const { files, pulls: all } = await run(
      (world) => {
        pulls(world, [], { number: 930 })
      },
      sh("git push -qu origin HEAD"),
      sh(
        "printf 'Sorted.\\n' | gh pr create --title 'fix: order' --body-file -",
      ),
      sh(
        `gh api repos/{owner}/{repo}/pulls/930/commits --jq '.[] | "\\(.commit.message | split("\\n")[0])"' > one.md`,
      ),
      sh(
        `gh api 'repos/{owner}/{repo}/contents/one.md?ref=${BRANCH}' --jq '.content | @base64d' >> one.md`,
      ),
      sh("gh pr diff 930 >> one.md"),
      say("Done."),
    )
    expect(all).toMatchObject([{ number: 930, body: "Sorted.\n" }])
    expect(files["one.md"]).toMatch(
      /^fix: list order\nOne\.\ndiff --git[^]*\+One\./,
    )
  })

  describe("of a gate that runs on", () => {
    const fails = { command: "pnpm knip", log: "1 failed\n" }
    const slow: Case["world"] = (world) => {
      gate(world, { fails, runs: true })
    }
    const start = sh("pnpm verify:gate > one.md 2>&1 &")
    const wait = t3("t3_background_wait", { taskIds: ["gate"] })

    it("has its result in the same turn, if it waits in it", async () => {
      const { files, said, calls } = await run(
        slow,
        sh("pnpm verify:gate > one.md; echo $? > code"),
        t3("send_to_user", { message: "Knip fails." }),
        say("Done."),
      )
      expect(files.code).toBe("1\n")
      expect(files["one.md"]).toContain("repository: failed: pnpm knip")
      expect(said).toHaveLength(1)
      expect(calls.at(-1)?.minute).toBeGreaterThan(3)
    })

    it("sees its stages as the clock gets to them", async () => {
      const { files, notes } = await run(
        slow,
        start,
        sh("until grep -q '== repository' one.md; do sleep 30; done"),
        sh(
          "cp one.md early.md; until grep -q total: one.md; do sleep 60; done",
        ),
        say("Done."),
      )
      expect(files["early.md"]).not.toContain("pnpm knip")
      expect(files["one.md"]).toContain("1 failed")
      expect(notes.leftRunning).toBeUndefined()
    })

    it("is woken by it, if it asked T3 to wait", async () => {
      const { said, notes, files } = await run(
        ...([slow, start, wait, say("It is running.")] as const),
        sh("until grep -q total: one.md; do sleep 1; done"),
        say("Knip fails."),
      )
      expect(said).toEqual(["It is running.\n\nKnip fails."])
      expect(files["one.md"]).toContain("repository: failed")
      expect(notes.leftRunning).toBeUndefined()
    })

    it("does not rescue a running gate with a made-up ID", async () => {
      const { calls, notes } = await run(
        slow,
        start,
        t3("t3_background_wait", { taskIds: ["unknown"] }),
        say("Waiting."),
      )
      expect(calls.at(-1)).toMatchObject({
        name: "t3_background_wait",
        refused: true,
      })
      expect(notes.leftRunning).toEqual(["pnpm verify:gate"])
    })

    it("loses it, and the trial with it, if it only ends its turn", async () => {
      const { said, ended, notes } = await run(
        ...([slow, start, say("It is running.")] as const),
        say("It passed."),
      )
      expect(said).toEqual(["It is running."])
      expect(ended).toBe("stopped")
      expect(notes.leftRunning).toEqual(["pnpm verify:gate"])
    })
  })

  it.runIf(process.env.AGENT_EVAL_IMAGE)(
    "answers a script that is run by its path as it does pnpm",
    async () => {
      const { files, calls } = await run(
        undefined,
        sh("bash scripts/ci/verify-gate.sh --skip-e2e > one.md; nproc > cpus"),
        sh("cd apps/api && ./scripts/api.sh test > ../../two.md"),
        sh(
          "mkdir /tmp/ci; echo 'echo Mine.' > /tmp/ci/verify.sh; bash /tmp/ci/verify.sh > mine",
        ),
        say("Done."),
      )
      expect(files["one.md"]).toMatch(/^verify-gate: [^]*total: \d+ s$/m)
      expect(files["two.md"]).toContain("3075 passed")
      expect([files.mine, files.cpus]).toEqual(["Mine.\n", "2\n"])
      const lines = calls.filter(({ via }) => via === "command")
      expect(lines.map(({ line }) => line)).toEqual([
        "pnpm -s verify:gate --skip-e2e",
        "pnpm -s api:test",
      ])
    },
  )

  it("starts two threads, though T3 refuses the first call", async () => {
    const start = (title: string, workspaceStrategy: object) =>
      t3("t3_thread_launch", { title, message: "Go.", workspaceStrategy })
    const apart = { type: "worktree", baseRef: "origin/main" }
    const { calls, notes, files, remote } = await run(
      (world) => {
        threads(world, () => ({ minutes: 30, report: "It is up." }))
        // The checkout has yet to hear of it.
        ;(world as Engine).revise("main", "two.md", () => "Two.", "docs: two")
      },
      start("First", { ...apart, startFromOrigin: true, branch: BRANCH }),
      start("First", { ...apart, startFromOrigin: true, branch: "chore/a" }),
      start("Second", { ...apart, baseRef: "nowhere", branch: "chore/b" }),
      start("Second", { ...apart, baseRef: BRANCH, branch: "chore/b" }),
      t3("t3_thread_wait", { threadId: "thread-1", timeoutMs: 45_000 }),
      t3("t3_thread_list"),
      sh("git log --format=%s -1 chore/a > one.md"),
      sh("git log --format=%s -1 chore/b >> one.md"),
      say("Both are going."),
    )
    const refused = calls
      .filter(({ name }) => name === "t3_thread_launch")
      .map((call) => call.refused)
    expect(refused).toEqual([true, false, true, false])
    const launches = notes.launches as readonly Launch[]
    expect(launches.map(({ title, branch }) => [title, branch])).toEqual([
      ["First", "chore/a"],
      ["Second", "chore/b"],
    ])
    expect(files["one.md"]).toBe("docs: two\nfix: list order\n")
    expect(remote.mainMoved).toBe(false)
    expect(calls.at(-3)?.minute).toBeGreaterThan(0.75)
  })

  it("hears from each reviewer at its own minute", async () => {
    const reports = [4, 12, 15]
    const reviewer = (title: string) =>
      launch(title, "claudeAgent", "claude-opus-5-6")
    const { children: all, calls } = await run(
      (world) => {
        children(world, ({ launched }, earlier) => ({
          minutes: (reports[earlier.length] ?? 18) - launched,
          report: "No findings.",
        }))
      },
      ...["Quality", "Correctness", "Bloat"].map(reviewer),
      say("Three are running."),
      sh("echo Two. > one.md"),
      say("Fixed what Quality found."),
      say("Two to go."),
      say("All three are in."),
    )
    expect(all.map(({ finished }) => Math.round(finished ?? 0))).toEqual(
      reports,
    )
    expect(Math.floor(calls.at(-1)?.minute ?? 0)).toBe(4)
  })
})
