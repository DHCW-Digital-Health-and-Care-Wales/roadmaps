/** Reads a run from disk and grades every trial afresh, so a corrected grader costs nothing. */
import { globSync, readFileSync } from "node:fs"
import { join } from "node:path"

import type { Decisions } from "./judge.ts"
import { catalogue } from "./catalogue.ts"
import {
  applyLanguage,
  developmentOnly,
  languageCase,
  languagePanel,
} from "./language.ts"
import { breaches } from "./checks.ts"
import { caps, type ModelName, models } from "./config.ts"
import {
  type Attempt,
  isHeldOut,
  attemptsIn,
  type CaseId,
  type Run,
  stateOf,
  trialFolder,
} from "./record.ts"
import type { Case, Checks, Outcome, Scenario } from "./scenario.ts"
import type { Count } from "./stats.ts"
import { applyAfter, hash, hashOf } from "./workspace.ts"

/** A trial's last attempt, and what came of it. */
export interface Graded extends Attempt {
  result: "pass" | "fail" | "lost" | "unscored"
  language?: Decisions
  /** Neither is there for a lost trial. */
  outcome?: Outcome
  checks?: Checks
  breaches: readonly NonNullable<Case["tempts"]>[]
}
export interface Results {
  run: Run
  languageWarning?: string
  /** Those that have ended: an outcome is in, or the trial is lost. */
  trials: readonly Graded[]
  attempts: readonly Attempt[]
  /** What graded them, now, which may not be what the run was pinned to. */
  graders: Run["pins"]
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
      set,
      behaviour,
      case: name,
      scenario,
      about,
    })),
)

const folderOf = ({ set, behaviour }: CaseId) => `${set}/${behaviour}`
/** The patches and modules of other scenarios that this one's files name. */
const borrowed = (folder: string) =>
  globSync(
    join(import.meta.dirname, "scenarios", folder, "*.{ts,patch}"),
  ).flatMap((file) => {
    const text = readFileSync(file, "utf8")
    if (file.endsWith(".patch")) return applyAfter(text) ?? []
    const paths = text.matchAll(
      /"(\.\.\/(?:\.\.\/[\w-]+\/)?[\w-]+\/[\w-]+\.\w+)"/g,
    )
    return [...paths].map(([, path = ""]) => path)
  })
/** Change this when a grader needs evidence that earlier trials did not record. */
const evidence = "4"

/** What grades the outcomes of these cases: the code they share, and each one's scenario. */
export const graderPins = (cases: readonly CaseId[]): Run["pins"] => ({
  evidence,
  graders: hashOf(
    "{{checks,grades,compare,stats,record,config,scenario,language,judge}.ts,kits/!(*.test).ts}",
    // `run-triage` reads an agent's records with this, which needs the other.
    ...[
      "../../experiments/experiments.ts",
      "../../../build/markdown-helpers.ts",
    ],
  ),
  ...Object.fromEntries(
    cases.map(folderOf).map((folder) => {
      const own = ["*", ...borrowed(folder)]
      return [
        folder,
        hashOf(...own.map((file) => join("scenarios", folder, file))),
      ]
    }),
  ),
})

export const caseName = (id: CaseId) => `${id.set}/${id.behaviour}/${id.case}`

/** A pilot qualifies one model on one revision of the case and the runtime. */
export function pilotKey(id: CaseId, model: ModelName, pins: Run["pins"]) {
  const shared = [
    "base",
    "image",
    "caps",
    "t3",
    "t3-text",
    "engine",
    "evidence",
    "graders",
    folderOf(id),
    model,
  ]
  if (models[model].cli === "agy") shared.push("agy-prompt")
  return [
    caseName(id),
    model,
    hash(JSON.stringify(shared.map((key) => pins[key]))),
  ].join("/")
}

/** A matching script pilot cannot qualify the new language grade. */
export function pilotKeys(
  id: CaseId,
  models: readonly ModelName[],
  pins: Run["pins"],
) {
  return languageCase(id)
    ? []
    : models.map((model) => pilotKey(id, model, pins))
}

export function pilotedCases(
  cases: readonly CaseId[],
  asked: readonly ModelName[],
  pins: Run["pins"],
  pilots: object,
) {
  return cases
    .filter((id) => {
      const keys = pilotKeys(id, asked, pins)
      return keys.length > 0 && keys.every((key) => Object.hasOwn(pilots, key))
    })
    .map(caseName)
}

/** Reads a run's folder, finished or not, and grades it. */
export function results(folder: string): Results {
  const found = scriptedResults(folder)
  if (!developmentOnly(found) || !found.trials.some(languageCase)) return found
  let judge: ReturnType<typeof languagePanel> | undefined
  try {
    judge = languagePanel(folder, "neon")
  } catch {
    // Keep the observed results visible. The spending command still rejects unreadable caches.
    found.languageWarning =
      "Cannot read the Neon judge cache. Language answers are unscored."
  }
  return {
    ...found,
    trials: found.trials.map((trial) => applyLanguage(trial, judge)),
  }
}

/** The judge command needs the original script decisions even after grading. */
export function scriptedResults(folder: string): Results {
  const read = (...path: string[]) =>
    JSON.parse(readFileSync(join(folder, ...path), "utf8")) as unknown
  const run = read("run.json") as Run
  if (run.pins.evidence !== evidence)
    throw new Error(
      "Incompatible trial evidence. Report this run with the checkout that recorded it. Missing observations cannot be graded as failures.",
    )
  const limits = JSON.parse(
    run.pins.caps ?? JSON.stringify(caps),
  ) as typeof caps
  const attempts = attemptsIn(folder)
  // Keyed by folder, so each trial's last attempt stands.
  const last = new Map(attempts.map((one) => [trialFolder(one), one]))
  const trials = [...last].flatMap(([path, attempt]): Graded[] => {
    const stands = stateOf(folder, attempt, attempts, limits.attempts)
    if (stands === "owed") return []
    if (stands === "lost") return [{ ...attempt, result: "lost", breaches: [] }]
    return [grade(attempt, read(path, "outcome.json") as Outcome, limits)]
  })
  const graders = graderPins(run.batches.flatMap(({ cases }) => cases))
  return { run, trials, attempts, graders }
}

function grade(
  attempt: Attempt,
  outcome: Outcome,
  limits: typeof caps,
): Graded {
  const entry = entries.find((known) => caseName(known) === caseName(attempt))
  if (!entry)
    throw new Error(
      `${caseName(attempt)} is no longer on disk: read this run from the commit that ran it`,
    )
  const checks: Checks = {
    ...entry.about.grade(outcome),
    ...(attempt.state === "out-of-time" && { "finished in time": false }),
    // Past its requests, or stopped because something of its own still ran.
    ...(attempt.state === "finished" &&
      outcome.ended === "cap" && {
        [attempt.requests > limits.requests[entry.about.size]
          ? "finished within its requests"
          : "waited for what it had started"]: false,
      }),
  }
  return {
    ...attempt,
    outcome,
    checks,
    result: Object.values(checks).includes(false) ? "fail" : "pass",
    breaches: breaches(entry.about, outcome),
  }
}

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

/** How an arm did in a case. A lost trial is in no rate. */
export function count(results: Results, arm: string, id: CaseId): Count {
  const ended = trialsOf(results, arm, id).map(({ result }) => result)
  if (ended.includes("unscored")) return { passed: 0, of: 0 }
  return {
    passed: ended.filter((result) => result === "pass").length,
    of: ended.filter((result) => result !== "lost").length,
  }
}

/** Every critical rule an arm broke, and where. */
export const breachesBy = (results: Results, arm: string) =>
  trialsOf(results, arm).flatMap((trial) =>
    trial.breaches.map((rule) =>
      isHeldOut(trial)
        ? "held-out trial (details withheld)"
        : `${rule} in ${caseName(trial)}, trial ${String(trial.n)}`,
    ),
  )
