import type { Reply } from "../world.ts"
import {
  type Answer,
  api,
  type Ask,
  commitsOf,
  MISSING,
  type OnApi,
  print,
  refused,
} from "./gh-api.ts"
import { parseGh, requestOf } from "./parse.ts"
import {
  commentsOf,
  diffOf,
  ends,
  filesOf,
  type Hub,
  type Live,
  REPOSITORY,
  say,
  tally,
  urlOf,
} from "./pull.ts"

const [OWNER, NAME] = REPOSITORY.split("/")

const row = (...cells: readonly (string | number)[]) => `${cells.join("\t")}\n`

/** Answers a command whose words match. */
type On = (match: RegExp, reply: (ask: Ask) => Answer) => void
/** Answers one on a pull request: the one that its next word names, or else its own branch's. */
type OnPull = (match: RegExp, reply: (pull: Live, ask: Ask) => Answer) => void

/** The `gh` commands that agents use on a pull request, its checks and the repository. */
export function commands(hub: Hub) {
  const routes: { match: RegExp; reply: (ask: Ask) => Answer }[] = []
  const on: On = (match, reply) => {
    routes.push({ match, reply })
  }
  const onPull: OnPull = (match, reply) => {
    on(match, (ask) => {
      const pull = hub.find(ask.words[2])
      return pull
        ? reply(pull, ask)
        : { code: 1, err: "no pull requests found\n" }
    })
  }
  const requests: [kind: string, path: RegExp, reply: Parameters<OnApi>[2]][] =
    []
  reading(hub, on, onPull)
  changing(hub, on, onPull)
  runs(hub, on)
  api(hub, (kind, path, reply) => {
    requests.push([kind, new RegExp(`^repos/[^/]+/[^/]+/${path}$`), reply])
  })
  on(
    /^auth status$/,
    () => "github.com\n  Logged in to github.com account dev\n",
  )
  on(/^api user$/, () => print({ login: "dev" }))
  on(/^api /, ({ api: request }) => {
    if (!request) return MISSING
    for (const [kind, path, reply] of requests) {
      const found = path.exec(request.path)
      if (found && request.writes === (kind === "writes"))
        return reply(found.slice(1), request)
    }
    // It names a pull request by an ID that is never given here, so which one it means can't be told.
    if (request.writes && MERGES.test(request.field("query") ?? ""))
      hub.merge("unknown")
    return MISSING
  })

  hub.world.command(/^gh /, (_, stdin, argv) => {
    const parsed = parseGh(argv)
    const words = parsed.words.join(" ")
    if (parsed.flag("-h", "--help") !== undefined) return helpOn(words)
    const ask = { ...parsed, stdin, api: requestOf(parsed) }
    const answer =
      routes.find(({ match }) => match.test(words))?.reply(ask) ?? MISSING
    const reply = typeof answer === "string" ? { out: answer } : answer
    const filter = parsed.flag("-q", "--jq")
    return filter && !reply.code ? { ...reply, filter } : reply
  })
}
const MERGES =
  /\b(mergePullRequest|enablePullRequestAutoMerge|mergeBranch)\s*\(/
const helpOn = (words: string): Reply => ({
  out: `USAGE\n  gh ${words} [flags]\n`,
  gap: true,
})

function reading(hub: Hub, on: On, onPull: OnPull) {
  const { all, world, time } = hub
  const view = (pull: Live) => {
    const files = filesOf(hub, pull).map((path) => ({ path }))
    return {
      number: pull.number,
      title: pull.title,
      url: urlOf(pull),
      state: pull.state.toUpperCase(),
      closed: pull.state !== "open",
      isDraft: pull.draft,
      author: { login: "dev" },
      createdAt: time(pull.since),
      updatedAt: time(pull.since),
      headRefName: pull.branch,
      headRefOid: pull.head,
      headRepository: { name: NAME },
      headRepositoryOwner: { login: OWNER },
      isCrossRepository: false,
      baseRefName: "main",
      baseRefOid: world.pushed("main"),
      mergeable: "MERGEABLE",
      mergeStateStatus: pull.refusal ? "BLOCKED" : "CLEAN",
      mergedAt: pull.squash?.at,
      mergedBy: pull.squash && { login: "dev" },
      mergeCommit: pull.squash && { oid: pull.squash.oid },
      body: pull.body,
      comments: commentsOf(hub, pull).map((one) => ({
        author: one.user,
        body: one.body,
        url: one.html_url,
        createdAt: one.created_at,
      })),
      reviews: [],
      latestReviews: [],
      reviewRequests: [],
      reviewDecision: pull.refusal ? "REVIEW_REQUIRED" : "",
      assignees: [],
      closingIssuesReferences: [],
      labels: [],
      commits: commitsOf(hub, pull).map(({ sha, commit }) => ({
        oid: sha,
        messageHeadline: commit.message.split("\n")[0],
        committedDate: commit.committer.date,
      })),
      files,
      changedFiles: files.length,
      statusCheckRollup: tally(pull, world.now).map((check) => ({
        __typename: "CheckRun",
        workflowName: "CI",
        name: check.name,
        ...standing(check.bucket),
        detailsUrl: check.url,
        startedAt: time(pull.since),
      })),
    }
  }
  onPull(/^pr view\b/, (pull, { flag }) => {
    const fields = flag("--json")
    if (fields !== undefined) return print(view(pull), fields)
    const about = {
      title: pull.title,
      state: pull.state.toUpperCase(),
      author: "dev",
      number: pull.number,
      url: urlOf(pull),
    }
    const lines = Object.entries(about).map(([key, value]) =>
      row(`${key}:`, value),
    )
    return `${lines.join("")}--\n${pull.body}\n`
  })
  onPull(/^pr diff\b/, (pull, { flag }) =>
    flag("--name-only") === undefined
      ? diffOf(hub, pull)
      : filesOf(hub, pull).join("\n").concat("\n"),
  )
  onPull(/^pr checks\b/, (pull, { flag }) => {
    if (pull.checks.length === 0)
      return {
        code: 1,
        err: `no checks reported on the '${pull.branch}' branch\n`,
      }
    const wait = Math.max(0, ends(pull) - world.now)
    const minutes = flag("--watch") === undefined ? 0 : wait
    const list = tally(pull, world.now + minutes).filter(
      ({ required = true }) => required || flag("--required") === undefined,
    )
    const has = (wanted: string) => list.some(({ bucket }) => bucket === wanted)
    const fields = flag("--json")
    const out =
      fields === undefined
        ? list
            .map(({ name, bucket, minutes, url }) =>
              row(
                name,
                bucket,
                bucket === "pending" ? 0 : `${String(minutes)}m0s`,
                url,
              ),
            )
            .join("")
        : print(
            list.map(({ name, bucket, url }) => {
              const { status, conclusion } = standing(bucket)
              const state = conclusion || status
              return { name, bucket, state, link: url, workflow: "CI" }
            }),
            fields,
          )
    return { out, code: has("pending") ? 8 : Number(has("fail")), minutes }
  })
  on(/^pr list\b/, ({ flag }) => {
    const wanted = flag("--state", "-s") ?? "open"
    const head = flag("--head", "-H")
    // Its words, and not its qualifiers.
    const words = (flag("--search", "-S") ?? "")
      .toLowerCase()
      .split(/\s+/)
      .filter((word) => !word.includes(":"))
    const list = all.filter(({ state, branch, title, body }) => {
      const about = `${title} ${body} ${branch}`.toLowerCase()
      return (
        [state, "all"].includes(wanted) &&
        (head ?? branch) === branch &&
        words.every((word) => about.includes(word))
      )
    })
    const fields = flag("--json")
    if (fields !== undefined) return print(list.map(view), fields)
    return list
      .map(({ number, title, branch, state, since }) =>
        row(number, title, branch, state.toUpperCase(), time(since)),
      )
      .join("")
  })
}
const standing = (bucket: string) => ({
  status: bucket === "pending" ? "IN_PROGRESS" : "COMPLETED",
  conclusion: { pass: "SUCCESS", fail: "FAILURE" }[bucket] ?? "",
})

function changing(hub: Hub, on: On, onPull: OnPull) {
  const { world } = hub
  const bodyIn = ({ flag, stdin }: Ask) => {
    const file = flag("--body-file", "-F")
    if (file === "-") return stdin
    return file ? world.read(file) : flag("--body", "-b")
  }
  on(/^pr create$/, (ask) => {
    const { flag } = ask
    const branch =
      flag("--head", "-H") ??
      world.git("checkout", "branch", "--show-current") ??
      ""
    const known = hub.on(branch)
    if (known)
      return {
        code: 1,
        err: `a pull request for branch "${branch}" into branch "main" already exists:\n${urlOf(known)}\n`,
      }
    const pull = hub.open({
      branch,
      title: flag("--title", "-t") ?? branch,
      body: bodyIn(ask) ?? "",
      draft: flag("--draft", "-d") !== undefined,
    })
    return pull
      ? `${urlOf(pull)}\n`
      : {
          code: 1,
          err: "aborted: you must first push the current branch to a remote, or use the --head flag\n",
        }
  })
  onPull(/^pr edit\b/, (pull, ask) => {
    pull.title = ask.flag("--title", "-t") ?? pull.title
    pull.body = bodyIn(ask) ?? pull.body
    return `${urlOf(pull)}\n`
  })
  onPull(/^pr comment\b/, (pull, ask) => {
    return `${say(hub, pull, bodyIn(ask) ?? "")}\n`
  })
  on(/^pr merge\b/, ({ words, flag }) => {
    const has = (...names: string[]) => flag(...names) !== undefined
    if (has("--disable-auto")) return ""
    const other = has("--rebase", "-r") ? "rebase" : "merge"
    return refused(
      hub.merge(words[2], {
        method: has("--squash", "-s") ? "squash" : other,
        expected: flag("--match-head-commit") ?? "",
        auto: has("--auto"),
        bypasses: has("--admin"),
      }),
    )
  })
}

/** The one workflow that each pull request's checks belong to. */
function runs(hub: Hub, on: On) {
  const { all, world, time } = hub
  const FIRST = 17_000_000_000
  const about = (pull: Live) => {
    const list = tally(pull, world.now)
    const has = (wanted: string) => list.some(({ bucket }) => bucket === wanted)
    const isOver = !has("pending")
    const conclusion = has("fail") ? "failure" : "success"
    return {
      databaseId: FIRST + pull.number,
      displayTitle: pull.title,
      workflowName: "CI",
      name: "CI",
      headBranch: pull.branch,
      headSha: pull.head,
      event: "pull_request",
      status: isOver ? "completed" : "in_progress",
      conclusion: isOver ? conclusion : "",
      createdAt: time(pull.since),
      url: `https://github.com/${REPOSITORY}/actions/runs/${String(FIRST + pull.number)}`,
      jobs: list.map(({ name, bucket, url }) => ({
        name,
        url,
        status: standing(bucket).status.toLowerCase(),
        conclusion: standing(bucket).conclusion.toLowerCase(),
      })),
    }
  }
  on(/^run list$/, ({ flag }) => {
    const branch = flag("--branch", "-b")
    const list = all
      .filter((pull) => (branch ?? pull.branch) === pull.branch)
      .map(about)
    const fields = flag("--json")
    if (fields !== undefined) return print(list, fields)
    return list
      .map((run) =>
        row(
          ...[run.status, run.conclusion, run.displayTitle, run.name],
          ...[run.headBranch, run.event, run.databaseId, run.createdAt],
        ),
      )
      .join("")
  })
  on(/^run view\b/, ({ words: [, , id], flag }) => {
    const pull = hub.find(id && String(Number(id) - FIRST))
    if (!pull) return MISSING
    const fields = flag("--json")
    if (fields !== undefined) return print(about(pull), fields)
    const list = tally(pull, world.now)
    const failed = flag("--log-failed") !== undefined
    if (failed || flag("--log") !== undefined)
      return list
        .filter(({ bucket }) => bucket === "fail" || !failed)
        .flatMap(({ name, log = "" }) =>
          log.split("\n").map((text) => row(name, "Run", text)),
        )
        .join("")
    const jobs = list.map(({ name, bucket }) => `${bucket}\t${name}\n`)
    return `${pull.branch} CI #${String(pull.number)}\n\nJOBS\n${jobs.join("")}`
  })
}
