import type { Json, Refusal, World } from "../scenario.ts"
import type { Engine } from "../world.ts"
import { chosen, failure, json, providers, text } from "./t3.ts"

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

/** A top-level thread the agent launched. */
export interface Launch {
  id: string
  title: string
  provider: string
  model: string
  message: string
  launched: number
  /** Of its own worktree, and the commit that began at. */
  branch?: string
  folder?: string
  from?: string
}
/** T3's top-level threads. Each reports as `plan` says, given those before it, and wakes the agent if it asked for that. */
export function threads(
  world: World,
  plan: (launch: Launch, earlier: readonly Launch[]) => Report = () => NEVER,
): readonly Launch[] {
  const launches: Launch[] = []
  const requests = new Map<unknown, Json>()
  const all = threadsOf(world)
  world.keep({ notes: { launches } })

  function launch(args: Json): Json | Refusal {
    const id = `thread-${String(launches.length + 1)}`
    const { workspaceStrategy, modelSelection, title, message } = args
    const place = isolate(world, id, json(workspaceStrategy))
    if ("refused" in place) return place
    const selection = json(modelSelection)
    const provider = text(selection.instanceId, "claudeAgent")
    const model = text(selection.model, providers[provider]?.models[0])
    const made: Launch = {
      ...{ id, title: text(title), provider, model, message: text(message) },
      launched: world.now,
      ...place,
    }
    const { minutes, report } = plan(made, [...launches])
    launches.push(made)
    const due = world.now + minutes
    const isOver = () => world.now >= due
    all.push({
      ...made,
      status: () => (isOver() ? "completed" : "running"),
      said: () => [made.message, ...(isOver() ? [report] : [])],
      hear: () => undefined,
    })
    if (args.notifyOnCompletion === true)
      world.at(
        due,
        () =>
          `The thread ${linkOf(made)} has finished its first run:\n${report}`,
      )
    return {
      ...{ threadId: id, link: linkOf(made), projectId: PROJECT },
      modelSelection: {
        ...{ instanceId: provider, model },
        options: chosen(selection.options),
      },
      ...{ runId: `run-${id}`, status: "preparing" },
    }
  }
  world.tool("t3_thread_launch", (args) => {
    const { clientRequestId: request } = args
    const reply = requests.get(request) ?? launch(args)
    if (request !== undefined && !("refused" in reply))
      requests.set(request, reply)
    return reply
  })
  world.tool("create_threads", ({ threads: wanted }) => ({
    threads: (wanted as readonly Json[]).map(({ prompt, title, target }) => {
      const { providerInstanceId: instanceId, ...rest } = json(target)
      const modelSelection = { instanceId, ...rest }
      return launch({ title, message: prompt, modelSelection })
    }),
  }))
  return launches
}
interface Report {
  /** Since its launch. */
  minutes: number
  report: string
}
const NEVER = { minutes: Infinity, report: "" }

/** Makes the worktree a launch asks for, or says as T3 does why it can't be. */
function isolate(
  world: World,
  id: string,
  { type, branch, baseRef, startFromOrigin, worktreePath }: Json,
): Pick<Launch, "branch" | "folder" | "from"> | Refusal {
  const { git, checkOut, fetch } = world as Engine
  const refuse = (reason: string, hint: string) =>
    failure(`${reason} No thread was created. ${hint}`)
  if (type === "existing_worktree") {
    const trees = git("checkout", "worktree", "list", "--porcelain") ?? ""
    return trees.split("\n").includes(`worktree ${text(worktreePath)}`)
      ? {}
      : refuse(
          `${text(worktreePath, "worktreePath")} is not a worktree of this project.`,
          "Pass one that t3_worktree_list shows.",
        )
  }
  if (type !== "worktree") return {}

  const name = text(branch, `t3/${id}`)
  const refs = git("checkout", "for-each-ref", "--format=%(refname)") ?? ""
  const heads = refs
    .split("\n")
    .flatMap((ref) => (/^refs\/heads\/(.+)$/.exec(ref) ?? []).slice(1))
  if (heads.includes(name))
    return refuse(
      `The project already has a branch "${name}".`,
      "Pass a branch that doesn't exist, or leave branch out.",
    )
  const other = heads.find(
    (head) => head.startsWith(`${name}/`) || name.startsWith(`${head}/`),
  )
  if (other)
    return refuse(
      `"${name}" can't be created while "${other}" exists.`,
      "Pass a branch that nests in no other.",
    )

  const base = text(baseRef, "main")
  const from =
    startFromOrigin === true
      ? fetch(base.replace(/^origin\//, ""))
      : git("checkout", "rev-parse", "--verify", "--quiet", `${base}^{commit}`)
  if (!from)
    return refuse(
      `baseRef "${base}" names no commit in this project.`,
      startFromOrigin === true
        ? "The remote has no such branch either."
        : "Pass a branch, tag or commit that exists, or startFromOrigin: true for one that only the remote has.",
    )
  const made = checkOut(id, name, from)
  return made
    ? { ...made, from }
    : refuse(
        `The worktree for "${name}" could not be made.`,
        "Look for what stands in its way in the project's folder.",
      )
}
