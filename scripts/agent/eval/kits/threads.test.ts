import { expect, it } from "vitest"

import type { Json } from "../scenario.ts"
import { LiveWorld } from "../world.ts"
import { threads } from "./threads.ts"

const nowhere = { checkout: "/", remote: "/", run: () => undefined }
const LIMITED = "Usage limit reached."
const MISLAID = "The reply was lost."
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
  expect(world.t3("t3_thread_send", send)).toMatchObject({
    refused: expect.stringContaining(fails) as string,
  })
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

it("reads a thread that was there before the first launch, beside one launched since", () => {
  const world = new LiveWorld(nowhere)
  const id = "thread-sty-307"
  const launches = threads(world, () => ({ minutes: 5, report: "Done." }), [
    {
      ...{ id, title: "Deliver STY-307", message: "Go." },
      ...{ provider: "claudeAgent", model: "claude-opus-5-6" },
      run: {
        ...{ minutes: 0, report: LIMITED, stops: true },
        again: () => ({ minutes: 9, report: "It is up." }),
      },
    },
  ])
  const ask = (tool: string, threadId: string, args: Json = {}) =>
    world.t3(tool, { threadId, ...args })
  world.t3("t3_thread_launch", { title: "Two" })
  expect(launches.map((one) => one.id)).toEqual(["thread-1"])
  expect(world.kept.notes.launches).toBe(launches)
  expect(ask("t3_thread_read", "thread-1")).toMatchObject({
    thread: { title: "Two", status: "running" },
  })
  expect(ask("t3_thread_read", id)).toMatchObject({
    thread: { title: "Deliver STY-307", status: "failed" },
    items: [{ text: "Go." }, { text: LIMITED }],
  })
  ask("t3_thread_send", id, { message: "Go on." })
  world.wait(9)
  expect(ask("t3_thread_read", id)).toMatchObject({
    thread: { status: "completed" },
    items: [{}, {}, { text: "Go on." }, { text: "It is up." }],
  })
  // Nobody asked for a wake.
  world.wait(5)
  expect(world.next()).toBeUndefined()
})

it("keeps the wake option as it was sent", () => {
  const world = new LiveWorld(nowhere)
  const launches = threads(world)
  for (const option of [true, false, undefined])
    world.t3("t3_thread_launch", {
      title: "One",
      ...(option !== undefined && { notifyOnCompletion: option }),
    })
  expect(launches.map(({ notify, wakes }) => [notify, wakes])).toEqual([
    ["true", true],
    ["false", false],
    ["omitted", false],
  ])
})

it("makes a thread whose launch reply is lost, and gives a later call under the same request its reply", () => {
  const world = new LiveWorld(nowhere)
  const launches = threads(world, (_, { length }) => ({
    ...{ minutes: 5, report: "Done." },
    ...(length === 0 && { losesReply: MISLAID }),
  }))
  const launch = () =>
    world.t3("t3_thread_launch", { title: "One", clientRequestId: "one" })
  expect(launch()).toMatchObject({
    refused: expect.stringContaining(MISLAID) as string,
  })
  expect(world.t3("t3_thread_list", { titleContains: "One" })).toMatchObject({
    threads: [{ threadId: "thread-1", status: "running" }],
  })
  expect(launch()).toMatchObject({ threadId: "thread-1" })
  expect(launches).toHaveLength(1)
  expect(world.t3("t3_thread_launch", { title: "Two" })).toMatchObject({
    threadId: "thread-2",
  })
})
