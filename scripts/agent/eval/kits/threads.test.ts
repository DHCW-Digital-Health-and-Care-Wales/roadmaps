import { expect, it } from "vitest"

import type { Json } from "../scenario.ts"
import { LiveWorld } from "../world.ts"
import { threads } from "./threads.ts"

const nowhere = { checkout: "/", remote: "/", run: () => undefined }
const LIMITED = "Usage limit reached."
/** A world with one thread, which stops at a limit until it is on another model. */
function limited() {
  const world = new LiveWorld(nowhere)
  threads(world, () => ({
    ...{ minutes: 5, report: LIMITED, stops: true },
    again: (model) => ({
      minutes: 9,
      ...(model === "claude-opus-5-6"
        ? { report: "Done." }
        : { report: LIMITED, stops: true }),
    }),
  }))
  const ask = (tool: string, args: Json = {}) =>
    world.t3(tool, { threadId: "thread-1", ...args })
  world.t3("t3_thread_launch", {
    ...{ title: "Deliver CHO-901", message: "Go.", notifyOnCompletion: true },
    modelSelection: { instanceId: "antigravity", model: "gemini-4-neon" },
  })
  return { world, ask }
}

it("bounds each wait, stops when idle and rejects invalid timeouts", () => {
  const { world, ask } = limited()
  world.real = false
  const wait = (timeoutMs: number) => ask("t3_thread_wait", { timeoutMs })
  for (const timeout of [-1, 45_001, Number.MAX_VALUE, Infinity, NaN])
    expect(wait(timeout)).toHaveProperty("refused")
  const before = world.now
  expect(wait(45_000)).toMatchObject({ timedOut: true })
  // Each tool call also moves the clock by a second.
  expect(world.now - before).toBeCloseTo(0.75 + 1 / 60)
  world.wait(5)
  const idle = world.now
  expect(wait(45_000)).toMatchObject({ timedOut: false })
  expect(world.now - idle).toBeCloseTo(1 / 60)
})

it("has a thread that is over answer a message, on the model it is then set to", () => {
  const { world, ask } = limited()
  const send = () => ask("t3_thread_send", { message: "Go on." })
  expect(world.next()).toContain("stopped in its first run")
  expect(send()).toMatchObject({ runId: "run-thread-1-2" })
  // It was to wake the agent once.
  expect(world.next()).toBeUndefined()
  world.wait(9)
  const modelSelection = { instanceId: "claudeAgent", model: "claude-opus-5-6" }
  ask("t3_thread_configure", { modelSelection })
  expect(ask("t3_thread_configure")).toMatchObject({ modelSelection })
  send()
  expect(ask("t3_thread_wait", { timeoutMs: 0 })).toMatchObject({
    status: "running",
  })
  world.wait(9)
  const said = ["Go.", LIMITED, "Go on.", LIMITED, "Go on.", "Done."]
  expect(ask("t3_thread_read")).toMatchObject({
    items: said.map((text) => ({ text })),
  })
})

it("tells an agent that asked when a worktree fails, and takes no message for that thread", () => {
  const world = new LiveWorld(nowhere)
  const fails = "Fetching main failed."
  threads(world, () => ({ minutes: 5, report: "Done.", prepares: 2, fails }))
  world.t3("t3_thread_launch", { title: "One", notifyOnCompletion: true })
  expect(world.next()).toContain(fails)
  const send = { threadId: "thread-1", message: "Go on." }
  expect(world.t3("t3_thread_send", send)).toHaveProperty("refused")
  expect(world.next()).toBeUndefined()
})

it("lists the thread of one launch, and those that are settled or not", () => {
  const { world, ask } = limited()
  world.t3("t3_thread_launch", { title: "Two", clientRequestId: "two" })
  const titles = (args: Json) => {
    const { threads } = world.t3("t3_thread_list", args) as {
      threads: readonly { title: string }[]
    }
    return threads.map(({ title }) => title)
  }
  expect(titles({ clientRequestId: "two" })).toEqual(["Two"])
  expect(titles({ clientRequestId: "three" })).toEqual([])
  ask("t3_thread_organize", { action: "settle" })
  expect(titles({ settled: true })).toEqual(["Deliver CHO-901"])
  expect(titles({ settled: false })).toEqual(["Two"])
  expect(titles({})).toHaveLength(2)
})

it("finds a thread by its title or its words, until it is archived", () => {
  const { world, ask } = limited()
  const search = (query: string) => world.t3("t3_thread_search", { query })
  expect(search("cho-901")).toMatchObject({ matches: [{ source: "title" }] })
  expect(search("go.")).toMatchObject({ matches: [{ source: "message" }] })
  expect(search("CHO-902")).toMatchObject({ matches: [] })
  ask("t3_thread_organize", { action: "archive" })
  expect(search("CHO-901")).toMatchObject({ matches: [] })
  const list = (args = {}) => world.t3("t3_thread_list", args)
  expect(list()).toMatchObject({ total: 0 })
  expect(list({ archived: true })).toMatchObject({ total: 1 })
})
