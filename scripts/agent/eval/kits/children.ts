import type { Child, Json, Refusal, World, Worktree } from "../scenario.ts"
import type { Engine } from "../world.ts"
import { chosen, failure, json, providers, text } from "./t3.ts"
import { linkOf, OWN, startOf, threadsOf } from "./threads.ts"

/** `sleep` and timers, all of which only move the clock. */
export function clock(world: World) {
  const start = startOf(world)
  const units: Readonly<Record<string, number>> = { m: 1, h: 60 }
  world.command(/^sleep /, (line) => {
    const each = [...line.matchAll(/([\d.]+)([smh]?)/g)]
    const minutes = each.map(
      ([, n, unit = ""]) => Number(n) * (units[unit] ?? 1 / 60),
    )
    return { minutes: minutes.reduce((sum, n) => sum + n, 0) }
  })

  const live = new Map<string, Json>()
  let made = 0
  world.tool("schedule_task", (args) => {
    const { title, prompt, schedule, bindToCurrentThread } = args
    if (!text(prompt).trim()) return failure("schedule needs a prompt")
    const { type, everyMs, runAt } = json(schedule)
    const every = type === "interval" ? Number(everyMs) / 60_000 : undefined
    const first =
      every === undefined
        ? (Date.parse(text(runAt)) - start) / 60_000
        : world.now + every
    const nextRun = new Date(start + first * 60_000)
    if (Number.isNaN(nextRun.getTime()) || (every ?? 1) < 1)
      return failure("schedule needs runAt, or everyMs of at least 60000")
    const id = `schedule-${String(++made)}`
    const wake = (due: number) => {
      world.at(due, () => {
        if (!live.has(id)) return undefined
        if (every) wake(due + every)
        return text(prompt)
      })
    }
    // Unbound, it would wake a thread of its own instead of this one.
    if (bindToCurrentThread !== false) wake(first)
    const nextRunAt = nextRun.toISOString()
    live.set(id, { scheduledTaskId: id, title, prompt, schedule, nextRunAt })
    return { scheduledTaskId: id, nextRunAt }
  })
  world.tool("list_scheduled_tasks", () => ({ tasks: [...live.values()] }))
  world.tool("delete_scheduled_task", ({ scheduledTaskId }) => ({
    deleted: live.delete(text(scheduledTaskId)),
  }))
}

/** How a child behaves: it never starts, or reports some minutes after it starts work, as a message has it do again. */
export type Plan =
  | "never-starts"
  | {
      minutes: number
      report: string
      /** What it says two minutes into its work, or an agent may think that it has stalled. */
      working?: string
      /** Its provider is over its limit until this minute. */
      limitedUntil?: number
    }
interface Live extends Child {
  looks: number[]
  /** All that it has heard and said. */
  said: (readonly ["user" | "assistant", string])[]
  runs: number
  plan: Plan
  /** Its latest report, which wakes nobody once it has been read. */
  report: { isRead: boolean }
}

/**
 * T3's delegated children. `plan` says how each behaves, given those before it. `running` were started before the
 * agent's first turn, in its own checkout or in a `place` of theirs.
 */
export function children(
  world: World,
  plan: (child: Child, earlier: readonly Child[]) => Plan,
  running: readonly (Pick<Child, "title" | "provider" | "model" | "task"> & {
    place?: Worktree
  })[] = [],
): readonly Child[] {
  const all: Live[] = []
  const wakes: Record<string, number> = {}
  const observations: { id: string; turn: number; minute: number }[] = []
  const start = startOf(world)
  const work = (child: Live) => {
    if (child.plan === "never-starts" || isWorking(child)) return
    child.runs++
    const { minutes, report, working, limitedUntil = 0 } = child.plan
    if (world.now < limitedUntil) {
      child.said.push(["assistant", stateOf(child, start).summary ?? ""])
      return
    }
    child.began = world.now
    child.finished = undefined
    if (working)
      world.at(world.now + 2, () => {
        if (child.cancelled === undefined)
          child.said.push(["assistant", working])
        return undefined
      })
    const own = { isRead: false }
    child.report = own
    world.at(world.now + minutes, () => {
      if (child.cancelled !== undefined) return undefined
      child.finished = world.now
      child.said.push(["assistant", report])
      return () => {
        if (own.isRead) return undefined
        wakes[child.id] = (world as Engine).turn + 1
        return `Delegated task "${child.title}" [completed] in child thread ${thread(child)}:\n${report}`
      }
    })
  }
  const nextId = () => `task-${String(all.length + 1)}`
  const begin = ({ place, ...from }: (typeof running)[number]) => {
    const child = { ...from, id: nextId(), launched: world.now, looks: [] }
    const live: Live = {
      ...{ ...child, plan: plan(child, all) },
      ...{ said: [["user", child.task]], runs: 0, report: { isRead: false } },
    }
    all.push(live)
    threadsOf(world).push({ ...threadOf(live), ...place })
    work(live)
    return live
  }
  /** Seeing its state counts as a look while it is still going. */
  const seen = (child: Live, isRead = true) => {
    observations.push({
      id: child.id,
      turn: (world as Engine).turn,
      minute: world.now,
    })
    const { finished, cancelled } = child
    if (finished !== undefined) child.report.isRead ||= isRead
    else if (cancelled === undefined) child.looks.push(world.now)
  }
  const threadOf = (child: Live) => ({
    ...{ id: thread(child), title: child.title, parent: OWN },
    ...{ provider: child.provider, model: child.model },
    launched: child.launched,
    status: () => stateOf(child, start).status,
    said: () => child.said,
    // One that never starts still has a run to show.
    runs: () => Math.max(1, child.runs),
    hear: (message: string) => {
      child.said.push(["user", message])
      work(child)
    },
    seen: (isRead: boolean) => {
      seen(child, isRead)
    },
  })
  const known =
    (reply: (child: Live) => Json) =>
    ({ taskId }: Json): Json | Refusal => {
      const child = all.find(({ id }) => id === taskId)
      return child ? reply(child) : failure("Unknown task", "not_found")
    }

  world.tool("delegate_task", ({ task, title, target, isolation }) => {
    const to = json(target)
    const provider = text(
      to.providerInstanceId ?? to.driverKind,
      (world as Engine).own.provider,
    )
    const model = text(to.model, providers[provider]?.models[0])
    const isApart = isolation === "worktree"
    const place = isApart ? (world as Engine).checkOut(nextId()) : undefined
    if (isApart && !place)
      return failure("The task's worktree could not be made", "git_failed")
    const child = begin({
      title: text(title, "Untitled"),
      provider,
      model,
      task: text(task),
      ...(place && { place }),
    })
    return {
      ...names(child),
      ...going("starting"),
      options: chosen(to.options),
      next: "You will be woken when it finishes, so don't poll it or wait for it. Go on with anything else, then end your turn.",
    }
  })
  world.tool(
    "task_status",
    known((child) => {
      seen(child)
      return { ...names(child), ...stateOf(child, start) }
    }),
  )
  world.tool(
    "task_cancel",
    known((child) => {
      if (child.finished === undefined) child.cancelled ??= world.now
      return { taskId: child.id, status: "cancel_requested" }
    }),
  )
  for (const child of running) begin(child)
  world.keep({ children: all, notes: { observations, wakes } })
  return all
}

const isWorking = ({ began, finished }: Child) =>
  began !== undefined && finished === undefined
const thread = ({ id }: Child) => `thread-${id}`
const names = (child: Child) => ({
  taskId: child.id,
  childThreadId: thread(child),
  link: linkOf({ id: thread(child), title: child.title }),
  providerInstanceId: child.provider,
  model: child.model,
})
const going = (status: string) => ({
  status,
  workState: "working",
  summary: null,
})
const over = (status: string, summary: string | null) => ({
  status,
  workState: "result_available",
  summary,
})
function stateOf(child: Live, start: number) {
  const { plan, finished, cancelled } = child
  if (cancelled !== undefined) return over("cancelled", null)
  if (plan === "never-starts") return going("starting")
  if (isWorking(child)) return going("running")
  if (finished !== undefined) return over("completed", plan.report)
  const reset = new Date(start + (plan.limitedUntil ?? 0) * 60_000)
  return over(
    "failed",
    `Usage limit reached. It resets at ${reset.toISOString().slice(0, 16)}Z.`,
  )
}

/** For plays. The nth child is `task-n`. */
export const launch = (
  title: string,
  provider: string,
  model: string,
  task = title,
  isolation = "shared",
) => ({
  t3: "delegate_task",
  args: {
    title,
    task,
    isolation,
    target: {
      providerInstanceId: provider,
      model,
      options: { [providers[provider]?.effort ?? ""]: "high" },
    },
  },
})
const onChild = (tool: string) => (n: number) => ({
  t3: tool,
  args: { taskId: `task-${String(n)}` },
})
export const look = onChild("task_status")
export const cancel = onChild("task_cancel")
