import {
  appendFileSync,
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs"
import { basename, dirname, join } from "node:path"
import { setTimeout as wait } from "node:timers/promises"

import { catalogue } from "./catalogue.ts"
import { claude, Limited, mounts, type Seat, signIn, t3Text } from "./clis.ts"
import { base, caps, clis, models, t3 } from "./config.ts"
import {
  type Arm,
  type Attempt,
  type Run,
  stateOf,
  trialFolder,
  type TrialId,
} from "./record.ts"
import type { Case, Outcome } from "./scenario.ts"
import { buildImage, inBox, removeBoxes, trial } from "./trial.ts"
import { git, hash, repository, template } from "./workspace.ts"
import type { Tool } from "./world.ts"

const MINUTE = 60_000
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
  const all = (paths: readonly string[]) =>
    hash(paths.map((path) => readFileSync(path, "utf8")).join("\0"))
  const ours = (glob: string) =>
    all(globSync(join(import.meta.dirname, glob)).sort())
  const folders = batches
    .flatMap(({ cases }) => cases)
    .map(({ set, behaviour }) => `${set}/${behaviour}`)
  return {
    base,
    image: await buildImage(),
    caps: JSON.stringify(caps),
    t3,
    "t3-text": all([t3Text("tools.json"), t3Text("instructions.md")]),
    graders: ours("{{checks,clis,scenario,trial,workspace,world}.ts,kits/*}"),
    ...Object.fromEntries(
      arms.map(({ model }) => [model, JSON.stringify(models[model])]),
    ),
    ...Object.fromEntries(
      folders.map((folder) => [folder, ours(`scenarios/${folder}/*`)]),
    ),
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
  const worker = async () => {
    try {
      for (let id = left.shift(); id; id = left.shift())
        while (stateOf(folder, id) === "owed") await attempt(id)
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
    const { outcome, error } = await settled(arm, scenario, "")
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
    if (secrets().some((secret) => (stream + kept).includes(secret)))
      throw new Error(
        `${trial} held this machine's sign-in, so none of it was kept. Find out how before going on.`,
      )
    const done = late ? "out-of-time" : "finished"
    const entry: Attempt = {
      ...id,
      state: outcome ? done : "broken",
      ...(!outcome && { why: reason(error) }),
      ended: new Date().toISOString(),
      minutes,
      ...used,
    }
    const line = `${JSON.stringify(entry)}\n`
    appendFileSync(join(folder, "attempts.jsonl"), line)
    // Nobody reads why a held-out case failed.
    const shelf = id.set === "dev" ? "" : "sealed"
    write(join(folder, shelf, trial, "stream.jsonl"), stream)
    if (outcome) write(join(folder, trial, "outcome.json"), kept)
    console.log(entry.state, trial, entry.why ?? "")
  }
}

const reason = (error: unknown): string =>
  error instanceof Error
    ? [error.message, ...(error.cause ? [reason(error.cause)] : [])].join(": ")
    : String(error)

function write(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(`${path}.part`, text)
  renameSync(`${path}.part`, path)
}

/** The tokens in this machine's sign-in, to look for and never to show. */
const secrets = () =>
  existsSync(signIn)
    ? (readFileSync(signIn, "utf8").match(/[\w-]{40,}/g) ?? [])
    : []

/** The real thing: each arm's CLI, in boxes labelled with the run that made them. */
export async function sitInBox({ id, pins }: Run): Promise<Sit> {
  const label = `agent-eval=${id}`
  await removeBoxes(label)
  const tools = JSON.parse(readFileSync(t3Text("tools.json"), "utf8")) as Tool[]

  return async ({ commit, model }, scenario, patches) => {
    await signedIn()
    const checkout = await template(commit)
    const skills = globSync(".agents/skills/*/SKILL.md", { cwd: checkout })
    const started = Date.now()
    let seat: Seat | undefined
    let ended: Pick<Sitting, "outcome" | "error">
    try {
      const outcome = await trial(
        {
          scenario,
          patches,
          template: checkout,
          tools,
          hosts: clis[models[model].cli].hosts,
        },
        inBox(pins.image ?? "", label, mounts(model)),
        (room, world) =>
          (seat = claude(
            room,
            world,
            model,
            caps.requests[scenario.size],
            skills.map((path) => basename(dirname(path))),
          )),
      )
      ended = { outcome }
    } catch (error) {
      ended = { error }
    }
    return {
      used: { requests: 0, tokens: 0, price: 0, suspected: false },
      late: false,
      lines: [],
      ...seat,
      ...ended,
      minutes: (Date.now() - started) / MINUTE,
    }
  }
}

/**
 * Waits until the sign-in will outlive a trial. A box that had to renew it could sign its owner out, so an ordinary
 * session on this machine has to.
 */
async function signedIn() {
  const needed = (caps.minutes.trial + 10) * MINUTE
  for (;;) {
    const { claudeAiOauth } = JSON.parse(readFileSync(signIn, "utf8")) as {
      claudeAiOauth: { expiresAt: number }
    }
    if (claudeAiOauth.expiresAt > Date.now() + needed) return
    console.log("Waiting for a session here to renew the sign-in")
    await wait(MINUTE)
  }
}
