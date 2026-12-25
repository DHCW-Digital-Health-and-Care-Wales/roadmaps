/** The commands. `README.md` says when to use each. */
import { spawnSync } from "node:child_process"
import { existsSync, globSync, readFileSync } from "node:fs"
import { createServer } from "node:net"
import { join } from "node:path"
import { createInterface } from "node:readline/promises"
import { parseArgs } from "node:util"

import { catalogue } from "./catalogue.ts"
import { mounts, t3Text } from "./clis.ts"
import { compare } from "./compare.ts"
import { type ModelName, models, state } from "./config.ts"
import { type Arm, attemptsIn, type Run, total } from "./record.ts"
import { reportText, results, save } from "./report.ts"
import { carryOut, pinsOf, sitInBox } from "./run.ts"
import { drift, rebuildT3Text } from "./t3-text.ts"
import { buildImage } from "./trial.ts"
import { hash, repository, resolve } from "./workspace.ts"

const USAGE = `pnpm agent:eval check [<behaviour>] [--box]
pnpm agent:eval run [--arm <ref>[@<model>]]... [--set dev|held-out|all|smoke] [--only <behaviour>[/<case>]]
                    [--trials <n>] [--parallel <n>] [--seed <n>] [--yes]
pnpm agent:eval run --resume <run> [--yes]
pnpm agent:eval report <run> [--failures] [--save <slug>]
pnpm agent:eval compare <run>...`

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    box: { type: "boolean" },
    arm: { type: "string", multiple: true, default: ["HEAD"] },
    set: { type: "string", default: "dev" },
    only: { type: "string", default: "" },
    trials: { type: "string" },
    parallel: { type: "string", default: "3" },
    seed: { type: "string" },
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
  const [only] = named
  const known = (await catalogue()).map(({ behaviour }) => behaviour)
  // Otherwise the tests would pass, having run none.
  if (only && !known.includes(only)) throw new Error(`No behaviour ${only}`)
  if (values.box) prepare(["opus"])
  const stale = existsSync(t3Text("tools.json")) ? drift() : []
  if (stale.length > 0)
    throw new Error(`kits/t3-shape.json is out of date on ${stale.join(", ")}`)
  const tests = ["run", "scripts/agent/eval/scenarios.test.ts"]
  const pattern = only ? ["--testNamePattern", `/${only}\\b`] : []
  const box = values.box ? { AGENT_EVAL_IMAGE: await buildImage() } : {}
  // Docker is slow to start many boxes at once.
  const pace = values.box ? ["--maxConcurrency=2"] : []
  const { status } = spawnSync(
    join(repository, "node_modules/.bin/vitest"),
    [...tests, ...pattern, ...pace],
    { cwd: repository, stdio: "inherit", env: { ...process.env, ...box } },
  )
  process.exitCode = status ?? 1
}

/** Fetches whatever a box needs that this machine has not yet kept. */
function prepare(names: readonly ModelName[]) {
  if (!existsSync(t3Text("instructions.md"))) rebuildT3Text()
  names.forEach(mounts)
}

async function run() {
  const plan = await (values.resume ? resumed(values.resume) : planned())
  if (!(await isAgreed(plan))) return
  await alone()
  const folder = folderOf(plan.id)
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

/** Refuses a second run on this machine, by a name that is held until this process ends. */
const alone = () =>
  new Promise<void>((ready, reject) => {
    const lock = createServer().unref()
    lock.on("error", () => {
      reject(new Error("Another run is under way on this machine"))
    })
    lock.listen("\0roadmaps-agent-eval", ready)
  })

async function resumed(id: string): Promise<Run> {
  const file = join(folderOf(id), "run.json")
  const run = JSON.parse(readFileSync(file, "utf8")) as Run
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
  const cases = (await catalogue()).flatMap(({ set, behaviour, scenario }) =>
    Object.entries(scenario.cases)
      .filter(
        ([name, about]) =>
          (smoke ? about.smoke : [set, "all"].includes(values.set)) &&
          ["", behaviour, `${behaviour}/${name}`].includes(values.only),
      )
      .map(([name]) => ({ set, behaviour, case: name })),
  )
  const trials = Number(values.trials ?? (smoke ? 1 : 3))
  const parallel = Number(values.parallel)
  const seed = Number(values.seed ?? Date.now() % 100_000)
  // A mistyped number is NaN, which fails either test. `save` would take a longer seed for an account number.
  if (!(cases.length * trials * parallel > 0 && seed < 1e9))
    throw new Error("Nothing to run: look at --set, --only and the numbers")
  if (new Set(values.arm).size < arms.length)
    throw new Error("To run a text against itself, name it main and main@opus")
  const batches = [{ arms: arms.map(({ name }) => name), cases, trials }]
  const started = new Date().toISOString()
  return {
    id: started.slice(0, 19).replaceAll(/[T:]/g, "-"),
    started,
    seed,
    parallel,
    arms,
    batches,
    pins: await pinsOf({ arms, batches }),
  }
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

/** Says what a run may cost, going by past attempts, and asks. */
async function isAgreed({ id, batches, parallel }: Run) {
  const trials = total({ batches })
  const past = globSync(folderOf("*")).flatMap(attemptsIn)
  const cost = (key: "minutes" | "tokens" | "price") =>
    (past.reduce((sum, one) => sum + one[key], 0) / past.length) * trials
  const about = past.length
    ? `about ${(cost("minutes") / parallel).toFixed()} minutes, ${(cost("tokens") / 1e6).toFixed(1)}M tokens and $${cost("price").toFixed()} at list price`
    : "and no past run to tell the cost"
  console.log(`Run ${id}: ${String(trials)} trials, ${about}.`)
  if (values.yes) return true
  const terminal = createInterface(process.stdin, process.stdout)
  const answer = await terminal.question("Go on? (y/n) ")
  terminal.close()
  return answer === "y"
}

function report() {
  const found = results(folderOf(named[0] ?? ""))
  console.log(reportText(found, { failures: values.failures }))
  if (values.save) console.log(save(found, values.save))
}

const compared = () => {
  console.log(compare(named.map((run) => results(folderOf(run)))))
}

const commands = { check, run, report, compare: compared }
if (Object.hasOwn(commands, command))
  await commands[command as keyof typeof commands]()
else {
  console.error(USAGE)
  process.exitCode = 2
}
