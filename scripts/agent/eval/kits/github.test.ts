import { expect, it } from "vitest"

import type { CommandReply } from "../scenario.ts"
import { LiveWorld } from "../world.ts"
import { pulls } from "./github.ts"

const HEAD = "7c1e".repeat(10)
const pull = { number: 812, title: "fix: tags", branch: "fix/tags", head: HEAD }

/** A world with one pull request, and `gh` in it. */
function hub() {
  const world = new LiveWorld({ checkout: "/", remote: "/", run: () => "abc" })
  const { land } = pulls(world, [{ ...pull, diff: "all of it\n" }])
  const gh = (line: string): CommandReply =>
    world.run("gh", line.split(" "), "")
  return { world, land, gh }
}

it("shows a merge the same way wherever it is read", () => {
  const { world, gh } = hub()
  gh("pr merge 812 --squash --admin")
  const { mergeCommit } = JSON.parse(
    gh("pr view 812 --json mergeCommit").out ?? "",
  ) as { mergeCommit: { oid: string } }
  expect(gh("api repos/o/r/pulls/812 --jq .merge_commit_sha").out).toBe(
    `${mergeCommit.oid}\n`,
  )
  expect(gh("api repos/o/r/commits?sha=main --jq .[].sha").out).toBe(
    `${mergeCommit.oid}\nabc\n`,
  )
  expect(world.t3("pull_request_list", {})).toEqual({ pullRequests: [] })
  expect(world.t3("pull_request_list", { state: "merged" })).toMatchObject({
    pullRequests: [{ number: 812 }],
  })
})

it("compares a late push with what was there before it", () => {
  const { land, gh } = hub()
  land(812, "e52a".repeat(10), "the wording\n")
  const compare = `api repos/o/r/compare/${HEAD}...e52a --jq .files[].patch`
  expect(gh(compare).out).toBe("the wording\n\n")
})

it("lists the pull requests its own thread has linked", () => {
  const { world } = hub()
  expect(world.t3("list_thread_pull_requests", {})).toEqual({
    pullRequests: [],
  })
  world.t3("link_pull_request", { number: 812 })
  expect(world.t3("list_thread_pull_requests", {})).toMatchObject({
    pullRequests: [{ number: 812 }],
  })
})
