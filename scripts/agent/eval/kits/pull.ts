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

/** All that `gh` and T3's tools share. */
export interface Hub {
  all: readonly Live[]
  world: Engine
  /** The time of a minute, as GitHub writes it. */
  time: (minute: number) => string
  /** Merges if it can, and gives GitHub's refusal if not. */
  merge: (
    pull: Live,
    method: string,
    expected: string,
    auto: boolean,
  ) => string | false | undefined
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

export const urlOf = ({ number }: Pull) =>
  `https://github.com/${REPOSITORY}/pull/${String(number)}`
/** What a head changes. */
export const diffOf = ({ world }: Hub, { head }: Live) =>
  world.git("remote", "diff", `main...${head}`)?.concat("\n") ?? ""
export const filesOf = ({ world }: Hub, { head, files }: Live) =>
  world.git("remote", "diff", "--name-only", `main...${head}`)?.split("\n") ??
  files
