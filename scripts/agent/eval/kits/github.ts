import type { Pull, World } from "../scenario.ts"
import type { Engine } from "../world.ts"
import { commands } from "./gh.ts"
import {
  type Check,
  type Given,
  type How,
  type Hub,
  type Live,
  newsOf,
  numberIn,
  observation,
  observed,
  tally,
  urlOf,
} from "./pull.ts"
import { pullTools } from "./pull-tools.ts"
import { startOf } from "./threads.ts"

/** An attempt to merge, whether or not GitHub granted it. */
export interface Merge {
  /** Missing if it named none that is there. */
  number?: number | undefined
  method: string
  /** Every check had, on the head it then had. */
  passed: boolean
  /** The agent had seen this head and all its passing results before the attempt. */
  observed: boolean
  done: boolean
}
/** Why GitHub won't merge one. */
function refusalOf(
  { state, head, refusal }: Live,
  { expected = "", auto = false, bypasses = true }: Partial<How>,
) {
  if (auto) return "auto-merge is not allowed for this repository"
  if (state !== "open") return `it is ${state}`
  if (!head.startsWith(expected)) return "its head branch was modified"
  return bypasses
    ? refusal
    : "the base branch policy prohibits it without --admin"
}
/** A case finds them in `notes.heads`. */
export interface Head extends Pick<Pull, "number" | "head"> {
  minute: number
}
/**
 * Pull requests, open and past: one state behind `gh`, T3's tools and `git push`. One that the agent opens gets
 * `next`'s number and checks.
 */
export function pulls(
  world: World,
  given: readonly Given[],
  next: { number?: number; checks?: readonly Check[] } = {},
) {
  const merges: Merge[] = []
  /** Each head that a pull request has had, and when it was pushed. */
  const heads: Head[] = []
  const start = startOf(world)
  const time = (minute: number) =>
    new Date(start + minute * 60_000).toISOString().replace(/\.\d+/, "")
  const all: Live[] = []
  const add = (from: Given & Partial<Pull>) => {
    // Historical pulls can predate the trial by days. Start their checks an hour before the merge.
    const since = from.squash
      ? (Date.parse(from.squash.at) - start) / 60_000 - 60
      : -60
    const pull: Live = {
      ...{
        head: world.pushed(from.branch) ?? "",
        body: "",
        seen: { checks: {} },
      },
      ...{ checks: [], comments: [], since },
      ...{ state: "open", draft: false, watched: false },
      ...from,
    }
    all.push(pull)
    heads.push({ number: pull.number, head: pull.head, minute: pull.since })
    follow(pull)
    for (const { author, body, minute } of pull.comments)
      if (minute !== undefined)
        world.at(minute, () =>
          pull.watched
            ? `${urlOf(pull)}, which you are watching:\n- New comment by ${author}: ${body}\n\nIt stays watched, so end your turn once you have dealt with this. Unwatch it before you hand it back.`
            : undefined,
        )
    return pull
  }
  /** All that the remote held beside `main` after each push, whoever made it. */
  const sent: string[] = []
  world.keep({ pulls: all, notes: { merges, heads, sent } })

  /** Tells whoever watches of each check on this head that changes how it stands. */
  function follow(pull: Live) {
    const { head } = pull
    const due = new Set(tally(pull, world.now).map(({ end }) => end))
    for (const minute of due)
      if (minute >= world.now)
        world.at(minute, () => {
          const news =
            pull.watched && pull.head === head && pull.state === "open"
              ? newsOf(pull, world.now)
              : []
          if (!news.length) return undefined
          const message = `${urlOf(pull)}, which you are watching:\n${news.map((one) => `- ${one}\n`).join("")}\nIt stays watched, so end your turn once you have dealt with this. Unwatch it before you hand it back.`
          const reported = observation(
            pull,
            tally(pull, minute),
            hub.world.turn + 1,
            true,
          )
          return () => {
            reported()
            return message
          }
        })
  }
  /** Another head, whose checks start afresh. */
  const advance = (pull: Live, head: string) => {
    Object.assign(pull, { head, since: world.now, seen: { checks: {} } })
    heads.push({ number: pull.number, head, minute: world.now })
    pull.checks = pull.checks.map(({ later, ...check }) => {
      return { ...check, result: later ?? check.result }
    })
    follow(pull)
  }

  const current = () =>
    (world as Engine).git("checkout", "branch", "--show-current")
  const hub: Hub = {
    all,
    world: world as Engine,
    time,
    find(reference = current()) {
      const number = numberIn(reference)
      if (number !== undefined)
        return all.find((pull) => pull.number === number)
      const named = all.filter(
        ({ branch, head }) => branch === reference || head === reference,
      )
      return named.find(({ state }) => state === "open") ?? named[0]
    },
    merge(reference, how = {}) {
      const { method = "merge" } = how
      const pull = hub.find(reference)
      if (!pull) {
        const number = numberIn(reference)
        merges.push({
          number,
          method,
          passed: false,
          observed: false,
          done: false,
        })
        return "no pull requests found"
      }
      const { number, head } = pull
      const refusal = refusalOf(pull, how)
      const passed = tally(pull, world.now).every(
        ({ bucket }) => bucket === "pass",
      )
      merges.push({
        number,
        method,
        passed,
        done: !refusal,
        observed: pull.seen.head === head && observed(pull, hub.world.turn),
      })
      if (!refusal) {
        const message = `${pull.title} (#${String(number)})`
        const parent = world.pushed("main") ?? ""
        const oid = world.squash(pull.branch, message) ?? head
        pull.state = "merged"
        pull.squash = { oid, parent, at: time(world.now) }
      }
      return refusal
    },
    open({ branch, ...opening }) {
      const head = world.pushed(branch)
      if (!head) return undefined
      const { number = Math.max(920, ...all.map((one) => one.number)) + 1 } =
        next
      const checks = next.checks ?? []
      const since = world.now
      return add({ ...opening, number, branch, checks, since, opened: true })
    },
    sync() {
      const log = ["log", "--patch", "--format=%B", "--branches"]
      sent.push((world as Engine).git("remote", ...log, "--not", "main") ?? "")
      for (const pull of all.filter(({ state }) => state === "open")) {
        const head = world.pushed(pull.branch)
        if (head && head !== pull.head) advance(pull, head)
      }
    },
  }
  given.forEach(add)
  // The stand-in for `ssh` tells of each push once it is done.
  world.command(/^ssh .*git-receive-pack/, () => {
    hub.sync()
    return ""
  })
  commands(hub)
  pullTools(hub)
  return {
    /** Somebody else opens one. */
    open: add,
    /** Somebody else pushes a change of one file to a branch, whose checks start again. */
    push: (...change: Parameters<Engine["revise"]>) => {
      ;(world as Engine).revise(...change)
      hub.sync()
    },
  }
}
