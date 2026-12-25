import type { Json, Refusal } from "../scenario.ts"
import {
  diffOf,
  type Hub,
  type Live,
  REPOSITORY,
  tally,
  urlOf,
} from "./pull.ts"
import { failure, text } from "./t3.ts"

/** T3's pull request tools. */
export function pullTools(hub: Hub) {
  const { all, world } = hub
  const names = (pull: Live) => ({
    ...{ host: "github.com", repository: REPOSITORY },
    ...{ number: pull.number, url: urlOf(pull) },
  })
  const tool = (
    name: string,
    reply: (pull: Live, args: Json) => Json | Refusal,
  ) => {
    world.tool(name, (args) => {
      const number = args.number ?? /\d+$/.exec(text(args.url))?.[0]
      const pull =
        number === undefined
          ? hub.on()
          : all.find((each) => each.number === Number(number))
      if (!pull) return failure("There is no such pull request", "not_found")
      return { ...names(pull), ...reply(pull, args) }
    })
  }
  const buckets = (pull: Live, wanted: string) =>
    tally(pull, world.now)
      .filter(({ bucket }) => bucket === wanted)
      .map(({ name }) => name)
  const checksState = (pull: Live) => {
    if (buckets(pull, "fail").length > 0) return "failing"
    return buckets(pull, "pending").length > 0 ? "pending" : "passing"
  }
  const summary = (pull: Live) => ({
    ...names(pull),
    title: pull.title,
    author: "dev",
    headBranch: pull.branch,
    baseBranch: "main",
    state: pull.state,
    isDraft: pull.draft,
  })

  const linked = new Set<Live>()
  const link = (pull: Live) => {
    const alreadyLinked = linked.has(pull)
    linked.add(pull)
    return { ...names(pull), alreadyLinked }
  }
  tool("link_pull_request", link)
  // Another thread has linked none.
  world.tool("list_thread_pull_requests", ({ threadId }) => ({
    pullRequests: [...(threadId ? [] : linked)].map((pull) => ({
      ...summary(pull),
      ...{ source: "agent", watching: pull.watched, stack: null },
    })),
    nextCursor: null,
  }))
  world.tool("pull_request_list", ({ state = "open" }) => ({
    pullRequests: all
      .filter((pull) => [pull.state, "all"].includes(text(state)))
      .map((pull) => ({
        ...summary(pull),
        ...{ reviewDecision: null, checksState: checksState(pull) },
      })),
    ...{ truncated: false, nextCursor: null },
  }))

  const watching = (wanted: boolean) => (pull: Live) => {
    const wasWatching = pull.watched
    pull.watched = wanted
    if (wanted) linked.add(pull)
    const state = wanted ? { checksState: checksState(pull) } : {}
    return { watching: wanted, wasWatching, ...state }
  }
  tool("watch_pull_request", watching(true))
  tool("unwatch_pull_request", watching(false))

  tool("pull_request_read", (pull, { include = [] }) => {
    const wants = (part: string) =>
      (include as readonly string[]).includes(part)
    return {
      ...summary(pull),
      headSha: pull.head,
      // Whether it conflicts, whatever the ruleset says.
      ...{ mergeability: "mergeable", behindBy: 0, autoMergeEnabled: false },
      checks: {
        passed: buckets(pull, "pass").length,
        pending: buckets(pull, "pending").length,
        ...{ skipped: 0, neutral: 0, failed: buckets(pull, "fail") },
      },
      unresolvedThreads: 0,
      ...(wants("body") && { body: pull.body }),
      ...(wants("checks") && {
        checkRuns: tally(pull, world.now).map(
          ({ name, bucket, url, required = true }) => ({
            name,
            status: { pass: "success", fail: "failure" }[bucket] ?? bucket,
            ...{ description: null, url, required },
          }),
        ),
      }),
      ...((wants("comments") || wants("threads")) && {
        conversation: {
          ...(wants("threads") && { reviewThreads: [] }),
          ...(wants("comments") && { comments: [] }),
          ...{ truncated: false, nextCursor: null },
        },
      }),
      ...(wants("diff") && {
        diff: { patch: diffOf(hub, pull), truncated: false, nextCursor: null },
      }),
    }
  })

  world.tool("pull_request_create", ({ head, title, body, draft }) => {
    const git = (...args: string[]) => world.git("checkout", ...args)
    const branch = text(head) || (git("branch", "--show-current") ?? "")
    if (["", "main"].includes(branch) || !world.receive(branch))
      return failure(`The branch "${branch}" could not be pushed`, "git_failed")
    hub.sync()
    const known = hub.on(branch)
    const pull =
      known ??
      hub.open({
        ...{ branch, title: text(title), body: text(body) },
        draft: draft === true,
      })
    if (!pull) throw new Error(`The remote has no ${branch}`)
    linked.add(pull)
    return { ...names(pull), headBranch: branch, created: !known }
  })
  tool("pull_request_merge", (pull, { method, expectedHeadSha, auto }) => {
    const refusal = hub.merge(
      pull,
      text(method, "squash"),
      text(expectedHeadSha),
      auto === true,
    )
    return refusal
      ? failure(`GitHub refused the merge: ${refusal}`, "merge_refused")
      : { state: pull.state }
  })
  tool("ci_logs", (pull, { check }) => ({
    checks: tally(pull, world.now)
      .filter(({ name, bucket }) =>
        check === undefined ? bucket === "fail" : name === check,
      )
      .map(({ name, url, bucket, log = "" }) => ({
        ...{ name, url, truncated: true },
        log: bucket === "pending" ? null : log,
        detail: bucket === "pending" ? "It has not finished." : null,
      })),
  }))
}
