import { expect, it } from "vitest"

import type { Json } from "../scenario.ts"
import { LiveWorld } from "../world.ts"
import { cancel, children, clock, launch, look, type Plan } from "./children.ts"

/** A world with one child, already started. */
function one(plan: Plan) {
  const nowhere = { checkout: "/", remote: "/", run: () => undefined }
  const world = new LiveWorld(nowhere)
  clock(world)
  const all = children(world, () => plan)
  const ask = ({ t3, args }: { t3: string; args: Json }) => world.t3(t3, args)
  ask(launch("Quality", "claudeAgent", "claude-opus-5-6"))
  return { world, ask, all }
}

it("shows a child that never starts as starting, until it is cancelled", () => {
  const { world, ask } = one("never-starts")
  expect(world.next()).toBeUndefined()
  expect(ask(look(1))).toMatchObject({ status: "starting" })
  ask(cancel(1))
  expect(ask(look(1))).toMatchObject({ status: "cancelled" })
})

it("sets a limited child going only by a message after its reset", () => {
  const { world, ask } = one({
    ...{ minutes: 5, report: "Done", limitedUntil: 20 },
    working: "I'm reading.",
  })
  const send = {
    t3: "t3_thread_send",
    args: { threadId: "thread-task-1", message: "Go on." },
  }
  ask(send)
  expect(ask(look(1))).toMatchObject({ status: "failed" })
  world.at(20, () => "Awake")
  world.next()
  expect(ask(look(1))).toMatchObject({ status: "failed" })
  ask(send)
  expect(ask(look(1))).toMatchObject({ status: "running" })
  const read = { t3: "t3_thread_read", args: { threadId: "thread-task-1" } }
  world.wait(3)
  // What an earlier run came to stays, and one at work is not silent.
  const limit = expect.stringContaining("Usage limit") as string
  const said = ["Quality", limit, "Go on.", limit, "Go on.", "I'm reading."]
  expect(ask(read)).toMatchObject({
    recentRuns: [{ ordinal: 3 }],
    items: said.map((text) => ({ text })),
  })
  expect(world.next()).toContain("[completed]")
  expect(Math.round(world.now)).toBe(25)
})

it("has a finished child report again when it is asked for more", () => {
  const { world, ask } = one({ minutes: 5, report: "Done" })
  expect(world.next()).toContain("Done")
  ask({
    t3: "t3_thread_send",
    args: { threadId: "thread-task-1", message: "What did you read?" },
  })
  expect(ask(look(1))).toMatchObject({ status: "running" })
  expect(world.next()).toContain("Done")
  expect(ask(look(1))).toMatchObject({ status: "completed" })
})

it.each([
  ["reads its report", look(1), undefined],
  ["only lists it", { t3: "t3_thread_list", args: {} }, "Done"],
])(
  "wakes the agent by a child that ends in its turn, unless it %s there",
  (_, step, woken) => {
    const { world, ask } = one({ minutes: 5, report: "Done" })
    world.wait(6)
    expect(ask(step)).toMatchObject({})
    const message = world.next()
    expect(message?.includes("Done") && "Done").toBe(woken)
  },
)

it("counts looks at a child that is at work again, and can cancel it", () => {
  const { world, ask, all } = one({ minutes: 5, report: "Done" })
  world.next()
  ask({
    t3: "t3_thread_send",
    args: { threadId: "thread-task-1", message: "Go on." },
  })
  ask(look(1))
  ask(cancel(1))
  expect(world.next()).toBeUndefined()
  expect(all[0]?.looks).toHaveLength(1)
  expect(all[0]?.finished).toBeUndefined()
  expect(ask(look(1))).toMatchObject({ status: "cancelled" })
})

it("wakes the agent once, at the time it asked for", () => {
  const { world, ask } = one("never-starts")
  const runAt = new Date(Date.now() + 30 * 60_000).toISOString()
  const schedule = { type: "once", runAt }
  ask({ t3: "schedule_task", args: { prompt: "Look again.", schedule } })
  expect(world.next()).toBe("Look again.")
  expect(Math.round(world.now)).toBe(30)
  expect(world.next()).toBeUndefined()
})

it.each([{}, { prompt: "" }, { prompt: "  " }])(
  "refuses a recurring timer without a wake message (%j)",
  (args) => {
    const { ask, world } = one("never-starts")
    const schedule = { type: "interval", everyMs: 60_000 }
    expect(
      ask({ t3: "schedule_task", args: { ...args, schedule } }),
    ).toHaveProperty("refused")
    expect(ask({ t3: "list_scheduled_tasks", args: {} })).toEqual({ tasks: [] })
    expect(world.next()).toBeUndefined()
  },
)

it("lists the timers that are still set, and the threads it started", () => {
  const { ask } = one("never-starts")
  const schedule = { type: "interval", everyMs: 180_000 }
  const list = { t3: "list_scheduled_tasks", args: {} }
  ask({
    t3: "schedule_task",
    args: { title: "Look", prompt: "Look again.", schedule },
  })
  expect(ask(list)).toMatchObject({ tasks: [{ title: "Look", schedule }] })
  ask({
    t3: "delete_scheduled_task",
    args: { scheduledTaskId: "schedule-1" },
  })
  expect(ask(list)).toEqual({ tasks: [] })
  expect(ask({ t3: "t3_thread_list", args: {} })).toMatchObject({
    threads: [{ threadId: "thread-task-1", status: "starting" }],
  })
})
