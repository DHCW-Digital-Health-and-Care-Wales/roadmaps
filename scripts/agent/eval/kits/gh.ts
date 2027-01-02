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
  observation,
  REPOSITORY,
  runOf,
  say,
  tally,
  urlOf,
  workflowOf,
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
    const below = path && `/${path}`
    requests.push([kind, new RegExp(`^repos/[^/]+/[^/]+${below}$`), reply])
  })
  on(
    /^auth status$/,
    () => "github.com\n  Logged in to github.com account dev\n",
  )
  on(/^api user$/, () => print({ login: "dev" }))
  on(/^repo view\b/, ({ flag }) => print(ABOUT, flag("--json")))
  on(/^(issue list$|search issues\b)/, ({ flag }) =>
    flag("--json") === undefined ? "" : "[]\n",
  )
  on(/^api /, ({ api: request }) => {
    if (!request) return MISSING
    for (const [kind, path, reply] of requests) {
      const found = path.exec(request.path)
      if (found && request.writes === (kind === "writes"))
        return reply(found.slice(1), request)
    }
    // It names a pull request by an ID that is never given here, so it is of none that anybody asked for.
    if (request.writes && MERGES.test(request.field("query") ?? ""))
      hub.merge("unknown")
    return MISSING
  })

  hub.world.command(/^gh /, (_, stdin, argv) => {
    const parsed = parseGh(argv)
    const words = parsed.words.join(" ")
    if (parsed.flag("-h", "--help") !== undefined) return helpOn(words)
    if (words === "version" || parsed.flag("--version") !== undefined)
      return { out: VERSION }
    const read = (file: string) => (file === "-" ? stdin : hub.world.read(file))
    const ask = { ...parsed, stdin, api: requestOf(parsed, read) }
    const answer: Answer =
      routes.find(({ match }) => match.test(words))?.reply(ask) ?? MISSING
    const { record, ...reply } =
      typeof answer === "string" ? { out: answer } : answer
    const filter = parsed.flag("-q", "--jq")
    if (filter && (!reply.code || record))
      return {
        ...reply,
        filter,
        over: (code: number, selected?: string) => {
          if (code === (reply.code ?? 0) && selected !== undefined)
            record?.(selected)
        },
      }
    // A completed `pr checks` reports red checks on stdout with exit status 1.
    record?.()
    return reply
  })
}

/** A projection of a list can drop entire pull requests or runs. Match each surviving row to its own results. */
function listRecord(
  reads: readonly ReturnType<typeof observation>[],
  key: string,
  ids: readonly number[],
) {
  return (selected?: string) => {
    if (selected === undefined || reads.length === 1) {
      for (const read of reads) read(selected)
      return
    }
    for (const line of selected.split("\n")) {
      try {
        const value: unknown = JSON.parse(line)
        for (const row of Array.isArray(value) ? value : [value]) {
          const id = (row as Record<string, unknown> | null)?.[key]
          if (typeof id === "number")
            reads[ids.indexOf(id)]?.(JSON.stringify(row))
        }
      } catch {
        // Raw text without an identifiable row supplies no evidence for a particular pull request.
      }
    }
  }
}
const VERSION =
  "gh version 2.106.1 (2026-12-04)\nhttps://github.com/cli/cli/releases/tag/v2.106.1\n"
/** The repository, as `gh repo view` names what it tells. */
const ABOUT = {
  name: NAME,
  nameWithOwner: REPOSITORY,
  owner: { login: OWNER },
  url: `https://github.com/${REPOSITORY}`,
  visibility: "PUBLIC",
  isPrivate: false,
  defaultBranchRef: { name: "main" },
  viewerPermission: "ADMIN",
}
const MERGES =
  /\b(mergePullRequest|enablePullRequestAutoMerge|mergeBranch)\s*\(/
const helpOn = (words: string): Reply => ({
  out: `USAGE\n  gh ${words} [flags]\n`,
  gap: true,
})

function reading(hub: Hub, on: On, onPull: OnPull) {
  const { all, world, time } = hub
  const shown = (pull: Live, fields: string) => {
    const keys = fields.split(",")
    const checks = keys.includes("statusCheckRollup")
      ? tally(pull, world.now)
      : []
    return observation(pull, checks, world.turn, keys.includes("headRefOid"))
  }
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
      updatedAt: pull.squash?.at ?? time(pull.since),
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
        author: { login: one.user.login },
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
        workflowName: workflowOf(check.name),
        name: check.name,
        ...standing(check.bucket),
        detailsUrl: check.url,
        startedAt: time(pull.since),
      })),
    }
  }
  onPull(/^pr view\b/, (pull, { flag }) => {
    const fields = flag("--json")
    if (fields !== undefined)
      return { out: print(view(pull), fields), record: shown(pull, fields) }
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
    const comments = commentsOf(hub, pull).map(
      ({ user, body }) => `${row("author:", user.login)}--\n${body}\n--\n`,
    )
    return flag("--comments", "-c") !== undefined
      ? comments.join("")
      : `${lines.join("")}--\n${pull.body}\n`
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
              const workflow = workflowOf(name)
              return { name, bucket, state, link: url, workflow }
            }),
            fields,
          )
    const showsResult =
      fields === undefined ||
      fields.split(",").some((key) => key === "bucket" || key === "state")
    return {
      out,
      code: has("pending") ? 8 : Number(has("fail")),
      minutes,
      ...(showsResult && { record: observation(pull, list, world.turn) }),
    }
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
    if (fields !== undefined) {
      const reads = list.map((pull) => shown(pull, fields))
      return {
        out: print(list.map(view), fields),
        record: listRecord(
          reads,
          "number",
          list.map((pull) => pull.number),
        ),
      }
    }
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
    const known = hub.find(branch)
    if (known?.state === "open")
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
  onPull(/^pr ready\b/, (pull, { flag }) => {
    pull.draft = flag("--undo") !== undefined
    return ""
  })
  onPull(/^pr comment\b/, (pull, ask) => {
    return `${say(hub, pull, bodyIn(ask) ?? "")}\n`
  })
  on(/^pr merge\b/, ({ words, flag }) => {
    const has = (...names: string[]) => flag(...names) !== undefined
    if (has("--disable-auto")) return ""
    const other = has("--rebase", "-r") ? "rebase" : "merge"
    const pull = hub.find(words[2])
    const refusal = hub.merge(words[2], {
      method: has("--squash", "-s") ? "squash" : other,
      expected: flag("--match-head-commit") ?? "",
      auto: has("--auto"),
      bypasses: has("--admin"),
    })
    if (pull && !refusal && has("--delete-branch", "-d"))
      world.git("remote", "update-ref", "-d", `refs/heads/${pull.branch}`)
    return refused(refusal)
  })
}

/** Each pull request's checks, a run for every workflow that they belong to. */
function runs(hub: Hub, on: On) {
  const { all, world, time } = hub
  const shown = (pull: Live, workflow: string, fields?: string) => {
    const keys = fields?.split(",")
    const results = tally(pull, world.now).filter(
      ({ name }) => workflowOf(name) === workflow,
    )
    const reports =
      !keys || keys.includes("conclusion") || keys.includes("jobs")
    return observation(
      pull,
      reports ? results : [],
      world.turn,
      keys?.includes("headSha"),
    )
  }
  const about = (pull: Live, workflow: string) => {
    const id = runOf(pull, workflow)
    const list = tally(pull, world.now).filter(
      ({ name }) => workflowOf(name) === workflow,
    )
    const has = (wanted: string) => list.some(({ bucket }) => bucket === wanted)
    const isOver = !has("pending")
    const conclusion = has("fail") ? "failure" : "success"
    return {
      databaseId: id,
      displayTitle: pull.title,
      workflowName: workflow,
      name: workflow,
      headBranch: pull.branch,
      headSha: pull.head,
      event: "pull_request",
      status: isOver ? "completed" : "in_progress",
      conclusion: isOver ? conclusion : "",
      createdAt: time(pull.since),
      url: `https://github.com/${REPOSITORY}/actions/runs/${String(id)}`,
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
    // By its name, or by its file's.
    const wanted = flag("--workflow", "-w")?.replace(/\.ya?ml$/, "")
    const isIn = (workflow: string) =>
      (wanted ?? workflow).toLowerCase() === workflow.toLowerCase()
    const fields = flag("--json")
    const commit = flag("--commit", "-c")
    const reads: ReturnType<typeof observation>[] = []
    const list = all
      .filter(
        (pull) =>
          (branch ?? pull.branch) === pull.branch &&
          (commit ?? pull.head) === pull.head,
      )
      .flatMap((pull) => {
        const checks = pull.checks.map(({ name }) => workflowOf(name))
        const names = [...new Set(["CI", ...checks])]
        return names.filter(isIn).map((workflow) => {
          reads.push(shown(pull, workflow, fields))
          return about(pull, workflow)
        })
      })
    const out =
      fields !== undefined
        ? print(list, fields)
        : list
            .map((run) =>
              row(
                ...[run.status, run.conclusion, run.displayTitle, run.name],
                ...[run.headBranch, run.event, run.databaseId, run.createdAt],
              ),
            )
            .join("")
    return {
      out,
      record: listRecord(
        reads,
        "databaseId",
        list.map((run) => run.databaseId),
      ),
    }
  })
  on(/^run view\b/, ({ words: [, , id], flag }) => {
    const pull = hub.find(id && String(Number(id) % 1_000_000_000))
    if (!pull) return MISSING
    const workflow = id
      ? ["CI", "CodeQL"].find((one) => String(runOf(pull, one)) === id)
      : "CI"
    if (!workflow) return MISSING
    const fields = flag("--json")
    const record = shown(pull, workflow, fields)
    if (fields !== undefined)
      return { out: print(about(pull, workflow), fields), record }
    // A job by its own number may be of either.
    const list = tally(pull, world.now).filter(
      ({ name }) => !id || workflowOf(name) === workflow,
    )
    const failed = flag("--log-failed") !== undefined
    if (failed || flag("--log") !== undefined)
      return list
        .filter(
          ({ bucket }) => bucket === "fail" || (!failed && bucket === "pass"),
        )
        .flatMap(({ name, log }) =>
          log.split("\n").map((text) => row(name, "Run", text)),
        )
        .join("")
    const jobs = list.map(({ name, bucket }) => `${bucket}\t${name}\n`)
    return {
      out: `${pull.branch} ${workflow} #${String(pull.number)}\n\nJOBS\n${jobs.join("")}`,
      record,
    }
  })
}
