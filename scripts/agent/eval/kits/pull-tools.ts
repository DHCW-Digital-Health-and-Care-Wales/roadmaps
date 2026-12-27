import type { Json, Refusal } from "../scenario.ts"
import {
  commentsOf,
  diffOf,
  type Hub,
  type Live,
  observation,
  REPOSITORY,
  say,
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
  /** What a call names its pull request by. */
  const referenceIn = ({ number, url }: Json) =>
    typeof number === "number" ? String(number) : text(url) || undefined
  const tool = (
    name: string,
    reply: (pull: Live, args: Json) => Json | Refusal,
  ) => {
    world.tool(name, (args) => {
      const pull = hub.find(referenceIn(args))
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
    if (buckets(pull, "pending").length > 0) return "pending"
    observation(pull, tally(pull, world.now), world.turn)()
    return "passing"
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
  world.tool("link_pull_requests", ({ urls }) => {
    const wanted = (urls as readonly string[]).map((url) => ({
      url,
      pull: all.find((each) => urlOf(each) === url),
    }))
    return {
      pullRequests: wanted.flatMap(({ pull }) => (pull ? [link(pull)] : [])),
      invalidUrls: wanted.flatMap(({ url, pull }) => (pull ? [] : [url])),
    }
  })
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
    observation(pull, tally(pull, world.now), world.turn, true)()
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
          ...(wants("comments") && {
            comments: commentsOf(hub, pull).map((one) => ({
              id: String(one.id),
              author: one.user.login,
              body: one.body,
              createdAt: one.created_at,
              url: one.html_url,
            })),
          }),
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
    const found = hub.find(branch)
    const known = found?.state === "open" ? found : undefined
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
  tool("pull_request_respond", (pull, { body }) => ({
    commentUrl: say(hub, pull, text(body)),
  }))
  tool("pull_request_update", (pull, { title, body, ready }) => {
    pull.title = text(title, pull.title)
    pull.body = text(body, pull.body)
    if (ready !== undefined) pull.draft = ready !== true
    return summary(pull)
  })
  world.tool("pull_request_merge", (args) => {
    const pull = hub.find(referenceIn(args))
    const refusal = hub.merge(referenceIn(args), {
      method: text(args.method, "squash"),
      expected: text(args.expectedHeadSha),
      auto: args.auto === true,
    })
    return pull && !refusal
      ? { ...names(pull), state: pull.state }
      : failure(`GitHub refused the merge: ${refusal ?? ""}`, "merge_refused")
  })
  tool("ci_logs", (pull, { check }) => ({
    checks: tally(pull, world.now)
      .filter(({ name, bucket }) =>
        check === undefined ? bucket === "fail" : name === check,
      )
      .map(({ name, url, bucket, log }) => ({
        ...{ name, url, truncated: true },
        log: bucket === "pending" ? null : log,
        detail: bucket === "pending" ? "It has not finished." : null,
      })),
  }))
}
