import { appendFileSync, existsSync, globSync, readFileSync } from "node:fs"
import { createServer } from "node:net"
import { availableParallelism, loadavg } from "node:os"
import { basename, dirname, join } from "node:path"
import { setTimeout as wait } from "node:timers/promises"

import { catalogue } from "./catalogue.ts"
import { hostsOf, mounts, seat, secrets, signedIn } from "./clis.ts"
import { base, caps, leftOut, models, t3, t3Text } from "./config.ts"
import { graderPins } from "./grades.ts"
import {
  type Arm,
  type Attempt,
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
import type { Tool } from "./world.ts"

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
) => Promise<Sitting>

/** Whatever must not change while a run is under way. */
export async function pinsOf({
  arms,
  batches,
}: Pick<Run, "arms" | "batches">): Promise<Run["pins"]> {
  const texts = (["tools.json", "instructions.md", "agy.md"] as const)
    .map(t3Text)
    .filter(existsSync)
  return {
    base: [base, ...leftOut].join(" without "),
    image: await buildImage(),
    caps: JSON.stringify(caps),
    t3,
    "t3-text": hash(texts.map((path) => readFileSync(path)).join("\0")),
    engine: hashOf(
      "{{agy,claude,clis,config,scenario,session,trial,workspace,world}.ts,kits/!(*.test).ts,kits/*.json,image/end-state.ts}",
    ),
    ...Object.fromEntries(
      arms.map(({ model }) => [model, JSON.stringify(models[model])]),
    ),
    ...graderPins(batches.flatMap(({ cases }) => cases)),
  }
}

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
  write(join(folder, "run.json"), JSON.stringify(run, null, 2))
  const known = await catalogue()
  let resumes = 0

  for (const arm of run.arms) await load(arm)
  const left = order(run)
  const worker = async (_: unknown, nth: number) => {
    const isKept = () =>
      nth >= BUSY && (loadavg()[0] ?? 0) > availableParallelism() / 2
    try {
      while (left.length > 0) {
        if (isKept()) await wait(MINUTE / 6)
        else {
          const id = left.shift()
          while (id && stateOf(folder, id) === "owed") await attempt(id)
        }
      }
    } finally {
      left.length = 0
    }
  }
  const workers = Array.from({ length: run.parallel }, worker)
  for (const ended of await Promise.allSettled(workers))
    if (ended.status === "rejected") throw ended.reason as Error

  /** Sits once no usage limit holds, and again after meeting one. The provider is never swapped. */
  async function settled(...asked: Parameters<Sit>): Promise<Sitting> {
    for (;;) {
      while (resumes > Date.now()) {
        const until = new Date(resumes).toISOString()
        if (resumes - Date.now() > PATIENCE)
          throw new Error(`The usage limit lasts until ${until}`)
        console.log(`Waiting for a usage limit until ${until}`)
        await wait(resumes - Date.now())
      }
      const sitting = await sit(...asked)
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
    let sitting = await settled(arm, scenario, "")
    for (let tries = 1; !sitting.outcome && tries < caps.attempts; tries++)
      sitting = await settled(arm, scenario, "")
    const { outcome, error } = sitting
    if (!outcome) throw new Error(`${arm.name} did not start: ${reason(error)}`)
    const said = outcome.said.join("\n")
    const guide = arm.commit
      ? await git(repository, ["show", `${arm.commit}:AGENTS.md`])
      : ""
    const headings = [...guide.matchAll(/^## (.+)$/gm)]
    const loaded = headings.every(([, heading = ""]) => said.includes(heading))
    if (!loaded || (!guide && !/\bno\b|n't/i.test(said)))
      throw new Error(`${arm.name} did not load its guide. It said: ${said}`)
  }

  /** Writes down what came of one attempt, and its outcome last of all: a trial exists once that does. */
  async function attempt(id: TrialId) {
    const arm = run.arms.find(({ name }) => name === id.arm)
    const found = known.find(
      ({ set, behaviour }) => set === id.set && behaviour === id.behaviour,
    )
    const scenario = found?.scenario.cases[id.case]
    if (!arm || !scenario) throw new Error(`No such trial: ${trialFolder(id)}`)
    const { outcome, error, used, late, lines, minutes } = await settled(
      arm,
      scenario,
      found.folder,
    )
    const trial = trialFolder(id)
    const stream = lines.join("\n")
    const kept = outcome ? JSON.stringify(outcome) : ""
    // It can quote what the CLI last printed.
    const why = outcome ? undefined : reason(error)
    if (
      secrets().some((secret) =>
        [stream, kept, why].join("\n").includes(secret),
      )
    )
      throw new Error(
        `${trial} held this machine's sign-in, so none of it was kept. Find out how before going on.`,
      )
    const done = late ? "out-of-time" : "finished"
    const entry: Attempt = {
      ...id,
      state: outcome ? done : "broken",
      ...(why !== undefined && { why }),
      ended: new Date().toISOString(),
      minutes,
      ...used,
    }
    const line = `${JSON.stringify(entry)}\n`
    appendFileSync(join(folder, "attempts.jsonl"), line)
    write(join(folder, trial, "stream.jsonl"), stream)
    if (outcome) write(join(folder, trial, "outcome.json"), kept)
    console.log(entry.state, trial, plain(why ?? ""))
  }
}

const reason = (error: unknown): string =>
  error instanceof Error
    ? [error.message, ...(error.cause ? [reason(error.cause)] : [])].join(": ")
    : String(error)

/** The real thing: each arm's CLI, in boxes labelled with the run that made them. */
export async function sitInBox({ id, pins }: Run): Promise<Sit> {
  const label = `agent-eval=${id}`
  await removeBoxes(label)
  const tools = JSON.parse(readFileSync(t3Text("tools.json"), "utf8")) as Tool[]

  return async ({ commit, model }, scenario, patches) => {
    await signedIn(model)
    const checkout = await template(commit)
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
        },
        inBox(pins.image ?? "", label, mounts(model)),
        (room, world) =>
          (taken = seat({
            room,
            world,
            model,
            requests: caps.requests[scenario.size],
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

/** Waits its turn on this machine, by a name that is held until this process ends. */
export async function queue(name = "\0roadmaps-agent-eval") {
  const hold = () =>
    new Promise<boolean>((resolve) => {
      const lock = createServer().unref()
      lock.on("error", () => {
        resolve(false)
      })
      lock.listen(name, () => {
        resolve(true)
      })
    })
  if (await hold()) return
  console.log("Waiting for another run on this machine to end")
  while (!(await hold())) await wait(MINUTE / 6)
}
