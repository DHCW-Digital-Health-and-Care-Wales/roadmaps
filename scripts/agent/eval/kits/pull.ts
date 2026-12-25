/** Pull requests as `gh` and T3's tools share them. */
import type { Pull } from "../scenario.ts"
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
  /** Whether the ruleset asks for it, as it does unless told. */
  required?: boolean
  /** The end of its log. */
  log?: string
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
  /** For a branch that the remote doesn't have. Git gives any other's, and what it changes. */
  head?: string
  files?: readonly string[]
  checks?: readonly Check[]
  comments?: readonly Comment[]
  /** When its head was pushed: an hour before the start, unless told. */
  since?: number
  /** Why GitHub refuses every merge, until its ruleset is changed. */
  refusal?: string | undefined
}
/** One as it now stands. */
export type Live = Pull &
  Given &
  Required<Omit<Given, "refusal">> & {
    /** The commit it was squashed into on `main`, that commit's parent, and when. */
    squash?: { oid: string; parent: string; at: string }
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
  /** The one that a number, a URL or a branch names, or without any the open one on the checkout's branch. */
  find: (reference?: string) => Live | undefined
  /** Merges the one that `find` gives if it can, and gives GitHub's refusal if not. Either way it is written down. */
  merge: (reference?: string, how?: Partial<How>) => string | undefined
  /** The open one on a branch, which is the checkout's unless it is given. */
  on: (branch?: string) => Live | undefined
  /** Undefined if the remote has no such branch. */
  open: (opening: Opening) => Live | undefined
  /** Takes in whatever has been pushed. */
  sync: () => void
}

/** When the last check reports. */
export const ends = ({ since, checks }: Live) =>
  since + Math.max(0, ...checks.map(({ minutes }) => minutes))

/** How each check stands at a minute. */
export const tally = (pull: Live, now: number) =>
  pull.checks.map((check, n) => {
    const end = pull.since + check.minutes
    const run = `${String(17_000_000_000 + pull.number)}/job/${String(48_000_000_000 + n)}`
    return {
      ...check,
      bucket: end > now ? "pending" : check.result,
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

/** What people have said on it by now, as GitHub's API has it. */
export const commentsOf = ({ world, time }: Hub, pull: Live) =>
  pull.comments
    .filter(({ minute = -20 }) => minute <= world.now)
    .map(({ author, body, minute = -20 }, n) => ({
      ...{ id: 3_100_000_000 + n, user: { login: author }, body },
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
  changed(hub, pull, "--name-only")?.split("\n").filter(Boolean) ?? pull.files
