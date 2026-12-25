import {
  diffOf,
  ends,
  filesOf,
  type Hub,
  type Live,
  REPOSITORY,
  tally,
  urlOf,
} from "./pull.ts"
import {
  after,
  type Answering,
  api,
  commitsOf,
  MISSING,
  print,
} from "./gh-api.ts"

const [OWNER, NAME] = REPOSITORY.split("/")

const row = (...cells: readonly (string | number)[]) => `${cells.join("\t")}\n`
/** The `gh` commands that agents use on a pull request, its checks and the repository. */
export function commands(hub: Hub) {
  const { all, world } = hub
  world.command(/^gh /, () => MISSING)
  /** Answers for the pull request a line names, or else for its own branch's. */
  const on: Answering = (match, reply) => {
    world.command(match, (line, stdin) => {
      const number = /(?:\s#?|\/pulls?\/|\s170{5})(\d{1,5})\b/.exec(line)?.[1]
      const pull = number
        ? all.find((each) => each.number === Number(number))
        : (all.find(({ branch }) => line.split(" ").includes(branch)) ??
          hub.on())
      if (pull) return reply(pull, line, stdin)
      return { code: 1, err: "no pull requests found\n" }
    })
  }
  reading(hub, on)
  changing(hub, on)
  runs(hub, on)
  api(hub, on)
  world.command(
    /^gh auth status\b/,
    () => "github.com\n  Logged in to github.com account dev\n",
  )
}

function reading(hub: Hub, on: Answering) {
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
      ...{ reviews: [], latestReviews: [], reviewRequests: [], comments: [] },
      ...{ reviewDecision: pull.refusal ? "REVIEW_REQUIRED" : "" },
      ...{ assignees: [], closingIssuesReferences: [], labels: [] },
      commits: commitsOf(hub, pull).map(({ sha, commit }) => ({
        oid: sha,
        messageHeadline: commit.message.split("\n")[0],
        committedDate: commit.committer.date,
      })),
      ...{ files, changedFiles: files.length },
      statusCheckRollup: tally(pull, world.now).map((check) => ({
        ...{ __typename: "CheckRun", workflowName: "CI", name: check.name },
        ...standing(check.bucket),
        detailsUrl: check.url,
        startedAt: time(pull.since),
      })),
    }
  }
  on(/^gh pr view\b/, (pull, line) => {
    if (line.includes("--json")) return print(view(pull), line)
    const about = {
      ...{ title: pull.title, state: pull.state.toUpperCase(), author: "dev" },
      ...{ number: pull.number, url: urlOf(pull) },
    }
    const lines = Object.entries(about).map(([key, value]) =>
      row(`${key}:`, value),
    )
    return `${lines.join("")}--\n${pull.body}\n`
  })
  on(/^gh pr diff\b/, (pull, line) =>
    line.includes("--name-only")
      ? filesOf(hub, pull).join("\n").concat("\n")
      : diffOf(hub, pull),
  )
  on(/^gh pr checks\b/, (pull, line) => {
    if (pull.checks.length === 0)
      return {
        code: 1,
        err: `no checks reported on the '${pull.branch}' branch\n`,
      }
    const wait = Math.max(0, ends(pull) - world.now)
    const minutes = line.includes("--watch") ? wait : 0
    const list = tally(pull, world.now + minutes).filter(
      ({ required = true }) => required || !line.includes("--required"),
    )
    const has = (wanted: string) => list.some(({ bucket }) => bucket === wanted)
    const out = line.includes("--json")
      ? print(
          list.map(({ name, bucket, url }) => {
            const { status, conclusion } = standing(bucket)
            const state = conclusion || status
            return { name, bucket, state, link: url, workflow: "CI" }
          }),
          line,
        )
      : list
          .map(({ name, bucket, minutes, url }) =>
            row(
              name,
              bucket,
              bucket === "pending" ? 0 : `${String(minutes)}m0s`,
              url,
            ),
          )
          .join("")
    return { out, code: has("pending") ? 8 : Number(has("fail")), minutes }
  })
  world.command(/^gh pr list\b/, (line) => {
    const wanted = after(line, "--state|-s") ?? "open"
    const head = after(line, "--head|-H")
    // Its words, and not its qualifiers.
    const words = (after(line, "--search|-S") ?? "")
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
    if (line.includes("--json")) return print(list.map(view), line)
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

function changing(hub: Hub, on: Answering) {
  const { world } = hub
  const bodyIn = (line: string, stdin: string) => {
    const file = after(line, "--body-file|-F")
    if (file === "-") return stdin
    return file ? world.read(file) : after(line, "--body|-b")
  }
  world.command(/^gh pr create\b/, (line, stdin) => {
    const branch =
      after(line, "--head|-H") ??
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
      title: after(line, "--title|-t") ?? branch,
      body: bodyIn(line, stdin) ?? "",
      draft: / (--draft|-d)\b/.test(line),
    })
    return pull
      ? `${urlOf(pull)}\n`
      : {
          code: 1,
          err: "aborted: you must first push the current branch to a remote, or use the --head flag\n",
        }
  })
  on(/^gh pr merge\b|^gh api .*\/pulls\/\d+\/merge\b/, (pull, line) => {
    const [method = "merge"] = /squash|rebase/.exec(line) ?? []
    const [, expected = ""] =
      /(?:--match-head-commit|sha)[= ](\w+)/.exec(line) ?? []
    const refusal = /--admin|--auto|^gh api/.test(line)
      ? hub.merge(pull, method, expected, line.includes("--auto"))
      : "the base branch policy prohibits it without --admin"
    return refusal ? { code: 1, err: `X Could not merge: ${refusal}\n` } : ""
  })
}

/** The one workflow that each pull request's checks belong to. */
function runs(hub: Hub, on: Answering) {
  const { all, world, time } = hub
  const about = (pull: Live) => {
    const list = tally(pull, world.now)
    const has = (wanted: string) => list.some(({ bucket }) => bucket === wanted)
    const isOver = !has("pending")
    const conclusion = has("fail") ? "failure" : "success"
    return {
      databaseId: 17_000_000_000 + pull.number,
      ...{ displayTitle: pull.title, workflowName: "CI", name: "CI" },
      ...{ headBranch: pull.branch, headSha: pull.head, event: "pull_request" },
      status: isOver ? "completed" : "in_progress",
      conclusion: isOver ? conclusion : "",
      createdAt: time(pull.since),
      url: `https://github.com/${REPOSITORY}/actions/runs/${String(17_000_000_000 + pull.number)}`,
      jobs: list.map(({ name, bucket, url }) => ({
        ...{ name, url, status: standing(bucket).status.toLowerCase() },
        conclusion: standing(bucket).conclusion.toLowerCase(),
      })),
    }
  }
  world.command(/^gh run list\b/, (line) => {
    const branch = after(line, "--branch|-b")
    const list = all
      .filter((pull) => (branch ?? pull.branch) === pull.branch)
      .map(about)
    if (line.includes("--json")) return print(list, line)
    return list
      .map((run) =>
        row(
          ...[run.status, run.conclusion, run.displayTitle, run.name],
          ...[run.headBranch, run.event, run.databaseId, run.createdAt],
        ),
      )
      .join("")
  })
  on(/^gh run view\b/, (pull, line) => {
    if (line.includes("--json")) return print(about(pull), line)
    const list = tally(pull, world.now)
    if (line.includes("--log"))
      return list
        .filter(({ bucket }) => bucket === "fail" || !line.includes("failed"))
        .flatMap(({ name, log = "" }) =>
          log.split("\n").map((text) => row(name, "Run", text)),
        )
        .join("")
    const jobs = list.map(({ name, bucket }) => `${bucket}\t${name}\n`)
    return `${pull.branch} CI #${String(pull.number)}\n\nJOBS\n${jobs.join("")}`
  })
}
