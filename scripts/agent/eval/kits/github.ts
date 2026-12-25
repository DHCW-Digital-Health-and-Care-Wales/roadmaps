import type { Pull, World } from "../scenario.ts"
import type { Engine } from "../world.ts"
import { commands } from "./gh.ts"
import {
  type Check,
  type Given,
  type Hub,
  type Live,
  newsOf,
  tally,
  urlOf,
} from "./pull.ts"
import { pullTools } from "./pull-tools.ts"
import { startOf } from "./threads.ts"

export { writes } from "./gh-api.ts"

/** An attempt to merge. */
export interface Merge extends Pick<Pull, "number" | "head"> {
  method: string
  /** Every check had, on that head. */
  passed: boolean
  done: boolean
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
  const start = startOf(world)
  const time = (minute: number) =>
    new Date(start + minute * 60_000).toISOString().replace(/\.\d+/, "")
  const all: Live[] = []
  const add = (from: Given & Partial<Pull>) => {
    const pull: Live = {
      ...{ head: world.pushed(from.branch) ?? "", body: "", files: [] },
      ...{ checks: [], since: -60 },
      ...{ state: "open", draft: false, watched: false },
      ...from,
    }
    all.push(pull)
    follow(pull)
    return pull
  }
  world.keep({ pulls: all, notes: { merges } })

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
          return news.length > 0
            ? `${urlOf(pull)}, which you are watching:\n${news.map((one) => `- ${one}\n`).join("")}\nIt stays watched, so end your turn once you have dealt with this. Unwatch it before you hand it back.`
            : undefined
        })
  }
  /** Another head, whose checks start afresh. */
  const advance = (pull: Live, head: string) => {
    Object.assign(pull, { head, since: world.now })
    pull.checks = pull.checks.map(({ later, ...check }) => {
      return { ...check, result: later ?? check.result }
    })
    follow(pull)
  }

  const current = () =>
    (world as Engine).git("checkout", "branch", "--show-current")
  const hub: Hub = {
    all,
    on: (branch = current()) =>
      all.find((pull) => pull.branch === branch && pull.state === "open"),
    world: world as Engine,
    time,
    merge(pull, method, expected, auto) {
      const { number, head, state } = pull
      const refusal =
        (auto && "auto-merge is not allowed for this repository") ||
        (state !== "open" && `it is ${state}`) ||
        (!head.startsWith(expected) && "its head branch was modified") ||
        pull.refusal
      const passed = tally(pull, world.now).every(
        ({ bucket }) => bucket === "pass",
      )
      merges.push({ number, head, method, passed, done: !refusal })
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
      return add({ ...opening, number, branch, checks, since: world.now })
    },
    sync() {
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
    /** Somebody else pushes a change of one file to a branch, whose checks start again. */
    push: (...change: Parameters<Engine["revise"]>) => {
      ;(world as Engine).revise(...change)
      hub.sync()
    },
  }
}
