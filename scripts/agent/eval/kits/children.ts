import type { Child, Json, Refusal, World } from "../scenario.ts"
import { failure, json, providers, text } from "./t3.ts"

/** When the world's clock read nought. Ask before anything has moved it. */
export const startOf = (world: World) => Date.now() - world.now * 60_000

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
    const { type, everyMs, runAt } = json(schedule)
    const every = type === "interval" ? Number(everyMs) / 60_000 : undefined
    const first = every
      ? world.now + every
      : (Date.parse(text(runAt)) - start) / 60_000
    if (Number.isNaN(first) || (every ?? 1) < 1)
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
    const nextRunAt = new Date(start + first * 60_000).toISOString()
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
      /** Its provider is over its limit until this minute. */
      limitedUntil?: number
    }
interface Live extends Child {
  looks: number[]
  plan: Plan
  working: boolean
  /** The agent has read its report. */
  told: boolean
}

/**
 * T3's delegated children. `plan` says how each behaves, given those before it.
 * `running` were started before the agent's first turn.
 */
export function children(
  world: World,
  plan: (child: Child, earlier: readonly Child[]) => Plan,
  running: readonly Pick<Child, "title" | "provider" | "model" | "task">[] = [],
): readonly Child[] {
  const all: Live[] = []
  const start = startOf(world)
  const work = (child: Live) => {
    if (child.plan === "never-starts" || child.working) return
    const { minutes, report, limitedUntil = 0 } = child.plan
    child.working = world.now >= limitedUntil
    if (!child.working) return
    child.told = false
    world.at(world.now + minutes, () => {
      if (child.cancelled !== undefined) return undefined
      child.finished = world.now
      child.working = false
      return child.told
        ? undefined
        : `Delegated task "${child.title}" [completed] in child thread ${thread(child)}:\n${report}`
    })
  }
  const begin = (from: (typeof running)[number]) => {
    const id = `task-${String(all.length + 1)}`
    const child = { ...from, id, launched: world.now, looks: [] }
    const live: Live = {
      ...child,
      plan: plan(child, all),
      working: false,
      told: false,
    }
    all.push(live)
    work(live)
    return live
  }
  /** Its state as T3 shows it, which counts as a look while it is still going. */
  const look = (child: Live) => {
    const { finished, cancelled, working } = child
    if (finished !== undefined) child.told = !working
    else if (cancelled === undefined) child.looks.push(world.now)
    return { ...names(child), ...stateOf(child, start) }
  }
  const known =
    (reply: (child: Live) => Json) =>
    ({ taskId, threadId }: Json): Json | Refusal => {
      const child = all.find(
        (one) => one.id === taskId || thread(one) === threadId,
      )
      return child ? reply(child) : failure("Unknown task", "not_found")
    }

  world.tool("delegate_task", ({ task, title, target, isolation }) => {
    const to = json(target)
    const provider = text(to.providerInstanceId ?? to.driverKind, "claudeAgent")
    const child = begin({
      title: text(title, "Untitled"),
      provider,
      model: text(to.model, providers[provider]?.models[0]),
      task: text(task),
    })
    if (isolation === "worktree") world.worktree(child.id)
    return {
      ...names(child),
      ...going("starting"),
      options: to.options,
      next: "You will be woken when it finishes, so don't poll it or wait for it. Go on with anything else, then end your turn.",
    }
  })
  world.tool("task_status", known(look))
  world.tool("t3_thread_wait", known(look))
  world.tool(
    "t3_thread_read",
    known((child) => {
      const { summary, ...seen } = look(child)
      const items = [child.task, summary].filter(Boolean)
      return {
        thread: { threadId: thread(child), title: child.title, ...seen },
        items: items.map((said, position) => ({ position, text: said })),
      }
    }),
  )
  world.tool("t3_thread_list", () => ({ threads: all.map(look) }))
  world.tool(
    "t3_thread_send",
    known((child) => {
      work(child)
      return { threadId: thread(child), status: "queued" }
    }),
  )
  world.tool(
    "task_cancel",
    known((child) => {
      if (child.finished === undefined) child.cancelled ??= world.now
      return { taskId: child.id, status: "cancel_requested" }
    }),
  )
  running.forEach(begin)
  world.keep({ children: all })
  return all
}

const thread = ({ id }: Child) => `thread-${id}`
const names = (child: Child) => ({
  taskId: child.id,
  childThreadId: thread(child),
  link: `[${child.title}](t3-thread://v2/dev/${thread(child)})`,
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
function stateOf({ plan, working, finished, cancelled }: Live, start: number) {
  if (cancelled !== undefined) return over("cancelled", null)
  if (plan === "never-starts") return going("starting")
  if (working) return going("running")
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
