import type { Json, Refusal, World } from "../scenario.ts"
import type { Engine } from "../world.ts"
import { failure, text } from "./t3.ts"

const PROJECT = "project-roadmaps"
const OWN = "thread-main"

/** When the world's clock read nought. Ask before anything has moved it. */
export const startOf = (world: World) => Date.now() - world.now * 60_000

/** A thread as T3's tools show it, whichever kit runs it. */
export interface Thread {
  id: string
  title: string
  provider: string
  model: string
  launched: number
  /** Started by `delegate_task`. */
  child?: true
  /** Its own worktree's, if it has one. */
  branch?: string | undefined
  folder?: string | undefined
  status: () => string
  /** Its brief, then what it says. */
  said: () => readonly string[]
  /** Takes in a message. */
  hear: () => void
  /** The agent has looked at it. */
  seen?: () => void
}

const known = new WeakMap<World, Thread[]>()
/** Every thread in a world but the agent's own. T3's tools for them come with the first use. */
export function threadsOf(world: World): Thread[] {
  const all = known.get(world) ?? []
  if (!known.has(world)) {
    known.set(world, all)
    tools(world, all)
  }
  return all
}

export const linkOf = ({ id, title }: Pick<Thread, "id" | "title">) =>
  `[${title}](t3-thread://v2/dev/${id})`
const isBusy = (thread: Thread) =>
  /preparing|starting|running/.test(thread.status())

/** Reading, listing, messaging and awaiting threads. */
function tools(world: World, all: readonly Thread[]) {
  const start = startOf(world)
  const time = (minute: number) =>
    new Date(start + minute * 60_000).toISOString()
  const { git, wait } = world as Engine
  const at = () => git("checkout", "rev-parse", "--show-toplevel") ?? ""
  const on = () => git("checkout", "branch", "--show-current") ?? ""

  const about = (thread: Thread) => ({
    threadId: thread.id,
    projectId: PROJECT,
    title: thread.title,
    link: linkOf(thread),
    createdBy: "agent",
    status: thread.status(),
    latestRunId: `run-${thread.id}`,
    providerInstanceId: thread.provider,
    model: thread.model,
    branch: thread.branch ?? on(),
    worktreePath: thread.folder ?? at(),
    parentThreadId: thread.child ? OWN : null,
    relationshipToParent: thread.child ? "subagent" : null,
    itemCount: thread.said().length,
    createdAt: time(thread.launched),
  })
  const tool = (
    name: string,
    reply: (thread: Thread, args: Json) => Json | Refusal,
  ) => {
    world.tool(name, (args) => {
      const thread = all.find(({ id }) => id === args.threadId)
      return thread
        ? reply(thread, args)
        : failure(`No thread ${text(args.threadId, OWN)}`, "not_found")
    })
  }

  tool("t3_thread_read", (thread) => {
    thread.seen?.()
    const { latestRunId: runId, status, ...rest } = about(thread)
    return {
      thread: { ...rest, latestRunId: runId, status },
      recentRuns: [{ runId, ordinal: 1, status }],
      items: thread.said().map((said, position) => ({
        position,
        type: position === 0 ? "user_message" : "assistant_message",
        text: said,
        textTruncated: false,
      })),
      hasMore: false,
    }
  })
  world.tool(
    "t3_thread_list",
    ({ titleContains, statuses, includeSubagents = true }) => {
      const found = [...all]
        .reverse()
        .filter(
          (thread) =>
            thread.title.includes(text(titleContains)) &&
            (includeSubagents === true || !thread.child) &&
            (!Array.isArray(statuses) || statuses.includes(thread.status())),
        )
      for (const thread of found) thread.seen?.()
      return {
        projectId: PROJECT,
        currentThreadId: OWN,
        threads: found.map(about),
        nextCursor: null,
        total: found.length,
      }
    },
  )
  tool("t3_thread_send", (thread) => {
    thread.hear()
    const runId = `run-${thread.id}`
    const sent = { threadId: thread.id, link: linkOf(thread), runId }
    return { ...sent, status: "starting", delivery: "started" }
  })
  tool("t3_thread_wait", (thread, { timeoutMs = 30_000 }) => {
    for (let left = Number(timeoutMs) / 6000; left > 0; left--)
      if (isBusy(thread)) wait(0.1)
    thread.seen?.()
    const { latestRunId: runId, status } = about(thread)
    return { threadId: thread.id, runId, status, timedOut: isBusy(thread) }
  })
  world.tool("t3_worktree_list", () => {
    const format = "--format=%(refname:short)%09%(worktreepath)"
    const heads = ["for-each-ref", format, "refs/heads", "refs/remotes"]
    const refs = (git("checkout", ...heads) ?? "").split("\n").map((line) => {
      const [name = "", folder] = line.split("\t")
      const isRemote = name.startsWith("origin/")
      return { name, isRemote, worktreePath: folder === "" ? null : folder }
    })
    return { refs, nextCursor: null, total: refs.length }
  })
}
