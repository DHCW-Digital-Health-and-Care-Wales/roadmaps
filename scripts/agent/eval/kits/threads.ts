import type { Json, Outcome, Refusal, World } from "../scenario.ts"
import type { Engine } from "../world.ts"
import { chosen, failure, json, providers, text } from "./t3.ts"

const PROJECT = "project-roadmaps"
/** The agent's own thread. */
export const OWN = "thread-main"

/** When the world's clock read nought. Ask before anything has moved it. */
export const startOf = (world: World) => Date.now() - world.now * 60_000

type Message = readonly [by: "user" | "assistant", words: string]
/** A thread as T3's tools show it, whichever kit runs it. */
interface Thread {
  id: string
  title: string
  /** This and the model are those of its next run. */
  provider: string
  model: string
  launched: number
  /** The thread that started it by `delegate_task`. */
  parent?: string
  /** What its launch was sent under. */
  request?: unknown
  archived?: boolean
  /** Done with, and out of the way. */
  settled?: boolean
  /** Its own worktree's, if it has one. */
  branch?: string | undefined
  folder?: string | undefined
  status: () => string
  /** Its brief first. */
  said: () => readonly Message[]
  /** How many runs it has had, if a message can start another. */
  runs?: () => number
  /** Why it can never run, once it has failed before its first run. */
  broken?: () => string | undefined
  hear: (message: string) => void
  /** The agent has looked at it, and may have read what it said. */
  seen?: (isRead: boolean) => void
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
const runOf = ({ id, runs = () => 1 }: Thread) =>
  `run-${id}${runs() > 1 ? `-${String(runs())}` : ""}`
const isBusy = (thread: Thread) =>
  /preparing|starting|running/.test(thread.status())

/** Reading, listing, messaging and awaiting threads. */
function tools(world: World, all: readonly Thread[]) {
  const start = startOf(world)
  const time = (minute: number) =>
    new Date(start + minute * 60_000).toISOString()
  const { git, wait, own: runsOn } = world as Engine
  const at = () => git("checkout", "rev-parse", "--show-toplevel") ?? ""
  const on = (folder = ".") =>
    git("checkout", "-C", folder, "branch", "--show-current") ?? ""

  const about = (thread: Thread) => ({
    threadId: thread.id,
    projectId: PROJECT,
    title: thread.title,
    link: linkOf(thread),
    createdBy: "agent",
    status: thread.status(),
    latestRunId: runOf(thread),
    providerInstanceId: thread.provider,
    model: thread.model,
    branch: thread.branch ?? on(thread.folder),
    worktreePath: thread.folder ?? at(),
    parentThreadId: thread.parent ?? null,
    relationshipToParent: thread.parent ? "subagent" : null,
    itemCount: thread.said().length,
    createdAt: time(thread.launched),
  })
  const own: Thread = {
    ...{ id: OWN, title: "", launched: 0 },
    ...{ provider: runsOn.provider, model: runsOn.model },
    ...{ status: () => "running", said: () => [], hear: () => undefined },
  }
  const tool = (
    name: string,
    reply: (thread: Thread, args: Json) => Json | Refusal,
    unnamed?: Thread,
  ) => {
    world.tool(name, (args) => {
      const thread =
        all.find(({ id }) => id === args.threadId) ??
        (args.threadId === undefined ? unnamed : undefined)
      return thread
        ? reply(thread, args)
        : failure(`No thread ${text(args.threadId, OWN)}`, "not_found")
    })
  }

  tool("t3_thread_read", (thread) => {
    thread.seen?.(true)
    const { latestRunId: runId, status, ...rest } = about(thread)
    return {
      thread: { ...rest, latestRunId: runId, status },
      recentRuns: [{ runId, ordinal: thread.runs?.() ?? 1, status }],
      items: thread.said().map(([by, words], position) => ({
        position,
        type: `${by}_message`,
        text: words,
        textTruncated: false,
      })),
      hasMore: false,
    }
  })
  const fits = (wanted: unknown, is: unknown) =>
    wanted === undefined || wanted === is
  world.tool(
    "t3_thread_list",
    ({
      projectId,
      titleContains,
      statuses,
      clientRequestId,
      settled,
      includeSubagents = true,
      archived = false,
    }) => {
      const found = [...all]
        .reverse()
        .filter(
          (thread) =>
            fits(projectId, PROJECT) &&
            thread.title
              .toLowerCase()
              .includes(text(titleContains).toLowerCase()) &&
            fits(clientRequestId, thread.request) &&
            fits(settled, thread.settled ?? false) &&
            (includeSubagents === true || !thread.parent) &&
            (thread.archived ?? false) === archived &&
            (!Array.isArray(statuses) || statuses.includes(thread.status())),
        )
      for (const thread of found) thread.seen?.(false)
      return {
        projectId: PROJECT,
        currentThreadId: OWN,
        threads: found.map(about),
        nextCursor: null,
        total: found.length,
      }
    },
  )
  world.tool("t3_thread_search", ({ query }) => {
    const has = (words = "") =>
      words.toLowerCase().includes(text(query).toLowerCase())
    const by = (thread: Thread) => {
      if (has(thread.title)) return "title"
      if (has(thread.branch)) return "branch"
      return thread.said().some(([, words]) => has(words))
        ? "message"
        : undefined
    }
    const matches = all
      .filter(({ parent, archived }) => !parent && !archived)
      .map((thread) => ({ ...about(thread), source: by(thread) }))
      .filter(({ source }) => source)
      .map(({ threadId, projectId, title, link, source }) => {
        return { threadId, projectId, title, link, source }
      })
    return { currentThreadId: OWN, matches }
  })
  /** T3 answers a change with no more than its number. */
  let sequence = 4000
  tool(
    "t3_thread_organize",
    (thread, { action }) => {
      if (action === "archive" || action === "unarchive")
        thread.archived = action === "archive"
      if (action === "settle" || action === "unsettle")
        thread.settled = action === "settle"
      return { sequence: ++sequence }
    },
    own,
  )
  tool(
    "t3_thread_configure",
    (thread, { modelSelection }) => {
      const { id: threadId, provider: instanceId, model } = thread
      if (!modelSelection)
        return {
          ...{ threadId, modelSelection: { instanceId, model } },
          ...{ runtimeMode: "full-access", interactionMode: "default" },
        }
      const next = json(modelSelection)
      thread.provider = text(next.instanceId)
      thread.model = text(next.model)
      return { sequence: ++sequence }
    },
    own,
  )
  tool("t3_thread_send", (thread, { message }) => {
    const broken = thread.broken?.()
    if (broken) return failure(`This thread can't run. ${broken}`)
    thread.hear(text(message))
    const runId = runOf(thread)
    const sent = { threadId: thread.id, link: linkOf(thread), runId }
    return { ...sent, status: "starting", delivery: "started" }
  })
  tool("t3_thread_wait", (thread, { timeoutMs = 30_000 }) => {
    if (
      typeof timeoutMs !== "number" ||
      !Number.isFinite(timeoutMs) ||
      timeoutMs < 0 ||
      timeoutMs > 45_000
    )
      return failure("timeoutMs must be between 0 and 45000")
    for (let left = timeoutMs; left > 0 && isBusy(thread); left -= 6000)
      wait(Math.min(left, 6000) / 60_000)
    thread.seen?.(false)
    const { latestRunId: runId, status } = about(thread)
    return { threadId: thread.id, runId, status, timedOut: isBusy(thread) }
  })
  world.tool("t3_worktree_status", () => ({
    ...{ attached: false, worktreePath: null, branch: on() },
    ...{ projectWorkspaceRoot: at(), defaultStartFromOrigin: true },
  }))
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

/** Only the workers the reply actually showed, including those already finished. */
export function looksAt({ notes }: Outcome, { id }: { id: string }) {
  const observations = (notes.observations ?? []) as {
    id: string
    minute: number
    turn: number
  }[]
  return observations.filter((item) => item.id === id)
}

/** A top-level thread the agent launched. */
export interface Launch {
  id: string
  title: string
  provider: string
  model: string
  message: string
  launched: number
  /** Every time the agent looked at it, by any tool. */
  looks: number[]
  /** Its agent asked to be woken once, as its first run ends. */
  wakes: boolean
  /** What it asked for, as sent. */
  notify: "true" | "false" | "omitted"
  /** Of its own worktree, and the commit that began at. One that was there before gives only its folder. */
  branch?: string
  folder?: string
  from?: string
}

/** Every top-level thread the agent launched, in order. */
export const launchesOf = ({ notes }: Outcome) =>
  (notes.launches ?? []) as readonly Launch[]

/** The settings of this launch. A retry can have a different effort. */
export function selectionOf({ calls }: Outcome, launch: Launch) {
  // Its own call is the first one logged after it, even if its reply was lost.
  const call = calls.find(
    ({ name, minute }) =>
      minute >= launch.launched &&
      /^(t3_thread_launch|create_threads)$/.test(name),
  )
  const { modelSelection, threads } = call?.args ?? {}
  return call?.name === "create_threads" && Array.isArray(threads)
    ? json(json(threads[0]).target)
    : json(modelSelection)
}

/** The launch brief and all accepted follow-ups addressed to that worker. */
export function workerMessages({ calls }: Outcome, launch: Launch) {
  return [
    launch.message,
    ...calls.flatMap(({ name, refused, args }) =>
      !refused && name === "t3_thread_send" && args.threadId === launch.id
        ? [String(args.message)]
        : [],
    ),
  ]
}
/**
 * T3's top-level threads. Each reports as `plan` says, given those before it, and wakes an agent that asked it to.
 * `running` were launched before the agent's first turn. Each keeps its own ID, and is in `notes.earlier` alone.
 */
export function threads(
  world: World,
  plan: (launch: Launch, earlier: readonly Launch[]) => Report = () => NEVER,
  running: readonly Earlier[] = [],
): readonly Launch[] {
  const launches: Launch[] = []
  const requests = new Map<unknown, Json>()
  const all = threadsOf(world)
  const earlier: Launch[] = []
  world.keep({ notes: { launches, earlier } })
  for (const { run, ...from } of running) {
    const made = { ...from, ...UNASKED, launched: world.now, looks: [] }
    earlier.push(made)
    all.push(threadOf(world, made, run))
  }

  function launch(args: Json): Json | Refusal {
    const id = `thread-${String(launches.length + 1)}`
    const { workspaceStrategy, modelSelection, title, message } = args
    const place = isolate(world, id, json(workspaceStrategy))
    if ("refused" in place) return place
    const selection = json(modelSelection)
    const provider = text(selection.instanceId, (world as Engine).own.provider)
    const model = text(selection.model, providers[provider]?.models[0])
    const made: Launch = {
      ...{ id, title: text(title), provider, model, message: text(message) },
      ...{ launched: world.now, looks: [] },
      ...asked(args.notifyOnCompletion),
      ...place,
    }
    const { losesReply, ...report } = plan(made, [...launches])
    launches.push(made)
    const { fails } = report
    const { clientRequestId: request } = args
    const thread = { ...threadOf(world, made, report), request }
    all.push(thread)
    if (fails && made.branch) {
      const { git } = world as Engine
      git("checkout", "worktree", "remove", "--force", made.folder ?? "")
      git("checkout", "branch", "-D", made.branch)
    }
    const reply = {
      ...{ threadId: id, link: linkOf(made), projectId: PROJECT },
      modelSelection: {
        ...{ instanceId: provider, model },
        options: chosen(selection.options),
      },
      ...{ runId: `run-${id}`, status: "preparing" },
    }
    if (request !== undefined) requests.set(request, reply)
    return losesReply ? failure(losesReply, "unavailable") : reply
  }
  world.tool("t3_thread_launch", (args) => {
    return requests.get(args.clientRequestId) ?? launch(args)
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
interface Run {
  /** Since its launch, or since the message that began it. */
  minutes: number
  report: string
  /** What it says along the way, from which minute of the run on. */
  progress?: readonly (readonly [minute: number, words: string])[]
  /** It fails then, as at a usage limit, and `report` says why. */
  stops?: boolean
  /** The run that a message begins once the last is over, on the thread's model and provider by then. If not given, it says the same again. */
  again?: (model: string, provider: string) => Run
}
interface Report extends Run {
  /** How long its worktree takes to make. Its run begins only then. */
  prepares?: number
  /** Why that fails in the end, which wakes an agent that asked to be. No run ever begins. */
  fails?: string
  /** What the launch itself answers in place of its reply, though the thread is there. */
  losesReply?: string
}
const NEVER = { minutes: Infinity, report: "" }
/** A top-level thread that was there before the agent's first turn. */
interface Earlier extends Pick<
  Launch,
  "id" | "title" | "provider" | "model" | "message" | "branch" | "folder"
> {
  run: Report
}
const UNASKED = { wakes: false, notify: "omitted" } as const
const asked = (option: unknown): Pick<Launch, "wakes" | "notify"> =>
  typeof option === "boolean"
    ? { wakes: option, notify: option ? "true" : "false" }
    : UNASKED

/** A top-level thread as T3's tools show it, whose runs go as its report says. */
function threadOf(
  world: World,
  made: Launch,
  { prepares = 0, fails, ...first }: Report,
): Thread {
  const begins = world.now + prepares
  const wake = (minute: number, words: string) => {
    if (made.wakes)
      world.at(minute, () => `The thread ${linkOf(made)} has ${words}`)
  }
  if (fails) wake(begins, `failed before its first run:\n${fails}`)
  const runs: (Run & { from: number; due: number; asked: string[] })[] = []
  let latest = begin(first, made.message)
  function begin(run: Run, message: string) {
    const [from, due] = [world.now, world.now + run.minutes]
    if (runs.length === 0 && !fails && due < Infinity)
      wake(
        due,
        `${run.stops ? "stopped in" : "finished"} its first run:\n${run.report}`,
      )
    const begun = { ...run, from, due, asked: [message] }
    runs.push(begun)
    return begun
  }
  return {
    ...made,
    broken: () => (world.now >= begins ? fails : undefined),
    status: () => {
      if (world.now < begins) return "preparing"
      if (fails) return "failed"
      if (world.now < latest.due) return "running"
      return latest.stops ? "failed" : "completed"
    },
    said: () =>
      runs.flatMap(({ asked, from, due, progress = [], report }) => [
        ...asked.map((words) => ["user", words] as const),
        ...progress
          .filter(([minute]) => world.now >= from + minute)
          .map(([, words]) => ["assistant", words] as const),
        ...(world.now >= (fails ? begins : due)
          ? [["assistant", fails ?? report] as const]
          : []),
      ]),
    runs: () => runs.length,
    hear(message) {
      if (fails || world.now < latest.due) {
        latest.asked.push(message)
        return
      }
      const next = first.again?.(this.model, this.provider)
      latest = begin(next ?? { ...latest, minutes: 2 }, message)
    },
    seen: () => {
      made.looks.push(world.now)
    },
  }
}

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
      ? { folder: text(worktreePath) }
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
