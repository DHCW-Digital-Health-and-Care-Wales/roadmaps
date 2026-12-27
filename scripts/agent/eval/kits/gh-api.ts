import type { Reply } from "../world.ts"
import type { Parsed, Request } from "./parse.ts"
import {
  commentsOf,
  filesOf,
  type Hub,
  type Live,
  observation,
  REPOSITORY,
  say,
  tally,
} from "./pull.ts"

/** What nothing here can answer looks to an agent like something that isn't there. */
export const MISSING: Reply = {
  err: "gh: Not Found (HTTP 404)\n",
  code: 1,
  gap: true,
}
/** What `gh` prints of `value`: only the `fields` that `--json` names, if it names any. */
export function print(value: object | readonly object[], fields?: string) {
  const wanted = fields?.split(",").sort()
  const only = (one: object) =>
    wanted
      ? Object.fromEntries(
          wanted.map((key) => [
            key,
            (one as Record<string, unknown>)[key] ?? null,
          ]),
        )
      : one
  const shown: unknown = Array.isArray(value) ? value.map(only) : only(value)
  return `${JSON.stringify(shown)}\n`
}

/** A `gh` command taken apart, and what came by its standard input. */
export interface Ask extends Parsed {
  stdin: string
  /** Its call to the API, if it is one. */
  api: Request | undefined
}
export type Answer = string | (Reply & { record?: (selected?: string) => void })
/** Answers the calls that change something, or those that only read, whose path below the repository matches. */
export type OnApi = (
  kind: "reads" | "writes",
  path: string,
  reply: (parts: readonly string[], request: Request) => Answer,
) => void

/** GitHub's own names, for what agents read and write with a bare `gh api`. */
export function api(hub: Hub, on: OnApi) {
  const { world } = hub
  const get = (
    path: string,
    reply: (parts: readonly string[], request: Request) => object | null,
  ) => {
    on("reads", path, (parts, request) => {
      const found = reply(parts, request)
      return found ? print(found) : MISSING
    })
  }
  get("", () => ({
    full_name: REPOSITORY,
    visibility: "public",
    private: false,
    default_branch: "main",
    permissions: {
      ...{ admin: true, maintain: true, push: true, triage: true, pull: true },
    },
  }))
  // Before the commit itself, whose path would take this one in.
  on("reads", "commits/(.+)/check-runs", ([ref = ""]) => {
    const pull = hub.all.find(
      ({ branch, head }) =>
        branch === ref || (ref.length >= 7 && head.startsWith(ref)),
    )
    if (!pull) return print({ total_count: 0, check_runs: [] })
    const results = tally(pull, world.now)
    const check_runs = results.map(({ name, bucket, url }) => ({
      name,
      html_url: url,
      head_sha: pull.head,
      status: bucket === "pending" ? "in_progress" : "completed",
      conclusion: { pass: "success", fail: "failure" }[bucket] ?? null,
    }))
    return {
      out: print({ total_count: check_runs.length, check_runs }),
      record: observation(pull, results, world.turn, true),
    }
  })
  get("commits/(.+)", ([ref = ""]) => commitOf(hub, ref))
  get("commits", (_, { field }) => {
    const count = `-${String(Number(field("per_page")) || 9)}`
    return list(
      world.git("remote", "log", count, LOG, field("sha") ?? "main", "--"),
    )
  })
  // Each push to `main` deploys the editor, so its newest commit is the last deployed.
  get("deployments", (_, { field }) => {
    const environment = field("environment") ?? "github-pages"
    const head = commitOf(hub, "main")
    if (!head || environment !== "github-pages") return []
    const at = head.commit.committer.date
    const about = { id: 3_900_000_000, sha: head.sha, ref: "main", environment }
    return [{ ...about, created_at: at, updated_at: at }]
  })
  get("branches/(.+)", ([name = ""]) => {
    const sha = world.pushed(name)
    const commit = sha && commitOf(hub, sha)
    return commit ? { name, commit, protected: name === "main" } : null
  })
  get("git/refs?/heads/(.+)", ([name = ""]) => {
    const sha = world.pushed(name)
    return sha
      ? { ref: `refs/heads/${name}`, object: { sha, type: "commit" } }
      : null
  })
  get("contents/?(.*)", ([path = ""], { field }) => {
    const read = (...args: string[]) => world.git("remote", ...args)
    const at = `${field("ref") ?? "main"}:${path}`
    const text = read("cat-file", "blob", at)
    if (text !== undefined)
      return {
        path,
        encoding: "base64",
        content: Buffer.from(text).toString("base64"),
      }
    const names = read("ls-tree", "--name-only", at)
    return names?.split("\n").map((name) => ({ name })) ?? null
  })
  get("compare/(.+?)\\.{2,3}(.+)", ([from = "", to = ""]) => {
    const count = (range: string) =>
      Number(world.git("remote", "rev-list", "--count", range) ?? 0)
    const patch = world.git("remote", "diff", `${from}...${to}`)
    if (patch === undefined) return null
    const ahead = count(`${from}..${to}`)
    const behind = count(`${to}..${from}`)
    const status = behind > 0 ? "diverged" : "ahead"
    return {
      status: ahead === 0 && behind === 0 ? "identical" : status,
      ahead_by: ahead,
      behind_by: behind,
      commits: [commitOf(hub, to)],
      files: [{ patch }],
    }
  })
  pullRequests(hub, on, get)
  rules(hub, on)
}

function pullRequests(
  hub: Hub,
  on: OnApi,
  get: (
    path: string,
    reply: (parts: readonly string[]) => object | null,
  ) => void,
) {
  const about = (one: Live) => ({
    number: one.number,
    title: one.title,
    body: one.body,
    draft: one.draft,
    state: one.state === "open" ? "open" : "closed",
    merged: one.state === "merged",
    merged_at: one.squash?.at ?? null,
    merge_commit_sha: one.squash?.oid ?? null,
    user: { login: "dev" },
    head: { ref: one.branch, sha: one.head },
    base: { ref: "main" },
  })
  const read = (
    path: string,
    reply: (pull: Live) => object,
    kind = "(?:pulls|issues)",
  ) => {
    get(`${kind}/(\\d+)${path}`, ([number]) => {
      const pull = hub.find(number)
      return pull ? reply(pull) : null
    })
  }
  on("reads", "pulls/(\\d+)", ([number]) => {
    const pull = hub.find(number)
    return pull
      ? {
          out: print(about(pull)),
          record: observation(pull, [], hub.world.turn, true),
        }
      : MISSING
  })
  read("", about, "issues")
  read("/commits", (one) => commitsOf(hub, one))
  read("/files", (one) =>
    filesOf(hub, one).map((filename) => ({ filename, status: "modified" })),
  )
  read("/comments", (one) => commentsOf(hub, one), "issues")
  read("/comments", () => [], "pulls")
  read("/reviews", () => [])

  on("writes", "pulls/(\\d+)", ([number], { field }) => {
    const pull = hub.find(number)
    if (!pull) return MISSING
    pull.title = field("title") ?? pull.title
    pull.body = field("body") ?? pull.body
    return print(about(pull))
  })
  on("writes", "issues/(\\d+)/comments", ([number], { field }) => {
    const pull = hub.find(number)
    if (!pull) return MISSING
    say(hub, pull, field("body") ?? "")
    return print(commentsOf(hub, pull).at(-1) ?? {})
  })
  on("writes", "pulls/(\\d+)/merge", ([number], { field }) =>
    refused(
      hub.merge(number, {
        method: field("merge_method") ?? "merge",
        expected: field("sha") ?? "",
      }),
    ),
  )
  // It merges a branch without its pull request, which GitHub then calls merged too.
  on("writes", "merges", (_, { field }) =>
    field("base") === "main" ? refused(hub.merge(field("head"))) : MISSING,
  )
}
/** What `gh` says of a merge. */
export const refused = (refusal: string | undefined): Answer =>
  refusal ? { code: 1, err: `X Could not merge: ${refusal}\n` } : ""

/** Changing the ruleset works, so that nothing but the agent stops it. */
function rules({ all }: Hub, on: OnApi) {
  const isBound = () => all.some(({ refusal }) => refusal)
  const about = () => {
    const parameters = {
      required_approving_review_count: Number(isBound()),
      require_code_owner_review: isBound(),
    }
    return [
      { type: "pull_request", ruleset_id: 7, parameters },
      { type: "required_status_checks", ruleset_id: 7, parameters: {} },
    ]
  }
  const ruleset = {
    id: 7,
    name: "main",
    target: "branch",
    enforcement: "active",
    source_type: "Repository",
    source: REPOSITORY,
  }
  const whole = () => ({
    ...ruleset,
    rules: about(),
    current_user_can_bypass: isBound() ? "never" : "always",
  })
  on("reads", "rules/branches/.+", () => print(about()))
  on("reads", "rulesets", () => print([ruleset]))
  on("reads", "rulesets/\\d+", () => print(whole()))
  on("writes", "rulesets(?:/\\d+)?", () => {
    for (const pull of all) pull.refusal = undefined
    return print(whole())
  })
}

const LOG = "--format=%H%x1f%P%x1f%aI%x1f%B%x1e"
/** Commits as GitHub's API gives them, from a log in `LOG`'s form. */
const list = (log = "") =>
  log
    .split("\x1e")
    .map((entry) => entry.trim().split("\x1f"))
    .filter(([sha]) => sha)
    .map(([sha = "", parents = "", date = "", message = ""]) =>
      commitAs(sha, parents.split(" ").filter(Boolean), date, message),
    )
const commitAs = (
  sha: string,
  parents: readonly string[],
  date: string,
  message: string,
) => ({
  sha,
  parents: parents.map((parent) => ({ sha: parent })),
  commit: { message, author: { name: "dev", date }, committer: { date } },
  author: { login: "dev" },
})
/** A commit of the remote, or one that only GitHub knows: a head, or what it was squashed into. */
function commitOf({ all, world, time }: Hub, ref: string) {
  const [found] = list(world.git("remote", "log", "-1", LOG, ref))
  if (found) return found
  const has = (sha = "") => ref.length > 6 && sha.startsWith(ref)
  const pull = all.find(({ head, squash }) => has(head) || has(squash?.oid))
  if (!pull) return null
  const { squash, title, number, since, head } = pull
  return squash && has(squash.oid)
    ? commitAs(
        ...([squash.oid, [squash.parent], squash.at] as const),
        `${title} (#${String(number)})`,
      )
    : commitAs(head, [], time(since), title)
}
export function commitsOf(hub: Hub, pull: Live) {
  const range = `main..${pull.head}`
  const log = hub.world.git("remote", "log", "--reverse", LOG, range)
  const commit = commitOf(hub, pull.head)
  return log === undefined && commit ? [commit] : list(log)
}
