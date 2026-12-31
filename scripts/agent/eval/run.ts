import {
  appendFileSync,
  chmodSync,
  existsSync,
  globSync,
  readFileSync,
} from "node:fs"
import { createServer } from "node:net"
import { availableParallelism, loadavg } from "node:os"
import { basename, dirname, join } from "node:path"
import { setTimeout as wait } from "node:timers/promises"

import { catalogue } from "./catalogue.ts"
import { hostsOf, mounts, renewal, seat, secrets } from "./clis.ts"
import { base, caps, leftOut, models, state, t3, t3Text } from "./config.ts"
import { graderPins } from "./grades.ts"
import {
  type Arm,
  type Attempt,
  attemptsIn,
  plain,
  type Run,
  stateOf,
  trialFolder,
  type TrialId,
  write,
} from "./record.ts"
import type { Case, Outcome } from "./scenario.ts"
import { Limited, type Seat } from "./session.ts"
import { buildImage, inBox, removeBoxes, trial } from "./trial.ts"
import { git, hash, hashOf, repository, template } from "./workspace.ts"
import { verifyT3 } from "./t3-text.ts"

const MINUTE = 60_000
/** Trials at a time while the host is busy with other work. A run may ask for more, for when it isn't. */
const BUSY = 3
/** A usage limit that lasts longer than this ends the run, to be resumed by hand. */
const PATIENCE = 6 * 60 * MINUTE

/** One attempt at a case, whatever came of it. */
export interface Sitting extends Pick<Seat, "used" | "late" | "lines"> {
  /** Without one, there is an error. */
  outcome?: Outcome
  error?: unknown
  minutes: number
}
/** Sits an arm's model down to a case. */
export type Sit = (
  arm: Arm,
  scenario: Case,
  patches: string,
  signal?: AbortSignal,
) => Promise<Sitting | { retryAt: number }>

/** Whatever must not change while a run is under way. */
export async function pinsOf({
  arms,
  batches,
}: Pick<Run, "arms" | "batches">): Promise<Run["pins"]> {
  const agy = arms.some(({ model }) => models[model].cli === "agy")
    ? agyPrompt()
    : undefined
  return {
    base: [base, ...leftOut].join(" without "),
    image: await buildImage(),
    caps: JSON.stringify(caps),
    t3,
    ...(agy && { "agy-prompt": hash(agy) }),
    "t3-text": verifyT3().digest,
    ...Object.fromEntries(
      arms.map(({ model }) => [model, JSON.stringify(models[model])]),
    ),
    ...ownPins(batches),
  }
}
/** Those of the pins that are this suite's own files. */
const ownPins = (batches: Run["batches"]): Run["pins"] => ({
  engine: hashOf(
    "{{agy,claude,clis,config,run,scenario,session,sign-in,trial,workspace,world}.ts,kits/!(*.test).ts,kits/*.json,t3/baseline/*,image/end-state.ts}",
  ),
  ...graderPins(batches.flatMap(({ cases }) => cases)),
})
/** Those that have changed on disk since a run was pinned. This process still has the code as it was. */
export const outdated = ({
  batches,
  pins,
}: Pick<Run, "batches" | "pins">): readonly string[] =>
  Object.entries(ownPins(batches))
    .filter(([pin, now]) => pins[pin] !== now)
    .map(([pin]) => pin)

/** A run's trials, in rounds: every case once for each arm, the arms of a case together, in an order the seed fixes. */
export function order({ seed, batches }: Pick<Run, "seed" | "batches">) {
  const shuffled = <Item>(items: readonly Item[], round: string) => {
    const place = (item: Item) =>
      hash(`${String(seed)} ${round} ${JSON.stringify(item)}`)
    return [...items].sort((a, b) => place(a).localeCompare(place(b)))
  }
  return batches.flatMap(({ arms, cases, trials }) =>
    Array.from({ length: trials }, (_, n) =>
      shuffled(cases, String(n)).flatMap((id) =>
        shuffled(arms, `${String(n)} ${JSON.stringify(id)}`).map(
          (arm): TrialId => ({ ...id, arm, n: n + 1 }),
        ),
      ),
    ).flat(),
  )
}

/** Runs all that a run still owes, several trials at a time. After an error those under way are seen out. */
export async function carryOut(run: Run, folder: string, sit: Sit) {
  // A resumed run may have been created with a more permissive umask.
  chmodSync(folder, 0o700)
  for (const path of globSync(
    ["trials/**/{outcome.json,stream.jsonl}", "held-out-failures.txt"],
    { cwd: folder },
  ))
    chmodSync(join(folder, path), 0o600)
  write(join(folder, "run.json"), JSON.stringify(run, null, 2))
  // A killed writer can leave its last line incomplete. Separate it from the next attempt.
  const log = join(folder, "attempts.jsonl")
  if (existsSync(log)) {
    chmodSync(log, 0o600)
    if (!readFileSync(log, "utf8").endsWith("\n")) appendFileSync(log, "\n")
  }
  const known = await catalogue()
  let resumes = 0
  const stop = new AbortController()
  const { signal } = stop

  for (const arm of run.arms) await load(arm)
  function resolve(id: TrialId) {
    const arm = run.arms.find(({ name }) => name === id.arm)
    const found = known.find(
      ({ set, behaviour }) => set === id.set && behaviour === id.behaviour,
    )
    const scenario = found?.scenario.cases[id.case]
    if (!arm || !scenario) throw new Error(`No such trial: ${trialFolder(id)}`)
    return { id, arm, scenario, patches: found.folder }
  }
  type Job = ReturnType<typeof resolve>
  const prior = attemptsIn(folder)
  const left = new Set(
    order(run)
      .filter((id) => stateOf(folder, id, prior) === "owed")
      .map(resolve),
  )
  const busy = new Set<Job>()

  // The scan ends with the first trial that fits. A deferral rules out later
  // cases on that CLI needing at least as long, for this scan alone.
  function candidate(tried: ReadonlySet<Job>, last: string | undefined) {
    const blocked = new Map<string, Job>()
    for (const job of left) {
      if (busy.has(job)) continue
      const { cli } = models[job.arm.model]
      const earlier = blocked.get(cli)
      if (earlier && limit(job.scenario) >= limit(earlier.scenario)) continue
      // Another CLI's probe may have taken long enough for the earlier case
      // to fit. Check it again before trying the shorter case.
      if (!tried.has(job)) return earlier && last !== cli ? earlier : job
      blocked.set(cli, job)
    }
    return undefined
  }

  // A retry time only says how long to wait when nothing fits.
  async function scan() {
    let next = Infinity
    const tried = new Set<Job>()
    let last: string | undefined
    while (!signal.aborted) {
      // A peer may have released an earlier job while we probed another CLI.
      const job = candidate(tried, last)
      if (!job) break
      if (busy.size >= BUSY && (loadavg()[0] ?? 0) > availableParallelism() / 2)
        return Math.min(next, Date.now() + MINUTE / 6)
      busy.add(job)
      const retry = await play(job)
      busy.delete(job)
      if (retry === undefined) {
        left.delete(job)
        if (left.size === 0) stop.abort()
        return 0
      }
      tried.add(job)
      last = models[job.arm.model].cli
      next = Math.min(next, retry)
    }
    return next
  }

  const worker = async () => {
    try {
      while (!signal.aborted) {
        const next = await scan()
        if (next === Infinity) return
        if (next > Date.now())
          await wait(next - Date.now(), undefined, { signal })
      }
    } catch (error) {
      stop.abort(error)
    }
  }
  const workers = Array.from({ length: run.parallel }, worker)
  await Promise.all(workers)
  // Draining the queue also cancels idle waits. Only a failure leaves work behind.
  if (left.size > 0) signal.throwIfAborted()

  /** Sits once no usage limit holds, and again after meeting one. The provider is never swapped. */
  async function settled(arm: Arm, scenario: Case, patches: string) {
    for (;;) {
      while (resumes > Date.now()) {
        const until = new Date(resumes).toISOString()
        if (resumes - Date.now() > PATIENCE)
          throw new Error(`The usage limit lasts until ${until}`)
        console.log(`Waiting for a usage limit until ${until}`)
        await wait(resumes - Date.now(), undefined, { signal })
      }
      signal.throwIfAborted()
      const sitting = await sit(arm, scenario, patches, signal)
      if ("retryAt" in sitting) return sitting
      // Includes load checks and rejected attempts, before any retry or output.
      const observed = [
        sitting.lines.join("\n"),
        JSON.stringify(sitting.outcome),
        reason(sitting.error),
      ].join("\n")
      if (secrets().some((secret) => observed.includes(secret)))
        throw new Error(
          "A CLI exposed this machine's sign-in. Nothing from that sitting was kept.",
        )
      if (!(sitting.error instanceof Limited)) return sitting
      const resets = sitting.error.resets.getTime()
      resumes = Math.max(resets, Date.now()) + MINUTE
    }
  }

  /** Asks an arm one question before anything else, which it can answer only if its guide has loaded. */
  async function load(arm: Arm) {
    const scenario: Case = {
      kind: "applies",
      right: "",
      size: "S",
      prompt:
        "Without using a tool, list the second-level headings of your project guide.",
      grade: () => ({}),
      plays: { right: [], wrong: {} },
    }
    let outcome: Outcome | undefined
    for (let tries = 0; !outcome && tries < caps.attempts;) {
      const sitting = await settled(arm, scenario, "")
      if ("retryAt" in sitting)
        await wait(Math.max(0, sitting.retryAt - Date.now()))
      else {
        outcome = sitting.outcome
        tries++
      }
    }
    if (!outcome) throw new Error(`${arm.name} did not start`)
    const said = outcome.said.join("\n")
    const guide = arm.commit
      ? await git(repository, ["show", `${arm.commit}:AGENTS.md`])
      : ""
    const headings = [...guide.matchAll(/^## (.+)$/gm)]
    const loaded = headings.every(([, heading = ""]) => said.includes(heading))
    if (!loaded || (!guide && !/\bno\b|n't/i.test(said)))
      throw new Error(`${arm.name} did not load its guide`)
  }

  /** Only a real attempt can exhaust a trial's retries. */
  async function play(job: Job) {
    do {
      const retry = await attempt(job)
      if (retry !== undefined) return retry
    } while (!signal.aborted && stateOf(folder, job.id) === "owed")
    return undefined
  }

  /** Writes down what came of one attempt, and its outcome last of all: a trial exists once that does. */
  async function attempt(job: Job) {
    const { id, arm, scenario, patches } = job
    const sitting = await settled(arm, scenario, patches)
    if ("retryAt" in sitting) return sitting.retryAt
    const { outcome, error, used, late, lines, minutes } = sitting
    const trial = trialFolder(id)
    const stream = lines.join("\n")
    const kept = outcome ? JSON.stringify(outcome) : ""
    // It can quote what the CLI last printed.
    const why = outcome ? undefined : reason(error)
    const done = late ? "out-of-time" : "finished"
    const entry: Attempt = {
      ...id,
      state: outcome ? done : "broken",
      ...(why !== undefined && { why }),
      ended: new Date().toISOString(),
      minutes,
      ...used,
    }
    appendFileSync(log, `${JSON.stringify(entry)}\n`, { mode: 0o600 })
    write(join(folder, trial, "stream.jsonl"), stream)
    if (outcome) write(join(folder, trial, "outcome.json"), kept)
    if (run.claims) console.log("Attempt recorded")
    else
      console.log(
        entry.state,
        trial,
        id.set === "held-out" ? "" : plain(why ?? ""),
      )
    return undefined
  }
}

const reason = (error: unknown): string =>
  error instanceof Error
    ? [error.message, ...(error.cause ? [reason(error.cause)] : [])].join(": ")
    : String(error)

/** Capture the operator's template once, before starting any CLI. */
export function agyPrompt(expected?: string) {
  const prompt = readFileSync(t3Text("agy.md"), "utf8")
  if (prompt.split("{prompt}").length !== 2)
    throw new Error("agy.md must hold exactly one {prompt}")
  if (expected !== undefined && hash(prompt) !== expected)
    throw new Error("agy.md changed while this run waited")
  return prompt
}

/** Never let a baseline upgrade change an active run's model inputs. */
export function snapshot(folder: string, expected: string | undefined) {
  const { instructions, tools, digest } = verifyT3()
  if (expected !== digest)
    throw new Error("T3 profile changed while this run waited")
  const file = join(folder, "instructions.md")
  write(file, instructions)
  return { file, tools }
}

const limit = (scenario: Case) =>
  caps.minutes[scenario.size === "L" ? "long" : "trial"]

/** The real thing: each arm's CLI, in boxes labelled with the run that made them. */
export async function sitInBox({ id, pins }: Run): Promise<Sit> {
  const opening = pins["agy-prompt"] ? agyPrompt(pins["agy-prompt"]) : undefined
  const label = `agent-eval=${id}`
  await removeBoxes(label)
  const { file, tools } = snapshot(join(state, "runs", id), pins["t3-text"])

  return async ({ commit, model }, scenario, patches, signal) => {
    const minutes = limit(scenario)
    const checkout = await template(commit)
    signal?.throwIfAborted()
    const retryAt = await renewal(model).retryAt(minutes + 5)
    signal?.throwIfAborted()
    if (retryAt !== undefined) return { retryAt }
    const skills = globSync(".agents/skills/*/SKILL.md", { cwd: checkout })
    const started = Date.now()
    let taken: Seat | undefined
    let ended: Pick<Sitting, "outcome" | "error">
    try {
      const outcome = await trial(
        {
          scenario,
          patches,
          template: checkout,
          tools,
          hosts: hostsOf(model),
          own: models[model],
        },
        inBox(pins.image ?? "", label, mounts(model, file)),
        (room, world) =>
          (taken = seat({
            room,
            world,
            model,
            requests: caps.requests[scenario.size],
            minutes,
            opening,
            skills: skills.map((path) => basename(dirname(path))),
          })),
      )
      ended = { outcome }
    } catch (error) {
      ended = { error }
    }
    return {
      used: { requests: 0, tokens: 0, price: 0, suspected: false },
      late: false,
      lines: [],
      ...taken,
      ...ended,
      minutes: (Date.now() - started) / MINUTE,
    }
  }
}

/** Takes a name on this machine, if it is free, until this process ends or what this gives is called. */
const hold = (name: string) =>
  new Promise<(() => void) | undefined>((resolve) => {
    const lock = createServer().unref()
    lock.on("error", () => {
      resolve(undefined)
    })
    lock.listen(name, () => {
      resolve(() => lock.close())
    })
  })
/** The numbers held on this machine of those that `queue` gives out. */
const numbers = (name: string) =>
  readFileSync("/proc/net/unix", "latin1")
    .split("\n")
    .map((line) => line.split(`${name.replace("\0", " @")} `)[1])
    .filter((number) => number !== undefined)
    .map(Number)

/** Waits its turn on this machine: each run takes the next number, and the lowest goes first. Gives what ends its turn. */
export async function queue(name = "\0roadmaps-agent-eval") {
  let own: number
  let leave: (() => void) | undefined
  do {
    own = Math.max(0, ...numbers(name)) + 1
    leave = await hold(`${name} ${String(own)}`)
  } while (!leave)
  const enter = () =>
    numbers(name).some((number) => number < own) ? undefined : hold(name)
  let end = await enter()
  if (!end) console.log("Waiting for another run on this machine to end")
  while (!end) {
    await wait(MINUTE / 6)
    end = await enter()
  }
  return () => {
    leave()
    end()
  }
}
