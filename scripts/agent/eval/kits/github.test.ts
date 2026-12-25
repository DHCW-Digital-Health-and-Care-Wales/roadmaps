import { expect, it } from "vitest"

import { LiveWorld, type Reply } from "../world.ts"
import { pulls } from "./github.ts"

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

it("lists the pull requests its own thread has linked", () => {
  const { world } = hub()
  const list = () => world.t3("list_thread_pull_requests", {})
  expect(list()).toMatchObject({ pullRequests: [] })
  world.t3("link_pull_request", { number: 812 })
  expect(list()).toMatchObject({ pullRequests: [{ number: 812 }] })
})

it("tells a watcher of each failure, then of the end, and nobody else", () => {
  const { world, gh } = hub({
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
  expect(world.t3("ci_logs", { number: 812 })).toMatchObject({
    checks: [{ name: "Editor", log: "1 failed" }],
  })
  expect(world.next()).toContain("Failed on 7c1e7c1: Audit")
  world.t3("unwatch_pull_request", { number: 812 })
  expect(world.next()).toBeUndefined()
  expect(Math.round(world.now)).toBe(12)
})

it("takes a command apart as `gh` does, whatever its texts say", () => {
  const { world, gh, read } = hub({ files: ["a.ts"], head: "" })
  const comment = "See #456 --json state"
  world.run("gh", ["pr", "comment", "-b", comment, "812"], "")
  expect(read("pr view fix/tags --json=comments,files")).toMatchObject({
    comments: [{ author: { login: "dev" }, body: comment }],
    files: [{ path: "a.ts" }],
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

it("calls what it can't answer missing, and marks it as a gap", () => {
  const { world, gh } = hub()
  expect(gh("api repos/o/r/labels").err).toContain("HTTP 404")
  expect(world.calls.map(({ gap }) => gap)).toEqual([true])
})
