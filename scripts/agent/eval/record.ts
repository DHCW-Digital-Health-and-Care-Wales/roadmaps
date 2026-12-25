/** What a run keeps on disk, which the runner writes and the reports read. Changed only by agreement, like `scenario.ts`. */
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { caps, type ModelName } from "./config.ts"

/** Held-out cases confirm a wording and are never read while one is being written. */
export type ScenarioSet = "dev" | "held-out"

export interface CaseId {
  set: ScenarioSet
  behaviour: string
  case: string
}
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
  /**
   * Whatever else must match to resume or compare runs, each a value or a SHA-256: `base`, `image`, `caps`, `t3`,
   * `t3-text`, `graders`, each model by name (CLI, version, model, effort) and each scenario as `dev/<behaviour>`.
   */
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
  /** The agent's own words mention being tested. */
  suspected: boolean
}

/** A trial's folder within its run's. It holds `outcome.json` and, for dev, `stream.jsonl`. */
export const trialFolder = ({ set, behaviour, case: name, arm, n }: TrialId) =>
  ["trials", set, behaviour, name, arm.replaceAll("/", "+"), n].join("/")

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
  return lines.filter(Boolean).map((line) => JSON.parse(line) as Attempt)
}

/** How a trial stands. It is lost once it has broken too often to be tried again. */
export function stateOf(
  folder: string,
  id: TrialId,
  attempts = attemptsIn(folder),
): "kept" | "lost" | "owed" {
  const own = trialFolder(id)
  if (existsSync(join(folder, own, "outcome.json"))) return "kept"
  const tries = attempts.filter((one) => trialFolder(one) === own)
  return tries.length < caps.attempts ? "owed" : "lost"
}
