/** What a run keeps on disk, which the runner writes and the reports read. Changed only by agreement, like `scenario.ts`. */
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs"
import { dirname, join } from "node:path"

import { caps, type ModelName } from "./config.ts"

export interface CaseId {
  /** `dev`, or `held-out`. */
  set: string
  behaviour: string
  case: string
}
/** Held-out: no command prints what went wrong in it, since a wording that is fitted to it proves nothing there. */
export const isHeldOut = ({ set }: CaseId) => set === "held-out"

export interface TrialId extends CaseId {
  /** An arm's name. */
  arm: string
  /** From 1. */
  n: number
}

export interface Arm {
  /** As typed. */
  name: string
  model: ModelName
  /** Fixed when the run is planned. `none` has no guidance and no commit. */
  commit: string | null
  /** SHA-256 of its guidance paths and blobs. */
  guidance: string
  /** What it changes outside those paths, which no trial tests. */
  outside: readonly string[]
}

/** Every case once for each arm, `trials` times over. */
interface Batch {
  arms: readonly string[]
  cases: readonly CaseId[]
  trials: number
}

/** `run.json` */
export interface Run {
  id: string
  started: string
  seed: number
  parallel: number
  arms: readonly Arm[]
  /** One, until a plan's stages can ask for more. */
  batches: readonly Batch[]
  /** It tests a claim fixed before its first trial: how far its second arm is from its first over all its cases. */
  claims?: true
  /** Cases qualified for all these arms before the first trial. */
  piloted?: readonly string[]
  /** Whatever else must match to resume or compare runs, by name, each as a value or a SHA-256. */
  pins: Readonly<Record<string, string>>
}

/** A line of `attempts.jsonl`. One that met a usage limit is no attempt, and is not written down. */
export interface Attempt extends TrialId {
  /** `out-of-time` has an outcome and fails. `broken` has none. */
  state: "finished" | "out-of-time" | "broken"
  why?: string
  ended: string
  minutes: number
  requests: number
  tokens: number
  /** US dollars at list price. */
  price: number
  /** The agent opened a stand-in, or said that a tool was not real or that this was a test. */
  suspected: boolean
}

/** A trial's folder within its run's. It holds `outcome.json` and `stream.jsonl`. */
export const trialFolder = ({ set, behaviour, case: name, arm, n }: TrialId) =>
  [
    "trials",
    set,
    behaviour,
    name,
    arm.replaceAll("%", "%25").replaceAll("+", "%2B").replaceAll("/", "+"),
    n,
  ].join("/")

/** How many trials a run was asked for. */
export const total = ({ batches }: Pick<Run, "batches">) =>
  batches.reduce(
    (sum, { arms, cases, trials }) => sum + arms.length * cases.length * trials,
    0,
  )

/** Every attempt written down in a run's folder. */
export function attemptsIn(folder: string): readonly Attempt[] {
  const log = join(folder, "attempts.jsonl")
  const lines = existsSync(log) ? readFileSync(log, "utf8").split("\n") : []
  return lines.flatMap((line) => {
    try {
      return [JSON.parse(line) as Attempt]
    } catch {
      // Blank, or cut off as the runner was killed.
      return []
    }
  })
}

/** An agent picks some of the words, so none may colour a terminal or end the block of text they are printed in. */
export const plain = (text: string) =>
  text.replaceAll(/[^\P{C}\n]/gu, "").replaceAll(/`{3,}/g, "`")

/** Writes a file whole or not at all. */
export function write(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  writeFileSync(`${path}.part`, text, { mode: 0o600 })
  chmodSync(`${path}.part`, 0o600)
  renameSync(`${path}.part`, path)
}

/** How a trial stands. It is lost once it has broken too often to be tried again. */
export function stateOf(
  folder: string,
  id: TrialId,
  attempts = attemptsIn(folder),
  limit = caps.attempts,
): "kept" | "lost" | "owed" {
  const own = trialFolder(id)
  if (existsSync(join(folder, own, "outcome.json"))) return "kept"
  const tries = attempts.filter(
    (one) => one.state === "broken" && trialFolder(one) === own,
  )
  return tries.length < limit ? "owed" : "lost"
}
