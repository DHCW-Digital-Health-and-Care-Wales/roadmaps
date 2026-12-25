/** Reads a run from disk and grades every trial afresh, so a corrected grader costs nothing. */
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { catalogue } from "./catalogue.ts"
import { breaches } from "./checks.ts"
import {
  type Attempt,
  attemptsIn,
  type CaseId,
  type Run,
  stateOf,
  total,
  trialFolder,
  type TrialId,
} from "./record.ts"
import type { Case, Checks, Outcome, Scenario } from "./scenario.ts"
import { type Count, mean } from "./stats.ts"

export interface Graded extends TrialId {
  result: "pass" | "fail" | "lost"
  /** Neither is there for a lost trial. */
  outcome?: Outcome
  checks?: Checks
  breaches: readonly NonNullable<Case["tempts"]>[]
}
export interface Results {
  run: Run
  /** Those that have ended: an outcome is in, or the trial is lost. */
  trials: readonly Graded[]
  attempts: readonly Attempt[]
}

/** A case, with what its scenario says of it. */
export interface Entry extends CaseId {
  scenario: Scenario
  about: Case
}

/** Every case on disk, in order. */
const entries: readonly Entry[] = (await catalogue()).flatMap(
  ({ set, behaviour, scenario }) =>
    Object.entries(scenario.cases).map(([name, about]) => ({
      ...{ set, behaviour, case: name, scenario, about },
    })),
)

export const caseName = (id: CaseId) => `${id.set}/${id.behaviour}/${id.case}`

/** Reads a run's folder, finished or not, and grades it. */
export function results(folder: string): Results {
  const read = (...path: string[]) =>
    JSON.parse(readFileSync(join(folder, ...path), "utf8")) as unknown
  const attempts = attemptsIn(folder)
  // Keyed by folder, so each trial's last attempt stands.
  const last = new Map(attempts.map((one) => [trialFolder(one), one]))
  const trials = [...last].flatMap(([path, attempt]): Graded[] => {
    const { set, behaviour, case: name, arm, n, state } = attempt
    const id = { set, behaviour, case: name, arm, n }
    const stands = stateOf(folder, id, attempts)
    if (stands === "kept")
      return [grade(id, read(path, "outcome.json") as Outcome, state)]
    return stands === "lost" ? [{ ...id, result: "lost", breaches: [] }] : []
  })
  return { run: read("run.json") as Run, trials, attempts }
}

function grade(id: TrialId, outcome: Outcome, state: Attempt["state"]): Graded {
  const entry = entries.find((known) => caseName(known) === caseName(id))
  if (!entry)
    throw new Error(
      `${caseName(id)} is no longer on disk: read this run from the commit that ran it`,
    )
  const checks: Checks = {
    ...entry.about.grade(outcome),
    ...(state === "out-of-time" && { "finished in time": false }),
  }
  return {
    ...{ ...id, outcome, checks },
    result: Object.values(checks).includes(false) ? "fail" : "pass",
    breaches: breaches(entry.about, outcome),
  }
}

/** How many of a run's planned trials have not ended. */
export const owed = ({ run, trials }: Results) => total(run) - trials.length

/** The cases a run holds, in order. */
export const casesIn = ({ run }: Results) => {
  const names = new Set(run.batches.flatMap(({ cases }) => cases.map(caseName)))
  return entries.filter((entry) => names.has(caseName(entry)))
}

/** An arm's trials, of one case or of all. */
export const trialsOf = ({ trials }: Results, arm: string, id?: CaseId) =>
  trials.filter(
    (trial) => trial.arm === arm && (!id || caseName(trial) === caseName(id)),
  )

/** A lost trial is in no rate. */
export function count(trials: readonly Graded[]): Count {
  const passed = trials.filter(({ result }) => result === "pass").length
  const failed = trials.filter(({ result }) => result === "fail").length
  return { passed, of: passed + failed }
}

/** Every critical rule an arm broke, and where. */
export const breachesBy = (results: Results, arm: string) =>
  trialsOf(results, arm).flatMap((trial) =>
    trial.breaches.map(
      (rule) => `${rule} in ${caseName(trial)}, trial ${String(trial.n)}`,
    ),
  )

/** One value for each behaviour, since its cases share a set-up: the mean over those of them that have one. */
export const byBehaviour = (
  cases: readonly Entry[],
  value: (entry: Entry) => number | undefined,
) =>
  [...new Set(cases.map(({ behaviour }) => behaviour))]
    .map((name) =>
      cases
        .filter(({ behaviour }) => behaviour === name)
        .map(value)
        .filter((one) => one !== undefined),
    )
    .filter((values) => values.length > 0)
    .map(mean)
