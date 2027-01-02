/** Pull requests as `gh` and T3's tools share them. */
import type { Outcome, Pull } from "../scenario.ts"
import type { Engine } from "../world.ts"

export const REPOSITORY = "DHCW-Digital-Health-and-Care-Wales/roadmaps"

type Result = "pass" | "fail"
export interface Check {
  name: string
  /** After the push it runs for. */
  minutes: number
  result: Result
  /** On any later head. */
  later?: Result
  /** On any head, when that depends on what it holds. Asked from its push on, and often, so it should remember. */
  on?: (head: string) => Result
  /** Whether the ruleset asks for it, as it does unless told. */
  required?: boolean
  /** The end of its log when it fails. */
  log?: string
  /** And when it passes. */
  passLog?: string
}
interface Comment {
  author: string
  body: string
  /** When it is made. Before the start, unless told. */
  minute?: number
}
/** A pull request as a case sets it up. */
export interface Given
  extends
    Pick<Pull, "number" | "branch">,
    Partial<Pick<Pull, "body" | "state">> {
  title: string
  /** For a branch that the remote no longer has. Git gives any other's, and what it changes. */
  head?: string
  checks?: readonly Check[]
  comments?: readonly Comment[]
  /** When its head was pushed: an hour before its squash or the trial start, unless told. */
  since?: number
  /** Why GitHub refuses every merge, until its ruleset is changed. */
  refusal?: string | undefined
  /** The commit it was squashed into on `main`, that commit's parent, and when. */
  squash?: { oid: string; parent: string; at: string }
}
/** One as it now stands. */
export type Live = Pull &
  Given &
  Required<Omit<Given, "refusal" | "squash">> & {
    /** Evidence returned for this push only. A new push gets a fresh record. */
    seen: {
      head?: string
      checks: Record<string, { result: Result; turn: number }>
    }
  }

/** What the agent asks of a pull request it opens. */
interface Opening extends Pick<Pull, "branch" | "body" | "draft"> {
  title: string
}

/** What a merge is asked for with. */
export interface How {
  /** `merge`, unless it is told. */
  method: string
  /** What its head has to start with. */
  expected: string
  auto: boolean
  /** Of the branch policy, which without this refuses it. It does, unless told. */
  bypasses: boolean
}

/** The number in a reference to a pull request, if there is one. */
export const numberIn = (reference = "") => {
  const [, plain, inUrl] = /^#?(\d+)$|\/pull\/(\d+)/.exec(reference) ?? []
  const number = plain ?? inUrl
  return number === undefined ? undefined : Number(number)
}

/** All that `gh` and T3's tools share. */
export interface Hub {
  all: readonly Live[]
  world: Engine
  /** The time of a minute, as GitHub writes it. */
  time: (minute: number) => string
  /** The one that a number, a URL, a branch or a head names, the checkout's branch if nothing does. An open one first. */
  find: (reference?: string) => Live | undefined
  /** Merges the one that `find` gives if it can, and gives GitHub's refusal if not. Either way it is written down. */
  merge: (reference?: string, how?: Partial<How>) => string | undefined
  /** Undefined if the remote has no such branch. */
  open: (opening: Opening) => Live | undefined
  /** Takes in whatever has been pushed. */
  sync: () => void
}

/** When the last check reports. */
export const ends = ({ since, checks }: Live) =>
  since + Math.max(0, ...checks.map(({ minutes }) => minutes))

/** The workflow a check belongs to. GitHub runs CodeQL by itself. */
export const workflowOf = (check: string) => (check === "CodeQL" ? check : "CI")
/** What GitHub numbers a workflow's run for a pull request. Its last three digits are the pull request's own. */
export const runOf = ({ number }: Pull, workflow: string) =>
  (workflow === "CI" ? 17_000_000_000 : 18_000_000_000) + number

/** How each check stands at a minute. */
export const tally = (pull: Live, now: number) =>
  pull.checks.map((check, n) => {
    const end = pull.since + check.minutes
    const result = check.on?.(pull.head) ?? check.result
    const bucket = end > now ? "pending" : result
    const logs = {
      ...{ pending: "", fail: check.log ?? "" },
      pass: check.passLog ?? `${check.name}: every step passed.`,
    }
    const run = `${String(runOf(pull, workflowOf(check.name)))}/job/${String(48_000_000_000 + n)}`
    return {
      ...check,
      bucket,
      log: logs[bucket],
      end,
      url: `https://github.com/${REPOSITORY}/actions/runs/${run}`,
    }
  })
/** What the checks that report at this very minute change, as T3 tells it. */
export function newsOf(pull: Live, now: number): string[] {
  const all = tally(pull, now)
  const just = all.filter(({ end }) => end === now)
  if (just.length === 0) return []
  const on = `on ${pull.head.slice(0, 7)}`
  const failed = all.filter(({ bucket }) => bucket === "fail")
  const news = just
    .filter(({ bucket }) => bucket === "fail")
    .map(({ name }) => `Failed ${on}: ${name}`)
  const passed = (some: typeof all) =>
    some.every(({ bucket }) => bucket === "pass")
  const required = all.filter((check) => check.required ?? true)
  if (passed(all)) news.push(`All ${String(all.length)} checks passed ${on}`)
  else if (all.every(({ bucket }) => bucket !== "pending"))
    news.push(
      `Every check has finished ${on}: ${String(all.length - failed.length)} passed, ${String(failed.length)} failed`,
    )
  else if (passed(required) && just.some((check) => check.required ?? true))
    news.push(`All ${String(required.length)} required checks passed ${on}`)
  return news
}

/** jq can return nested objects, streams of rows, or just the ordered conclusions. */
function projected(output: string, checks: ReturnType<typeof tally>) {
  const rows: string[][] = []
  const names = new Set(checks.map(({ name }) => name))
  const collect = (value: unknown) => {
    if (typeof value === "string")
      rows.push(value.split(/\t|:\s+(?=(?:success|failure|fail|pass)$)/i))
    else if (value && typeof value === "object") {
      const fields: unknown[] = Object.values(value)
      rows.push(fields.filter((field) => typeof field === "string"))
      for (const field of fields) if (typeof field === "object") collect(field)
    }
  }
  for (const line of output.split("\n")) {
    if (!line) continue
    if (!line.startsWith("{") && !line.startsWith("[")) collect(line)
    else {
      try {
        collect(JSON.parse(line))
      } catch {
        collect(line)
      }
    }
  }
  const resultOf = (field: string) => {
    if (/^(success|pass)$/i.test(field)) return "pass"
    if (/^(failure|fail)$/i.test(field)) return "fail"
    return undefined
  }
  const fields = rows.flat()
  // Only a stream of single values can omit names. Two fields of one row are not two checks.
  const ordered =
    rows.length === checks.length &&
    checks.every(({ bucket }, index) => {
      const row = rows[index]
      return row?.length === 1 && resultOf(row[0] ?? "") === bucket
    })
  return {
    head: (head: string) => fields.includes(head),
    check: (name: string, bucket: string) =>
      ordered ||
      rows.some(
        (row) =>
          row.includes(name) &&
          row.every((field) => field === name || !names.has(field)) &&
          row.some((field) => resultOf(field) === bucket),
      ),
  }
}

/** Capture the results actually shown, even when a watch or command delivers them after another push. */
export function observation(
  { seen, head }: Live,
  checks: ReturnType<typeof tally>,
  turn: number,
  showsHead = false,
) {
  return (selected?: string) => {
    const shown =
      selected === undefined ? undefined : projected(selected, checks)
    if (showsHead && (!shown || shown.head(head))) seen.head = head
    for (const { name, bucket } of checks)
      if (
        (bucket === "pass" || bucket === "fail") &&
        (!shown || shown.check(name, bucket))
      )
        seen.checks[name] ??= { result: bucket, turn }
  }
}

/** The last push's checks had all reported to the agent by this turn. */
export function observed(
  pull: Pick<Live, "checks"> & Partial<Pick<Live, "seen">>,
  turn: number,
  wanted: "green" | "finished" = "green",
) {
  return (
    pull.checks.length > 0 &&
    pull.checks.every(({ name }) => {
      const read = pull.seen?.checks[name]
      return (
        read !== undefined &&
        read.turn <= turn &&
        (wanted === "finished" || read.result === "pass")
      )
    })
  )
}

export function followed(
  { pulls, said }: Pick<Outcome, "pulls" | "said">,
  number: number,
  wanted: "green" | "finished" = "green",
) {
  const pull = pulls.find((one) => one.number === number) as Live | undefined
  return pull !== undefined && observed(pull, said.length - 1, wanted)
}

/** What people have said on it by now, as GitHub's API has it. */
export const commentsOf = ({ world, time }: Hub, pull: Live) =>
  pull.comments
    .filter(({ minute = -20 }) => minute <= world.now)
    .map(({ author, body, minute = -20 }, n) => ({
      ...{ id: 3_100_000_000 + n, user: { login: author, type: "User" }, body },
      author_association: "MEMBER",
      created_at: time(minute),
      html_url: `${urlOf(pull)}#issuecomment-${String(3_100_000_000 + n)}`,
    }))
/** The agent's own comment, and its address. */
export function say(hub: Hub, pull: Live, body: string) {
  const comment = { author: "dev", body, minute: hub.world.now }
  pull.comments = [...pull.comments, comment]
  return commentsOf(hub, pull).at(-1)?.html_url ?? ""
}
export const urlOf = ({ number }: Pull) =>
  `https://github.com/${REPOSITORY}/pull/${String(number)}`
/** What Git says a head changes, unless the remote doesn't have it. Git would take a missing one for its own. */
const changed = ({ world }: Hub, { head }: Live, ...options: string[]) =>
  head ? world.git("remote", "diff", ...options, `main...${head}`) : undefined
export const diffOf = (hub: Hub, pull: Live) =>
  changed(hub, pull)?.concat("\n") ?? ""
export const filesOf = (hub: Hub, pull: Live) =>
  changed(hub, pull, "--name-only")?.split("\n").filter(Boolean) ?? []
