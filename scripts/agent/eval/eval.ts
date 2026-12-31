/** The commands. `README.md` says when to use each. */
import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { globSync, mkdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { createInterface } from "node:readline/promises"
import { parseArgs } from "node:util"

import { catalogue } from "./catalogue.ts"
import { ask, mounts } from "./clis.ts"
import { type ModelName, models, state } from "./config.ts"
import { coverage, readRules, requireDevelopment } from "./coverage.ts"
import { caseName, pilotedCases, results } from "./grades.ts"
import { score } from "./judge.ts"
import pilots from "./pilots.json" with { type: "json" }
import {
  type Arm,
  attemptsIn,
  type CaseId,
  type Run,
  stateOf,
} from "./record.ts"
import { reportText, save, seal } from "./report.ts"
import { carryOut, order, outdated, pinsOf, queue, sitInBox } from "./run.ts"
import { judgeRun } from "./semantic.ts"
import { verifyT3 } from "./t3-text.ts"
import { buildImage } from "./trial.ts"
import { hash, hashOf, repository, resolve } from "./workspace.ts"

const USAGE = `pnpm agent:eval check [<behaviour>] [--box | --judge]
pnpm agent:eval run [--arm <ref>[@<model>]]... [--set dev|held-out|smoke] [--only <behaviour>[/<case>]]...
                    [--trials <n>] [--parallel <n>] [--seed <n>] [--claim] [--yes]
pnpm agent:eval run --resume <run> [--yes]
pnpm agent:eval coverage [<run>]
pnpm agent:eval judge <development-run> --model <name> [--legacy] [--max-calls <count> --yes]
pnpm agent:eval report <run> [--failures] [--save <slug>]`

const judging = process.argv[2] === "judge"
const { values, positionals } = parseArgs({
  args: judging ? [] : process.argv.slice(2),
  allowPositionals: true,
  options: {
    box: { type: "boolean" },
    judge: { type: "boolean" },
    arm: { type: "string", multiple: true, default: ["HEAD"] },
    set: { type: "string", default: "dev" },
    only: { type: "string", multiple: true, default: [] },
    trials: { type: "string" },
    parallel: { type: "string", default: "6" },
    seed: { type: "string" },
    claim: { type: "boolean", default: false },
    yes: { type: "boolean" },
    resume: { type: "string" },
    failures: { type: "boolean", default: false },
    save: { type: "string" },
  },
})
const [command = "", ...named] = positionals
const folderOf = (run: string) => join(state, "runs", run)

/** Plays every case, or one behaviour's, for nothing. With `--box`, in the container that agents work in. */
async function check() {
  if (values.judge) return checkJudges()
  await plays(named[0], values.box)
}

async function plays(only?: string, boxed = false) {
  verifyT3()
  // Otherwise the tests would pass, having run none.
  if (only && !(await catalogue()).some(({ behaviour }) => behaviour === only))
    throw new Error(`No behaviour ${only}`)
  // CI has no box, so what the others show of one is shown here.
  const files = boxed ? ["scenarios", "player", "kits/plays"] : ["scenarios"]
  const tests = files.map((file) => `scripts/agent/eval/${file}.test.ts`)
  const pattern = only ? ["--testNamePattern", `/${only}\\b`] : []
  const box = boxed ? { AGENT_EVAL_IMAGE: await buildImage() } : {}
  // Docker is slow to start many boxes at once.
  const pace = boxed ? ["--maxConcurrency=2"] : []
  const { status } = spawnSync(
    join(repository, "node_modules/.bin/vitest"),
    ["run", "--allowOnly=false", ...tests, ...pattern, ...pace],
    { cwd: repository, stdio: "inherit", env: { ...process.env, ...box } },
  )
  if (status !== 0) throw new Error("The scripted plays did not pass.")
}

// A judge can ask concurrently. Share even a rejected check, and leave cached
// answers free of it. The judge withholds errors from the model CLI.
let checked: Promise<void> | undefined
async function checkedAsk(model: ModelName, prompt: string) {
  checked ??= plays().catch((error: unknown) => {
    console.error(
      "No judge calls were made. Run pnpm agent:eval check to verify the T3 baseline and scripted plays.",
    )
    throw error
  })
  await checked
  return ask(model, prompt, judging)
}

/** Scores each model as a judge by its labels, asking only what it has not answered yet. */
async function checkJudges() {
  for (const model of Object.keys(models) as ModelName[]) {
    const { isFit, report } = await score(model, checkedAsk)
    console.log(report)
    if (!isFit) process.exitCode = 1
  }
}

/** Fetches whatever a box needs that this machine has not yet kept. */
function prepare(names: readonly ModelName[]) {
  names.forEach((model) => mounts(model))
}

// Planning can spend an hour building the image before recording the pins of
// the selected cases. Host Vitest will load even the unselected cases.
const playInputs = () =>
  hashOf(
    "**/*.*",
    "../../experiments/experiments.ts",
    "../../../build/markdown-helpers.ts",
    "../../../{package.json,pnpm-lock.yaml,tsconfig.json,vitest.config.ts}",
  )

async function run() {
  verifyT3()
  const reviewed = playInputs()
  const plan = await (values.resume ? resumed(values.resume) : planned())
  if (reviewed !== playInputs())
    throw new Error("The suite changed during preparation. Start another run.")
  // Run the reviewed plays before an open prompt or a long queue lets the
  // checkout change. Recheck the run's pins after both waits.
  await plays()
  if (!(await isAgreed(plan))) return
  await queue()
  const old = outdated(plan)
  if (old.length > 0)
    throw new Error(
      `Changed while this run waited: ${old.join(", ")}. Start another run.`,
    )
  const folder = folderOf(plan.id)
  if (!values.resume) {
    mkdirSync(join(state, "runs"), { recursive: true })
    mkdirSync(folder, { mode: 0o700 })
  }
  try {
    await carryOut(plan, folder, await sitInBox(plan))
  } catch (error) {
    console.error(`To go on: pnpm agent:eval run --resume ${plan.id}`)
    throw error
  }
  const found = results(folder)
  console.log(reportText(found, { failures: false }))
  if (found.trials.some(({ breaches }) => breaches.length > 0))
    process.exitCode = 1
}

async function resumed(id: string): Promise<Run> {
  const file = join(folderOf(id), "run.json")
  const run = JSON.parse(readFileSync(file, "utf8")) as Run
  prepare(run.arms.map(({ model }) => model))
  const pins = await pinsOf(run)
  const changed = Object.keys({ ...pins, ...run.pins }).filter(
    (pin) => pins[pin] !== run.pins[pin],
  )
  if (changed.length > 0)
    throw new Error(`Changed since that run began: ${changed.join(", ")}`)
  return run
}

async function planned(): Promise<Run> {
  const arms = await Promise.all(values.arm.map(armOf))
  prepare(arms.map(({ model }) => model))
  const smoke = values.set === "smoke"
  const asked = arms.map(({ model }) => model)
  const cases = (await catalogue()).flatMap(({ set, behaviour, scenario }) =>
    Object.entries(scenario.cases)
      .filter(
        ([name, about]) =>
          (smoke ? about.smoke : set === values.set) &&
          (values.only.length === 0 ||
            values.only.includes(behaviour) ||
            values.only.includes(`${behaviour}/${name}`)),
      )
      // Left out for every arm, or their means would be of different cases.
      .filter(([, { notFor }]) => !notFor || !asked.includes(notFor))
      .map(([name]) => ({ set, behaviour, case: name })),
  )
  const trials = Number(values.trials ?? (smoke ? 1 : 3))
  const parallel = Number(values.parallel)
  const seed = Number(values.seed ?? Date.now() % 100_000)
  const isCount = (number: number) => Number.isInteger(number) && number > 0
  // `save` would take a longer seed for an account number.
  if (![cases.length, trials, parallel, seed + 1].every(isCount) || seed >= 1e9)
    throw new Error(
      "Nothing to run: look at --set, --only and the numbers. Some cases are not for every model",
    )
  if (new Set(values.arm).size < arms.length)
    throw new Error("To run a text against itself, name it main and main@opus")
  const batches = [{ arms: arms.map(({ name }) => name), cases, trials }]
  const pins = await pinsOf({ arms, batches })
  const piloted = pilotedCases(cases, asked, pins, pilots)
  if (values.claim)
    checkClaim(
      arms,
      cases.filter((id) => !piloted.includes(caseName(id))),
    )
  const started = new Date().toISOString()
  return {
    id: started.slice(0, 19).replaceAll(/[T:]/g, "-") + "-" + randomUUID(),
    started,
    seed,
    parallel,
    arms,
    batches,
    ...(values.claim && { claims: true }),
    pins,
    piloted,
  }
}

/** A claim is about two arms, and only on cases that are known to measure their rule. */
function checkClaim(arms: readonly Arm[], unfit: readonly CaseId[]) {
  if (arms.length !== 2)
    throw new Error(
      "A claim needs two arms: the text as it stands, then the other",
    )
  if (unfit.length > 0)
    throw new Error(
      `Not piloted, so no claim can rest on them: ${unfit.map(caseName).join(", ")}`,
    )
}

/** Such as "main@neon". `none` has no guidance. */
async function armOf(name: string): Promise<Arm> {
  const [, ref = name, model = "opus"] = /^(.+)@(\w+)$/.exec(name) ?? []
  if (!Object.hasOwn(models, model)) throw new Error(`No model ${model}`)
  const held =
    ref === "none"
      ? { commit: null, guidance: hash(""), outside: [] }
      : await resolve(ref)
  return { name, model: model as ModelName, ...held }
}

/** Says what the rest of a run may cost, going by past attempts, and asks. */
async function isAgreed(run: Run) {
  const { id, parallel } = run
  const tried = attemptsIn(folderOf(id))
  const trials = order(run).filter(
    (trial) => stateOf(folderOf(id), trial, tried) === "owed",
  ).length
  const past = globSync(folderOf("*")).flatMap(attemptsIn)
  const cost = (key: "minutes" | "tokens" | "price") =>
    (past.reduce((sum, one) => sum + one[key], 0) / past.length) * trials
  const about = past.length
    ? `about ${(cost("minutes") / (Math.min(parallel, trials) || 1)).toFixed()} minutes, ${(cost("tokens") / 1e6).toFixed(1)}M tokens and $${cost("price").toFixed()} at list price`
    : "and no past run to tell the cost"
  console.log(`Run ${id}: ${String(trials)} trials, ${about}.`)
  if (past.length)
    console.log(
      "Timing pools all models and excludes sign-in renewal and quota waits.",
    )
  if (values.yes) return true
  const terminal = createInterface(process.stdin, process.stdout)
  const answer = await terminal.question("Go on? (y/n) ")
  terminal.close()
  return answer === "y"
}

function report() {
  const [id] = named
  if (!id) {
    misused()
    return
  }
  const found = results(folderOf(id))
  console.log(reportText(found, { failures: values.failures }))
  if (values.failures) seal(found)
  if (values.save) console.log(save(found, values.save))
}

function misused() {
  console.error(USAGE)
  process.exitCode = 2
}

async function showCoverage() {
  const [id] = named
  if (named.length > 1 || (id !== undefined && !/^[a-z0-9-]+$/.test(id))) {
    misused()
    return
  }
  const rules = await readRules()
  if (!id) {
    console.log(coverage(rules))
    return
  }
  const folder = folderOf(id)
  const run = JSON.parse(readFileSync(join(folder, "run.json"), "utf8")) as Run
  requireDevelopment(run, (await resolve("HEAD")).guidance)
  console.log(coverage(rules, results(folder)))
}

const commands = { check, run, report, coverage: showCoverage }
if (judging) console.log(await judgeRun(process.argv.slice(3), checkedAsk))
else if (Object.hasOwn(commands, command))
  await commands[command as keyof typeof commands]()
else misused()
