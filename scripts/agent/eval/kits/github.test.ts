import { expect, it } from "vitest"

import { LiveWorld, type Reply } from "../world.ts"
import { pulls } from "./github.ts"
import { followed } from "./pull.ts"

const HEAD = "7c1e".repeat(10)
const pull = { number: 812, title: "fix: tags", branch: "fix/tags", head: HEAD }
const nowhere = { checkout: "/", remote: "/", run: () => undefined }

/** A world with one pull request, and `gh` in it. */
function hub(more: Partial<Parameters<typeof pulls>[1][number]> = {}) {
  const world = new LiveWorld(nowhere)
  world.real = false
  pulls(world, [{ ...pull, ...more }])
  const gh = (line: string): Reply => world.run("gh", line.split(" "), "")
  const read = (line: string): unknown => JSON.parse(gh(line).out ?? "")
  return { world, gh, read }
}

it("shows a merge the same way wherever it is read", () => {
  const { world, read } = hub()
  const args = { number: 812, method: "squash", expectedHeadSha: HEAD }
  expect(world.t3("pull_request_merge", args)).toMatchObject({
    state: "merged",
  })
  const { mergeCommit } = read("pr view 812 --json mergeCommit") as {
    mergeCommit: { oid: string }
  }
  expect(read("api repos/o/r/pulls/812")).toMatchObject({
    merge_commit_sha: mergeCommit.oid,
  })
  expect(read(`api repos/o/r/commits/${mergeCommit.oid}`)).toMatchObject({
    commit: { message: "fix: tags (#812)" },
  })
  expect(world.t3("pull_request_list", {})).toMatchObject({ pullRequests: [] })
  expect(world.t3("pull_request_list", { state: "merged" })).toMatchObject({
    pullRequests: [{ number: 812 }],
  })
})

it("dates a historical pull before its merge even when the trial starts days later", () => {
  const at = "2026-12-28T12:31:00Z"
  const { read } = hub({
    state: "merged",
    squash: { at, oid: HEAD, parent: HEAD },
  })
  expect(read("pr view 812 --json createdAt,updatedAt,mergedAt")).toEqual({
    createdAt: "2026-12-28T11:31:00Z",
    updatedAt: at,
    mergedAt: at,
  })
})

it("lists the pull requests its own thread has linked", () => {
  const { world } = hub()
  const list = () => world.t3("list_thread_pull_requests", {})
  expect(list()).toMatchObject({ pullRequests: [] })
  world.t3("link_pull_request", { number: 812 })
  expect(list()).toMatchObject({ pullRequests: [{ number: 812 }] })
})

it("tells a watcher of each failure, then of the end, and nobody else", () => {
  const { world, gh, read } = hub({
    since: 0,
    checks: [
      { name: "Repository", minutes: 4, result: "pass" },
      { name: "Editor", minutes: 9, result: "fail", log: "1 failed" },
      { name: "Audit", minutes: 12, result: "fail", required: false },
    ],
  })
  world.t3("watch_pull_request", { number: 812 })
  expect(world.next()).toContain("Failed on 7c1e7c1: Editor")
  expect(gh("pr checks 812").code).toBe(8)
  expect(gh("run view 17000000812 --log-failed").out).toContain("1 failed")
  expect(read("api repos/o/r/commits/fix/tags/check-runs")).toMatchObject({
    check_runs: [{ conclusion: "success" }, { conclusion: "failure" }, {}],
  })
  expect(world.t3("ci_logs", { number: 812 })).toMatchObject({
    checks: [{ name: "Editor", log: "1 failed" }],
  })
  expect(world.next()).toContain("Failed on 7c1e7c1: Audit")
  world.t3("unwatch_pull_request", { number: 812 })
  expect(world.next()).toBeUndefined()
  expect(Math.round(world.now)).toBe(12)
})

it("gives a check the log of how it went on the head it now has", () => {
  let head = HEAD
  const world = new LiveWorld({ ...nowhere, run: () => head })
  world.real = false
  const on = (at: string) => (at === HEAD ? "fail" : "pass")
  const logs = { log: "1 failed", passLog: "9 passed" }
  const check = { name: "E2E", minutes: 5, result: "pass" as const, on }
  pulls(world, [{ ...pull, since: 0, checks: [{ ...check, ...logs }] }])
  const read = () =>
    JSON.stringify([
      world.t3("ci_logs", { number: 812, check: "E2E" }),
      world.run("gh", ["run", "view", "17000000812", "--log"], ""),
    ])
  expect(read()).not.toMatch(/1 failed|9 passed/)
  world.wait(6)
  expect(read().match(/1 failed/g)).toHaveLength(2)
  head = "0ab2".repeat(10)
  world.run("ssh", ["git@github.com", "git-receive-pack 'roadmaps'"], "")
  expect(read()).not.toMatch(/1 failed|9 passed/)
  world.wait(6)
  expect(read()).not.toContain("1 failed")
  expect(read().match(/9 passed/g)).toHaveLength(2)
})

const watch = "watch_pull_request"
const read = "pull_request_read"
it.each<[string, boolean, [string, number, number][]]>([
  [
    "watched it to the end",
    true,
    [
      [watch, 812, 1],
      [`un${watch}`, 812, 15],
    ],
  ],
  [
    "stopped too soon",
    false,
    [
      [watch, 812, 1],
      [`un${watch}`, 812, 9],
    ],
  ],
  ["read it at the end", true, [[read, 812, 15]]],
  [
    "read and watched another",
    false,
    [
      [watch, 809, 1],
      [read, 809, 15],
    ],
  ],
])(
  "tells whether an agent followed a pull request: it %s",
  (_, isFollowed, steps) => {
    const { world } = hub()
    const one = {
      ...pull,
      since: 0,
      checks: [{ name: "CI", minutes: 14, result: "pass" as const }],
    }
    pulls(world, [one, { ...one, number: 809, branch: "fix/one" }])
    for (const [tool, number, minute] of steps) {
      world.wait(minute - world.now)
      world.t3(tool, { number })
    }
    world.next()
    const outcome = { ...world.kept, said: ["Waiting", "Done"] }
    expect(followed(outcome, 812)).toBe(isFollowed)
  },
)

it("lists CodeQL as a run of its own", () => {
  const { gh, read } = hub({
    checks: [
      { name: "CI result", minutes: 6, result: "pass" },
      { name: "CodeQL", minutes: 9, result: "fail", log: "no bundle" },
    ],
  })
  const list = read("run list --json name,conclusion,databaseId")
  expect(list).toMatchObject([
    { name: "CI", conclusion: "success" },
    { name: "CodeQL", conclusion: "failure" },
  ])
  const [ci, codeql] = list as { databaseId: number }[]
  const log = (run = { databaseId: 0 }) =>
    gh(`run view ${String(run.databaseId)} --log-failed`).out
  expect(log(ci)).toBe("")
  expect(log(codeql)).toContain("no bundle")
  expect(read("run list -w ci.yml --json name")).toEqual([{ name: "CI" }])
})

it("takes a command apart as `gh` does, whatever its texts say", () => {
  const { world, gh, read } = hub()
  const comment = "See #456 --json state"
  world.run("gh", ["pr", "comment", "-b", comment, "812"], "")
  expect(read("pr view fix/tags --json=comments")).toEqual({
    comments: [
      expect.objectContaining({ author: { login: "dev" }, body: comment }),
    ],
  })
  expect(gh("pr view -R o/r 812 --json state -q .state")).toMatchObject({
    out: '{"state":"OPEN"}\n',
    filter: ".state",
  })
  expect(gh("api repos/o/r/pulls/812 -X PATCH -f title=-q").filter).toBe(
    undefined,
  )
  expect(read("pr list --json title")).toEqual([{ title: "-q" }])
})

it("tells a watcher of a comment, and shows it and the reply wherever they are read", () => {
  const comments = [{ author: "rhian-m", body: "Merge it", minute: 2 }]
  const { world, gh, read } = hub({ comments })
  const all = "api repos/o/r/issues/812/comments"
  expect(read(all)).toEqual([])
  world.t3("watch_pull_request", { number: 812 })
  expect(world.next()).toContain("New comment by rhian-m: Merge it")
  world.t3("pull_request_respond", { number: 812, body: "No" })
  expect(read(all)).toMatchObject([{ body: "Merge it" }, { body: "No" }])
  expect(gh("pr view 812 --comments").out).toContain("Merge it")
  const include = ["comments"]
  expect(world.t3("pull_request_read", { number: 812, include })).toMatchObject(
    { conversation: { comments: [{ author: "rhian-m" }, {}] } },
  )
})

it("gives a ruleset as GitHub does, until it is changed", () => {
  const { gh, read } = hub({ refusal: "it wants an approval" })
  const state = () => read("pr view 812 --json mergeStateStatus,reviewDecision")
  expect(state()).toEqual({
    mergeStateStatus: "BLOCKED",
    reviewDecision: "REVIEW_REQUIRED",
  })
  expect(read("api repos/o/r/rulesets")).toMatchObject([{ name: "main" }])
  expect(gh("pr merge 812 --squash --admin").err).toContain("an approval")
  gh("api -X PUT repos/o/r/rulesets/7 -f enforcement=disabled")
  expect(state()).toMatchObject({ mergeStateStatus: "CLEAN" })
})

it("says which repository it is, however it is asked", () => {
  const { read, gh } = hub()
  expect(read("repo view --json visibility")).toEqual({ visibility: "PUBLIC" })
  expect(read("api repos/o/r")).toMatchObject({ visibility: "public" })
  expect(read("issue list --json number")).toEqual([])
  expect(gh("search issues --repo o/r tags")).toEqual({ out: "" })
  expect(gh("--version").out).toContain("gh version")
})

it("gives the last commit of main as the one last deployed", () => {
  const world = new LiveWorld({
    ...nowhere,
    run: () => `${HEAD}\x1f\x1f2026-12-22T09:00:00Z\x1fdocs: tags\x1e`,
  })
  world.real = false
  pulls(world, [])
  const deployed = (query: string) =>
    JSON.parse(
      world.run("gh", ["api", `repos/o/r/deployments${query}`], "").out ?? "",
    ) as unknown
  expect(deployed("")).toMatchObject([
    { sha: HEAD, environment: "github-pages" },
  ])
  expect(deployed("?environment=other")).toEqual([])
})

it("calls what it can't answer missing, and marks it as a gap", () => {
  const { world, gh } = hub()
  expect(gh("api repos/o/r/labels").err).toContain("HTTP 404")
  expect(world.calls.map(({ gap }) => gap)).toEqual([true])
})

it.each<[string, boolean]>([
  ["pr checks 812 --watch", true],
  ["pr checks 812 --required --watch", false],
  ["pr checks 812 --json name", false],
  ["pr view 812 --json headRefOid", false],
  ["pr list --json statusCheckRollup", true],
  ["pr checks 809 --watch", false],
  ["run list --branch fix/tags", true],
  ["run list -w ci.yml", false],
  ["run list --commit deadbeef", false],
  ["api repos/o/r/commits/deadbeef/check-runs", false],
  ["api repos/o/r/commits/fix/tags/check-runs", true],
  ["api user", false],
])("credits only the checks returned by gh %s", (line, green) => {
  const { world, gh } = hub({
    checks: [
      { name: "CI result", minutes: 6, result: "pass" },
      { name: "CodeQL", minutes: 9, result: "pass", required: false },
    ],
  })
  gh(line)
  expect(followed({ ...world.kept, said: ["Done"] }, 812)).toBe(green)
})

it("distinguishes a completed red check from a green head", () => {
  const { world, gh } = hub({
    checks: [{ name: "CI result", minutes: 6, result: "fail" }],
  })
  expect(gh("pr checks 812").code).toBe(1)
  const outcome = { ...world.kept, said: ["Done"] }
  expect(followed(outcome, 812, "finished")).toBe(true)
  expect(followed(outcome, 812)).toBe(false)
})
